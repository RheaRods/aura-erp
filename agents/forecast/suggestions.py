"""The cards a person sees: what to order, and why.

Two kinds, both suggest-only. Nothing here changes a reorder level or places an
order; a person approves, edits the quantity, or removes each card.

  level     The product is touching its reorder level (at it, or within a
            quarter above it). The reason says so.
  forecast  The forecast says demand is rising (for the product, or its whole
            category), or stock will not last until a delivery arrives.

Priority comes from the shelf. Rising demand with little stock is high
priority and carries an order quantity. Rising demand with plenty on the shelf
is low priority: it is marked "in demand" so it is not missed, and nothing is
pushed to order.
"""
from __future__ import annotations

NEAR = 1.25            # "about to touch" = stock within 25% above the level
PLENTY_DAYS = 14       # lasts this long or more: no rush
RANK = {"high": 0, "medium": 1, "low": 2}


def _pct(x):
    return f"{abs(x) * 100:.0f}%"


def build(cards: list[dict], movers: list[dict], categories: dict, lead_days: int) -> list[dict]:
    """cards: engine reorder cards. movers: per-product verdicts.
    categories: {category: verdict dict}. Returns suggestion cards, most urgent first."""
    mv = {m["product_id"]: m for m in movers}
    out = []
    for c in cards:
        stock = c["stock"]
        level = c.get("current_level")
        gap = max(0, c["order_up_to"] - stock)
        m = mv.get(c["product_id"], {})
        cat = categories.get(c["category"], {})
        rising_p = m.get("direction") == "rising"
        rising_c = cat.get("direction") == "rising" and m.get("direction") not in ("falling",)
        days = c["days_left"]
        running_out = stock <= 0 or (days is not None and days <= lead_days + 1)

        demand_note = None
        if rising_p:
            demand_note = f"It is selling {_pct(m['change'])} more than in the fortnight before."
        elif rising_c:
            demand_note = (f"{c['category']} is selling {_pct(cat['change'])} more across the shop "
                           f"than in the fortnight before.")
        if demand_note and (m.get("festival_in_window") or cat.get("festival_in_window")):
            demand_note += " Part of this is Diwali."

        touching = level is not None and stock <= level * NEAR
        if touching:
            qty = max(1, max(c["order_up_to"], int(level * 1.5 + 0.999)) - stock)
            at = stock <= level
            reason = ("This product has reached its reorder level." if at else
                      "This product is about to touch its reorder level.")
            reason += " It is out of stock." if stock <= 0 else f" {stock} left on the shelf."
            if demand_note:
                reason += " " + demand_note
            out.append({**_base(c), "kind": "level", "priority": "high" if at else "medium",
                        "order_now": int(qty), "reason": reason})
            continue

        if not (rising_p or rising_c or running_out):
            continue
        if running_out:
            prio = "high"
        elif days is None or days >= PLENTY_DAYS:
            prio = "low"
        else:
            prio = "medium"
        parts = []
        if demand_note:
            parts.append(demand_note)
        if stock <= 0:
            parts.append("It is out of stock now.")
        elif running_out:
            n = max(1, round(days))
            parts.append(f"At the forecast pace stock lasts about {n} day{'s' if n != 1 else ''}, "
                         f"before a delivery could arrive.")
        elif prio == "low":
            parts.append("There is plenty on the shelf, so there is no rush. It is listed so the rise is not missed.")
        else:
            n = max(1, round(days))
            parts.append(f"Stock should last about {n} days at the forecast pace.")
        qty = gap if prio != "low" else 0
        out.append({**_base(c), "kind": "forecast", "priority": prio,
                    "order_now": int(qty), "reason": " ".join(parts)})
    out.sort(key=lambda r: (RANK[r["priority"]], r["kind"] != "level",
                            r["days_left"] if r["days_left"] is not None else 1e9))
    return out


def _base(c: dict) -> dict:
    return {k: c[k] for k in ("product_id", "product_name", "category", "stock", "days_left", "run_out")}
