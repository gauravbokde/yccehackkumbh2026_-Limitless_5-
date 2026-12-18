from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator


DifficultyLevel = Literal["beginner", "intermediate", "advanced", "Beginner", "Intermediate", "Advanced"]
LanguageType = str


class GenerateRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=2000)
    difficulty: DifficultyLevel = "beginner"
    language: LanguageType = Field(default="Auto", max_length=64)

    @field_validator("topic")
    @classmethod
    def clean_topic(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Topic must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("language")
    @classmethod
    def clean_language(cls, v: str) -> str:
        cleaned = " ".join((v or "").strip().split())
        return cleaned or "Auto"


class TelemetryRequest(BaseModel):
    event_id: str = Field(..., min_length=1, max_length=128)
    type: str = Field(default="LAB_STATE", min_length=1, max_length=64)
    payload: dict[str, Any] = Field(default_factory=dict)


class TutorRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    simulation_state: dict[str, Any] = Field(default_factory=dict)
    language: LanguageType = Field(default="Auto", max_length=64)

    @field_validator("language")
    @classmethod
    def clean_language(cls, v: str) -> str:
        cleaned = " ".join((v or "").strip().split())
        return cleaned or "Auto"


class MutationRequest(BaseModel):
    current_ui_state: dict[str, Any] = Field(default_factory=dict)
    latest_telemetry: dict[str, Any] = Field(default_factory=dict)
    requested_mutation: str | None = Field(default=None, max_length=500)
    tutor_decision: dict[str, Any] | None = None


class RepairRequest(BaseModel):
    error_message: str = Field(..., min_length=1, max_length=2000)
    stack_trace: str = Field(default="", max_length=4000)
    app_version: int = Field(default=1, ge=1)
    code_context: dict[str, Any] = Field(default_factory=dict)
