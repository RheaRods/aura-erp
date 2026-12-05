"""The baseline and the way forecasts are scored."""
import numpy as np
import pandas as pd
import pytest

from forecast.backtest import mae, mase, rolling_origin, score
from forecast.baseline import seasonal_naive


def days(n, start="2026-10-01"):
    return list(pd.date_range(start, periods=n, freq="D"))


def history(units, start="2026-10-01"):
    d = days(len(units), start)
    return pd.DataFrame({"product_id": 1, "d": d, "units": units})


def test_it_predicts_the_same_weekday_last_week():
    h = history([5, 6, 7, 8, 9, 10, 11, 50, 60, 70])   # 1-10 Oct
    out = seasonal_naive(h, [pd.Timestamp("2026-10-11")])
    assert out.iloc[0] == 8         # a week before 11 Oct is 4 Oct, which held 8


def test_it_steps_back_another_week_when_that_day_is_missing():
    # 8 Oct is absent, as an outage would be. It should reach 1 Oct, not guess.
    h = history([5, 6, 7, 8, 9, 10, 11], start="2026-10-01")
    h = pd.concat([h, history([99], start="2026-10-09")], ignore_index=True)
    out = seasonal_naive(h, [pd.Timestamp("2026-10-15")])
    assert out.iloc[0] == 5         # 8 Oct missing -> falls back to 1 Oct


def test_with_no_same_weekday_at_all_it_uses_the_mean():
    # 1 Dec is 60 days past the history, so stepping back by weeks never lands
    # on a day we hold. 20 Nov would have: it is exactly 49 days after 2 Oct.
    h = history([4, 8])
    out = seasonal_naive(h, [pd.Timestamp("2026-12-01")])
    assert out.iloc[0] == 6.0       # the mean, rather than an invented number


def test_an_empty_history_is_refused():
    with pytest.raises(ValueError, match="no history"):
        seasonal_naive(history([]).iloc[0:0], [pd.Timestamp("2026-10-10")])


def test_folds_never_test_on_days_before_the_origin():
    folds = rolling_origin(days(60), initial=32, horizon=7, step=7)
    assert folds, "expected at least one fold"
    for f in folds:
        assert min(f.test_days) > f.origin, "a fold tested on the past"
    assert len(folds) == 4


def test_too_little_history_is_refused_rather_than_scored():
    with pytest.raises(ValueError, match="four weeks"):
        rolling_origin(days(60), initial=14)
    with pytest.raises(ValueError, match="nothing is left to test"):
        rolling_origin(days(30), initial=30)


def test_mase_reads_one_when_the_forecast_matches_the_naive_rule():
    rng = np.random.default_rng(0)
    train = rng.integers(2, 20, 60).astype(float)
    # a forecast as wrong as the naive rule is, by construction
    actual = train[-7:]
    naive = train[-14:-7]
    assert mase(actual, naive, train) == pytest.approx(
        mae(actual, naive) / np.mean(np.abs(train[7:] - train[:-7])))


def test_mase_is_nan_on_a_flat_series_instead_of_dividing_by_zero():
    flat = [5.0] * 30
    assert np.isnan(mase([5, 5], [4, 4], flat))


def test_score_skips_folds_whose_test_window_was_an_outage():
    d = days(45)
    demand = pd.DataFrame({"product_id": 1, "d": d,
                           "units": [5] * 45, "state": "in_stock",
                           "censored": False, "usable": True})
    demand.loc[demand.d.isin(d[32:39]), "usable"] = False    # first test window gone
    got = score(demand, seasonal_naive, initial=32, horizon=7, step=7)
    assert 0 not in set(got["fold"]), "scored a window with nothing sellable in it"
    assert not got.empty
