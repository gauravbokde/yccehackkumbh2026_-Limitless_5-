from fastapi import APIRouter, Depends

from app.core.orchestrator import orchestrator
from app.models.requests import RepairRequest
from app.models.responses import RepairResponse
from app.utils.security import enforce_ai_rate_limit


router = APIRouter(prefix="/api/sessions", tags=["repair"])


@router.post(
    "/{session_id}/repair",
    response_model=RepairResponse,
    dependencies=[Depends(enforce_ai_rate_limit)],
)
def repair_generated_app(session_id: str, request: RepairRequest) -> RepairResponse:
    """Attempt at most one automatic AI repair for a runtime error and validate the fix."""
    return orchestrator.handle_repair(session_id, request)
