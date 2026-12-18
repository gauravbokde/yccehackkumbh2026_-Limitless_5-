from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app
from app.services.storage_service import storage_service


@pytest.fixture(autouse=True)
def clean_storage():
    with storage_service._lock:
        storage_service._sessions.clear()
    yield
    with storage_service._lock:
        storage_service._sessions.clear()


@pytest.fixture()
def client() -> TestClient:
    return TestClient(app)
