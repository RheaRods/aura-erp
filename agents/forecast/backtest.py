"""Scoring a forecast the only way that means anything: forward in time.

A random train/test split leaks the future into training and produces a
number that looks excellent and predicts nothing. So the test days always come
after the training days, and the window rolls forward so the score is an
average over several origins rather than one lucky week.

Days the shelf was empty are dropped from the test set as well as from
training. Scoring a forecast against a day when nothing could be sold measures
the stockroom, not the model.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

SEASON = 7


@dataclass(frozen=True)
class Fold:
    """One train/test split: everything up to `origin`, then the next `horizon` days."""
    origin: pd.Timestamp
    test_days: list


def rolling_origin(days, initial: int = 32, horizon: int = SEASON,
                   step: int = SEASON) -> list:
    """Split a run of days into folds that always predict forward.

    `initial` is how many days the first fold trains on. It has to be enough
    for the baseline to have seen each weekday a few times: below about four
    weeks the comparison says more about the gaps than about the models.
    """
    days = sorted(pd.Timestamp(d).normalize() for d in days)
    if initial < SEASON * 4:
        raise ValueError(
            f"initial={initial} is under four weeks; the weekly pattern is not "
            "established yet and the scores would be noise.")
    if len(days) <= initial:
        raise ValueError(
            f"only {len(days)} days of history: nothing is left to test on "
            f"after training on {initial}.")

    folds = []
    start = initial
    while start < len(days):
        test = days[start:start + horizon]
        if not test:
            break
        folds.append(Fold(origin=days[start - 1], test_days=test))
        start += step
    return folds


def mae(actual, predicted) -> float:
    a, p = np.asarray(actual, float), np.asarray(predicted, float)
    return float(np.mean(np.abs(a - p)))


def mase(actual, predicted, train_units) -> float:
    """Mean absolute error, scaled by the seasonal naive error in training.

    Plain MAE cannot be averaged across products: being 3 units out on a
    product selling 200 a day is excellent, and on one selling 4 a day it is
    hopeless. MASE divides by how badly "same weekday last week" does on the
    training data, so 1.0 means "no better than the naive rule" and below 1.0
    means a real gain, whatever the product's volume.

    Returns NaN when training has no weekly variation at all to scale by --
    a flat series, where the scale would be zero and the ratio meaningless.
    """
    train = np.asarray(train_units, float)
    if len(train) <= SEASON:
        return float("nan")
    scale = np.mean(np.abs(train[SEASON:] - train[:-SEASON]))
    if not np.isfinite(scale) or scale == 0:
        return float("nan")
    return mae(actual, predicted) / scale


def score(demand: pd.DataFrame, predict, initial: int = 32,
          horizon: int = SEASON, step: int = SEASON) -> pd.DataFrame:
    """Run `predict` over every fold and product, and report how it did.

    `demand` is the output of data.daily_demand. `predict(history, days)`
    takes one product's usable past and the days to forecast, and returns a
    value per day.

    One row per product per fold: mae, mase, and how many days were scored.
    """
    usable = demand[demand["usable"]]
    if usable.empty:
        raise ValueError("every day is marked unusable; there is nothing to score.")

    all_days = sorted(demand["d"].unique())
    folds = rolling_origin(all_days, initial=initial, horizon=horizon, step=step)

    rows = []
    for pid, g in usable.groupby("product_id"):
        g = g.sort_values("d")
        for i, fold in enumerate(folds):
            history = g[g["d"] <= fold.origin]
            truth = g[g["d"].isin(fold.test_days)]
            if history.empty or truth.empty:
                continue        # the whole test window was an outage
            predicted = predict(history, list(truth["d"]))
            rows.append({
                "product_id": pid,
                "fold": i,
                "origin": fold.origin,
                "days_scored": len(truth),
                "mae": mae(truth["units"], predicted.reindex(truth["d"]).values),
                "mase": mase(truth["units"], predicted.reindex(truth["d"]).values,
                             history["units"].values),
            })
    return pd.DataFrame(rows)
