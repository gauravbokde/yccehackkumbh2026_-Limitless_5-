from collections.abc import Iterator
import itertools
import json
from threading import Lock
import time
from typing import Any

from fastapi import HTTPException, status
import httpx

from app.config import settings


def _strip_markdown_fences(raw: str) -> str:
    text = (raw or "").strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return text


def _parse_json_object(raw: str) -> dict[str, Any]:
    cleaned = _strip_markdown_fences(raw)
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("LLM response JSON root must be an object.")
    return parsed


class LLMService:
    """Configurable LLM provider supporting Gemini multi-key rotation, fast model cooldown, and OpenAI/Groq backup."""

    def __init__(self) -> None:
        self._rr_counter = itertools.count()
        self._rr_lock = Lock()
        self._cooldown_lock = Lock()
        self._client_lock = Lock()
        self._gemini_clients: dict[tuple[str, int], Any] = {}
        self._http_client: httpx.Client | None = None
        self._model_cooldowns: dict[str, float] = {}
        self._preferred_model: str | None = None

    def _get_gemini_client(self, api_key: str, timeout_ms: int = 12000) -> Any:
        cache_key = (api_key, timeout_ms)
        with self._client_lock:
            client = self._gemini_clients.get(cache_key)
            if client is not None:
                return client
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=timeout_ms),
        )
        with self._client_lock:
            existing = self._gemini_clients.get(cache_key)
            if existing is not None:
                return existing
            self._gemini_clients[cache_key] = client
            return client

    def _get_http_client(self) -> httpx.Client:
        with self._client_lock:
            if self._http_client is None or self._http_client.is_closed:
                self._http_client = httpx.Client(
                    timeout=35.0,
                    limits=httpx.Limits(max_connections=16, max_keepalive_connections=8),
                )
            return self._http_client

    def _has_openai_backup(self) -> bool:
        key = settings.openai_api_key.strip()
        return bool(key) and "your" not in key.lower()

    def ensure_configured(self) -> None:
        if not settings.ai_configured and not self._has_openai_backup():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    f"LLM provider '{settings.llm_provider}' is not configured. "
                    "Set GEMINI_API_KEY (or OPENAI_API_KEY) in backend/.env."
                ),
            )

    def _rotated_keys(self, keys: list[str]) -> list[str]:
        if len(keys) <= 1:
            return keys
        with self._rr_lock:
            offset = next(self._rr_counter) % len(keys)
        return keys[offset:] + keys[:offset]

    def generate_json(
        self,
        system_instruction: str,
        user_prompt: str,
        temperature: float = 0.3,
    ) -> dict[str, Any]:
        """Call the configured LLM provider with automatic multi-key, multi-model, and cross-provider fallback."""
        self.ensure_configured()

        if settings.llm_provider == "gemini":
            return self._generate_json_gemini_with_fallback(
                system_instruction=system_instruction,
                user_prompt=user_prompt,
                temperature=temperature,
            )

        if settings.llm_provider == "openai_compatible":
            try:
                raw = self._call_openai_compatible(system_instruction, user_prompt, temperature=temperature)
                return _parse_json_object(raw)
            except HTTPException:
                raise
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"OpenAI-compatible API request failed: {exc}",
                ) from exc

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unsupported LLM_PROVIDER: {settings.llm_provider}",
        )

    def _ordered_models(self) -> list[str]:
        now = time.monotonic()
        candidates = settings.gemini_model_candidates
        with self._cooldown_lock:
            active = [m for m in candidates if self._model_cooldowns.get(m, 0.0) <= now]
            ordered = active if active else list(candidates)
            if self._preferred_model and self._preferred_model in ordered:
                ordered.remove(self._preferred_model)
                ordered.insert(0, self._preferred_model)
            return ordered

    def _mark_model_cooldown(self, model_name: str, seconds: float) -> None:
        with self._cooldown_lock:
            self._model_cooldowns[model_name] = time.monotonic() + seconds
            if self._preferred_model == model_name:
                self._preferred_model = None

    def _mark_preferred_model(self, model_name: str) -> None:
        with self._cooldown_lock:
            self._preferred_model = model_name
            self._model_cooldowns.pop(model_name, None)

    def _generate_json_gemini_with_fallback(
        self,
        system_instruction: str,
        user_prompt: str,
        temperature: float,
    ) -> dict[str, Any]:
        keys = self._rotated_keys(settings.gemini_api_key_list)
        models = self._ordered_models()
        errors: list[str] = []

        for model_name in models:
            for key_idx, api_key in enumerate(keys):
                try:
                    raw = self._call_gemini(
                        system_instruction=system_instruction,
                        user_prompt=user_prompt,
                        temperature=temperature,
                        model_name=model_name,
                        api_key=api_key,
                    )
                    parsed = _parse_json_object(raw)
                    self._mark_preferred_model(model_name)
                    return parsed
                except Exception as exc:
                    err_msg = str(exc)
                    errors.append(f"{model_name}[key#{key_idx + 1}]: {err_msg}")
                    low = err_msg.lower()
                    if "404" in err_msg or "not found" in low:
                        self._mark_model_cooldown(model_name, 600.0)
                        break
                    if "503" in err_msg or "504" in err_msg or "timeout" in low or "deadline" in low:
                        self._mark_model_cooldown(model_name, 120.0)
                        break
                    if "429" in err_msg:
                        # Quota exhausted: try at most 1 alternate key before moving to the next model
                        if key_idx >= 1 or "quota" in low:
                            self._mark_model_cooldown(model_name, 90.0)
                            break
                        time.sleep(0.05)
                    continue

        # Cross-provider fallback to Groq / OpenAI-compatible backup if configured
        if self._has_openai_backup():
            try:
                raw = self._call_openai_compatible(
                    system_instruction=system_instruction,
                    user_prompt=user_prompt,
                    temperature=temperature,
                )
                return _parse_json_object(raw)
            except Exception as exc:
                errors.append(f"openai_compatible({settings.openai_model}): {exc}")

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"All LLM providers/keys failed. Last error: {errors[-1] if errors else 'unknown'}",
        )

    def stream_text(
        self,
        system_instruction: str,
        user_prompt: str,
        temperature: float = 0.3,
    ) -> Iterator[str]:
        """Stream text chunks from the configured LLM provider."""
        self.ensure_configured()

        if settings.llm_provider == "gemini":
            from google import genai
            from google.genai import types

            keys = self._rotated_keys(settings.gemini_api_key_list)
            client = self._get_gemini_client(keys[0], timeout_ms=22000)
            stream = client.models.generate_content_stream(
                model=settings.gemini_model,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    response_mime_type="application/json",
                    temperature=temperature,
                ),
            )
            for chunk in stream:
                if getattr(chunk, "text", None):
                    yield chunk.text
            return

        yield self._call_openai_compatible(system_instruction, user_prompt, temperature=temperature)

    def _call_gemini(
        self,
        system_instruction: str,
        user_prompt: str,
        temperature: float,
        model_name: str | None = None,
        api_key: str | None = None,
    ) -> str:
        from google import genai
        from google.genai import types

        client = self._get_gemini_client(api_key or settings.gemini_api_key_list[0], timeout_ms=16000)
        cfg_kwargs: dict[str, Any] = {
            "system_instruction": system_instruction,
            "response_mime_type": "application/json",
            "temperature": temperature,
        }
        if hasattr(types, "ThinkingConfig"):
            cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_budget=0)
        try:
            response = client.models.generate_content(
                model=model_name or settings.gemini_model,
                contents=user_prompt,
                config=types.GenerateContentConfig(**cfg_kwargs),
            )
        except Exception as exc:
            # Retry once without thinking_config if the model rejects that option
            if "thinking" in str(exc).lower() and "thinking_config" in cfg_kwargs:
                cfg_kwargs.pop("thinking_config", None)
                response = client.models.generate_content(
                    model=model_name or settings.gemini_model,
                    contents=user_prompt,
                    config=types.GenerateContentConfig(**cfg_kwargs),
                )
            else:
                raise
        return response.text or "{}"

    def _call_openai_compatible(self, system_instruction: str, user_prompt: str, temperature: float) -> str:
        url = f"{settings.openai_base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {settings.openai_api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": settings.openai_model,
            "temperature": temperature,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_instruction},
                {"role": "user", "content": user_prompt},
            ],
        }
        client = self._get_http_client()
        res = client.post(url, headers=headers, json=payload)
        res.raise_for_status()
        data = res.json()
        return data["choices"][0]["message"]["content"]


llm_service = LLMService()
