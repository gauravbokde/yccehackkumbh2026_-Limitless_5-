from fastapi import APIRouter, HTTPException, status

from app.core.orchestrator import orchestrator
from app.models.responses import SessionDetailResponse
from app.services.session_service import session_service


router = APIRouter(prefix="/api/sessions", tags=["sessions"])


@router.get("")
def list_sessions(limit: int | None = None) -> list[dict[str, object]]:
    """List active learning sessions sorted newest first."""
    sessions = sorted(
        session_service.list_sessions(),
        key=lambda s: s.updated_at,
        reverse=True,
    )
    if limit is not None and limit > 0:
        sessions = sessions[:limit]
    return [
        {
            "session_id": s.session_id,
            "topic": s.topic,
            "difficulty": s.difficulty,
            "language": s.language,
            "status": s.status,
            "app_version": s.app_version,
            "subject": s.topic_analysis.subject_category if s.topic_analysis else "STEM",
            "has_app": s.generated_app is not None,
            "event_count": len(s.interaction_history),
            "updated_at": s.updated_at,
        }
        for s in sessions
    ]


@router.get("/{session_id}", response_model=SessionDetailResponse)
def get_session(session_id: str) -> SessionDetailResponse:
    """Return full session state, generated app, telemetry summary, and progress."""
    return orchestrator.get_session_detail(session_id)


@router.delete("/{session_id}")
def delete_session(session_id: str) -> dict[str, object]:
    """Delete a learning session and its stored state."""
    deleted = session_service.delete_session(session_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Session '{session_id}' not found",
        )
    return {"deleted": True, "session_id": session_id}
