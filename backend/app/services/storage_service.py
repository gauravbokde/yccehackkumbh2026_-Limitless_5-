from abc import ABC, abstractmethod
import os
from pathlib import Path
import sqlite3
from threading import RLock

from app.config import BASE_DIR
from app.models.session import SessionRecord


class StorageService(ABC):
    """Abstract storage interface so storage can be swapped with Supabase/PostgreSQL."""

    @abstractmethod
    def save_session(self, session: SessionRecord) -> SessionRecord:
        raise NotImplementedError

    @abstractmethod
    def get_session(self, session_id: str) -> SessionRecord | None:
        raise NotImplementedError

    @abstractmethod
    def delete_session(self, session_id: str) -> bool:
        raise NotImplementedError

    @abstractmethod
    def list_sessions(self) -> list[SessionRecord]:
        raise NotImplementedError


class InMemoryStorageService(StorageService):
    """Thread-safe in-memory session storage with optional SQLite write-through persistence."""

    def __init__(self, db_path: Path | None = None) -> None:
        self._sessions: dict[str, SessionRecord] = {}
        self._lock = RLock()
        self._db_path = db_path
        self._db_enabled = bool(db_path) and not os.getenv("PYTEST_CURRENT_TEST")
        if self._db_enabled and self._db_path is not None:
            self._init_db()
            self._load_from_db()

    def _connect(self) -> sqlite3.Connection:
        assert self._db_path is not None
        conn = sqlite3.connect(str(self._db_path), timeout=5.0)
        conn.execute("PRAGMA journal_mode=WAL;")
        return conn

    def _init_db(self) -> None:
        try:
            with self._connect() as conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS app_sessions (
                        session_id TEXT PRIMARY KEY,
                        payload_json TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    """
                )
        except Exception:
            self._db_enabled = False

    def _load_from_db(self) -> None:
        try:
            with self._connect() as conn:
                rows = conn.execute("SELECT session_id, payload_json FROM app_sessions").fetchall()
            for session_id, payload_json in rows:
                try:
                    self._sessions[session_id] = SessionRecord.model_validate_json(payload_json)
                except Exception:
                    continue
        except Exception:
            self._db_enabled = False

    def _persist_session(self, session: SessionRecord) -> None:
        if not self._db_enabled:
            return
        try:
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO app_sessions (session_id, payload_json, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(session_id) DO UPDATE SET
                        payload_json = excluded.payload_json,
                        updated_at = excluded.updated_at
                    """,
                    (
                        session.session_id,
                        session.model_dump_json(),
                        session.updated_at.isoformat(),
                    ),
                )
        except Exception:
            pass

    def _remove_persisted(self, session_id: str) -> None:
        if not self._db_enabled:
            return
        try:
            with self._connect() as conn:
                conn.execute("DELETE FROM app_sessions WHERE session_id = ?", (session_id,))
        except Exception:
            pass

    def save_session(self, session: SessionRecord) -> SessionRecord:
        with self._lock:
            copy = session.model_copy(deep=True)
            self._sessions[session.session_id] = copy
            self._persist_session(copy)
            return copy.model_copy(deep=True)

    def get_session(self, session_id: str) -> SessionRecord | None:
        with self._lock:
            record = self._sessions.get(session_id)
            return record.model_copy(deep=True) if record else None

    def delete_session(self, session_id: str) -> bool:
        with self._lock:
            removed = self._sessions.pop(session_id, None) is not None
            if removed:
                self._remove_persisted(session_id)
            return removed

    def list_sessions(self) -> list[SessionRecord]:
        with self._lock:
            return [s.model_copy(deep=True) for s in self._sessions.values()]


storage_service = InMemoryStorageService(db_path=BASE_DIR / "synapse.db")
