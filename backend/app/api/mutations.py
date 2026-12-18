from fastapi import APIRouter, Depends

from app.core.orchestrator import orchestrator
from app.models.requests import MutationRequest
from app.models.responses import MutationResponse
from app.utils.security import enforce_ai_rate_limit


router = APIRouter(prefix="/api/sessions", tags=["mutations"])


@router.post(
    "/{session_id}/mutate",
    response_model=MutationResponse,
    dependencies=[Depends(enforce_ai_rate_limit)],
)
def apply_ui_mutation(session_id: str, request: MutationRequest) -> MutationResponse:
    """Compute and validate an in-place UI mutation command while preserving state."""
    return orchestrator.handle_mutation(session_id, request)
