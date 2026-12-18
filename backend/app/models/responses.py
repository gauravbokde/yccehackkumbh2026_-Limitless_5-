from typing import Any
from pydantic import BaseModel, Field

from app.models.events import MutationCommand


class HealthResponse(BaseModel):
    status: str
    app: str
    llm_provider: str
    llm_model: str
    ai_configured: bool


class VariableSpec(BaseModel):
    name: str
    label: str = ""
    unit: str = ""
    min: float | None = None
    max: float | None = None
    default: Any = None


class TopicAnalysis(BaseModel):
    topic_name: str
    subject_category: str
    learning_objectives: list[str] = Field(default_factory=list)
    concept_difficulty: str = "beginner"
    important_variables: list[VariableSpec] = Field(default_factory=list)
    relevant_equations: list[str] = Field(default_factory=list)
    expected_student_interactions: list[str] = Field(default_factory=list)
    suitable_visualization_type: str = "interactive_canvas"
    mathematical_relationships: list[str] = Field(default_factory=list)
    suggested_learning_challenges: list[str] = Field(default_factory=list)


class GeneratedApp(BaseModel):
    title: str
    topic: str
    explanation: str
    learning_objectives: list[str] = Field(default_factory=list)
    variables: list[dict[str, Any]] = Field(default_factory=list)
    equations: list[str] = Field(default_factory=list)
    html: str
    css: str
    javascript: str
    initial_state: dict[str, Any] = Field(default_factory=dict)
    expected_interactions: list[str] = Field(default_factory=list)
    challenges: list[str] = Field(default_factory=list)


class ValidationReport(BaseModel):
    valid: bool
    warnings: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)


class GenerateResponse(BaseModel):
    session_id: str
    app_version: int
    topic_analysis: TopicAnalysis
    generated_app: GeneratedApp
    validation: ValidationReport
    sandbox_csp: str
    detected_language: str | None = None
    text_direction: str = "ltr"


class TutorResponse(BaseModel):
    explanation: str
    observation: str
    recommendation: str
    challenge: str
    mutation_required: bool = False
    suggested_mutation_action: str | None = None
    detected_language: str | None = None
    text_direction: str = "ltr"


class TelemetryResponse(BaseModel):
    accepted: bool
    deduplicated: bool = False
    session_id: str
    simulation_state: dict[str, Any]
    computed_outputs: dict[str, Any] = Field(default_factory=dict)
    validation_warnings: list[str] = Field(default_factory=list)
    tutor_feedback: TutorResponse | None = None
    mutation: MutationCommand | None = None


class MutationResponse(BaseModel):
    session_id: str
    applied: bool
    preserved_state: dict[str, Any]
    mutation: MutationCommand


class RepairResponse(BaseModel):
    session_id: str
    repaired: bool
    repair_attempts: int
    max_attempts: int
    validation_passed: bool
    app_version: int
    generated_app: GeneratedApp | None = None
    failure_reason: str | None = None


class SessionDetailResponse(BaseModel):
    session_id: str
    topic: str
    difficulty: str
    language: str
    status: str
    app_version: int
    topic_analysis: TopicAnalysis | None = None
    generated_app: GeneratedApp | None = None
    simulation_state: dict[str, Any]
    computed_outputs: dict[str, Any]
    telemetry_summary: dict[str, Any]
    tutor_conversation: list[dict[str, Any]]
    mutation_history: list[dict[str, Any]]
    repair_history: list[dict[str, Any]]
    learning_progress: dict[str, Any]
