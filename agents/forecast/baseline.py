"""The bar every model has to clear.

A forecast is only as good as the cheapest thing it beats. Seasonal naive --
"the same weekday last week" -- costs nothing, needs no fitting, and on
weekly-shaped retail data it is genuinely hard to beat. Any model that cannot
beat it is not earning its complexity, and should not ship.
"""
from __future__ import annotations

import pandas as pd

SEASON = 7          # a shop's rhythm is weekly


def seasonal_naive(history: pd.DataFrame, days: list) -> pd.Series:
    """Predict each day in `days` as the same weekday, most recently seen.

    `history` is one product's usable days (product_id, d, units), already
    filtered to the days a model may learn from. `days` are the days to
    predict, which must come after the history.

    Normally that is simply the value 7 days earlier. When that day was an
    outage it is not in the history at all, so the most recent earlier day
    with the same weekday is used instead; failing that, the product's mean.
    A stockout should not get to decide a forecast by proxy.
    """
    if history.empty:
        raise ValueError("no history to forecast from.")

    h = history.sort_values("d")
    by_day = dict(zip(h["d"], h["units"]))
    fallback = float(h["units"].mean())

    out = {}
    for day in days:
        day = pd.Timestamp(day).normalize()
        value = None
        back = SEASON
        # step back a week at a time until a day we actually have
        while back <= SEASON * 8:
            seen = by_day.get(day - pd.Timedelta(days=back))
            if seen is not None:
                value = float(seen)
                break
            back += SEASON
        out[day] = fallback if value is None else value
    return pd.Series(out, name="forecast")
