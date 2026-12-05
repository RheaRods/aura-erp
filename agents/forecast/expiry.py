"""Stock that may not sell before it expires.

Shops sell the oldest stock first (first-expiry, first-out). So the question
for each batch is: if tomorrow's forecast demand is served from the batch
that expires soonest, how much of this batch is still on the shelf when its
date arrives?

That leftover is the wastage risk. It is computed twice:

  likely    demand arrives exactly as forecast.
  possible  demand runs 20% soft. A scenario, not a statistic: it asks "what
            if the festival crowd is thinner than we think" so a batch that
            only just sells through is shown as a watch, not ignored.

A batch is flagged only if units are left in the likely case (act now) or
the possible case (keep an eye on it). A batch with no expiry date is never
at risk: the table allows that for stock that does not expire, and this
module does not guess a shelf life for it.

Reads inventory_batches as it is: batch_id, product_id, expiry_date,
quantity_available, unit_cost. It writes nothing.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict

import numpy as np
import pandas as pd

SOFT = 0.8           # the "possible" scenario: demand at 80% of forecast
HORIZON_CAP = 120    # never forecast further than this many days out


@dataclass
class BatchRisk:
    batch_id: int
    product_id: int
    expiry_date: str
    days_to_expiry: int
    units: int
    left_likely: int
    left_possible: int
    value_at_risk: float | None
    level: str               # act | watch | fine | expired
    reason: str

    def as_dict(self):
        return asdict(self)


def _fefo(batches: pd.DataFrame, mu: np.ndarray, days: pd.DatetimeIndex) -> dict:
    """Serve forecast demand oldest-expiry-first; return units left per batch_id
    at the end of its expiry day."""
    stock = {int(r.batch_id): float(r.units) for r in batches.itertuples()}
    order = list(batches.sort_values("expiry").itertuples())
    left = {}
    for i, day in enumerate(days):
        need = float(mu[i])
        for b in order:
            if b.batch_id in left:
                continue
            if day > b.expiry:                      # expired before today's sales
                left[b.batch_id] = stock[b.batch_id]
                continue
            take = min(stock[b.batch_id], need)
            stock[b.batch_id] -= take
            need -= take
            if need <= 1e-9:
                break
        for b in order:                              # batches whose last day is today
            if b.batch_id not in left and day >= b.expiry:
                left[b.batch_id] = stock[b.batch_id]
    for b in order:                                  # horizon ended first: nothing expired yet
        left.setdefault(b.batch_id, stock[b.batch_id])
    return left


def assess(model, batches: pd.DataFrame, today, unit_cost_col: str = "unit_cost") -> list[BatchRisk]:
    """Risk for every dated batch with stock. `batches` is inventory_batches rows."""
    today = pd.Timestamp(today).normalize()
    b = batches.copy()
    if "batch_id" not in b.columns:             # an export without the key: number the rows
        b["batch_id"] = range(1, len(b) + 1)
    b["expiry"] = pd.to_datetime(b["expiry_date"], format="mixed")
    b["units"] = b["quantity_available"].astype(float)
    b = b[(b["units"] > 0) & b["expiry"].notna()]
    out: list[BatchRisk] = []
    for pid, g in b.groupby("product_id"):
        horizon = int(min(HORIZON_CAP, max((g["expiry"].max() - today).days, 1)))
        days = pd.date_range(today + pd.Timedelta(days=1), periods=horizon)
        mu = model.predict(int(pid), list(days)).to_numpy()
        likely = _fefo(g, mu, days)
        possible = _fefo(g, mu * SOFT, days)
        for r in g.itertuples():
            left_l = int(round(likely[int(r.batch_id)]))
            left_p = int(round(possible[int(r.batch_id)]))
            d2e = int((r.expiry - today).days)
            cost = getattr(r, unit_cost_col, None)
            value = None if cost is None or pd.isna(cost) else round(left_l * float(cost), 2)
            if d2e < 0:
                level = "expired"
                why = f"expired {-d2e} day(s) ago with {int(r.units)} units still counted as stock."
            elif left_l > 0:
                level = "act"
                why = (f"{left_l} of {int(r.units)} units are still unsold when it expires in "
                       f"{d2e} day(s), even after the forecast demand is served oldest first.")
            elif left_p > 0:
                level = "watch"
                why = (f"sells out before it expires on forecast, but if demand runs 20% soft "
                       f"{left_p} unit(s) would be left.")
            else:
                level = "fine"
                why = "sells through before it expires, even if demand runs 20% soft."
            out.append(BatchRisk(int(r.batch_id), int(pid), r.expiry.date().isoformat(),
                                 d2e, int(r.units), left_l, left_p, value, level, why))
    order = {"expired": 0, "act": 1, "watch": 2, "fine": 3}
    return sorted(out, key=lambda x: (order[x.level], x.days_to_expiry))
