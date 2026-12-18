from fastapi.testclient import TestClient

from app.core.generation_engine import generation_engine
from app.core.topic_analyzer import topic_analyzer
from app.models.responses import GeneratedApp
from app.utils.validators import validate_generated_app


class FakeLLM:
    def __init__(self, unsafe: bool = False) -> None:
        self.unsafe = unsafe

    def generate_json(self, system_instruction: str, user_prompt: str, temperature: float = 0.3):
        if "Module A" in system_instruction:
            return {
                "topic_name": "Binary Search",
                "subject_category": "Computer Science",
                "learning_objectives": ["Understand O(log n) search bounds"],
                "concept_difficulty": "beginner",
                "important_variables": [
                    {"name": "array_size", "label": "Array Size", "unit": "items", "min": 4, "max": 64, "default": 16}
                ],
                "relevant_equations": ["mid = floor((low + high) / 2)"],
                "expected_student_interactions": ["Change target", "Step iteration"],
                "suitable_visualization_type": "array_pointers",
                "mathematical_relationships": ["Comparisons <= ceil(log2(n)) + 1"],
                "suggested_learning_challenges": ["Find target 42 in <= 4 steps"],
            }
        js = "window.parent.document.cookie;" if self.unsafe else (
            "function step(){ if(window.emitTelemetry){ window.emitTelemetry('array_size', 16, {array_size: 16}); } }"
        )
        return {
            "title": "Binary Search Visualizer",
            "topic": "Binary Search",
            "explanation": "Repeatedly halve the search interval.",
            "learning_objectives": ["Trace low, mid, high pointers"],
            "variables": [{"name": "array_size", "default": 16}],
            "equations": ["mid = (low + high) >> 1"],
            "html": '<div id="simulation-workspace"><button onclick="step()">Step</button></div>',
            "css": "#simulation-workspace { color: #fff; }",
            "javascript": js,
            "initial_state": {"array_size": 16},
            "expected_interactions": ["Click Step"],
            "challenges": ["Locate target in 4 comparisons"],
        }


def test_health_endpoint(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "gemini_api_key" not in body


def test_generate_and_stream_with_mocked_llm(client: TestClient, monkeypatch):
    fake = FakeLLM()
    monkeypatch.setattr(topic_analyzer, "llm", fake)
    monkeypatch.setattr(generation_engine, "llm", fake)

    res = client.post("/api/generate", json={"topic": "Explain binary search", "difficulty": "beginner"})
    assert res.status_code == 200
    data = res.json()
    assert data["session_id"].startswith("session_")
    assert data["validation"]["valid"] is True
    assert data["generated_app"]["title"] == "Binary Search Visualizer"

    # Stream existing session via SSE
    stream_res = client.get(f"/api/generate/{data['session_id']}/stream")
    assert stream_res.status_code == 200
    assert "event: analysis_complete" in stream_res.text
    assert "event: generation_complete" in stream_res.text


def test_validator_blocks_unsafe_generated_js():
    bad_app = GeneratedApp(
        title="Unsafe",
        topic="Test",
        explanation="Test",
        html='<div id="simulation-workspace"></div>',
        css="",
        javascript="const x = window.parent.location; eval('1+1');",
    )
    report = validate_generated_app(bad_app)
    assert report.valid is False
    assert len(report.errors) >= 2


def test_llm_service_falls_back_on_503(monkeypatch):
    from app.config import settings
    from app.services.llm_service import LLMService

    svc = LLMService()
    monkeypatch.setattr(settings, "gemini_api_key", "fake-test-key-123456")
    monkeypatch.setattr(settings, "gemini_api_keys", "")
    monkeypatch.setattr(settings, "gemini_model", "model-primary")
    monkeypatch.setattr(settings, "gemini_fallback_models", "model-backup")

    calls: list[str] = []

    def fake_call_gemini(system_instruction, user_prompt, temperature=0.3, model_name=None, api_key=None):
        calls.append(model_name)
        if model_name == "model-primary":
            raise RuntimeError("503 UNAVAILABLE")
        return '{"ok": true}'

    monkeypatch.setattr(svc, "_call_gemini", fake_call_gemini)
    res = svc.generate_json("sys", "usr")
    assert res == {"ok": True}
    assert calls == ["model-primary", "model-backup"]


def test_llm_service_cross_provider_fallback_to_openai_compatible(monkeypatch):
    from app.config import settings
    from app.services.llm_service import LLMService

    svc = LLMService()
    monkeypatch.setattr(settings, "gemini_api_key", "fake-gemini-key")
    monkeypatch.setattr(settings, "gemini_api_keys", "")
    monkeypatch.setattr(settings, "gemini_model", "gemini-fail")
    monkeypatch.setattr(settings, "gemini_fallback_models", "")
    monkeypatch.setattr(settings, "openai_api_key", "gsk_fake_backup_key")

    def fail_gemini(*args, **kwargs):
        raise RuntimeError("429 RESOURCE_EXHAUSTED")

    def ok_backup(*args, **kwargs):
        return '{"provider": "groq_backup"}'

    monkeypatch.setattr(svc, "_call_gemini", fail_gemini)
    monkeypatch.setattr(svc, "_call_openai_compatible", ok_backup)
    res = svc.generate_json("sys", "usr")
    assert res == {"provider": "groq_backup"}
