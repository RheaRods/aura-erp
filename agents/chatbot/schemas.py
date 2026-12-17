"""Every input and output of the chatbot endpoints. Unknown fields are rejected."""
from __future__ import annotations

import json
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

Name = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]*$", max_length=60)]
MAX_DATA_CHARS = 60_000  # Laravel already refuses more than 50 KB


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Turn(Strict):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=2000)


class ToolSpec(Strict):
    """A lookup Laravel offers: Python can only choose from these."""

    name: Name
    description: str = Field(max_length=800)
    parameters: dict[str, Any]


# ------------------------------------------------------------------------ plan


class PlanInput(Strict):
    message: str = Field(min_length=1, max_length=1000)
    history: list[Turn] = Field(default_factory=list, max_length=8)
    tools: list[ToolSpec] = Field(default_factory=list, max_length=10)


class PlanOutput(Strict):
    tool: Name | None = None
    args: dict[str, Any] = Field(default_factory=dict)
    reply: str | None = Field(default=None, max_length=2000)


# --------------------------------------------------------------------- compose


class ComposeInput(Strict):
    message: str = Field(min_length=1, max_length=1000)
    history: list[Turn] = Field(default_factory=list, max_length=8)
    tool: Name
    data: dict[str, Any]

    @field_validator("data")
    @classmethod
    def _not_huge(cls, value: dict[str, Any]) -> dict[str, Any]:
        if len(json.dumps(value, ensure_ascii=False)) > MAX_DATA_CHARS:
            raise ValueError("data is too large")
        return value


class ComposeOutput(Strict):
    reply: str = Field(min_length=1, max_length=4000)


# -------------------------------------------------------------------- envelope


class Meta(Strict):
    agent: str
    model: str
    fake: bool
    generated_at: str
    duration_ms: int
    dropped_statements: int  # sentences removed because a number or link wasn't in the data


class PlanResponse(Strict):
    meta: Meta
    result: PlanOutput


class ComposeResponse(Strict):
    meta: Meta
    result: ComposeOutput
