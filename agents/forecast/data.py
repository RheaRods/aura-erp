"""Sale lines into a daily demand series, with the unsellable days marked.

sales_order records a line per basket item, so several lines a day for the
same product are normal. A forecast works on one number per product per day,
and on days where that number means something: a day the shelf was empty is
dropped here rather than being carried through as demand of zero.
"""
from __future__ import annotations

import pandas as pd

from .stock import OUT, daily_stock


def daily_demand(sales: pd.DataFrame, ledger: pd.DataFrame, through=None) -> pd.DataFrame:
    """One row per product per day: units, stock state, and whether to learn from it.

    sales needs product_id, qty_sold and sale_date; ledger is the stock ledger
    as `daily_stock` wants it.

    Columns out: product_id, d, units, state, censored, usable.

    A day with no sale line is a real zero, not a gap -- the customer came and
    bought nothing -- so missing days are filled with 0 rather than dropped.
    The exception is a day the shelf was empty: `usable` is False there, and
    any model should leave it out.
    """
    required = {"product_id", "qty_sold", "sale_date"}
    missing = required - set(sales.columns)
    if missing:
        raise ValueError(f"sales is missing columns: {sorted(missing)}")

    s = sales.copy()
    s["d"] = pd.to_datetime(s["sale_date"], format="mixed").dt.normalize()
    units = s.groupby(["product_id", "d"])["qty_sold"].sum().rename("units")

    stock = daily_stock(ledger, through=through)
    out = stock.set_index(["product_id", "d"]).join(units)
    out["units"] = out["units"].fillna(0).astype(int)

    out["censored"] = out["state"] != "in_stock"
    out["usable"] = out["state"] != OUT
    return out.reset_index()[
        ["product_id", "d", "units", "state", "censored", "usable"]]
