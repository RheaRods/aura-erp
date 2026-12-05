"""The columns a model learns from.

Deliberately few. Sixty days of history can support a weekly rhythm, a slow
drift and a festival bump; it cannot support dozens of interacting terms, and
asking it to would produce a model that fits this November and nothing else.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

# Lakshmi Puja 2026. Read from the events calendar in production; fixed here
# so the model can be tested against data whose festival date is known.
DIWALI = pd.Timestamp("2026-11-08")

RAMP_DAYS = 14      # how long before a festival buying starts to lift
DIP_DAYS = 5        # the quiet stretch afterwards


def festive_ramp(days: pd.Series, festival: pd.Timestamp = DIWALI) -> pd.Series:
    """0 away from the festival, rising to 1 the day before it.

    A ramp rather than a single flag because people shop for a festival over
    the fortnight before it, not on the day. The shape mirrors how demand
    actually builds: nothing, then a climb, then the day itself.
    """
    delta = (days - festival).dt.days
    ramp = ((delta + RAMP_DAYS) / RAMP_DAYS).clip(lower=0, upper=1)
    return ramp.where(delta <= 0, 0.0)


def festive_dip(days: pd.Series, festival: pd.Timestamp = DIWALI) -> pd.Series:
    """1 in the days just after a festival, when shelves have been bought out."""
    delta = (days - festival).dt.days
    return ((delta > 0) & (delta <= DIP_DAYS)).astype(float)


def build(demand: pd.DataFrame, festival: pd.Timestamp = DIWALI,
          categories: dict | None = None) -> pd.DataFrame:
    """Add the model columns to a daily demand frame.

    `categories` maps product_id to its shelf. When given, the festival ramp is
    later split by shelf (see `design`); without it there is one shared ramp.
    """
    f = demand.copy()
    if categories is not None:
        f["category"] = f["product_id"].map(categories).fillna("other")
    f["d"] = pd.to_datetime(f["d"])
    f["dow"] = f["d"].dt.dayofweek
    f["month_start"] = (f["d"].dt.day <= 5).astype(float)
    f["ramp"] = festive_ramp(f["d"], festival)
    f["dip"] = festive_dip(f["d"], festival)
    # A day counter, so the model can carry a slow drift forward rather than
    # assuming today's level holds for ever.
    f["t"] = (f["d"] - f["d"].min()).dt.days.astype(float)
    return f


def design(frame: pd.DataFrame, shelves: list | None = None) -> pd.DataFrame:
    """The numeric matrix: six weekday columns (Monday is the baseline) plus the rest.

    With `shelves`, the festival ramp becomes one column per shelf (ramp_Snacks,
    ramp_Dairy & Bakery, ...). Each shelf then learns its own festival lift, so
    sweets are not averaged with salt and detergent. The price is one extra
    parameter per shelf, which is why this is split by shelf and not by product.
    """
    X = pd.DataFrame(index=frame.index)
    for day in range(1, 7):                 # 0 = Monday, held out as the reference
        X[f"dow_{day}"] = (frame["dow"] == day).astype(float)
    X["month_start"] = frame["month_start"]
    if shelves is None:
        X["ramp"] = frame["ramp"]
    else:
        for shelf in shelves:
            X[f"ramp_{shelf}"] = frame["ramp"] * (frame["category"] == shelf)
    X["dip"] = frame["dip"]
    X["t"] = frame["t"]
    X["const"] = 1.0
    return X
