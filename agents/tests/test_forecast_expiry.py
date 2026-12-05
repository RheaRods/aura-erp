import numpy as np, pandas as pd
from forecast.expiry import assess, _fefo

class Flat:
    def __init__(self, rate): self.rate = rate
    def predict(self, pid, days): return pd.Series([self.rate] * len(days), index=days)

def _b(rows):
    return pd.DataFrame(rows, columns=["batch_id", "product_id", "expiry_date",
                                       "quantity_available", "unit_cost"])

TODAY = "2026-12-01"

def test_sells_through_is_fine():
    r = assess(Flat(10), _b([(1, 1, "2026-12-11", 50, 2.0)]), TODAY)[0]
    assert r.level == "fine" and r.left_likely == 0

def test_overstock_is_flagged_with_value():
    r = assess(Flat(5), _b([(1, 1, "2026-12-11", 100, 2.0)]), TODAY)[0]
    assert r.level == "act" and r.left_likely == 50 and r.value_at_risk == 100.0

def test_a_close_call_is_watch_not_act():
    r = assess(Flat(10), _b([(1, 1, "2026-12-11", 95, 2.0)]), TODAY)[0]
    assert r.level == "watch" and r.left_likely == 0 and r.left_possible > 0

def test_oldest_batch_is_sold_first():
    rows = _b([(1, 1, "2026-12-06", 30, 1.0), (2, 1, "2026-12-30", 30, 1.0)])
    by = {x.batch_id: x for x in assess(Flat(5), rows, TODAY)}
    assert by[1].left_likely == 5 and by[2].left_likely == 0   # 5/day x 5 days = 25 of 30

def test_no_expiry_date_is_never_at_risk():
    rows = _b([(1, 1, None, 500, 1.0)])
    assert assess(Flat(1), rows, TODAY) == []

def test_already_expired_stock_is_called_out():
    r = assess(Flat(5), _b([(1, 1, "2026-11-28", 20, 1.0)]), TODAY)[0]
    assert r.level == "expired" and r.days_to_expiry == -3

def test_empty_batches_are_ignored():
    assert assess(Flat(5), _b([(1, 1, "2026-12-10", 0, 1.0)]), TODAY) == []

def test_missing_unit_cost_gives_no_value_not_zero():
    r = assess(Flat(5), _b([(1, 1, "2026-12-11", 100, None)]), TODAY)[0]
    assert r.value_at_risk is None
