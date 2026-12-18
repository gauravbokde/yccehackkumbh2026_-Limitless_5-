from fastapi import APIRouter

from app.config import settings
from app.models.responses import HealthResponse


router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Return backend availability and AI provider status without exposing secrets."""
    model = settings.gemini_model if settings.llm_provider == "gemini" else settings.openai_model
    return HealthResponse(
        status="ok",
        app=settings.app_name,
        llm_provider=settings.llm_provider,
        llm_model=model,
        ai_configured=settings.ai_configured,
    )
