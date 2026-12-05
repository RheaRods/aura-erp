"""Slow movers, and what they might be paired with.

Two separate questions, answered separately.

1. Which products are slow? Slow is relative. A 400-rupee jar of ghee that
   sells one a day is fine; a 10-rupee biscuit that sells one a day is not.
   So a product is judged against its own shelf: bottom quarter of its
   category by daily units, over the last four weeks, with at least one
   other product on the shelf to compare against. Stock on hand then says
   whether slow matters yet: a slow product with 80 days of cover is a
   problem, one with 6 is not.

2. What sells with it? Among orders that contained the slow product, how
   often did another product appear, compared with how often that product
   appears in orders at all (lift). A lift of 1.0 means "no relationship".
   Any one pair can look good by luck, so a pair has to clear a significance
   test that is tightened for the number of partners tried. If nothing
   clears it, the answer is "no reliable pairing", not the least bad one.

Products with no sales history at all are excluded from both: nothing can be
said about demand that was never observed, and calling them slow would make
every newly listed item look like dead stock.
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd
from scipy.stats import fisher_exact

WINDOW = 28            # days of history for "slow"
SLOW_QUANTILE = 0.25   # bottom quarter of the shelf
COVER_WORRY = 30       # days of stock above which slow becomes a problem
MIN_ORDERS = 15        # a slow product must appear in this many orders to be paired
MIN_LIFT = 1.3
ALPHA = 0.05


def slow_movers(demand: pd.DataFrame, items: pd.DataFrame,
                stock: pd.Series | None = None) -> pd.DataFrame:
    """One row per product that has sales history.

    Columns: product_id, category, velocity (units/day), shelf_rank
    (0 = slowest), cover_days, slow, worry, reason.
    """
    d = demand[demand["usable"]].copy()
    d["d"] = pd.to_datetime(d["d"])
    d = d[d["d"] > d["d"].max() - pd.Timedelta(days=WINDOW)]
    v = d.groupby("product_id")["units"].mean().rename("velocity").reset_index()
    v = v.merge(items[["product_id", "category"]], on="product_id")

    v["shelf_size"] = v.groupby("category")["product_id"].transform("count")
    v["shelf_rank"] = v.groupby("category")["velocity"].rank(method="first") - 1
    cutoff = np.floor(v["shelf_size"] * SLOW_QUANTILE)
    v["slow"] = (v["shelf_rank"] < cutoff) & (v["shelf_size"] >= 4)

    if stock is not None:
        v["stock"] = v["product_id"].map(stock)
        v["cover_days"] = np.where(v["velocity"] > 0, v["stock"] / v["velocity"], np.inf)
    else:
        v["stock"] = np.nan
        v["cover_days"] = np.nan
    v["worry"] = v["slow"] & (v["cover_days"] > COVER_WORRY)

    def why(r):
        if not r["slow"]:
            return ""
        s = (f"sells {r['velocity']:.1f} a day, among the slowest "
             f"{int(cutoff[r.name])} of {int(r['shelf_size'])} on its shelf")
        if pd.notna(r["cover_days"]) and np.isfinite(r["cover_days"]):
            s += f"; {r['cover_days']:.0f} days of stock on hand"
        return s
    v["reason"] = v.apply(why, axis=1)
    return v.drop(columns="shelf_size").sort_values("velocity").reset_index(drop=True)


def shares(sm: pd.DataFrame) -> dict:
    """How the shelf splits: fast, steady and slow, by product and by units.

    Fast is the mirror of slow: the top quarter of its own shelf by daily
    units. Everything between is steady. Units on hand show how much of the
    stock sits in slow products, which matters more than the head count.
    """
    if sm.empty:
        return {"total": 0, "fast": 0, "steady": 0, "slow": 0, "slow_units_pct": None}
    size = sm.groupby("category")["product_id"].transform("count")
    cut = np.floor(size * SLOW_QUANTILE)
    fast = (sm["shelf_rank"] >= size - cut) & (size >= 4)
    slow = sm["slow"].astype(bool)
    units = sm["stock"].fillna(0) if "stock" in sm else pd.Series(0, index=sm.index)
    tot = float(units.sum())
    return {"total": int(len(sm)), "fast": int(fast.sum()), "slow": int(slow.sum()),
            "steady": int(len(sm) - fast.sum() - slow.sum()),
            "slow_units_pct": round(float(units[slow].sum() / tot), 3) if tot > 0 else None}


def pairings(sales: pd.DataFrame, product_ids, fast_ids=None, top: int = 1) -> pd.DataFrame:
    """For each product in `product_ids`, the products that reliably sell with it.

    sales needs order_id and product_id. `fast_ids` limits partners (default:
    every other product). Returns product_id, partner_id, orders_with, conf,
    lift, p_adj; empty rows for products with nothing reliable.
    """
    b = sales[["order_id", "product_id"]].drop_duplicates()
    n_orders = b["order_id"].nunique()
    baskets = b.groupby("product_id")["order_id"].apply(set)
    partners = [p for p in (fast_ids if fast_ids is not None else baskets.index)]
    out = []
    for pid in product_ids:
        have = baskets.get(pid, set())
        if len(have) < MIN_ORDERS:
            continue
        cand = []
        for q in partners:
            if q == pid or q not in baskets.index:
                continue
            both = len(have & baskets[q])
            only_q = len(baskets[q]) - both
            only_p = len(have) - both
            neither = n_orders - both - only_q - only_p
            conf = both / len(have)
            lift = conf / (len(baskets[q]) / n_orders)
            _, p = fisher_exact([[both, only_p], [only_q, neither]], alternative="greater")
            cand.append((q, both, conf, lift, p))
        m = max(len(cand), 1)
        for q, both, conf, lift, p in sorted(cand, key=lambda t: t[4])[:top]:
            padj = min(1.0, p * m)          # Bonferroni: tightened for every partner tried
            if lift >= MIN_LIFT and padj < ALPHA:
                out.append({"product_id": pid, "partner_id": q, "orders_with": both,
                            "conf": round(conf, 3), "lift": round(lift, 2),
                            "p_adj": round(padj, 4)})
    cols = ["product_id", "partner_id", "orders_with", "conf", "lift", "p_adj"]
    return pd.DataFrame(out, columns=cols)
