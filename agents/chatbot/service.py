"""Runs the two chatbot steps and checks what the model said (rules.py)."""
from __future__ import annotations

from core.llm import AgentError, run_agent

from . import agents, fake, rules
from .schemas import ComposeInput, ComposeOutput, PlanInput, PlanOutput


def plan(data: PlanInput) -> tuple[PlanOutput, int]:
    payload = data.model_dump(mode="json")
    out = run_agent(agents.PLANNER, agents.PLAN_TASK, payload, PlanOutput, fake.plan)

    try:
        tool, args = rules.validate_plan(out.tool, out.args, payload["tools"])
    except rules.PlanRejected as e:
        raise AgentError("invalid_output", str(e)) from None

    if tool is None:
        reply, dropped = rules.finish_direct_reply(out.reply, data.message, [t.content for t in data.history])
        return PlanOutput(tool=None, args={}, reply=reply), dropped
    return PlanOutput(tool=tool, args=args, reply=None), 0


def compose(data: ComposeInput) -> tuple[ComposeOutput, int]:
    payload = data.model_dump(mode="json")
    out = run_agent(agents.ANSWERER, agents.COMPOSE_TASK, payload, ComposeOutput, fake.compose)

    text, dropped = rules.finish_answer(out.reply, data.message, data.data)
    if not text:
        raise AgentError("invalid_output", "The AI answer did not match the data.")
    return ComposeOutput(reply=text), dropped
