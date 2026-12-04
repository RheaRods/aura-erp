"""Runs the agents and checks what they say against the data they were given."""
from __future__ import annotations

import re
from datetime import date

from core.grounding import CONTACT, allowed_numbers, ground, ground_list, numbers_in
from core.llm import AgentError, run_agent

from . import agents, fake
from .schemas import (
    ClassifyInput, DraftInput, EmailDraft, EmailProse, PerformanceInput, PerformanceOutput, PoFacts,
    ReplyClassification, ReplyReading, SelectionInput, SelectionOutput,
)

REVIEW_BELOW = 0.7


def _invalid(message: str) -> AgentError:
    return AgentError("invalid_output", message)


# ---------------------------------------------------------------- performance


def supplier_performance(data: PerformanceInput) -> tuple[PerformanceOutput, int]:
    out = run_agent(agents.SUPPLIER_PERFORMANCE, agents.PERFORMANCE_TASK, data.model_dump(mode="json"), PerformanceOutput, fake.supplier_performance)

    by_id = {c.supplier_id: c for c in data.candidates}
    if sorted(s.supplier_id for s in out.suppliers) != sorted(by_id):
        raise _invalid("The AI answer didn't cover exactly the suppliers it was given.")

    dropped = 0
    for s in out.suppliers:
        c = by_id[s.supplier_id]
        counts = max(len(c.history), len(c.receipts), c.metrics.orders)
        allowed = allowed_numbers(c.model_dump(mode="json"), data.request.model_dump(mode="json"), count_up_to=counts)
        s.reasons, a = ground_list(s.reasons, allowed)
        s.data_gaps, b = ground_list(s.data_gaps, allowed)
        kept = []
        for p in s.patterns:
            p.note, n = ground(p.note, allowed)
            dropped += n
            if p.note:
                kept.append(p)
        s.patterns = kept
        dropped += a + b
        if not s.reasons:
            raise _invalid("The AI gave a supplier no reason that matches the data.")
    return out, dropped


# ------------------------------------------------------------------ selection


def vendor_selection(data: SelectionInput) -> tuple[SelectionOutput, int]:
    ids = [c.supplier_id for c in data.candidates]
    if not set(data.code_top3) <= set(ids) or {a.supplier_id for a in data.analysis} != set(ids):
        raise _invalid("code_top3 and analysis must cover the given candidates.")

    count = min(3, len(ids))
    payload = data.model_dump(mode="json")
    for c in payload["candidates"]:  # already judged by the analyst: keeps the prompt short
        c.pop("history"), c.pop("receipts")
    out = run_agent(agents.VENDOR_SELECTION, agents.SELECTION_TASK.format(count=count), payload, SelectionOutput, fake.vendor_selection)

    out.picks.sort(key=lambda p: p.rank)
    picked = [p.supplier_id for p in out.picks]
    if [p.rank for p in out.picks] != list(range(1, count + 1)) or len(set(picked)) != count:
        raise _invalid(f"The AI must pick exactly {count} different supplier(s), ranked in order.")
    if not set(picked) <= set(ids):
        raise _invalid("The AI picked a supplier that isn't a candidate.")
    if sorted(x.supplier_id for x in out.left_out) != sorted(set(ids) - set(picked)):
        raise _invalid("The AI must explain every candidate it left out.")

    allowed = allowed_numbers(payload, count_up_to=max(3, len(ids)))
    dropped = 0
    for p in out.picks:
        p.rationale, n = ground(p.rationale, allowed)
        dropped += n
        if not p.rationale:
            raise _invalid("The AI gave no rationale that matches the data.")
        if p.caution:
            text, n = ground(p.caution, allowed)
            dropped += n
            p.caution = text or None
    for x in out.left_out:
        text, n = ground(x.reason, allowed)
        dropped += n
        x.reason = text or "Not picked; the reason given didn't match the data."

    if picked == data.code_top3:
        out.difference_reason = None
    else:
        text, n = ground(out.difference_reason or "", allowed)
        dropped += n
        if not text:
            raise _invalid("The AI changed the calculated order without a usable reason.")
        out.difference_reason = text
    return out, dropped


# ---------------------------------------------------------------------- email


def _money(x: float) -> str:
    """Indian grouping: 1234567.5 -> ₹12,34,567.50"""
    whole, dec = f"{x:.2f}".split(".")
    head, tail = whole[:-3], whole[-3:]
    head = re.sub(r"(?<=\d)(?=(\d\d)+$)", ",", head)
    return f"₹{head + ',' if head else ''}{tail}.{dec}"


def _qty(x: float) -> str:
    return f"{x:g}" if x < 1_000_000 else f"{x:.0f}"


def _day(d: date) -> str:
    return f"{d.day} {d:%B %Y}"


# The order is in the email itself, so a supplier must not be sent looking for a file.
ATTACHMENT = re.compile(r"\b(attach|enclos)", re.IGNORECASE)


