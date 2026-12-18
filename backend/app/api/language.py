from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.language_detector import SUPPORTED_LANGUAGE_META, detect_language


router = APIRouter(prefix="/api", tags=["language"])


class DetectLanguageRequest(BaseModel):
    text: str = Field(default="", max_length=2000)


@router.post("/detect-language")
def detect_text_language(request: DetectLanguageRequest) -> dict[str, object]:
    """Detect the language, script, and text direction of user text instantaneously."""
    return detect_language(request.text).to_dict()


@router.get("/languages")
def list_supported_languages() -> list[dict[str, str]]:
    """Return built-in language presets (any custom language or script is also auto-detected)."""
    items = [{"key": "auto", "name": "Auto-Detect", "native_name": "Auto-Detect", "code": "auto"}]
    for key, (name, native, code) in SUPPORTED_LANGUAGE_META.items():
        items.append({"key": key, "name": name, "native_name": native, "code": code})
    return items
