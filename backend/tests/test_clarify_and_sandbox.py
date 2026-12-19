from fastapi.testclient import TestClient

from app.main import app
from app.utils.security import build_sandbox_csp


client = TestClient(app)


def test_clarify_transformer_returns_electrical_and_cse_options():
    res = client.post("/api/clarify", json={"topic": "transformer", "language": "English"})
    assert res.status_code == 200
    data = res.json()
    assert data["needs_clarification"] is True
    assert data["source"] == "curated"
    domains = " ".join(o["domain"].lower() for o in data["options"])
    labels = " ".join(o["label"].lower() for o in data["options"])
    assert "electrical" in domains or "electrical" in labels
    assert "computer science" in domains or "cse" in labels


def test_clarify_handles_lead_in_phrase():
    res = client.post("/api/clarify", json={"topic": "what is a kernel", "language": "English"})
    assert res.status_code == 200
    data = res.json()
    assert data["needs_clarification"] is True
    assert len(data["options"]) >= 2


def test_clarify_skips_specific_prompt():
    res = client.post(
        "/api/clarify",
        json={"topic": "How does a PID controller stabilize a drone?", "language": "English"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["needs_clarification"] is False


def test_sandbox_csp_allows_images_while_blocking_network_fetch():
    csp = build_sandbox_csp("http://127.0.0.1:8000")
    assert "img-src 'self' data: blob: https:;" in csp
    assert "font-src 'self' data: https:;" in csp
    assert "script-src 'unsafe-inline' http://127.0.0.1:8000;" in csp
    assert "connect-src 'none';" in csp
    assert "default-src 'none';" in csp


def test_vendor_libraries_served_for_sandbox():
    for asset in ("three.min.js", "OrbitControls.js", "chart.umd.min.js", "gsap.min.js"):
        res = client.get(f"/static/vendor/{asset}")
        assert res.status_code == 200, f"Missing vendor asset: {asset}"
        assert "immutable" in res.headers.get("cache-control", "")
        assert len(res.text) > 10000
