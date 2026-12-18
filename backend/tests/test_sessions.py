from fastapi.testclient import TestClient

from app.services.session_service import session_service


def test_session_isolation_and_retrieval(client: TestClient):
    s1 = session_service.create_session("Topic A", "beginner", "English")
    s2 = session_service.create_session("Topic B", "advanced", "Hinglish")
    s1.simulation_state.parameters = {"x": 10}
    s2.simulation_state.parameters = {"x": 99}
    session_service.save_session(s1)
    session_service.save_session(s2)

    r1 = client.get(f"/api/sessions/{s1.session_id}")
    r2 = client.get(f"/api/sessions/{s2.session_id}")
    assert r1.status_code == 200 and r2.status_code == 200
    assert r1.json()["simulation_state"]["x"] == 10
    assert r2.json()["simulation_state"]["x"] == 99


def test_frontend_routes_and_client_js(client: TestClient):
    root_res = client.get("/", follow_redirects=False)
    assert root_res.status_code == 307
    assert root_res.headers["location"] == "/prototype/synapse_landing_page/code.html"

    landing = client.get("/prototype/synapse_landing_page/code.html")
    assert landing.status_code == 200
    assert "/static/synapse-client.js" in landing.text

    js = client.get("/static/synapse-client.js")
    assert js.status_code == 200
    assert "JantraClient" in js.text

    css = client.get("/static/jantra-perf.css")
    assert css.status_code == 200

    logo = client.get("/static/brand-logo.png")
    assert logo.status_code == 200
    assert "immutable" in logo.headers.get("cache-control", "")

    assert "/static/brand-logo.png" in landing.text
    assert "data:image/png;base64," not in landing.text


def test_session_list_and_delete(client: TestClient):
    created = session_service.create_session("Quantum Tunneling", "intermediate", "English")
    listing = client.get("/api/sessions")
    assert listing.status_code == 200
    assert any(item["session_id"] == created.session_id for item in listing.json())

    deleted = client.delete(f"/api/sessions/{created.session_id}")
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True

    missing = client.get(f"/api/sessions/{created.session_id}")
    assert missing.status_code == 404
