"""/procurement endpoints. The shared token is checked for the whole app in main.py."""
from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter

from core.llm import AgentSpec
from core.settings import get_settings

from . import agents, service
from .schemas import (
    ClassifyInput, ClassifyResponse, DraftInput, DraftResponse, PerformanceInput, PerformanceResponse,
    SelectionInput, SelectionResponse,
)

router = APIRouter(prefix="/procurement")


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


@router.post("/supplier-performance", response_model=PerformanceResponse)
def supplier_performance(data: PerformanceInput) -> dict:
    return _run(agents.SUPPLIER_PERFORMANCE, service.supplier_performance, data)


@router.post("/vendor-selection", response_model=SelectionResponse)
def vendor_selection(data: SelectionInput) -> dict:
    return _run(agents.VENDOR_SELECTION, service.vendor_selection, data)


@router.post("/email/draft-po", response_model=DraftResponse)
def draft_po(data: DraftInput) -> dict:
    return _run(agents.EMAIL, service.draft_po_email, data)


@router.post("/email/classify-reply", response_model=ClassifyResponse)
def classify_reply(data: ClassifyInput) -> dict:
    return _run(agents.EMAIL, service.classify_reply, data)
