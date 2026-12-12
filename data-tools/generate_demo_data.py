#!/usr/bin/env python3
"""
AURA - synthetic demo data generator (Phase 2)

WHAT IT DOES
  Reads the BigBasket product CSV and writes 4 CSV files that match your
  existing Supabase tables, in foreign-key load order:
      1_item_master.csv        -> item_master        (50 products)
      2_inventory_batches.csv  -> inventory_batches  (1 per product + 2 restocks)
      3_sales_order.csv        -> sales_order        (60 days of sales lines)
      4_stock_ledger.csv       -> stock_ledger       (opening + every sale + restocks)

WHAT IT DOES NOT DO
  It never connects to a database and needs no keys. Nothing is inserted.
  You review the CSVs first; loading is a separate, approved step.

HOW DATA IS MARKED AS SYNTHETIC (no table has an is_synthetic column)
  sku            starts with  BB-          (BB-<row number in the BigBasket CSV>)
  batch_number   starts with  DEMO-
  order_id       starts at    9,000,001
  ledger remarks = SYNTHETIC_DEMO

RUN
  pip install pandas numpy
  python generate_demo_data.py --bigbasket "BigBasket Products.csv" --out aura_demo_out
"""
import argparse
import math
import os
import sys
from datetime import date, datetime, timedelta

import numpy as np
import pandas as pd

# ----------------------------------------------------------------------------
# Settings you can change
# ----------------------------------------------------------------------------
START = date(2026, 10, 2)          # first sales day
END = date(2026, 11, 30)           # last sales day (inclusive) -> 60 days
DIWALI = date(2026, 11, 8)         # Lakshmi Puja, Sunday
STORE = "Margao Store #1"
ORDER_ID_START = 9_000_001
MEDIAN_UNITS_PER_DAY = 3.5         # a "typical" product in a small general store
# Spread of demand between slow / typical / fast products, taken from the
# BigMart dataset: implied-units p10 : p50 : p90 = 3 : 14.9 : 27.5  (~0.2 : 1 : 1.85)
TIER_RATIO = {"S": 0.2, "M": 1.0, "F": 1.85}
NB_DISPERSION = 12                 # day-to-day randomness (bigger = calmer)
WEEKDAY = [1.0, 1.0, 1.0, 1.0, 1.10, 1.25, 1.30]   # Mon..Sun
OPEN_STOCK_TS = datetime(2026, 10, 1, 18, 0, 0)    # opening balance, before 1st sale
BATCH_RECEIVED = date(2026, 10, 1)

