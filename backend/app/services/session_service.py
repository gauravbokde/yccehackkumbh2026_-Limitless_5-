from datetime import datetime, timezone
import uuid

from fastapi import HTTPException, status

from app.models.session import SessionRecord
from app.services.storage_service import StorageService, storage_service


class SessionService:
    """Manages isolated per-session state, versioning, and persistence."""

    def __init__(self, storage: StorageService | None = None) -> None:
        self.storage = storage or storage_service

    def create_session(self, topic: str, difficulty: str, language: str) -> SessionRecord:
        session = SessionRecord(
            session_id=f"session_{uuid.uuid4().hex[:12]}",
            topic=topic,
            difficulty=difficulty,
            language=language,
            status="created",
        )
        return self.storage.save_session(session)

    def get_session(self, session_id: str) -> SessionRecord:
        session = self.storage.get_session(session_id)
        if not session:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Session '{session_id}' not found",
            )
        return session

    def save_session(self, session: SessionRecord) -> SessionRecord:
        session.updated_at = datetime.now(timezone.utc)
        return self.storage.save_session(session)

    def list_sessions(self) -> list[SessionRecord]:
        return self.storage.list_sessions()

    def delete_session(self, session_id: str) -> bool:
        return self.storage.delete_session(session_id)


session_service = SessionService()
