from typing import Any

from app.core.simulation_engine import SimulationEngine, simulation_engine
from app.models.events import TelemetryEvent
from app.models.session import SessionRecord


class TelemetryEngine:
    """Module D: Validates, deduplicates, and applies iframe/frontend telemetry to session state."""

    def __init__(self, sim_engine: SimulationEngine | None = None) -> None:
        self.sim_engine = sim_engine or simulation_engine

    def process_event(
        self,
        session: SessionRecord,
        event: TelemetryEvent,
    ) -> tuple[SessionRecord, bool, list[str]]:
        """Process a validated telemetry event. Returns (updated_session, deduplicated, warnings)."""
        if event.event_id in session.processed_event_ids:
            return session, True, []

        payload = event.payload or {}
        incoming_params: dict[str, Any] = {}

        sim_state = payload.get("simulation_state")
        if isinstance(sim_state, dict):
            incoming_params.update(sim_state)

        param_name = payload.get("parameter")
        if isinstance(param_name, str) and param_name.strip() and "value" in payload:
            incoming_params[param_name.strip()] = payload["value"]

        updated_sim, warnings = self.sim_engine.apply_update(session.simulation_state, incoming_params)
        session.simulation_state = updated_sim
        session.processed_event_ids.append(event.event_id)
        if len(session.processed_event_ids) > 500:
            session.processed_event_ids = session.processed_event_ids[-500:]

        session.interaction_history.append(
            {
                "event_id": event.event_id,
                "type": event.type,
                "payload": payload,
                "computed_outputs": updated_sim.computed_outputs,
            }
        )
        session.learning_progress["interactions"] = session.learning_progress.get("interactions", 0) + 1
        if event.type.upper() == "CHALLENGE_ATTEMPT":
            session.learning_progress["challenges_attempted"] = (
                session.learning_progress.get("challenges_attempted", 0) + 1
            )

        return session, False, warnings


telemetry_engine = TelemetryEngine()