# ----------------------------------------------------------------------------
# Product list. (csv_row, brand, display name, text that MUST appear in the CSV
# row's brand+product (safety check), AURA category, demand tier, shelf-life months)
# csv_row is the 'index' column of the BigBasket CSV.
# ----------------------------------------------------------------------------
PRODUCTS = [
    (13366, "Daawat", "Daawat Basmati Rice - Biryani", "daawat", "Grains", "M", 12),
    (17464, "Aashirvaad", "Aashirvaad Select Atta", "aashirvaad", "Grains", "F", 6),
    (15852, "Tata Sampann", "Tata Sampann Toor Dal", "sampann", "Grains", "M", 12),
    (1032, "Tata Sampann", "Tata Sampann Moong Dal", "sampann", "Grains", "M", 12),
    (22765, "Tata Sampann", "Tata Sampann Unpolished Chana Dal", "sampann", "Grains", "M", 12),
    (4571, "Tata Sampann", "Tata Sampann Thick Poha", "sampann", "Grains", "M", 9),
    (11028, "Freedom", "Freedom Refined Sunflower Oil", "freedom", "Groceries", "F", 12),
    (27450, "Patanjali", "Patanjali Mustard Oil", "patanjali", "Groceries", "M", 12),
    (12687, "Amul", "Amul Cow Ghee", "ghee", "Groceries", "M", 12),
    (16924, "Tata Salt", "Tata Salt Iodised Crystal", "tata salt", "Groceries", "F", 24),
    (982, "Madhur", "Madhur Refined Sugar", "madhur", "Groceries", "F", 24),
    (12232, "Everest", "Everest Turmeric Powder", "everest", "Groceries", "M", 12),
    (15407, "Everest", "Everest Kutilal Red Chilli Powder", "everest", "Groceries", "M", 12),
    (7625, "MDH", "MDH Sambar Masala", "mdh", "Groceries", "S", 12),
    (3879, "Tata Tea", "Tata Tea Chakra Gold Dust", "tata tea", "Beverages", "F", 12),
    (21592, "Nescafe", "Nescafe Classic Coffee", "nescafe", "Beverages", "M", 18),
    (5198, "Bru", "Bru Instant Coffee Gold", "bru", "Beverages", "M", 18),
    (5973, "Coca-Cola", "Coca-Cola Soft Drink", "coca", "Beverages", "F", 6),
    (8336, "Pepsi", "Pepsi Soft Drink", "pepsi", "Beverages", "M", 6),
    (3008, "Real", "Real Activ Multi Fruit Juice", "real", "Beverages", "S", 6),
    (15731, "Aquafina", "Aquafina Packaged Drinking Water", "aquafina", "Beverages", "F", 12),
    (23307, "Parle", "Parle-G Gluco Biscuits", "parle", "Snacks", "F", 6),
    (6353, "Britannia", "Britannia Good Day Butter Cookies", "good day", "Snacks", "F", 6),
    (3826, "Parle", "Parle Hide & Seek Black Bourbon", "hide", "Snacks", "M", 6),
    (105, "Sunfeast", "Sunfeast Veda Marie Light Biscuits", "marie", "Snacks", "M", 6),
    (9896, "Maggi", "Maggi 2-Minute Masala Noodles", "maggi", "Snacks", "F", 9),
    (1255, "Haldirams", "Haldirams Bhujia Sev", "bhujia", "Snacks", "M", 5),
    (5517, "Bingo", "Bingo Yumitos Potato Chips", "bingo", "Snacks", "M", 4),
    (10206, "Lays", "Lays Potato Chips - Magic Masala", "lays", "Snacks", "M", 4),
    (5451, "Kurkure", "Kurkure Chilli Chatka", "kurkure", "Snacks", "F", 4),
    (4346, "Amul", "Amul Butter Pasteurised", "butter", "Dairy & Bakery", "M", 6),
    (4660, "Amul", "Amul Cheese Spread - Jeera", "cheese spread", "Dairy & Bakery", "S", 8),
    (372, "Amul", "Amul Kool Badam Milk", "badam", "Dairy & Bakery", "M", 6),
    (2893, "Britannia", "Britannia Bake Rusk Toast", "rusk", "Dairy & Bakery", "M", 6),
    (4445, "Parle", "Parle Happy Happy Egg Cake - Vanilla", "egg cake", "Dairy & Bakery", "F", 3),
    (32, "Cadbury", "Cadbury Chocobakes Choc Filled Cookies", "chocobakes", "Dairy & Bakery", "S", 6),
    (636, "Cadbury", "Cadbury 5 Star Oreo Chocolate Bar", "oreo", "Confectionery", "M", 9),
    (3204, "Nestle", "Nestle Munch Wafer - Share Pack", "munch", "Confectionery", "M", 9),
    (25926, "Cadbury", "Cadbury Bournville 70% Dark Chocolate", "bournville", "Confectionery", "S", 9),
    (20068, "Surf Excel", "Surf Excel Quick Wash Liquid", "quick wash", "Household", "F", 24),
    (8018, "Ariel", "Ariel Matic Detergent Powder", "ariel", "Household", "M", 24),
    (16061, "Surf Excel", "Surf Excel Easy Wash Liquid", "easy wash", "Household", "S", 24),
    (1205, "Vim", "Vim Dishwash Gel - Lemon", "vim", "Household", "F", 24),
    (20184, "Lizol", "Lizol Disinfectant Floor Cleaner", "lizol", "Household", "S", 24),
    (16671, "Harpic", "Harpic Toilet Cleaner Saver Pack", "harpic", "Household", "M", 24),
    (2496, "Lifebuoy", "Lifebuoy Total Bathing Soap", "lifebuoy", "Personal Care", "F", 30),
    (18398, "Dettol", "Dettol Original Soap", "dettol", "Personal Care", "M", 30),
    (5912, "Dove", "Dove Almond Cream Beauty Bathing Bar", "dove", "Personal Care", "S", 30),
    (2185, "Colgate", "Colgate Active Salt Toothpaste - Lemon", "colgate", "Personal Care", "F", 24),
    (4094, "Head & Shoulders", "Head & Shoulders Scalp Soothing Shampoo", "head", "Personal Care", "S", 30),
]

