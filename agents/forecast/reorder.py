"""Turn a demand forecast into a reorder suggestion. Suggest-only.

Nothing here writes a reorder level. The forecast is a prediction; the level a
person has set is a decision. This module returns a proposal with its reason,
and a person approves or ignores it.

The arithmetic is the standard reorder-point rule:

    reorder point = expected demand over the lead time + safety stock

Expected demand is the sum of the forecast over the days it takes a delivery
to arrive. Safety stock covers the chance that those days run hotter than
forecast. The negative binomial model gives each day a variance as well as a
mean (variance = mean + alpha * mean^2), so the safety stock comes from the
model's own uncertainty rather than from a flat 20% rule of thumb.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, asdict

import numpy as np
import pandas as pd

from .model import ALPHA

LEAD_DAYS = 3        # days from placing an order to stock on the shelf
CYCLE_DAYS = 7       # how long one order should last once it arrives
Z = 1.28             # 90% chance of not running out during the lead time
HORIZON = 30         # how far ahead the run-out date is searched
MIN_CHANGE = 0.15    # ignore a suggestion within 15% of the current level
MIN_UNITS = 2        # ... or within 2 units, whichever is larger


@dataclass
class Suggestion:
    product_id: int
    current_level: int | None
    suggested_level: int
    action: str                 # raise | lower | keep | set
    order_now: int              # units to order today (0 = not yet)
    order_up_to: int            # stock to aim for: lead-time demand + spare + one cycle
    days_left: float | None     # None = more than HORIZON days
    run_out: str | None
    reason: str

    def as_dict(self):
        return asdict(self)


def _days_left(stock: float, mu: np.ndarray, days: list):
    """Walk the forecast down against stock; return (days_left, run_out_date)."""
    left = float(stock)
    for i, m in enumerate(mu):
        if left - m <= 0:
            frac = left / m if m > 0 else 0.0
            return round(i + max(frac, 0.0), 1), str(pd.Timestamp(days[i]).date())
        left -= m
    return None, None


def suggest(model, product_id: int, stock: float, current_level: int | None,
            start, lead_days: int = LEAD_DAYS, cycle_days: int = CYCLE_DAYS,
            z: float = Z, alpha: float = ALPHA) -> Suggestion:
    """Propose a reorder level for one product.

    `start` is the first day to forecast (tomorrow). `current_level` is the
    level a person set, or None if there isn't one.
    """
    days = list(pd.date_range(start, periods=max(HORIZON, lead_days + cycle_days)))
    mu = model.predict(product_id, days).to_numpy()

    lead_mu = mu[:lead_days]
    expected = float(lead_mu.sum())
    sd = math.sqrt(float((lead_mu + alpha * lead_mu ** 2).sum()))
    safety = z * sd
    level = math.ceil(expected + safety)

    cycle = float(mu[lead_days:lead_days + cycle_days].sum())
    order_up_to = math.ceil(expected + safety + cycle)
    left, run_out = _days_left(stock, mu, days)

    # Order today only if stock will not last until a delivery could arrive
    # and be sold through: that is, it is at or below the proposed level.
    order_now = max(0, order_up_to - math.floor(stock)) if stock <= level else 0

    if current_level is None:
        action = "set"
    else:
        gap = level - current_level
        if abs(gap) < max(MIN_UNITS, MIN_CHANGE * max(current_level, 1)):
            action = "keep"
        else:
            action = "raise" if gap > 0 else "lower"

    daily = expected / lead_days
    parts = [f"Expected to sell about {daily:.1f} a day over the next {lead_days} days "
             f"({expected:.0f} in total), plus {safety:.0f} spare for a busier-than-forecast stretch."]
    if current_level is not None and action in ("raise", "lower"):
        parts.append(f"Your level is {current_level}; {level} fits this demand better.")
    if stock <= 0:
        parts.append("It is out of stock now.")
    elif left is not None and left <= lead_days + 1:
        n = max(1, round(left))
        parts.append(f"At this pace stock lasts about {n} day{'s' if n != 1 else ''}, "
                     f"before a delivery would arrive.")
    return Suggestion(int(product_id), current_level, int(level), action,
                      int(order_now), int(order_up_to), left, run_out, " ".join(parts))
