from fastapi.testclient import TestClient
import pytest

from app.core.mutation_engine import mutation_engine
from app.core.tutor_engine import tutor_engine
from app.models.events import MutationAction, MutationCommand
from app.services.session_service import session_service
from app.utils.validators import validate_mutation_command


class FakeTutorAndMutationLLM:
    def generate_json(self, system_instruction: str, user_prompt: str, temperature: float = 0.3):
        if "Module E" in system_instruction:
            return {
                "explanation": "Increasing Kp speeds up response but increases overshoot.",
                "observation": "Kp rose to 2.4.",
                "recommendation": "Increase Kd to damp oscillation.",
                "challenge": "Keep overshoot under 5%.",
                "mutation_required": True,
                "suggested_mutation_action": "ADD_GRAPH",
            }
        return {
            "action": "ADD_GRAPH",
            "target": "simulation-workspace",
            "reason": "The student increased proportional gain.",
            "payload": {"title": "System Response", "description": "Compare overshoot before and after changing Kp."},
        }


def test_tutor_and_inplace_mutation_preserve_state(client: TestClient, monkeypatch):
    fake = FakeTutorAndMutationLLM()
    monkeypatch.setattr(tutor_engine, "llm", fake)
    monkeypatch.setattr(mutation_engine, "llm", fake)

    session = session_service.create_session("PID Controller", "beginner", "English")
    session.simulation_state.parameters = {"Kp": 2.4, "Ki": 0.35, "Kd": 0.72}
    session_service.save_session(session)

    tutor_res = client.post(
        f"/api/sessions/{session.session_id}/tutor",
        json={"message": "Why did the graph overshoot?", "simulation_state": {"Kp": 2.4}},
    )
    assert tutor_res.status_code == 200
    assert tutor_res.json()["mutation_required"] is True

    mut_res = client.post(
        f"/api/sessions/{session.session_id}/mutate",
        json={"current_ui_state": {"graphs": 0}, "latest_telemetry": {"Kp": 2.4}},
    )
    assert mut_res.status_code == 200
    body = mut_res.json()
    assert body["applied"] is True
    assert body["preserved_state"]["Kp"] == 2.4
    assert body["preserved_state"]["Kd"] == 0.72
    assert body["mutation"]["action"] == "ADD_GRAPH"


def test_mutation_validator_rejects_script_payload():
    cmd = MutationCommand(
        session_id="session_1",
        mutation_id="mut_1",
        action=MutationAction.ADD_ANNOTATION,
        target="simulation-workspace",
        reason="Test",
        payload={"html": "<script>alert(1)</script>"},
    )
    with pytest.raises(ValueError):
        validate_mutation_command(cmd)
