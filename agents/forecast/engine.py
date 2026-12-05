"""One call that produces everything the Demand Forecast page shows.

Laravel reads the tables and sends them in; this returns plain numbers and
sentences; Laravel saves what it wants to keep. Nothing here touches a
database and nothing here writes a reorder level: every figure is a
proposal for a person to approve.

Parts of the answer, and where each comes from:

    reorder     reorder.suggest      one card per product
    series      movement.select      graph data for overall, each shelf, each product
    movers      movement.movers      who is rising / falling
    track       tracking.score       how the engine would have done lately
    slow        slow.slow_movers     slow products and any reliable pairing
    wastage     expiry.assess        batches that may not sell before they expire
    rows        tracking.to_rows     the next 7 days, shaped for demand_forecast
"""
from __future__ import annotations

import warnings

import numpy as np
import pandas as pd

from . import expiry, movement, reorder, slow, suggestions, tracking
from .backtest import mae, rolling_origin
from .data import daily_demand
from .model import NegativeBinomialForecaster, festival_lifts

MIN_DAYS = 28            # refuse to forecast from less than four weeks
ROW_DAYS = 7             # days written to demand_forecast
GRAPH_DAYS = 14          # days of forecast drawn on the graph


class NotEnoughHistory(ValueError):
    """Raised when there is too little sales history to forecast honestly."""


def _frame(rows, cols, name):
    df = pd.DataFrame(rows or [])
    if df.empty:
        if name in ("batches",):
            return pd.DataFrame(columns=cols)
        raise ValueError(f"{name} is empty.")
    missing = set(cols) - set(df.columns)
    if missing:
        raise ValueError(f"{name} is missing columns: {sorted(missing)}")
    return df


