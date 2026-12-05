"""Telling an empty shelf apart from a quiet day.

The cases here are the ones the demo dataset actually contains, so the
expected answers are known rather than invented: Haldirams Bhujia ran out
from 5 to 8 November and sold nothing, and it also sold nothing on 25
October with a full shelf. In sales_order those days are identical.
"""
import pandas as pd
import pytest

from forecast.stock import IN_STOCK, OUT, RAN_OUT, daily_stock, sellable_days


def ledger(rows):
    """rows: (day, type, qty, balance). One product, ids in order."""
    return pd.DataFrame([
        {"ledger_id": i + 1, "product_id": 7, "transaction_type": t,
         "qty": q, "current_stock": bal,
         "transaction_date": f"2026-10-{d:02d} 10:00:00"}
        for i, (d, t, q, bal) in enumerate(rows)
    ])


def states(df):
    return dict(zip(df["d"].dt.day, df["state"]))


def test_a_quiet_day_with_stock_is_not_an_outage():
    # Day 2 has no ledger row at all: nobody bought any, the shelf stayed full.
    s = daily_stock(ledger([(1, "OPENING_STOCK", 10, 10), (3, "SALE", -2, 8)]))
    assert states(s) == {1: IN_STOCK, 2: IN_STOCK, 3: IN_STOCK}


def test_an_empty_shelf_is_an_outage():
    s = daily_stock(ledger([(1, "OPENING_STOCK", 4, 4), (1, "SALE", -4, 0)]),
                    through="2026-10-02")
    assert states(s)[1] == RAN_OUT      # it opened with stock, closed empty
    assert states(s)[2] == OUT          # nothing there at all


def test_a_restock_ends_the_outage_on_the_day_it_arrives():
    s = daily_stock(ledger([
        (1, "OPENING_STOCK", 2, 2), (1, "SALE", -2, 0),
        (3, "RESTOCK", 5, 5),
    ]))
    assert states(s)[2] == OUT          # empty all day
    assert states(s)[3] == IN_STOCK     # goods came in, so it could sell


def test_outages_are_dropped_and_short_days_are_marked():
    s = daily_stock(ledger([
        (1, "OPENING_STOCK", 3, 3), (1, "SALE", -3, 0), (3, "RESTOCK", 5, 5),
    ]))
    keep = sellable_days(s)
    assert OUT not in set(keep["state"])
    assert keep.loc[keep["d"].dt.day == 1, "censored"].item() is True
    assert keep.loc[keep["d"].dt.day == 3, "censored"].item() is False


def test_the_shelf_stays_empty_after_the_ledger_ends():
    """A product that ran out on the last recorded day is still out today."""
    s = daily_stock(ledger([(1, "OPENING_STOCK", 2, 2), (1, "SALE", -2, 0)]),
                    through="2026-10-05")
    assert [states(s)[d] for d in (2, 3, 4, 5)] == [OUT] * 4


def test_through_cannot_cut_the_ledger_short():
    with pytest.raises(ValueError, match="only extend"):
        daily_stock(ledger([(9, "OPENING_STOCK", 2, 2)]), through="2026-10-01")


def test_a_ledger_missing_columns_is_refused():
    with pytest.raises(ValueError, match="missing columns"):
        daily_stock(pd.DataFrame({"product_id": [1]}))


def test_an_empty_ledger_is_refused():
    cols = ["product_id", "transaction_type", "qty", "current_stock",
            "transaction_date", "ledger_id"]
    with pytest.raises(ValueError, match="no stock history"):
        daily_stock(pd.DataFrame(columns=cols))
