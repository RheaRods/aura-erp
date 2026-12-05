"""Per-shelf festival ramp: columns, lifts, and that the default is unchanged."""
import numpy as np
import pandas as pd

from forecast.features import build, design
from forecast.model import NegativeBinomialForecaster, festival_lifts


def _history(days=40, seed=0):
    rng = np.random.default_rng(seed)
    d = pd.date_range("2026-10-01", periods=days)
    rows = []
    for pid, shelf, lift in [(1, "Sweets", 2.0), (2, "Salt", 1.0)]:
        for day in d:
            delta = (day - pd.Timestamp("2026-11-08")).days
            ramp = min(max((delta + 14) / 14, 0), 1) if delta <= 0 else 0
            rows.append({"product_id": pid, "d": day,
                         "units": rng.poisson(10 * (1 + (lift - 1) * ramp))})
    return pd.DataFrame(rows), {1: "Sweets", 2: "Salt"}


def test_one_ramp_column_per_shelf():
    h, cats = _history()
    X = design(build(h, categories=cats), ["Salt", "Sweets"])
    assert "ramp" not in X and {"ramp_Salt", "ramp_Sweets"} <= set(X)
    # a product only ever feeds its own shelf's column
    assert (X.loc[h.product_id == 2, "ramp_Sweets"] == 0).all()


def test_default_keeps_a_single_ramp():
    h, _ = _history()
    X = design(build(h))
    assert "ramp" in X and not any(c.startswith("ramp_") for c in X)


def test_shelf_lifts_separate_festive_from_flat():
    h, cats = _history(days=40)
    m = NegativeBinomialForecaster(categories=cats).fit(h)
    lifts = festival_lifts(m)
    # One festival and forty days are thin: the festival term is partly
    # confounded with the drift term, so the flat shelf wobbles. What must
    # hold is the ordering and that the festive shelf's lift is clearly seen.
    assert lifts["Sweets"] > 1.5
    assert lifts["Sweets"] > lifts["Salt"] + 0.5
