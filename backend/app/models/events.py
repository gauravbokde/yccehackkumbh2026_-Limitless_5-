from enum import Enum
from typing import Any
from pydantic import BaseModel, Field


class MutationAction(str, Enum):
    ADD_GRAPH = "ADD_GRAPH"
    ADD_SLIDER = "ADD_SLIDER"
    HIGHLIGHT_COMPONENT = "HIGHLIGHT_COMPONENT"
    INTRODUCE_CHALLENGE = "INTRODUCE_CHALLENGE"
    DISPLAY_EQUATION = "DISPLAY_EQUATION"
    ADD_ANNOTATION = "ADD_ANNOTATION"
    UPDATE_LABELS = "UPDATE_LABELS"
    ADD_COMPARISON_PANEL = "ADD_COMPARISON_PANEL"
    INTRODUCE_FAULT = "INTRODUCE_FAULT"


class TelemetryEvent(BaseModel):
    type: str = Field(..., min_length=1, max_length=64)
    session_id: str = Field(..., min_length=1, max_length=128)
    event_id: str = Field(..., min_length=1, max_length=128)
    payload: dict[str, Any] = Field(default_factory=dict)


class MutationCommand(BaseModel):
    type: str = "UI_MUTATION"
    session_id: str
    mutation_id: str
    action: MutationAction
    target: str = Field(..., min_length=1, max_length=120)
    reason: str = Field(..., min_length=1, max_length=500)
    payload: dict[str, Any] = Field(default_factory=dict)


class IframeMessage(BaseModel):
    source: str = Field(..., pattern="^jantra-sandbox$")
    type: str = Field(..., min_length=1, max_length=64)
    session_id: str = Field(..., min_length=1, max_length=128)
    event_id: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