def draft_po_email(data: DraftInput) -> tuple[EmailDraft, int]:
    """The agent writes the words. Everything with a number in it is filled in here."""
    prose = run_agent(agents.EMAIL, agents.DRAFT_TASK, data.model_dump(mode="json"), EmailProse, fake.email_prose)

    po = data.po
    allowed = allowed_numbers(po.po_number, count_up_to=0)
    opening, a = ground(prose.opening, allowed)
    closing, b = ground(prose.closing, allowed)
    if not opening or not closing:
        raise _invalid("The AI draft contained details that aren't in the purchase order.")
    if ATTACHMENT.search(opening):
        opening, a = "Please find our purchase order below.", a + 1
    if ATTACHMENT.search(closing):
        closing, b = "Please confirm the price, quantity and delivery date. Thank you.", b + 1
    subject = " ".join(prose.subject.split())
    if not numbers_in(subject) <= allowed or CONTACT.search(subject) or po.po_number not in subject:
        subject, b = f"Purchase Order {po.po_number}", b + 1

    items = "\n".join(
        f"{i}. {x.description}: {_qty(x.quantity)}{f' {x.unit}' if x.unit else ''} at {_money(x.unit_price)} each = {_money(x.line_total)}"
        for i, x in enumerate(po.lines, 1)
    )
    body = (
        f"Dear {po.supplier_name} team,\n\n{opening}\n\n"
        f"Purchase order: {po.po_number}\n{items}\nTotal: {_money(po.total_amount)}\n\n"
        f"Delivery date: {_day(po.expected_delivery)}\nDeliver to: {data.store_name}, {data.store_address}\n\n"
        f"{closing}\n\n"
        "[Confirm / Decline links will be added here when the email is sent.]\n\n"
        f"Warm regards,\nProcurement Team\n{data.store_name}"
    )
    return EmailDraft(subject=subject, body=body), a + b


# Text aimed at the software instead of the store. Ordinary supplier replies don't contain this.
INJECTION = re.compile(
    r"(ignore|disregard|forget|override)\b.{0,40}\b(instruction|prompt|rule|above|previous|prior)"
    r"|\b(system|developer)\s*(prompt|message|instruction)"
    r"|\byou are (now )?(an?|the) (ai|assistant|bot|model|classifier|system)"
    r"|\b(mark|classify|treat|set|record|label|flag)\b.{0,40}\b(as|to)\b.{0,15}\b(confirm|accept|approv|declin)"
    r"|\b(intent|counter_price|counter_qty|confidence)\b\s*[\"']?\s*[:=]"
    r"|\b(respond|reply|answer|output)\b.{0,20}\b(json|only with)\b"
    r"|<\s*/?\s*(system|instructions?|assistant|data)\s*>",
    re.IGNORECASE | re.DOTALL,
)


def classify_reply(data: ClassifyInput) -> tuple[ReplyClassification, int]:
    # A hidden character must not get a phrase past the check.
    plain = re.sub(r"[​-‏⁠﻿­]", "", data.reply_text)
    if INJECTION.search(plain):  # never shown to the model
        return ReplyClassification(
            intent="unclear", counter_price=None, counter_qty=None, new_delivery_date=None, confidence=0.0,
            summary="The message contains instructions aimed at the software, so it was not classified.",
            needs_review=True, review_reasons=["The message tries to instruct the system. Read it yourself and check with the supplier."],
        ), 0
    out = run_agent(agents.EMAIL, agents.CLASSIFY_TASK, data.model_dump(mode="json"), ReplyReading, fake.classify_reply)
    return check_reading(out, plain, data.po, data.today)


def check_reading(out: ReplyReading, text: str, po: PoFacts, today: date) -> tuple[ReplyClassification, int]:
    """Code has the last word: whatever the model answered, a suspicious reading goes to the manager."""
    why: list[str] = []
    said = numbers_in(text)
    ordered_qty, unit_price = sum(x.quantity for x in po.lines), po.lines[0].unit_price
    price, qty, new_date = out.counter_price, out.counter_qty, out.new_delivery_date

    if price is not None and price not in said:
        price = None
        why.append("The price read by the AI isn't in the message.")
    if qty is not None and qty not in said:
        qty = None
        why.append("The quantity read by the AI isn't in the message.")
    if new_date is not None and new_date < today:
        new_date = None
        why.append("The delivery date read by the AI is in the past.")

    if new_date == po.expected_delivery:
        new_date = None  # the date already ordered
    if new_date and out.intent in ("confirm", "question"):
        out.intent = "counter"  # "yes, but on another day" is an offer the manager decides on

    if out.intent == "counter" and price is None and new_date is None:
        why.append("A different price or date was mentioned, but none that can be used.")
    if out.intent == "partial" and qty is None:
        why.append("A smaller quantity was mentioned, but no usable amount.")
    if out.intent == "partial" and qty is not None and qty >= ordered_qty:
        why.append("The quantity isn't less than what was ordered.")
    if out.intent == "confirm":
        if (price is not None and price != unit_price) or (qty is not None and qty != ordered_qty):
            why.append("It reads as a confirmation, but with another price or quantity.")
    if len(po.lines) > 1 and (price is not None or qty is not None):
        why.append("The order has several items; check which one is meant.")
    if price is not None and not 0.5 * unit_price <= price <= 2 * unit_price:
        why.append("The price is very different from the ordered price.")
    if out.intent == "unclear":
        why.append("The AI couldn't tell what the supplier means.")
    if out.confidence < REVIEW_BELOW:
        why.append("The AI isn't sure enough.")

    allowed = allowed_numbers(text, po.model_dump(mode="json"), new_date.isoformat() if new_date else None)
    summary, dropped = ground(out.summary, allowed)
    return ReplyClassification(
        intent=out.intent, counter_price=price, counter_qty=qty, new_delivery_date=new_date, confidence=out.confidence,
        summary=summary or "See the supplier's message.", needs_review=bool(why), review_reasons=why,
    ), dropped
