from typing import Any
import uuid

from app.models.events import MutationAction, MutationCommand
from app.models.session import MutationRecord, SessionRecord
from app.services.llm_service import LLMService, llm_service
from app.utils.prompts import build_mutation_prompt
from app.utils.validators import validate_mutation_command


class MutationEngine:
    """Module F: Generates validated, allowlisted in-place UI mutations while preserving state."""

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service

    def decide_and_build(
        self,
        session: SessionRecord,
        current_ui_state: dict[str, Any],
        latest_telemetry: dict[str, Any],
        requested_mutation: str | None = None,
        tutor_decision: dict[str, Any] | None = None,
    ) -> MutationCommand:
        system_instruction, user_prompt = build_mutation_prompt(
            topic=session.topic,
            current_ui_state=current_ui_state,
            simulation_state=session.simulation_state.parameters,
            latest_telemetry=latest_telemetry,
            requested_mutation=requested_mutation,
            tutor_decision=tutor_decision,
        )
        raw = self.llm.generate_json(system_instruction=system_instruction, user_prompt=user_prompt, temperature=0.25)

        command = MutationCommand(
            type="UI_MUTATION",
            session_id=session.session_id,
            mutation_id=f"mutation_{uuid.uuid4().hex[:8]}",
            action=MutationAction(raw["action"]),
            target=str(raw.get("target") or "simulation-workspace"),
            reason=str(raw.get("reason") or "Adaptive UI update based on student interaction."),
            payload=dict(raw.get("payload") or {}),
        )
        validated = validate_mutation_command(command)

        session.mutation_history.append(
            MutationRecord(
                command=validated,
                preserved_state=dict(session.simulation_state.parameters),
            )
        )
        return validated


mutation_engine = MutationEngine()
