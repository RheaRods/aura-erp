"""What a chatbot plan may contain and what a reply may say.

Plain Python on purpose (no FastAPI, no Pydantic, no model call), so these
rules are easy to read and to test. service.py applies them to whatever the
model returned.
"""
from __future__ import annotations

import re
from typing import Any

from core.grounding import allowed_numbers, ground

# Used when the model's own words can't be trusted (invented numbers, empty reply).
SAFE_REPLY = (
    "I can look up suppliers, purchase orders and stock levels for you. "
    "I can't change anything, and I can't look at sales or other data in this chat yet."
)

_SCALARS = (str, int, float, bool)
_MARKDOWN = re.compile(r"[*`]+|^\s*#+\s*|^\s*[-\u2022]\s+", re.MULTILINE)


class PlanRejected(Exception):
    """The model chose something the caller did not offer. The message is safe to show."""


def declared_parameters(tools: list[dict]) -> dict[str, set[str]]:
    """tool name -> the parameter names it declares."""
    return {t["name"]: set(((t.get("parameters") or {}).get("properties")) or {}) for t in tools}


def validate_plan(tool: str | None, args: dict[str, Any] | None, tools: list[dict]) -> tuple[str | None, dict[str, Any]]:
    """Only a tool that was offered may be chosen, and only its declared parameters get through.

    Unknown names, empty values and nested values are dropped here. Laravel still
    validates every remaining value against the tool's own rules before anything runs.
    """
    if tool is None:
        return None, {}
    declared = declared_parameters(tools)
    if tool not in declared:
        raise PlanRejected("The AI chose a lookup that was not offered.")
    kept = {
        name: value
        for name, value in (args or {}).items()
        if name in declared[tool] and isinstance(value, _SCALARS) and value != ""
    }
    return tool, kept


def plain(text: str | None) -> str:
    """The chat box shows raw text, so remove markdown markers the model may add."""
    return re.sub(r"[ \t]+\n", "\n", _MARKDOWN.sub("", text or "")).strip()


def finish_direct_reply(reply: str | None, message: str, history: list[str]) -> tuple[str, int]:
    """A reply with no lookup can only repeat numbers the manager already wrote."""
    if not reply or not reply.strip():
        return SAFE_REPLY, 0
    text, dropped = ground(plain(reply), allowed_numbers(message, history, count_up_to=3))
    return (text or SAFE_REPLY), dropped


def finish_answer(reply: str, message: str, data: Any) -> tuple[str, int]:
    """An answer may only use numbers, dates and links that are in the looked-up data (or the question).

    Returns ("", n) when nothing is left: the caller treats that as an invalid answer.
    """
    return ground(plain(reply), allowed_numbers(data, message, count_up_to=3))
