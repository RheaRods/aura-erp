"""What was actually on the shelf, day by day.

This exists because of one problem that would otherwise poison every forecast
built on top of it.

In sales_order, a day when a product was out of stock and a day when nobody
wanted it look exactly the same: zero. They mean opposite things. If the
engine treats an out-of-stock day as real demand of zero, it learns to
under-forecast precisely the products that keep selling out -- the ones it
most needs to get right. If it treats every quiet day as an outage, it throws
away real information and over-forecasts instead.

Only the stock ledger can tell them apart, so the ledger is read first and
every product-day is labelled before any model sees it.

Three labels:
  out       the shelf was empty all day. Nothing could be sold, so whatever
            sales_order says about that day is not demand and must be left
            out of training.
  ran_out   it opened with stock and closed empty. The demand that day was
            real but probably cut short, so the figure is a floor, not a
            measurement.
  in_stock  an ordinary day. The sales are the demand.
"""
from __future__ import annotations

import pandas as pd

OUT = "out"
RAN_OUT = "ran_out"
IN_STOCK = "in_stock"


def daily_stock(ledger: pd.DataFrame, through=None) -> pd.DataFrame:
    """One row per product per day, from the stock ledger.

    Expects the ledger's own columns: product_id, transaction_type, qty,
    current_stock (the running balance the ledger itself keeps),
    transaction_date and ledger_id.

    Returns product_id, d (the day), open, close, added, available and state.

    Days with no ledger row at all carry the previous balance forward, because
    a product that neither sold nor was restocked still has whatever it had.

    `through` extends the range past the ledger's last row, up to and
    including that day. It matters: a product that ran out on the last day the
    ledger recorded is still out today, and nothing will be written about it
    until stock arrives. Without this, those days would simply be missing and
    a caller would read the gap as ordinary trading.
    """
    required = {"product_id", "transaction_type", "qty", "current_stock",
                "transaction_date", "ledger_id"}
    missing = required - set(ledger.columns)
    if missing:
        raise ValueError(f"ledger is missing columns: {sorted(missing)}")
    if ledger.empty:
        raise ValueError("ledger is empty: there is no stock history to read.")

    L = ledger.copy()
    L["transaction_date"] = pd.to_datetime(L["transaction_date"], format="mixed")
    L["d"] = L["transaction_date"].dt.normalize()
    L = L.sort_values(["product_id", "transaction_date", "ledger_id"])

    # The ledger keeps its own running balance, so the closing stock for a day
    # is simply the last one it wrote. Re-deriving it by summing qty would
    # disagree with the ledger wherever the two have ever drifted.
    close = L.groupby(["product_id", "d"])["current_stock"].last().rename("close")

    # Anything that is not a sale puts stock in: an opening balance, a restock.
    # A day that starts empty but receives goods is not an outage.
    added = (L[L["transaction_type"] != "SALE"]
             .groupby(["product_id", "d"])["qty"].sum().rename("added"))

    last = L["d"].max()
    if through is not None:
        asked = pd.Timestamp(through).normalize()
        if asked < last:
            raise ValueError(
                f"through ({asked.date()}) is before the ledger's last entry "
                f"({last.date()}); it can only extend the range, not cut it.")
        last = asked
    days = pd.date_range(L["d"].min(), last, freq="D")
    idx = pd.MultiIndex.from_product(
        [sorted(L["product_id"].unique()), days], names=["product_id", "d"])

    s = pd.DataFrame(index=idx).join(close).join(added)
    s["added"] = s["added"].fillna(0)
    s["close"] = s.groupby(level="product_id")["close"].ffill()
    s["open"] = s.groupby(level="product_id")["close"].shift(1).fillna(0)

    # What could be sold that day is what was there at the start plus whatever
    # arrived during it. Judging on the opening balance alone would call the
    # very first day an outage, since nothing is carried in from the day
    # before -- and would also mis-read any day whose stock arrived that
    # morning.
    s["available"] = s["open"] + s["added"]

    s["state"] = IN_STOCK
    s.loc[s["available"] <= 0, "state"] = OUT
    s.loc[(s["available"] > 0) & (s["close"] <= 0), "state"] = RAN_OUT

    return s.reset_index()


def sellable_days(stock: pd.DataFrame) -> pd.DataFrame:
    """Only the product-days a model may learn from.

    Outages are dropped outright. Days that ran out are kept, because the
    sales on them did happen -- but they are marked so a caller can weight or
    exclude them if it would rather not treat a floor as a measurement.
    """
    keep = stock[stock["state"] != OUT].copy()
    keep["censored"] = keep["state"] == RAN_OUT
    return keep
