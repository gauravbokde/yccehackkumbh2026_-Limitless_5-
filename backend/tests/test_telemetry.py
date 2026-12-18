from fastapi.testclient import TestClient

from app.core.simulation_engine import simulation_engine
from app.models.responses import TopicAnalysis, VariableSpec
from app.services.session_service import session_service


def test_telemetry_deduplication_and_bounds_clamping(client: TestClient):
    session = session_service.create_session("PID Controller", "beginner", "English")
    analysis = TopicAnalysis(
        topic_name="PID Controller",
        subject_category="Engineering",
        important_variables=[
            VariableSpec(name="Kp", label="Kp", min=0.0, max=5.0, default=1.2),
            VariableSpec(name="Ki", label="Ki", min=0.0, max=2.0, default=0.35),
            VariableSpec(name="Kd", label="Kd", min=0.0, max=3.0, default=0.72),
        ],
    )
    session.topic_analysis = analysis
    session.simulation_state = simulation_engine.initialize_state(analysis, {})
    session_service.save_session(session)

    # Out-of-bounds Kp=99 should clamp to 5.0 and compute deterministic PID curve
    res = client.post(
        f"/api/sessions/{session.session_id}/telemetry",
        json={
            "event_id": "evt_001",
            "type": "LAB_STATE",
            "payload": {"parameter": "Kp", "value": 99.0, "simulation_state": {"Kp": 99.0, "Ki": 0.35, "Kd": 0.72}},
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["deduplicated"] is False
    assert body["simulation_state"]["Kp"] == 5.0
    assert len(body["validation_warnings"]) == 1
    assert "pid" in body["computed_outputs"]
    assert body["computed_outputs"]["pid"]["overshoot_pct"] > 0

    # Duplicate event_id must deduplicate
    dup = client.post(
        f"/api/sessions/{session.session_id}/telemetry",
        json={"event_id": "evt_001", "type": "LAB_STATE", "payload": {"parameter": "Kp", "value": 1.0}},
    )
    assert dup.status_code == 200
    assert dup.json()["deduplicated"] is True
    assert dup.json()["simulation_state"]["Kp"] == 5.0


def test_deterministic_ohms_law_and_projectile_math():
    ohm = simulation_engine.compute_deterministic_outputs({"voltage": 12, "resistance": 100})
    assert ohm["ohms_law"]["current_a"] == 0.12
    assert ohm["ohms_law"]["power_w"] == 1.44

    proj = simulation_engine.compute_deterministic_outputs({"angle": 45, "velocity": 20})
    assert proj["projectile"]["range_m"] > 40.0
    assert proj["projectile"]["max_height_m"] > 10.0

    incline = simulation_engine.compute_deterministic_outputs({"theta": 40, "mass": 10, "mu": 0.15, "g": 9.8, "velocity": 0})
    assert "inclined_plane" in incline
    assert "projectile" not in incline
    assert incline["inclined_plane"]["net_accel_ms2"] > 5.0
