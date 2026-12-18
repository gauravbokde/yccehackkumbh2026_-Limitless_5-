from typing import Any

from fastapi import HTTPException, status

from app.config import settings
from app.models.responses import GeneratedApp
from app.models.session import RepairRecord, SessionRecord
from app.services.llm_service import LLMService, llm_service
from app.utils.prompts import build_repair_prompt
from app.utils.validators import validate_generated_app


class RepairEngine:
    """Module G: Self-healing runtime error repair, strictly capped at one automatic attempt."""

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service

    def attempt_repair(
        self,
        session: SessionRecord,
        error_message: str,
        stack_trace: str = "",
        code_context: dict[str, Any] | None = None,
    ) -> tuple[bool, GeneratedApp | None, bool, str | None]:
        """Attempt at most one repair. Returns (repaired, app, validation_passed, failure_reason)."""
        if session.repair_attempts >= settings.max_repair_attempts:
            reason = f"Automatic repair limit ({settings.max_repair_attempts}) already reached for this session."
            session.repair_history.append(
                RepairRecord(
                    attempt=session.repair_attempts + 1,
                    original_error=error_message,
                    stack_trace=stack_trace,
                    repaired=False,
                    validation_passed=False,
                    failure_reason=reason,
                )
            )
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=reason)

        if not session.generated_app:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No generated application exists in this session to repair.",
            )

        session.repair_attempts += 1
        ctx = code_context or {}
        orig_html = str(ctx.get("html") or session.generated_app.html)
        orig_css = str(ctx.get("css") or session.generated_app.css)
        orig_js = str(ctx.get("javascript") or session.generated_app.javascript)

        system_instruction, user_prompt = build_repair_prompt(
            topic=session.topic,
            error_message=error_message,
            stack_trace=stack_trace,
            html=orig_html,
            css=orig_css,
            javascript=orig_js,
        )

        raw = self.llm.generate_json(system_instruction=system_instruction, user_prompt=user_prompt, temperature=0.15)
        candidate = session.generated_app.model_copy(
            update={
                "html": str(raw.get("html") or orig_html),
                "css": str(raw.get("css") or orig_css),
                "javascript": str(raw.get("javascript") or orig_js),
            }
        )
        report = validate_generated_app(candidate)
        if not report.valid:
            reason = "; ".join(report.errors)
            session.repair_history.append(
                RepairRecord(
                    attempt=session.repair_attempts,
                    original_error=error_message,
                    stack_trace=stack_trace,
                    repaired=False,
                    validation_passed=False,
                    failure_reason=reason,
                )
            )
            return False, None, False, reason

        session.generated_app = candidate
        session.app_version += 1
        session.status = "repaired"
        session.repair_history.append(
            RepairRecord(
                attempt=session.repair_attempts,
                original_error=error_message,
                stack_trace=stack_trace,
                repaired=True,
                validation_passed=True,
                failure_reason=None,
            )
        )
        return True, candidate, True, None


repair_engine = RepairEngine()
