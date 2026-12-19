from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.clarification_engine import clarification_engine


router = APIRouter(prefix="/api", tags=["clarify"])


class ClarifyRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=2000)
    language: str = Field(default="Auto", max_length=64)


@router.post("/clarify")
def clarify_topic(request: ClarifyRequest) -> dict[str, object]:
    """Check if a searched topic is ambiguous across domains and return clarifying options."""
    return clarification_engine.clarify(
        topic=request.topic,
        language=request.language,
    ).to_dict()
