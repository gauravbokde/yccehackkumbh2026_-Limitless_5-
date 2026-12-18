from fastapi import APIRouter

from app.core.orchestrator import orchestrator
from app.models.requests import TelemetryRequest
from app.models.responses import TelemetryResponse


router = APIRouter(prefix="/api/sessions", tags=["telemetry"])


@router.post("/{session_id}/telemetry", response_model=TelemetryResponse)
def submit_telemetry(session_id: str, request: TelemetryRequest) -> TelemetryResponse:
    """Validate, deduplicate, and process telemetry events from the frontend/iframe."""
    return orchestrator.handle_telemetry(session_id, request)
