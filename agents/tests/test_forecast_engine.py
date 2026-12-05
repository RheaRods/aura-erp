"""The whole pipeline on a small synthetic shop, through the real HTTP route."""
import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from forecast.api import router

app = FastAPI()
app.include_router(router)
client = TestClient(app)


def _shop(days=45, seed=0):
    rng = np.random.default_rng(seed)
    start = np.datetime64("2026-10-01")
    items = [{"product_id": i, "product_name": f"P{i}", "category": "A" if i < 4 else "B",
              "selling_price": 10.0 * i, "reorder_level": 20} for i in range(1, 7)]
    stock = {i: 400 for i in range(1, 7)}
    ledger, sales, lid, oid = [], [], 0, 0
    for i in stock:
        lid += 1
        ledger.append({"ledger_id": lid, "product_id": i, "transaction_type": "OPENING_STOCK",
                       "qty": 400, "current_stock": 400, "transaction_date": "2026-10-01 18:00:00"})
    for d in range(1, days):
        day = str(start + np.timedelta64(d, "D"))
        for i in stock:
            for _ in range(int(rng.poisson(3 + i))):
                if stock[i] <= 0:
                    break
                oid += 1; lid += 1; stock[i] -= 1
                t = f"{day} 12:00:00"
                sales.append({"order_id": oid // 2, "product_id": i, "qty_sold": 1, "sale_date": t})
                ledger.append({"ledger_id": lid, "product_id": i, "transaction_type": "SALE",
                               "qty": -1, "current_stock": stock[i], "transaction_date": t})
    batches = [{"batch_id": 1, "product_id": 1, "expiry_date": "2026-11-20",
                "quantity_available": stock[1], "unit_cost": 5.0}]
    return {"sales": sales, "ledger": ledger, "items": items, "batches": batches}


def test_full_answer_has_every_part():
    r = client.post("/forecast/run", json={**_shop(), "today": "2026-11-20"})
    assert r.status_code == 200, r.text
    o = r.json()
    for k in ("as_of", "stale_days", "reorder", "series", "movers", "track", "slow", "wastage", "rows", "model"):
        assert k in o
    assert o["summary"]["products"] == 6
    assert set(o["series"]["category"]) == {"A", "B"} and len(o["series"]["product"]) == 6
    assert o["series"]["overall"]["measure"] == "money" and o["series"]["product"]["1"]["measure"] == "units"


def test_forecast_rows_keep_their_decimals():
    o = client.post("/forecast/run", json=_shop()).json()
    assert any(r["predicted_demand"] != int(r["predicted_demand"]) for r in o["rows"])


def test_features_row_for_every_product():
    o = client.post("/forecast/run", json=_shop()).json()
    f = o["features"]
    assert len(f) == 6 and len({x["product_id"] for x in f}) == 6
    assert all(x["feature_date"] == o["as_of"] and 0 <= x["day_of_week"] <= 6 for x in f)
    assert all(x["rolling_30_days_sales"] >= x["rolling_7_days_sales"] for x in f)


def test_it_only_proposes():
    o = client.post("/forecast/run", json=_shop()).json()
    assert all("current_level" not in c and "suggested_level" not in c for c in o["reorder"])
    assert all(c["kind"] in ("level", "forecast") and c["priority"] in ("high", "medium", "low")
               and c["order_now"] >= 0 and c["reason"] for c in o["suggestions"])
    assert all(r["recommend_reorder_qty"] >= 0 for r in o["rows"])
    assert len(o["rows"]) == 6 * 7                          # a week for every product


def test_stale_data_is_reported():
    o = client.post("/forecast/run", json={**_shop(), "today": "2026-12-31"}).json()
    assert o["stale_days"] > 30


def test_overstocked_dated_batch_is_flagged():
    o = client.post("/forecast/run", json=_shop()).json()
    assert any(w["product_id"] == 1 for w in o["wastage"])


def test_too_little_history_is_refused_plainly():
    r = client.post("/forecast/run", json=_shop(days=12))
    assert r.status_code == 422 and r.json()["detail"]["error"] == "not_enough_history"


def test_bad_input_is_a_422_not_a_crash():
    r = client.post("/forecast/run", json={"sales": [], "ledger": [], "items": []})
    assert r.status_code == 422