# ----------------------------------------------------------------------------
# Designed patterns (ground truth for testing the Trend Analyzer / Forecasting)
# ----------------------------------------------------------------------------
TREND = {21592: +0.012, 3879: +0.004, 5198: +0.008,            # hot drinks rise (cooler weather)
         5973: -0.007, 8336: -0.007, 3008: -0.003, 15731: -0.002}  # cold drinks fall
SURGE = {9896: (date(2026, 11, 12), 1.5)}                        # Maggi +50% from 12 Nov
FESTIVE = {12687: 1.7, 11028: 1.4, 982: 1.5, 1255: 1.8, 3204: 1.5, 636: 1.4,
           25926: 2.0, 32: 1.5, 20184: 1.8, 16671: 1.5, 1205: 1.3, 20068: 1.3}
MONTH_START_CATS = {"Grains", "Groceries", "Household"}          # +15% on days 1-5
STOCKOUT_MID = {1255: (34, 4), 20068: (40, 4)}                   # (day index, days out) then restocked
OUT_NOW = {1032, 4346}                                           # out of stock at the end
LOW_END = {17464, 16924, 23307, 5973, 10206, 2185, 27450, 3826}  # ending stock below reorder level


def festive_factor(peak, d):
    delta = (d - DIWALI).days
    if delta < -14:
        return 1.0
    if delta <= -2:
        b = (delta + 14) / 12.0          # ramps 0 -> 1
    elif delta == -1:
        b = 1.0
    elif delta == 0:
        b = 0.9
    elif delta <= 5:
        return 0.9                       # post-festival dip
    else:
        return 1.0
    return 1.0 + (peak - 1.0) * b


def day_factor(row, cat, d, idx):
    f = WEEKDAY[d.weekday()]
    if cat in MONTH_START_CATS and d.day <= 5:
        f *= 1.15
    if row in FESTIVE:
        f *= festive_factor(FESTIVE[row], d)
    if row in TREND:
        f *= max(0.2, 1.0 + TREND[row] * idx)
    if row in SURGE:
        start, mult = SURGE[row]
        delta = (d - start).days
        if delta >= 0:
            f *= 1.0 + (mult - 1.0) * min(1.0, (delta + 1) / 3.0)
    return f


