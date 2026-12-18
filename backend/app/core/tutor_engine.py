from typing import Any

from app.core.language_detector import resolve_language
from app.models.responses import TutorResponse
from app.models.session import SessionRecord, TutorTurn
from app.services.llm_service import LLMService, llm_service
from app.utils.prompts import build_tutor_prompt


class TutorEngine:
    """Module E: Context-aware AI tutor that observes real simulation state and explains changes."""

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service

    def reason(
        self,
        session: SessionRecord,
        student_message: str,
        simulation_state_override: dict[str, Any] | None = None,
        language: str | None = None,
    ) -> TutorResponse:
        effective_state = dict(session.simulation_state.parameters)
        if simulation_state_override:
            effective_state.update(simulation_state_override)

        requested_lang = language or session.language
        resolved = resolve_language(student_message, requested_lang)

        system_instruction, user_prompt = build_tutor_prompt(
            topic=session.topic,
            language=resolved.language,
            student_message=student_message,
            simulation_state=effective_state,
            computed_outputs=session.simulation_state.computed_outputs,
            recent_history=session.interaction_history,
        )
        raw = self.llm.generate_json(system_instruction=system_instruction, user_prompt=user_prompt, temperature=0.3)
        tutor_response = TutorResponse.model_validate(raw)
        tutor_response.detected_language = resolved.language
        tutor_response.text_direction = resolved.direction

        session.tutor_conversation.append(
            TutorTurn(role="student", message=student_message, simulation_snapshot=effective_state)
        )
        session.tutor_conversation.append(
            TutorTurn(role="tutor", message=tutor_response.explanation, simulation_snapshot=effective_state)
        )
        return tutor_response


tutor_engine = TutorEngine()
