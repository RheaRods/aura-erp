"""Which demand is rising and which is falling, for the graph.

The graph has one selector: a single product, a category, or the whole shop.
Behind it sit three decisions, each made so the picture does not mislead.

  Measure. A product is plotted in units. A category or the whole shop is
  plotted in money (units x selling price), because adding a 10-rupee sachet
  to a 500-rupee oil bottle in units says nothing about the business.

  Smoothing. Raw daily sales swing with the weekday: Sunday runs a third
  above Monday whatever is happening. A seven-day average contains exactly
  one of each weekday, so the weekly rhythm cancels and what is left is the
  direction.

  Verdict. "Rising" is not a feeling about the last two points. It compares
  the latest 14 days with the 14 before, two whole fortnights so every
  weekday appears equally in both, and calls a change real only when it is
  larger than the ordinary noise of counting sales.

Days the shelf was empty are not demand, so they are left out of every
average, exactly as the forecast leaves them out of training.
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

from .features import DIWALI, RAMP_DAYS, DIP_DAYS

WINDOW = 14          # days compared against the 14 before
SMOOTH = 7           # rolling average, one of each weekday
MIN_CHANGE = 0.10    # under 10% is "steady" however confident
MIN_Z = 2.0          # roughly 95% sure it isn't counting noise
UNITS, MONEY = "units", "money"


def _frame(demand: pd.DataFrame, items: pd.DataFrame) -> pd.DataFrame:
    f = demand.copy()
    f["d"] = pd.to_datetime(f["d"])
    f = f[f["usable"]]
    f = f.merge(items[["product_id", "category", "selling_price"]], on="product_id")
    f["money"] = f["units"] * f["selling_price"]
    return f


def select(demand, items, level: str = "overall", key=None) -> pd.DataFrame:
    """Daily series for the selection: columns d, units, money, days.

    level: 'overall' | 'category' (key = name) | 'product' (key = product_id).
    `days` is how many products had a usable day, so a day when half the shelf
    was empty is visible as thin instead of looking like a collapse.
    """
    f = _frame(demand, items)
    if level == "category":
        f = f[f["category"] == key]
    elif level == "product":
        f = f[f["product_id"] == key]
    elif level != "overall":
        raise ValueError("level must be overall, category or product.")
    if f.empty:
        raise ValueError("nothing sold for that selection.")
    g = f.groupby("d").agg(units=("units", "sum"), money=("money", "sum"),
                           days=("product_id", "nunique"))
    return g.reset_index()


def measure_for(level: str) -> str:
    return UNITS if level == "product" else MONEY


def smooth(series: pd.DataFrame, measure: str) -> pd.DataFrame:
    """Add `value` (the daily figure) and `trend` (7-day average)."""
    s = series.sort_values("d").copy()
    s["value"] = s[measure]
    s["trend"] = s["value"].rolling(SMOOTH, min_periods=SMOOTH - 2).mean()
    return s


def verdict(series: pd.DataFrame, measure: str = UNITS, window: int = WINDOW) -> dict:
    """rising / falling / steady, with the numbers behind the word."""
    s = series.sort_values("d")
    if len(s) < 2 * window:
        return {"direction": "unknown", "change": None,
                "reason": f"needs {2 * window} days of history; has {len(s)}."}
    last = s.iloc[-window:]
    prev = s.iloc[-2 * window:-window]
    a, b = float(last[measure].sum()), float(prev[measure].sum())
    if b <= 0:
        return {"direction": "unknown", "change": None, "reason": "nothing sold before."}
    change = a / b - 1
    # Counting noise on a total: standard error of a ratio of two Poisson-like
    # totals. Money is scaled to 'event counts' by its own size so a large
    # price does not make a small change look significant.
    n_a = float(last["units"].sum()); n_b = float(prev["units"].sum())
    se = math.sqrt(1 / max(n_a, 1) + 1 / max(n_b, 1))
    z = abs(math.log(max(a, 1e-9) / b)) / se if a > 0 else float("inf")
    if abs(change) < MIN_CHANGE:
        direction = "steady"
    elif z < MIN_Z:
        # A big swing on very few sales. Not steady, and not proven either.
        direction = "unclear"
    else:
        direction = "rising" if change > 0 else "falling"
    # The previous fortnight overlaps the run-up or the fall-off after a festival?
    lo, hi = prev["d"].min(), prev["d"].max()
    fest_lo = DIWALI - pd.Timedelta(days=RAMP_DAYS)
    fest_hi = DIWALI + pd.Timedelta(days=DIP_DAYS)
    festival = bool(lo <= fest_hi and hi >= fest_lo) or bool(
        last["d"].min() <= fest_hi and last["d"].max() >= fest_lo)
    reason = f"{abs(change) * 100:.0f}% {'up' if change > 0 else 'down'} on the fortnight before"
    if direction == "steady":
        reason = f"steady ({change * 100:+.0f}% on the fortnight before)"
    elif direction == "unclear":
        reason = (f"{change * 100:+.0f}% on the fortnight before, but only {int(n_a)} and "
                  f"{int(n_b)} units sold: too few to call it a trend")
    if festival and direction in ("rising", "falling"):
        reason += "; one of the two fortnights includes Diwali, so part of this is the festival"
    return {"direction": direction, "change": round(change, 3), "z": round(z, 1),
            "festival_in_window": festival, "reason": reason}


def movers(demand, items) -> pd.DataFrame:
    """Every product, ranked from biggest riser to biggest faller."""
    rows = []
    for pid in items["product_id"]:
        try:
            s = select(demand, items, "product", pid)
        except ValueError:
            continue                      # never sold: not a mover, not a faller
        v = verdict(s, UNITS)
        rows.append({"product_id": int(pid), **v})
    out = pd.DataFrame(rows)
    out = out[out["change"].notna()]
    return out.sort_values("change", ascending=False).reset_index(drop=True)


def forecast_line(model, demand, items, level="overall", key=None, days: int = 14):
    """Forecast for the same selection, in the same measure, for the next `days`."""
    f = items if level == "overall" else (
        items[items["category"] == key] if level == "category"
        else items[items["product_id"] == key])
    last = pd.to_datetime(demand["d"]).max()
    span = list(pd.date_range(last + pd.Timedelta(days=1), periods=days))
    total = pd.Series(0.0, index=span)
    for _, r in f.iterrows():
        try:
            mu = model.predict(int(r["product_id"]), span)
        except Exception:
            continue
        total = total + mu * (r["selling_price"] if measure_for(level) == MONEY else 1.0)
    return total.rename("forecast").reset_index().rename(columns={"index": "d"})