def split_into_lines(rng, qty):
    """Split one product's daily units into 1..6-unit basket lines."""
    sizes, probs = [1, 2, 3, 4, 5, 6], [0.55, 0.25, 0.11, 0.05, 0.02, 0.02]
    out = []
    while qty > 0:
        q = int(min(qty, rng.choice(sizes, p=probs)))
        out.append(q)
        qty -= q
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bigbasket", default="BigBasket Products.csv")
    ap.add_argument("--out", default="aura_demo_out")
    ap.add_argument("--seed", type=int, default=42)
    a = ap.parse_args()

    if not os.path.exists(a.bigbasket):
        sys.exit(f"Cannot find {a.bigbasket!r}. Use --bigbasket <path to BigBasket Products.csv>")
    bb = pd.read_csv(a.bigbasket).set_index("index")
    rng = np.random.default_rng(a.seed)
    days = [START + timedelta(days=i) for i in range((END - START).days + 1)]
    n_days = len(days)
    assert n_days == 60, n_days

    # ---------------- 1. item_master ----------------
    items = []
    for pid, (row, brand, name, check, cat, tier, shelf) in enumerate(PRODUCTS, start=1):
        if row not in bb.index:
            sys.exit(f"BigBasket row {row} not found - is this the right CSV?")
        src = bb.loc[row]
        text = f"{src['brand']} {src['product']}".lower()
        if check not in text:
            sys.exit(f"Row {row} does not look like '{name}' (found: {src['brand']} / {src['product']}).")
        price = round(float(src["sale_price"]), 2)
        items.append(dict(pid=pid, row=row, sku=f"BB-{row}", brand=brand, name=name, cat=cat,
                          tier=tier, shelf=shelf, price=price))

    # ---------------- 2. true daily demand per product ----------------
    for it in items:
        pf = float(np.clip((120.0 / it["price"]) ** 0.45, 0.55, 2.2))   # cheap items sell more units
        base = MEDIAN_UNITS_PER_DAY * TIER_RATIO[it["tier"]] * pf
        mu = np.array([base * day_factor(it["row"], it["cat"], d, i) for i, d in enumerate(days)])
        p = NB_DISPERSION / (NB_DISPERSION + mu)
        it["demand"] = rng.negative_binomial(NB_DISPERSION, p).astype(int)
        it["reorder"] = max(5, int(round(7 * it["demand"].mean())))

    # ---------------- 3. stock plan -> actual sales + batches ----------------
    batches, restock_ts = [], {}
    for it in items:
        D = it["demand"].copy()
        row, pid = it["row"], it["pid"]
        recent = max(1.0, float(D[-14:].mean()))
        sold = D.copy()
        extra_batch = None
        if row in STOCKOUT_MID:
            x, k = STOCKOUT_MID[row]
            sold[x:x + k] = 0
            opening = int(D[:x].sum())
            qty2 = int(D[x + k:].sum() + round(10 * recent))
            extra_batch = (x + k, qty2)
        elif row in OUT_NOW:
            sold[-2:] = 0
            opening = int(D[:-2].sum())
        elif row in LOW_END:
            opening = int(D.sum() + max(2, round(rng.uniform(1.5, 4.0) * recent)))
        else:
            opening = int(D.sum() + max(5, round(rng.uniform(12, 25) * recent)))
        it["sold"] = sold
        it["opening"] = max(opening, 1)
        mfg = datetime(2026, 9, 1) + timedelta(days=int(rng.integers(0, 25)))
        b1 = dict(product_id=pid, batch_number=f"DEMO-{it['sku']}-001",
                  manufacturing_date=mfg.date(),
                  expiry_date=(mfg + timedelta(days=int(it["shelf"] * 30))).date(),
                  quantity_received=it["opening"],
                  unit_cost=round(it["price"] * float(rng.uniform(0.76, 0.86)), 2),
                  received_date=BATCH_RECEIVED)
        batches.append(b1)
        it["batch1"] = b1["batch_number"]
        it["batch2"] = None
        if extra_batch:
            day_i, qty2 = extra_batch
            rd = days[day_i]
            mfg2 = datetime(rd.year, rd.month, rd.day) - timedelta(days=int(rng.integers(5, 20)))
            b2 = dict(product_id=pid, batch_number=f"DEMO-{it['sku']}-002",
                      manufacturing_date=mfg2.date(),
                      expiry_date=(mfg2 + timedelta(days=int(it["shelf"] * 30))).date(),
                      quantity_received=qty2,
                      unit_cost=b1["unit_cost"], received_date=rd)
            batches.append(b2)
            it["batch2"] = b2["batch_number"]
            it["restock_ts"] = datetime(rd.year, rd.month, rd.day, 8, 0, 0)
            restock_ts[pid] = it["restock_ts"]

    # ---------------- 4. baskets (orders) per day ----------------
    hours = np.arange(9, 22)
    hw = np.array([3, 5, 7, 7, 6, 5, 5, 6, 8, 9, 9, 7, 4], dtype=float)
    hw /= hw.sum()
    sales, order_seq = [], ORDER_ID_START
    for di, d in enumerate(days):
        lines = []
        for it in items:
            q = int(it["sold"][di])
            if q > 0:
                lines += [(it["pid"], c) for c in split_into_lines(rng, q)]
        rng.shuffle(lines)
        orders, cur, cur_set = [], [], set()
        target = int(rng.choice([1, 2, 3, 4, 5, 6], p=[.25, .25, .20, .15, .10, .05]))
        for pid, q in lines:
            if pid in cur_set or len(cur) >= target:
                orders.append(cur)
                cur, cur_set = [], set()
                target = int(rng.choice([1, 2, 3, 4, 5, 6], p=[.25, .25, .20, .15, .10, .05]))
            cur.append((pid, q))
            cur_set.add(pid)
        if cur:
            orders.append(cur)
        stamps = sorted(
            datetime(d.year, d.month, d.day, int(rng.choice(hours, p=hw)),
                     int(rng.integers(0, 60)), int(rng.integers(0, 60)))
            for _ in orders)
        for ts, o in zip(stamps, orders):
            for pid, q in o:
                sales.append(dict(order_id=order_seq, product_id=pid, qty_sold=q, ts=ts))
            order_seq += 1

    s = pd.DataFrame(sales).sort_values(["ts", "order_id", "product_id"]).reset_index(drop=True)
    s.insert(0, "sale_id", np.arange(1, len(s) + 1))
    price_of = {it["pid"]: it["price"] for it in items}
    s["unit_price"] = s.product_id.map(price_of)
    s["tot_amt"] = (s.qty_sold * s.unit_price).round(2)

    # ---------------- 5. stock ledger ----------------
    ev = []
    for it in items:
        ev.append(dict(product_id=it["pid"], transaction_type="OPENING_STOCK", qty=it["opening"],
                       batch_number=it["batch1"], ts=OPEN_STOCK_TS, reference_id=None))
        if it["batch2"]:
            b2 = next(b for b in batches if b["batch_number"] == it["batch2"])
            ev.append(dict(product_id=it["pid"], transaction_type="RESTOCK", qty=b2["quantity_received"],
                           batch_number=it["batch2"], ts=it["restock_ts"], reference_id=None))
    batch_of = {}
    for r in s.itertuples():
        it = items[r.product_id - 1]
        b = it["batch2"] if (it["batch2"] and r.ts >= it["restock_ts"]) else it["batch1"]
        ev.append(dict(product_id=r.product_id, transaction_type="SALE", qty=-int(r.qty_sold),
                       batch_number=b, ts=r.ts, reference_id=int(r.sale_id)))
    L = pd.DataFrame(ev)
    L["_o"] = L.transaction_type.map({"OPENING_STOCK": 0, "RESTOCK": 1, "SALE": 2})
    L = L.sort_values(["ts", "_o", "product_id", "reference_id"]).reset_index(drop=True)
    L["current_stock"] = L.groupby("product_id").qty.cumsum()
    L.insert(0, "ledger_id", np.arange(1, len(L) + 1))
    L["remarks"] = "SYNTHETIC_DEMO"

    # batch availability = sum of ledger movements for that batch
    avail = L.groupby("batch_number").qty.sum()
    for i, b in enumerate(batches, start=1):
        b["batch_id"] = i
        b["quantity_available"] = int(avail[b["batch_number"]])
        b["status"] = "active" if b["quantity_available"] > 0 else "depleted"

    # ---------------- 6. consistency checks ----------------
    pids = {it["pid"] for it in items}
    assert set(s.product_id) <= pids and set(L.product_id) <= pids, "unknown product_id"
    assert (L.current_stock >= 0).all(), "negative stock"
    assert s.sale_id.is_unique and L.ledger_id.is_unique
    assert (s.tot_amt == (s.qty_sold * s.unit_price).round(2)).all()
    assert s.ts.dt.date.min() >= START and s.ts.dt.date.max() <= END
    assert s.ts.dt.date.nunique() == 60, "sales missing on some day"
    assert s.groupby(["order_id", "product_id"]).size().max() == 1, "duplicate product in an order"
    assert s.order_id.min() >= ORDER_ID_START
    for it in items:
        pid = it["pid"]
        lp = L[L.product_id == pid]
        last = int(lp.current_stock.iloc[-1])
        bsum = sum(b["quantity_available"] for b in batches if b["product_id"] == pid)
        assert last == bsum, f"{it['name']}: ledger {last} != batches {bsum}"
        sold_sales = int(s[s.product_id == pid].qty_sold.sum())
        sold_ledger = int(-lp[lp.transaction_type == "SALE"].qty.sum())
        assert sold_sales == sold_ledger, f"{it['name']}: sales vs ledger mismatch"
        it["end"] = last
    print("All consistency checks passed.")

    # ---------------- 7. write CSVs ----------------
    os.makedirs(a.out, exist_ok=True)
    fmt = "%Y-%m-%d %H:%M:%S"
    im = pd.DataFrame([dict(product_id=it["pid"], sku=it["sku"], barcode=None, product_name=it["name"],
                            category=it["cat"], brand=it["brand"], unit_of_measure="pack",
                            selling_price=it["price"], reorder_level=it["reorder"], status="active",
                            created_at="2026-10-01 00:00:00") for it in items])
    bt = pd.DataFrame(batches)
    bt["purchase_order_id"] = None
    bt["supplier_id"] = None
    bt = bt[["batch_id", "product_id", "batch_number", "expiry_date", "manufacturing_date",
             "purchase_order_id", "supplier_id", "quantity_received", "quantity_available",
             "unit_cost", "received_date", "status"]]
    so = s.assign(sale_date=s.ts.dt.strftime(fmt), store_location=STORE)[
        ["sale_id", "order_id", "product_id", "qty_sold", "unit_price", "tot_amt", "sale_date", "store_location"]]
    sl = L.assign(transaction_date=L.ts.dt.strftime(fmt))
    sl["reference_id"] = sl.reference_id.astype("Int64")
    sl = sl[["ledger_id", "product_id", "transaction_type", "qty", "current_stock", "batch_number",
             "transaction_date", "reference_id", "remarks"]]
    im.to_csv(os.path.join(a.out, "1_item_master.csv"), index=False)
    bt.to_csv(os.path.join(a.out, "2_inventory_batches.csv"), index=False)
    so.to_csv(os.path.join(a.out, "3_sales_order.csv"), index=False)
    sl.to_csv(os.path.join(a.out, "4_stock_ledger.csv"), index=False)

    # ---------------- 8. summary ----------------
    low = [it for it in items if 0 < it["end"] <= it["reorder"]]
    out = [it for it in items if it["end"] == 0]
    print(f"\nWrote 4 files to ./{a.out}/")
    print(f"  item_master        {len(im):>6} rows")
    print(f"  inventory_batches  {len(bt):>6} rows")
    print(f"  sales_order        {len(so):>6} rows  ({s.order_id.nunique()} orders, {s.qty_sold.sum()} units, "
          f"Rs {s.tot_amt.sum():,.0f})")
    print(f"  stock_ledger       {len(sl):>6} rows")
    print(f"  Date range: {s.ts.min():%Y-%m-%d} to {s.ts.max():%Y-%m-%d}  ({s.ts.dt.date.nunique()} days)")
    print(f"  Ending stock: {len(out)} out of stock, {len(low)} at/below reorder level, "
          f"{len(items) - len(out) - len(low)} healthy")
    print("\nDesigned patterns (ground truth for later testing):")
    print("  Festive run-up to Diwali (8 Nov): ghee, oil, sugar, bhujia, chocolates, cleaners")
    print("  Rising: coffee, tea | Falling: Coca-Cola, Pepsi, juice, water | Surge: Maggi from 12 Nov")
    print("  Stock-out then restock: Haldirams Bhujia (5-8 Nov), Surf Excel Quick Wash (11-14 Nov)")
    print("  Out of stock at the end: Tata Sampann Moong Dal, Amul Butter")


if __name__ == "__main__":
    main()
