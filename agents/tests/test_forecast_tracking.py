import pandas as pd
from forecast import tracking
from forecast.tracking import score, confidence_from_backtest

def _demand(units, usable=None, pid=1):
    d = pd.date_range("2026-12-01", periods=len(units))
    return pd.DataFrame({"product_id": pid, "d": d, "units": units,
                         "usable": usable or [True] * len(units)})

def _fc(pred, pid=1):
    d = pd.date_range("2026-12-01", periods=len(pred))
    return pd.DataFrame({"product_id": pid, "forecast_date": d.strftime("%Y-%m-%d"),
                         "predicted_demand": pred, "created_at": "2026-11-30"})

def test_perfect_forecast_reads_well():
    r = score(_fc([5, 5, 5]), _demand([5, 5, 5])).iloc[0]
    assert r.error == 0 and r.verdict == "reads well" and r.bias == 0

def test_over_forecast_has_positive_bias():
    r = score(_fc([10, 10, 10]), _demand([5, 5, 5])).iloc[0]
    assert r.bias == 1.0 and r.verdict == "off"

def test_empty_shelf_days_are_not_scored():
    r = score(_fc([5, 5, 5, 99]), _demand([5, 5, 5, 0], usable=[True] * 3 + [False])).iloc[0]
    assert r.days == 3 and r.error == 0

def test_no_overlap_gives_empty():
    f = _fc([5]); f["forecast_date"] = "2027-01-01"
    assert score(f, _demand([5])).empty

def test_confidence_orders_by_error():
    s = pd.DataFrame({"product_id": [1, 1, 2, 2], "mae": [1, 1, 5, 5], "level": [10] * 4})
    c = confidence_from_backtest(s)
    assert c[1] > c[2] and 0.05 <= c[2] <= 0.95

def test_daily_noise_does_not_count_when_the_week_adds_up():
    r = score(_fc([5, 5, 5, 5]), _demand([2, 8, 3, 7])).iloc[0]
    assert r.error == 0 and r.verdict == "reads well"

def test_a_batch_of_two_days_is_too_short_to_judge():
    assert score(_fc([5, 5]), _demand([5, 5])).empty


def test_weekly_totals_the_whole_shop_in_rupees():
    days = pd.date_range("2026-10-01", periods=4)
    fc = pd.DataFrame([{"product_id": p, "forecast_date": d, "predicted_demand": 3.0, "created_at": "o1"}
                       for p in (1, 2) for d in days])
    dem = pd.DataFrame([{"product_id": p, "d": d, "units": 2, "usable": True} for p in (1, 2) for d in days])
    items = pd.DataFrame({"product_id": [1, 2], "selling_price": [10.0, 20.0]})
    [w] = tracking.weekly(fc, dem, items)
    assert w["forecast"] == 3 * 4 * 30 and w["actual"] == 2 * 4 * 30 and w["miss"] == 0.5
    assert tracking.weekly(fc.iloc[0:0], dem, items) == []


def test_a_product_selling_a_handful_a_week_is_not_judged():
    # 1 a day = 7 a week: a miss of one or two units is luck, not a verdict
    r = score(_fc([1, 1, 1, 1]), _demand([0, 1, 1, 1])).iloc[0]
    assert r.verdict == "too few sales" and r.per_week < 10


def test_a_busy_product_is_still_judged():
    r = score(_fc([5, 5, 5, 5]), _demand([5, 5, 5, 5])).iloc[0]
    assert r.verdict == "reads well" and r.per_week == 35
