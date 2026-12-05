import pandas as pd, numpy as np
from forecast.movement import select, smooth, verdict, movers

def _items():
    return pd.DataFrame({"product_id": [1, 2], "category": ["A", "B"],
                         "selling_price": [10.0, 100.0]})

def _dem(u1, u2=None, start="2026-10-01"):
    n = len(u1); d = pd.date_range(start, periods=n)
    rows = [pd.DataFrame({"product_id": 1, "d": d, "units": u1, "usable": True})]
    if u2 is not None:
        rows.append(pd.DataFrame({"product_id": 2, "d": d, "units": u2, "usable": True}))
    return pd.concat(rows)

def test_money_weights_by_price_not_units():
    s = select(_dem([10] * 3, [1] * 3), _items(), "overall")
    assert (s.units == 11).all() and (s.money == 200).all()   # 10*10 + 1*100

def test_empty_shelf_days_are_left_out():
    d = _dem([5, 5, 5]); d.loc[d.index[1], "usable"] = False
    assert len(select(d, _items(), "product", 1)) == 2

def test_weekly_pattern_does_not_look_like_a_trend():
    wk = [10, 11, 10, 10, 12, 13, 13] * 8                   # a flat shop with a weekend lift
    assert verdict(select(_dem(wk), _items(), "product", 1))["direction"] == "steady"

def test_clear_rise_and_fall():
    up = verdict(select(_dem([10] * 14 + [20] * 14, start="2026-12-01"), _items(), "product", 1))
    dn = verdict(select(_dem([20] * 14 + [10] * 14, start="2026-12-01"), _items(), "product", 1))
    assert up["direction"] == "rising" and dn["direction"] == "falling"

def test_small_wobble_is_steady_even_if_not_exactly_equal():
    r = verdict(select(_dem([10] * 14 + [10.5] * 14, start="2026-12-01"), _items(), "product", 1))
    assert r["direction"] == "steady"

def test_too_little_history_says_so():
    assert verdict(select(_dem([5] * 10), _items(), "product", 1))["direction"] == "unknown"

def test_festival_window_is_flagged():
    r = verdict(select(_dem([10] * 14 + [20] * 14, start="2026-10-25"), _items(), "product", 1))
    assert r["festival_in_window"] and "Diwali" in r["reason"]

def test_movers_ranks_riser_above_faller_and_skips_unsold():
    items = pd.DataFrame({"product_id": [1, 2, 3], "category": "A", "selling_price": 10.0})
    a = _dem([10] * 14 + [20] * 14, [20] * 14 + [10] * 14, start="2026-12-01")
    m = movers(a, items)
    assert list(m.product_id) == [1, 2]

def test_big_swing_on_few_sales_is_unclear_not_steady():
    r = verdict(select(_dem([0] * 11 + [1] * 3 + [0] * 8 + [1] * 6, start="2026-12-20"), _items(), "product", 1))
    assert r["direction"] == "unclear" and "too few" in r["reason"]
