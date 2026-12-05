"""Forecast versus what actually happened.

A forecast nobody checks is a guess with a confident look. Every row written
to demand_forecast is later joined to what really sold, so the page can say
which products the engine reads well and which it does not.

No new table is needed. demand_forecast already holds the product, the day
predicted and when it was made (created_at). Actuals come from sales_order,
through the same stock-aware daily demand the model trains on.

Two rules keep the scoring honest:

  * Days the shelf was empty are skipped. Nothing could sell, so a "miss" on
    that day says nothing about the forecast.
  * The forecast is scored as stored. demand_forecast keeps two decimals, so a
    product forecast at 0.4 a day is stored, and scored, as 0.4.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .reorder import suggest

GOOD = 0.20         # weekly total within 20% of what sold: reads well
WATCH = 0.40        # within 40%: keep an eye on it; beyond that: off
MIN_WEEK = 10       # under 10 units a week, luck swamps any forecast: too few to judge


def to_rows(model, product_ids, stock: pd.Series, levels: dict, start, days: int,
            made_on, confidence: pd.Series | None = None) -> pd.DataFrame:
    """Forecasts in the shape of demand_forecast: one row per product per day."""
    rows = []
    span = list(pd.date_range(start, periods=days))
    for pid in product_ids:
        mu = model.predict(pid, span)
        s = suggest(model, pid, float(stock.get(pid, 0)), levels.get(pid), start)
        for d, m in mu.items():
            rows.append({
                "product_id": int(pid),
                "forecast_date": d.date().isoformat(),
                "predicted_demand": round(float(m), 2),
                "predicted_stockout_days": None if s.days_left is None else int(s.days_left),
                "recommend_reorder_qty": s.order_now,
                "confidence_score": None if confidence is None
                else float(confidence.get(pid, np.nan)),
                "created_at": pd.Timestamp(made_on).isoformat(),
            })
    return pd.DataFrame(rows)


def confidence_from_backtest(scores: pd.DataFrame) -> pd.Series:
    """0-1 per product from its backtest error: the lower the error relative to
    typical sales, the higher the score. A heuristic, not a probability; it is
    only meant to order products from 'reads well' to 'reads badly'.

    scores needs product_id, mae and level (mean daily units in the test days).
    """
    g = scores.groupby("product_id").agg(mae=("mae", "mean"), level=("level", "mean"))
    rel = g["mae"] / g["level"].clip(lower=0.5)
    return (1 - rel).clip(0.05, 0.95).round(2)


def score(forecasts: pd.DataFrame, demand: pd.DataFrame) -> pd.DataFrame:
    """One row per product: how its stored forecasts did on days that have happened.

    Scored per batch (one forecast run, i.e. one created_at) on the batch's
    total, not day by day. A product selling four a day will sell two one day
    and six the next whatever the model does; that noise is not the model's
    fault and drowns the signal. What a shopkeeper orders against is the week,
    so the week is what is scored.

    demand: product_id, d, units, usable (from forecast.data.daily_demand).
    """
    f = forecasts.copy()
    f["d"] = pd.to_datetime(f["forecast_date"])
    a = demand.copy()
    a["d"] = pd.to_datetime(a["d"])
    j = f.merge(a[["product_id", "d", "units", "usable"]], on=["product_id", "d"])
    j = j[j["usable"]]
    cols = ["product_id", "days", "forecast", "actual", "per_week", "error", "bias", "verdict"]
    if j.empty:
        return pd.DataFrame(columns=cols)

    batch = j.groupby(["product_id", "created_at"]).agg(
        days=("d", "count"), forecast=("predicted_demand", "sum"),
        actual=("units", "sum")).reset_index()
    batch = batch[batch["days"] >= 3]           # a batch of one or two days says little
    if batch.empty:
        return pd.DataFrame(columns=cols)
    batch["miss"] = (batch["forecast"] - batch["actual"]).abs()
    out = batch.groupby("product_id").agg(
        days=("days", "sum"), forecast=("forecast", "sum"),
        actual=("actual", "sum"), miss=("miss", "sum")).reset_index()
    denom = out["actual"].clip(lower=1)
    out["error"] = (out["miss"] / denom).round(3)               # weekly miss / sold
    out["bias"] = ((out["forecast"] - out["actual"]) / denom).round(3)   # + = over
    out["per_week"] = (out["actual"] / out["days"].clip(lower=1) * 7).round(1)
    out["verdict"] = np.where(out["per_week"] < MIN_WEEK, "too few sales",
                       np.where(out["error"] <= GOOD, "reads well",
                         np.where(out["error"] <= WATCH, "watch", "off")))
    return out.drop(columns="miss").sort_values("error").reset_index(drop=True)


def weekly(forecasts: pd.DataFrame, demand: pd.DataFrame, items: pd.DataFrame) -> list[dict]:
    """The whole shop, one row per forecast week: rupees forecast against rupees sold.

    Same pairing as `score` (days the shelf was empty are left out of both sides),
    but summed over every product so a shopkeeper can see how the week as a
    whole came out. items needs product_id and selling_price.
    """
    f = forecasts.copy()
    f["d"] = pd.to_datetime(f["forecast_date"])
    a = demand.copy()
    a["d"] = pd.to_datetime(a["d"])
    j = f.merge(a[["product_id", "d", "units", "usable"]], on=["product_id", "d"])
    j = j[j["usable"]].merge(items[["product_id", "selling_price"]], on="product_id")
    if j.empty:
        return []
    j["fm"] = j["predicted_demand"] * j["selling_price"]
    j["am"] = j["units"] * j["selling_price"]
    g = j.groupby("created_at").agg(start=("d", "min"), end=("d", "max"), days=("d", "nunique"),
                                    forecast=("fm", "sum"), actual=("am", "sum")).reset_index()
    g = g[g["days"] >= 3].sort_values("start")
    out = []
    for r in g.itertuples():
        miss = (r.forecast - r.actual) / r.actual if r.actual > 0 else None
        out.append({"start": r.start.date().isoformat(), "end": r.end.date().isoformat(),
                    "forecast": round(float(r.forecast), 2), "actual": round(float(r.actual), 2),
                    "miss": None if miss is None else round(float(miss), 3)})
    return out
