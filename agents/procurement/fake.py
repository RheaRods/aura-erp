"""AGENTS_FAKE_LLM=true: canned answers built from the input by fixed rules.

Same input, same output; no key, no network. They go through the same checks
as a real model's answer. For tests and demos only, not a substitute for one.
"""
from __future__ import annotations

import re
from datetime import date


def supplier_performance(data: dict) -> dict:
    return {"suppliers": [_judge(c) for c in data["candidates"]]}


def _judge(c: dict) -> dict:
    m, codes = c["metrics"], {f["code"] for f in c["code_flags"]}
    recent = sorted(c["history"], key=lambda h: h["order_date"])[-5:]
    bad = sum(h["quality_issue"] for h in recent)
    reasons, patterns, gaps = [], [], []

    if m["orders"] == 0:
        reasons.append("There are no past orders to judge this supplier by.")
    else:
        reasons.append(f"{m['on_time_orders']} of {m['orders']} orders arrived on time.")
        if m["quality_issues"]:
            reasons.append(f"{bad} of the last {len(recent)} deliveries had quality issues.")
        else:
            reasons.append("No quality issues are recorded in the order history.")
    if m["wrong_brand_count"]:
        patterns.append({"type": "brand_substitution", "note": f"The wrong brand was delivered {m['wrong_brand_count']} time(s)."})
    if "improving" in codes:
        patterns.append({"type": "improving", "note": f"Good deliveries rose from {m['trend_earlier_pct']}% to {m['trend_later_pct']}%."})
    if m["orders"] < 3:
        gaps.append(f"Only {m['orders']} past order(s), too few for a pattern.")
    if m["receipts"] == 0:
        gaps.append("No goods receipts with condition notes or ratings yet.")

    if "improving" in codes:
        flag = "amber"
    elif any(f["level"] == "red" for f in c["code_flags"]):
        flag = "red"
    elif m["orders"] < 3:
        flag = "amber"
    else:
        flag = "green"
    return {"supplier_id": c["supplier_id"], "flag": flag, "reasons": reasons, "patterns": patterns, "data_gaps": gaps}


def vendor_selection(data: dict) -> dict:
    """Agrees with the code ranking, so it never needs a difference_reason."""
    by_id = {c["supplier_id"]: c for c in data["candidates"]}
    flags = {a["supplier_id"]: a for a in data["analysis"]}
    picks = []
    for rank, sid in enumerate(data["code_top3"], 1):
        c, a = by_id[sid], flags[sid]
        picks.append({
            "rank": rank,
            "supplier_id": sid,
            "rationale": f"{c['name']} has a calculated score of {c['composite']:g}. {a['reasons'][0]}",
            "caution": {"green": None, "red": a["reasons"][-1]}.get(a["flag"], (a["data_gaps"] or a["reasons"])[0]),
        })
    left = [{"supplier_id": sid, "reason": f"Scored {c['composite']:g}, below the suppliers picked."}
            for sid, c in by_id.items() if sid not in data["code_top3"]]
    return {"picks": picks, "left_out": left, "difference_reason": None}


def email_prose(data: dict) -> dict:
    urgent = data["priority"] in ("urgent", "high")
    return {
        "subject": f"Purchase Order {data['po']['po_number']}",
        "opening": "We hope you are doing well. Please find our purchase order below."
        + (" This is a priority order for us, so an early reply would be a great help." if urgent else ""),
        "closing": "Kindly confirm the price, quantity and delivery date, or let us know at the earliest if anything can't be met. "
        "Thank you for your support.",
    }


def classify_reply(data: dict) -> dict:
    text = data["reply_text"].lower()
    price = re.search(r"(?:rs\.?|₹|inr)\s*([\d,]+(?:\.\d+)?)", text)
    qty = re.search(r"(?:only|just|can (?:send|supply|give))\D{0,20}?([\d,]+)\b", text)
    iso = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", text)
    out = {"intent": "unclear", "counter_price": None, "counter_qty": None, "new_delivery_date": None, "confidence": 0.4,
           "summary": "The supplier's message doesn't clearly answer the order."}
    if iso:
        out["new_delivery_date"] = date.fromisoformat(iso[1]).isoformat()

    if re.search(r"\b(can ?not|can't|unable|out of stock|no stock|sorry|decline)\b", text):
        out.update(intent="decline", confidence=0.93, summary="The supplier can't supply this order.")
    elif price:
        out.update(intent="counter", counter_price=float(price[1].replace(",", "")), confidence=0.92,
                   summary="The supplier asks for a different price per unit.")
    elif qty:
        out.update(intent="partial", counter_qty=float(qty[1].replace(",", "")), confidence=0.9,
                   summary="The supplier can supply only part of the quantity.")
    elif iso:
        out.update(intent="counter", confidence=0.9, summary="The supplier proposes another delivery date.")
    elif "?" in text:
        out.update(intent="question", confidence=0.85, summary="The supplier asks a question.")
    elif re.search(r"\b(confirm(ed)?|ok|okay|yes|will (deliver|supply|send)|accepted)\b", text):
        out.update(intent="confirm", confidence=0.95, summary="The supplier confirms the order as placed.")
    return out