def _backtest(usable: pd.DataFrame, all_days) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Forecast rows as they would have been made at each past origin, plus
    per-product error for the confidence score. Needs four folds."""
    folds = rolling_origin(sorted(all_days), initial=min(32, max(len(all_days) - 28, 14)),
                           horizon=7, step=7)
    rows, errs = [], []
    for f in folds:
        train = usable[usable["d"] <= f.origin]
        test = usable[usable["d"].isin(f.test_days)]
        if train.empty or test.empty:
            continue
        m = NegativeBinomialForecaster().fit(train)
        pids = train["product_id"].unique()
        start = pd.Timestamp(f.origin) + pd.Timedelta(days=1)
        rows.append(tracking.to_rows(m, pids, pd.Series(0.0, index=pids), {}, start, 7, f.origin))
        for pid, g in test.groupby("product_id"):
            p = m.predict(int(pid), list(g["d"])).reindex(g["d"]).to_numpy()
            errs.append({"product_id": int(pid), "mae": mae(g["units"], p),
                         "level": float(g["units"].mean())})
    if not rows:
        return pd.DataFrame(), pd.DataFrame()
    return pd.concat(rows), pd.DataFrame(errs)


def _features(usable: pd.DataFrame, pids, stock: pd.Series, levels: dict, through) -> list[dict]:
    """One forecast_features row per product for the data day: what the engine
    saw when it made its forecast. Sums cover days the shelf was stocked, so a
    product that was out for a week shows a lower figure than it could have sold."""
    out = []
    for pid in pids:
        h = usable[usable["product_id"] == pid]
        last14 = h[h["d"] > through - pd.Timedelta(days=14)]["units"]
        out.append({
            "product_id": int(pid),
            "feature_date": through.date().isoformat(),
            "sales_velocity": round(float(last14.mean()), 2) if len(last14) else 0.0,
            "current_stock": int(stock.get(pid, 0)),
            "reorder_level": levels.get(int(pid)),
            "day_of_week": int(through.dayofweek),
            "month": int(through.month),
            "rolling_7_days_sales": int(h[h["d"] > through - pd.Timedelta(days=7)]["units"].sum()),
            "rolling_30_days_sales": int(h[h["d"] > through - pd.Timedelta(days=30)]["units"].sum()),
        })
    return out


def run(sales, ledger, items, batches=None, today=None, lead_days: int = reorder.LEAD_DAYS) -> dict:
    s = _frame(sales, ["product_id", "qty_sold", "sale_date"], "sales")
    l = _frame(ledger, ["product_id", "transaction_type", "qty", "current_stock",
                        "transaction_date", "ledger_id"], "ledger")
    it = _frame(items, ["product_id", "product_name", "category", "selling_price"], "items")
    if "reorder_level" not in it.columns:
        it["reorder_level"] = None
    b = _frame(batches, ["product_id", "expiry_date", "quantity_available"], "batches")

    dem = daily_demand(s, l)
    dem["d"] = pd.to_datetime(dem["d"])
    dem = dem[dem["d"] > dem["d"].min()]          # day one is the opening-stock entry
    days = sorted(dem["d"].unique())
    if len(days) < MIN_DAYS:
        raise NotEnoughHistory(f"needs {MIN_DAYS} days of history; has {len(days)}.")
    usable = dem[dem["usable"]]
    through = pd.Timestamp(days[-1])
    today = pd.Timestamp(today).normalize() if today is not None else through

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        model = NegativeBinomialForecaster().fit(usable)

        l["transaction_date"] = pd.to_datetime(l["transaction_date"], format="mixed")
        stock = l.sort_values(["transaction_date", "ledger_id"]).groupby("product_id")["current_stock"].last()
        levels = {int(r.product_id): (None if pd.isna(r.reorder_level) else int(r.reorder_level))
                  for r in it.itertuples()}
        start = through + pd.Timedelta(days=1)

        # --- reorder cards ---------------------------------------------------
        sold = set(usable["product_id"].unique())
        names = it.set_index("product_id")
        cards = []
        for pid in sorted(sold):
            if pid not in names.index:
                continue
            sg = reorder.suggest(model, int(pid), float(stock.get(pid, 0)), levels.get(int(pid)),
                                 start, lead_days=lead_days).as_dict()
            sg["product_name"] = names.loc[pid, "product_name"]
            sg["category"] = names.loc[pid, "category"]
            sg["stock"] = int(stock.get(pid, 0))
            cards.append(sg)
        cards.sort(key=lambda c: (c["days_left"] is None, c["days_left"] if c["days_left"] is not None else 0))

        # --- graph -----------------------------------------------------------
        def pack(level, key=None):
            m = movement.measure_for(level)
            sr = movement.smooth(movement.select(dem, it, level, key), m)
            fl = movement.forecast_line(model, dem, it, level, key, GRAPH_DAYS)
            return {
                "measure": m,
                "verdict": movement.verdict(movement.select(dem, it, level, key), m),
                "actual": [{"d": r.d.date().isoformat(), "value": round(float(r.value), 2),
                            "trend": None if pd.isna(r.trend) else round(float(r.trend), 2)}
                           for r in sr.itertuples()],
                "forecast": [{"d": r.d.date().isoformat(), "value": round(float(r.forecast), 2)}
                             for r in fl.itertuples()],
            }
        series = {"overall": pack("overall"),
                  "category": {c: pack("category", c) for c in sorted(it["category"].dropna().unique())
                               if (usable.merge(it[["product_id", "category"]], on="product_id")["category"] == c).any()},
                  "product": {str(int(p)): pack("product", int(p)) for p in sorted(sold) if p in names.index}}
        mv = movement.movers(dem, it)
        movers = [{**r, "product_name": names.loc[r["product_id"], "product_name"]}
                  for r in mv.to_dict("records")]

        cat_verdicts = {c: series["category"][c]["verdict"] for c in series["category"]}
        cards_out = suggestions.build(cards, movers, cat_verdicts, lead_days)

        # --- track record ----------------------------------------------------
        track, confidence = None, None
        try:
            fc, errs = _backtest(usable, days)
            if not fc.empty:
                sc = tracking.score(fc, dem[dem["d"] > dem["d"].min()])
                confidence = tracking.confidence_from_backtest(errs)
                sc["product_name"] = sc["product_id"].map(names["product_name"])
                weeks = tracking.weekly(fc, dem[dem["d"] > dem["d"].min()], it)
                track = {"summary": sc["verdict"].value_counts().to_dict(), "weeks": weeks,
                         "median_error": round(float((sc[sc["verdict"] != "too few sales"]["error"] if (sc["verdict"] != "too few sales").any() else sc["error"]).median()), 3),
                         "overall_bias": round(float(sc["forecast"].sum() / max(sc["actual"].sum(), 1) - 1), 3),
                         "products": sc.to_dict("records")}
        except Exception as e:                       # the track record must never sink the page
            track = {"error": str(e)}

        # --- slow movers -----------------------------------------------------
        sm = slow.slow_movers(dem, it, stock)
        if "order_id" in s.columns:
            pairs = slow.pairings(s, sm[sm["slow"]]["product_id"].tolist(),
                                  fast_ids=sm[~sm["slow"]]["product_id"].tolist(), top=3)
        else:
            pairs = pd.DataFrame()          # no basket ids: pairing cannot be judged
        slow_out = [{**r, "product_name": names.loc[r["product_id"], "product_name"]}
                    for r in sm[sm["slow"]].replace({np.inf: None}).to_dict("records")]
        pair_out = [{**r, "product_name": names.loc[r["product_id"], "product_name"],
                     "partner_name": names.loc[r["partner_id"], "product_name"]}
                    for r in pairs.to_dict("records")]

        # --- wastage ---------------------------------------------------------
        risks = expiry.assess(model, b, through) if not b.empty else []
        wastage = [{**r.as_dict(), "product_name": names.loc[r.product_id, "product_name"]}
                   for r in risks if r.level != "fine" and r.product_id in names.index]

        # --- rows for demand_forecast ---------------------------------------
        pids = [p for p in sorted(sold) if p in names.index]
        rows = tracking.to_rows(model, pids, stock, levels, start, ROW_DAYS, through, confidence)

    features = _features(usable, pids, stock, levels, through)
    needs = [c for c in cards_out if c["order_now"] > 0]
    return {
        "as_of": through.date().isoformat(),
        "stale_days": int((today - through).days),
        "history_days": len(days),
        "assumptions": {"lead_days": lead_days, "cycle_days": reorder.CYCLE_DAYS,
                        "service_z": reorder.Z},
        "model": {"weekday": {k: (None if pd.isna(v) else round(float(v), 3))
                              for k, v in model.weekday_multipliers().items()},
                  "festival": {k: round(v, 3) for k, v in festival_lifts(model).items()}},
        "summary": {"products": len(cards), "order_now": len(needs),
                    "level_cards": sum(1 for c in cards_out if c["kind"] == "level"),
                    "forecast_cards": sum(1 for c in cards_out if c["kind"] == "forecast"),
                    "run_out_soon": sum(1 for c in cards if c["days_left"] is not None and c["days_left"] <= lead_days + 1),
                    "slow": len(slow_out), "wastage": sum(1 for w in wastage if w["level"] in ("act", "expired"))},
        "reorder": [{k: v for k, v in c.items() if k not in ("current_level", "suggested_level", "action")} for c in cards],
        "suggestions": cards_out,
        "series": series,
        "movers": movers,
        "track": track,
        "slow": {"products": slow_out, "pairings": pair_out, "shares": slow.shares(sm)},
        "wastage": wastage,
        "rows": rows.to_dict("records"),
        "features": features,
    }
