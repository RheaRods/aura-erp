"""The forecast itself: negative binomial regression with a log link.

Why this and not a gradient-boosted tree, on this data:

  Sales are counts. They are whole, never negative, and more variable than a
  Poisson allows. A negative binomial is built for exactly that, and it cannot
  predict minus four units.

  It estimates very little. A weekday profile, a drift, a festival term, and
  one level per product carried in as an offset. That is what sixty days can
  support. A tree with dozens of splits would fit this November's noise.

  Its coefficients are readable. A log link makes each weekday a multiplier,
  so the model's estimate of Sunday can be put beside the 1.30 the data was
  generated with and checked. No tree offers that.

The level is carried as an offset rather than a fitted term: each product's
own recent average sets its scale, and the regression only has to learn the
shape that every product shares. That keeps the parameter count at nine
however many products the shop carries.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
import statsmodels.api as sm

from .features import build, design

LEVEL_DAYS = 14         # how far back the per-product level is averaged
MIN_LEVEL = 0.05        # keeps log() finite for a product that sold nothing
ALPHA = 0.1             # negative binomial dispersion


def _levels(history: pd.DataFrame) -> pd.Series:
    """Each product's recent average daily units, used as its scale.

    Festival days (the ramp and the dip) are left out when there are ordinary
    days to use. Otherwise a level taken from inside the festival already
    contains the lift, and the festival term would be fitted on top of it and
    come out too small.
    """
    ordinary = history[(history["ramp"] == 0) & (history["dip"] == 0)]
    if ordinary["product_id"].nunique() == history["product_id"].nunique():
        history = ordinary
    last_day = history["d"].max()
    recent = history[history["d"] > last_day - pd.Timedelta(days=LEVEL_DAYS)]
    level = recent.groupby("product_id")["units"].mean()
    # A product with nothing recent falls back to its whole history.
    whole = history.groupby("product_id")["units"].mean()
    return level.reindex(whole.index).fillna(whole).clip(lower=MIN_LEVEL)


class NegativeBinomialForecaster:
    """Fit on a shop's usable history; predict a product's coming days."""

    def __init__(self, alpha: float = ALPHA, categories: dict | None = None):
        """categories: product_id -> shelf. Given, the festival effect is
        estimated per shelf; omitted, one effect is shared by every product."""
        self.alpha = alpha
        self.categories = categories
        self.shelves = (sorted(set(categories.values()))
                        if categories else None)
        self.result = None
        self.levels = None
        self.columns = None
        self.dropped = []
        self.origin = None

    def fit(self, history: pd.DataFrame) -> "NegativeBinomialForecaster":
        """history: product_id, d, units -- already filtered to usable days."""
        if history.empty:
            raise ValueError("no history to fit on.")
        h = build(history, categories=self.categories)
        self.origin = h["d"].min()
        self.levels = _levels(h)

        X = design(h, self.shelves)

        # A column that never varies inside this training window carries no
        # information and makes the fit rank-deficient, which silently
        # scrambles every coefficient -- including the weekday multipliers the
        # whole method is checked by. The festival dip is the usual culprit:
        # train on days before a festival and that column is all zeros.
        varying = [c for c in X.columns
                   if c == "const" or X[c].nunique(dropna=False) > 1]
        self.dropped = [c for c in X.columns if c not in varying]
        X = X[varying]
        self.columns = list(X.columns)
        offset = np.log(h["product_id"].map(self.levels).astype(float))

        self.result = sm.GLM(
            h["units"].astype(float), X,
            family=sm.families.NegativeBinomial(alpha=self.alpha),
            offset=offset,
        ).fit()
        return self

    def predict(self, product_id: int, days: list) -> pd.Series:
        """Expected units for one product on each of `days`."""
        if self.result is None:
            raise ValueError("fit the model before predicting.")
        days = [pd.Timestamp(d).normalize() for d in days]
        frame = build(pd.DataFrame({"product_id": product_id, "d": days,
                                    "units": np.nan}),
                      categories=self.categories)
        # Keep the day counter on the scale the model was fitted with, so a
        # day after the training window continues the drift instead of
        # restarting it.
        frame["t"] = [(d - self.origin).days for d in days]

        X = design(frame, self.shelves).reindex(columns=self.columns, fill_value=0.0)
        level = float(self.levels.get(product_id, MIN_LEVEL))
        mu = self.result.predict(X, offset=np.log(np.full(len(days), level)))
        return pd.Series(np.asarray(mu, float), index=days, name="forecast")

    def weekday_multipliers(self) -> pd.Series:
        """What the model thinks each weekday is worth, Monday = 1.00.

        This is the check the whole method rests on: these can be compared
        directly with the factors the data was built from.
        """
        if self.result is None:
            raise ValueError("fit the model before reading its coefficients.")
        names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        out = [1.0]
        for i in range(1, 7):
            key = f"dow_{i}"
            # A weekday the training window never saw cannot be estimated, and
            # is reported as such rather than quietly as 1.00.
            out.append(float(np.exp(self.result.params[key]))
                       if key in self.columns else float("nan"))
        return pd.Series(out, index=names, name="multiplier")


def festival_lifts(model: "NegativeBinomialForecaster") -> pd.Series:
    """Peak festival multiplier per shelf (ramp = 1), 1.00 = no lift."""
    if model.result is None:
        raise ValueError("fit the model before reading its coefficients.")
    out = {}
    for c in model.columns:
        if c.startswith("ramp_"):
            out[c[5:]] = float(np.exp(model.result.params[c]))
    if "ramp" in model.columns:
        out["all products"] = float(np.exp(model.result.params["ramp"]))
    return pd.Series(out, name="festival multiplier")


def forecaster(history: pd.DataFrame):
    """A predict(history, days) callable for backtest.score, fitted per fold.

    The backtest hands one product's history at a time, so the model is fitted
    on that product alone here. Fitting once across the whole shop is done by
    the caller when the shared seasonality is wanted.
    """
    model = NegativeBinomialForecaster().fit(history)
    pid = history["product_id"].iloc[0]
    return lambda days: model.predict(pid, days)
