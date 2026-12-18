from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR.parent / "stitch_remix_of_synapse_generative_learning_platform"


class Settings(BaseSettings):
    """Application settings loaded from environment variables and `.env`."""

    app_name: str = "jantra.AI — Live-Mutating Generative UI Learning OS"
    environment: str = "development"

    llm_provider: str = "gemini"
    gemini_api_key: str = ""
    gemini_api_keys: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    gemini_fallback_models: str = "gemini-3.5-flash-lite,gemini-3.7-flash,gemini-3.8-flash,gemini-3.5-flash"

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    allowed_origins: str = "http://127.0.0.1:8000,http://localhost:8000,http://localhost:3000,http://localhost:5173"
    max_prompt_chars: int = 2000
    max_generated_code_chars: int = 60000
    rate_limit_per_minute: int = 30
    max_repair_attempts: int = 1

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def gemini_api_key_list(self) -> list[str]:
        keys: list[str] = []
        for candidate in [self.gemini_api_key, *self.gemini_api_keys.split(",")]:
            cleaned = candidate.strip().strip('"').strip("'")
            if cleaned and "your" not in cleaned.lower() and cleaned not in keys:
                keys.append(cleaned)
        return keys

    @property
    def gemini_model_candidates(self) -> list[str]:
        models: list[str] = []
        for m in [self.gemini_model, *self.gemini_fallback_models.split(",")]:
            cleaned = m.strip()
            if cleaned and cleaned not in models:
                models.append(cleaned)
        return models

    @property
    def ai_configured(self) -> bool:
        if self.llm_provider == "gemini":
            return len(self.gemini_api_key_list) > 0
        if self.llm_provider == "openai_compatible":
            key = self.openai_api_key.strip()
            return bool(key) and "your" not in key.lower()
        return False


settings = Settings()
