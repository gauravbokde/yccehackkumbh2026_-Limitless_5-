from datetime import datetime, timezone
from typing import Any
from pydantic import BaseModel, Field

from app.models.events import MutationCommand
from app.models.responses import GeneratedApp, TopicAnalysis


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class SimulationState(BaseModel):
    parameters: dict[str, Any] = Field(default_factory=dict)
    computed_outputs: dict[str, Any] = Field(default_factory=dict)
    parameter_bounds: dict[str, dict[str, float]] = Field(default_factory=dict)
    updated_at: datetime = Field(default_factory=utc_now)


class TutorTurn(BaseModel):
    role: str
    message: str
    simulation_snapshot: dict[str, Any] = Field(default_factory=dict)
    timestamp: datetime = Field(default_factory=utc_now)


class MutationRecord(BaseModel):
    command: MutationCommand
    applied_at: datetime = Field(default_factory=utc_now)
    preserved_state: dict[str, Any] = Field(default_factory=dict)


class RepairRecord(BaseModel):
    attempt: int
    original_error: str
    stack_trace: str = ""
    repaired: bool
    validation_passed: bool
    failure_reason: str | None = None
    timestamp: datetime = Field(default_factory=utc_now)


class SessionRecord(BaseModel):
    session_id: str
    topic: str
    difficulty: str = "beginner"
    language: str = "English"
    status: str = "initialized"
    app_version: int = 1
    topic_analysis: TopicAnalysis | None = None
    generated_app: GeneratedApp | None = None
    simulation_state: SimulationState = Field(default_factory=SimulationState)
    processed_event_ids: list[str] = Field(default_factory=list)
    interaction_history: list[dict[str, Any]] = Field(default_factory=list)
    tutor_conversation: list[TutorTurn] = Field(default_factory=list)
    mutation_history: list[MutationRecord] = Field(default_factory=list)
    repair_history: list[RepairRecord] = Field(default_factory=list)
    repair_attempts: int = 0
    learning_progress: dict[str, Any] = Field(default_factory=lambda: {"interactions": 0, "challenges_attempted": 0})
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)
