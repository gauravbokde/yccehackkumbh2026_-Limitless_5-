from fastapi.testclient import TestClient

from app.core.repair_engine import repair_engine
from app.models.responses import GeneratedApp
from app.services.session_service import session_service


class FakeRepairLLM:
    def __init__(self, valid_fix: bool = True) -> None:
        self.valid_fix = valid_fix

    def generate_json(self, system_instruction: str, user_prompt: str, temperature: float = 0.15):
        return {
            "root_cause": "Missing null check",
            "html": '<div id="simulation-workspace">Repaired</div>',
            "css": "body { color: #fff; }",
            "javascript": (
                "function ok(){ return 42; }"
                if self.valid_fix
                else "window.parent.alert('bad');"
            ),
        }


def test_single_automatic_repair_limit(client: TestClient, monkeypatch):
    monkeypatch.setattr(repair_engine, "llm", FakeRepairLLM(valid_fix=True))

    session = session_service.create_session("Newton's Second Law", "beginner", "English")
    session.generated_app = GeneratedApp(
        title="Force Lab",
        topic="Newton's Second Law",
        explanation="F = m * a",
        html='<div id="simulation-workspace"></div>',
        css="",
        javascript="brokenFunc();",
    )
    session_service.save_session(session)

    # First repair succeeds and bumps app_version
    res1 = client.post(
        f"/api/sessions/{session.session_id}/repair",
        json={"error_message": "ReferenceError: brokenFunc is not defined", "app_version": 1},
    )
    assert res1.status_code == 200
    body1 = res1.json()
    assert body1["repaired"] is True
    assert body1["validation_passed"] is True
    assert body1["repair_attempts"] == 1
    assert body1["app_version"] == 2

    # Second automatic repair attempt must be rejected to prevent infinite loops
    res2 = client.post(
        f"/api/sessions/{session.session_id}/repair",
        json={"error_message": "Another error", "app_version": 2},
    )
    assert res2.status_code == 409
