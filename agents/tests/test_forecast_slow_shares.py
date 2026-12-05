import pandas as pd

from forecast import slow


def test_shares_split_a_shelf_into_fast_steady_slow():
    rows = [{"product_id": i, "category": "A", "velocity": float(i), "shelf_rank": float(i - 1),
             "slow": i <= 2, "stock": 10.0} for i in range(1, 9)]
    sh = slow.shares(pd.DataFrame(rows))
    assert sh["total"] == 8 and sh["slow"] == 2 and sh["fast"] == 2 and sh["steady"] == 4
    assert sh["slow_units_pct"] == 0.25


def test_small_shelves_have_no_fast_or_slow():
    rows = [{"product_id": i, "category": "A", "velocity": 1.0, "shelf_rank": float(i), "slow": False, "stock": 5.0}
            for i in range(3)]
    sh = slow.shares(pd.DataFrame(rows))
    assert sh["fast"] == 0 and sh["slow"] == 0 and sh["steady"] == 3


def test_empty_is_safe():
    assert slow.shares(pd.DataFrame())["total"] == 0
