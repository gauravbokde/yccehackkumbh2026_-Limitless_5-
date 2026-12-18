from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.core.language_detector import resolve_language
from app.core.orchestrator import orchestrator
from app.models.requests import GenerateRequest
from app.models.responses import GenerateResponse
from app.services.session_service import session_service
from app.utils.security import enforce_ai_rate_limit


router = APIRouter(prefix="/api", tags=["generation"])


@router.post("/generate", response_model=GenerateResponse, dependencies=[Depends(enforce_ai_rate_limit)])
def generate_learning_experience(request: GenerateRequest) -> GenerateResponse:
    """Analyze topic, generate interactive UI via LLM, validate output, and return session."""
    return orchestrator.generate_experience(request)


@router.post("/generate/session", dependencies=[Depends(enforce_ai_rate_limit)])
def create_pending_generation_session(request: GenerateRequest) -> dict[str, str]:
    """Create a pending session ID so the loading screen can stream generation via SSE."""
    resolved = resolve_language(request.topic, request.language)
    session = session_service.create_session(
        topic=request.topic,
        difficulty=request.difficulty,
        language=resolved.language,
    )
    return {
        "session_id": session.session_id,
        "detected_language": resolved.language,
        "text_direction": resolved.direction,
    }


@router.get("/generate/{session_id}/stream")
async def stream_generation(session_id: str) -> StreamingResponse:
    """Stream generation stages and generated UI chunks over Server-Sent Events (SSE)."""
    return StreamingResponse(
        orchestrator.stream_generation(session_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
