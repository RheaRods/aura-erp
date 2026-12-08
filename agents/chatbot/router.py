"""/chatbot endpoints. The shared token is checked for the whole app in main.py."""
from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter

from core.llm import AgentSpec
from core.settings import get_settings

from . import agents, service
from .schemas import ComposeInput, ComposeResponse, PlanInput, PlanResponse

router = APIRouter(prefix="/chatbot")


# Same envelope as procurement/router.py (copied on purpose: that module is not touched).
def _run(spec: AgentSpec, work: Callable[[Any], tuple[Any, int]], data: Any) -> dict:
    start = time.monotonic()
    result, dropped = work(data)
    s = get_settings()
    return {
        "meta": {
            "agent": spec.name, "model": s.model_label, "fake": s.fake,
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "duration_ms": int((time.monotonic() - start) * 1000), "dropped_statements": dropped,
        },
        "result": result,
    }


@router.post("/plan", response_model=PlanResponse)
def plan(data: PlanInput) -> dict:
    return _run(agents.PLANNER, service.plan, data)


@router.post("/compose", response_model=ComposeResponse)
def compose(data: ComposeInput) -> dict:
    return _run(agents.ANSWERER, service.compose, data)
