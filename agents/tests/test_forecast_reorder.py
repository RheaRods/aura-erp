import numpy as np, pandas as pd
from forecast.model import NegativeBinomialForecaster
from forecast.reorder import suggest, _days_left

def _model(rate=10, days=42):
    rng = np.random.default_rng(1)
    d = pd.date_range("2026-10-01", periods=days)
    h = pd.DataFrame({"product_id": 1, "d": d, "units": rng.poisson(rate, days)})
    return NegativeBinomialForecaster().fit(h), d[-1] + pd.Timedelta(days=1)

def test_level_covers_lead_demand_plus_spare():
    m, start = _model()
    s = suggest(m, 1, stock=100, current_level=None, start=start)
    assert s.action == "set" and 30 < s.suggested_level < 60   # ~3x10 + spare

def test_it_never_overwrites_it_only_proposes():
    m, start = _model()
    s = suggest(m, 1, stock=100, current_level=10, start=start)
    assert s.current_level == 10 and s.action == "raise"

def test_close_to_current_level_is_left_alone():
    m, start = _model()
    lvl = suggest(m, 1, 100, None, start).suggested_level
    assert suggest(m, 1, 100, lvl + 1, start).action == "keep"

def test_orders_only_when_stock_is_at_or_below_level():
    m, start = _model()
    assert suggest(m, 1, stock=500, current_level=20, start=start).order_now == 0
    assert suggest(m, 1, stock=5, current_level=20, start=start).order_now > 0

def test_days_left_walks_the_forecast():
    left, date = _days_left(25, np.array([10., 10., 10.]), list(pd.date_range("2026-12-06", periods=3)))
    assert left == 2.5 and date == "2026-12-08"
    assert _days_left(100, np.array([10., 10.]), list(pd.date_range("2026-12-06", periods=2))) == (None, None)

def test_reason_mentions_running_short():
    m, start = _model()
    assert "lasts about" in suggest(m, 1, stock=12, current_level=20, start=start).reason
