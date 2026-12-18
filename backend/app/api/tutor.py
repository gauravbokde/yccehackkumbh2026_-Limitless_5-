from fastapi import APIRouter, Depends

from app.core.orchestrator import orchestrator
from app.models.requests import TutorRequest
from app.models.responses import TutorResponse
from app.utils.security import enforce_ai_rate_limit


router = APIRouter(prefix="/api/sessions", tags=["tutor"])


@router.post(
    "/{session_id}/tutor",
    response_model=TutorResponse,
    dependencies=[Depends(enforce_ai_rate_limit)],
)
def get_tutor_response(session_id: str, request: TutorRequest) -> TutorResponse:
    """Return context-aware educational reasoning grounded in actual simulation state."""
    return orchestrator.handle_tutor(session_id, request)
