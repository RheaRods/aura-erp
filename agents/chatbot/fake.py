"""AGENTS_FAKE_LLM=true for the chatbot: fixed rules instead of a model.

Same input, same output; no key, no network. For tests and demos only.
It understands: "suppliers", "suppliers in <city>", "supplier <Name>",
"purchase orders", "PO-2026-0007", a status word such as "pending approval",
and stock questions: "low stock", "out of stock", "stock of <product>".
"""
from __future__ import annotations

import re

NOT_SUPPORTED = (
    "I can look up suppliers, purchase orders and stock levels for you. "
    "I can't change anything, and I can't look at sales or other data in this chat yet."
)

# Longest phrases first, so "pending approval" wins over "approved".
_PO_STATUS = [
    ("pending approval", "pending_approval"), ("awaiting approval", "pending_approval"),
    ("out for delivery", "out_for_delivery"), ("partially received", "partially_received"),
    ("draft", "draft"), ("sent", "sent"), ("confirmed", "confirmed"), ("declined", "declined"),
    ("dispatched", "dispatched"), ("delivered", "delivered"), ("cancelled", "cancelled"),
    ("canceled", "cancelled"), ("closed", "closed"), ("received", "received"), ("approved", "approved"),
]


def plan(data: dict) -> dict:
    message, low = data["message"], data["message"].lower()
    offered = {t["name"] for t in data["tools"]}
    po = re.search(r"\bpo-\d{4}-\d{3,5}\b", low)

    if "get_purchase_orders" in offered and (po or re.search(r"\bpurchase orders?\b", low)):
        return _tool("get_purchase_orders", _po_args(low, po))
    if "get_suppliers" in offered and re.search(r"\b(suppliers?|vendors?|distributors?)\b", low):
        return _tool("get_suppliers", _supplier_args(message, low))
    if "get_stock" in offered and re.search(r"\b(stock|inventory|running (?:low|out)|reorder|sold out)\b", low):
        return _tool("get_stock", _stock_args(message, low))
    if "get_purchase_orders" in offered and re.search(r"\borders?\b", low):
        return _tool("get_purchase_orders", _po_args(low, None))
    return {"tool": None, "args": {}, "reply": NOT_SUPPORTED}


def compose(data: dict) -> dict:
    result = data["data"]
    if data["tool"] == "get_suppliers":
        return {"reply": _suppliers_reply(result)}
    if data["tool"] == "get_purchase_orders":
        return {"reply": _orders_reply(result)}
    if data["tool"] == "get_stock":
        return {"reply": _stock_reply(result)}
    return {"reply": NOT_SUPPORTED}


# ------------------------------------------------------------------- planning


def _tool(name: str, args: dict) -> dict:
    return {"tool": name, "args": args, "reply": None}


def _po_args(low: str, po: re.Match | None) -> dict:
    args: dict = {}
    if po:
        args["po_number"] = po.group(0).upper()
    for phrase, status in _PO_STATUS:
        if re.search(rf"\b{phrase}\b", low):
            args["status"] = status
            break
    return args


def _stock_args(message: str, low: str) -> dict:
    args: dict = {}
    if re.search(r"out of stock|sold out|ran out|zero stock|none left", low):
        args["stock_status"] = "out"
    elif re.search(r"low|running (?:low|out)|reorder|almost|short", low):
        args["stock_status"] = "low"
    named = re.search(r"\b(?:stock|units?|packs?)\s+of\s+([A-Za-z][A-Za-z0-9 &'-]{1,40})", message) or re.search(
        r"\bhow (?:much|many)\s+([A-Za-z][A-Za-z0-9 &'-]{1,40}?)\s+(?:do we have|is there|are there|left|in stock)", message
    )
    if named:
        term = re.sub(r"[?.!\s]+$", "", named.group(1)).strip()
        if term:
            args["search"] = term
    return args


def _supplier_args(message: str, low: str) -> dict:
    args: dict = {}
    if "discovered" in low:
        args["group"] = "discovered"
    elif re.search(r"ordered before|previous|past supplier", low):
        args["group"] = "ordered"
    named = re.search(r"\b(?:in|from|called|named)\s+([A-Za-z][A-Za-z .&'-]{1,60})", message) or re.search(
        r"\bsuppliers?\s+([A-Z][a-z][A-Za-z .&'-]{0,59})", message  # a name, not the pronoun "I"
    )
    if named:
        term = re.sub(r"[?.!\s]+$", "", named.group(1)).strip()
        if term:
            args["search"] = term
    return args


# ------------------------------------------------------------------ answering


def _plural(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


def _suppliers_reply(r: dict) -> str:
    total, shown, items = r.get("total", 0), r.get("shown", 0), r.get("items", [])
    if not total:
        return "I couldn't find any suppliers that match."
    parts = [f"I found {_plural(total, 'supplier')}."]
    if total > shown:
        parts.append(f"Showing {shown} of {total}.")
    for s in items[:3]:
        where = f" ({s['city']})" if s.get("city") else ""
        if s.get("deliveries"):
            parts.append(f"{s['name']}{where} has {s['deliveries']} past deliveries, {s['on_time_pct']}% on time.")
        else:
            parts.append(f"{s['name']}{where} has no delivery history yet.")
    return " ".join(parts)


def _stock_reply(r: dict) -> str:
    total, shown, items, counts = r.get("total", 0), r.get("shown", 0), r.get("items", []), r.get("counts") or {}
    if not total:
        return "I couldn't find any products that match."
    parts = [f"I found {_plural(total, 'product')}."]
    if total > shown:
        parts.append(f"Showing {shown} of {total}.")
    if counts:
        parts.append(
            f"Of {counts.get('total', 0)} active products, {counts.get('in_stock', 0)} are in stock, "
            f"{counts.get('low', 0)} are low and {counts.get('out', 0)} are out."
        )
    for p in items[:3]:
        if p.get("current_stock") is None:
            parts.append(f"{p['name']} has no stock figure recorded.")
        else:
            parts.append(f"{p['name']} has {p['current_stock']} left, reorder level {p.get('reorder_level')}.")
    return " ".join(parts)


def _orders_reply(r: dict) -> str:
    total, shown, items = r.get("total", 0), r.get("shown", 0), r.get("items", [])
    if not total:
        return "I couldn't find any purchase orders that match."
    parts = [f"There {'is' if total == 1 else 'are'} {_plural(total, 'purchase order')}."]
    if total > shown:
        parts.append(f"Showing {shown} of {total}.")
    if r.get("by_status"):
        parts.append("By status: " + ", ".join(f"{s} {n}" for s, n in r["by_status"].items()) + ".")
    if r.get("total_value"):
        parts.append(f"Their total value is {r['total_value']:,.2f}.")
    for o in items[:3]:
        who = o.get("supplier") or "an unknown supplier"
        amount = f", total {o['total_amount']:,.2f}" if o.get("total_amount") is not None else ""
        when = f" Expected {o['expected_delivery']}." if o.get("expected_delivery") else ""
        parts.append(f"{o['po_number']} for {who} is {o['status']}{amount}.{when}")
    return " ".join(parts)
