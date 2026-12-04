"""Fake LLM for every test: no key, no network. Data = the 5 seed supplier profiles (docs/seed)."""
from __future__ import annotations

import json
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

import core.llm
from main import app

TOKEN = "test-token"
SALCETE, NAVELIM, VARCA, COLVA, VERNA = 1, 2, 3, 4, 5


@pytest.fixture(autouse=True)
def fake_env(monkeypatch):
    monkeypatch.setenv("AGENTS_FAKE_LLM", "true")
    monkeypatch.setenv("AGENTS_API_TOKEN", TOKEN)

    def no_network(*_):
        raise AssertionError("A test tried to call a real LLM.")

    monkeypatch.setattr(core.llm, "call_crewai", no_network)


@pytest.fixture
def client():
    return TestClient(app, headers={"Authorization": f"Bearer {TOKEN}"})


@pytest.fixture
def llm_says(monkeypatch):
    """Make the 'real model' path return this text (or raise this exception)."""

    def use(answer):
        monkeypatch.setenv("AGENTS_FAKE_LLM", "false")
        monkeypatch.setenv("LLM_PROVIDER", "gemini")
        monkeypatch.setenv("LLM_MODEL", "test-model")
        monkeypatch.setenv("GEMINI_API_KEY", "not-a-real-key")

        def call(*_):
            if isinstance(answer, Exception):
                raise answer
            return answer if isinstance(answer, str) else json.dumps(answer)

        monkeypatch.setattr(core.llm, "call_crewai", call)

    return use


def candidate(sid, name, rank, score, conf, price, delays, issues, flags):
    """delays / issues: one value per delivery, oldest first."""
    rows = []
    for i, (late, bad) in enumerate(zip(delays, issues)):
        ordered = date(2026, 8, 4) + timedelta(days=14 * i)
        promised = ordered + timedelta(days=2)
        rows.append({
            "order_date": str(ordered), "promised_delivery_date": str(promised), "actual_delivery_date": str(promised + timedelta(days=late)),
            "delay_days": late, "on_time": late <= 0, "quality_issue": bool(bad), "same_product": i == 3,
        })
    n, on_time, half = len(rows), sum(r["on_time"] for r in rows), len(rows) // 2
    good = [r["on_time"] and not r["quality_issue"] for r in rows]
    trend = (round(sum(good[:half]) / half * 100), round(sum(good[-half:]) / half * 100)) if n >= 4 else (None, None)
    return {
        "supplier_id": sid, "name": name, "city": "Margao", "code_rank": rank, "composite": score, "confidence": conf,
        "relation": "supplied_before", "quoted_price": price,
        "sub_scores": {"price": 0.95, "lead_time": 0.9, "on_time": 0.8, "quality": 0.8, "rating": None, "distance": 0.8, "match": None},
        "code_flags": [{"level": lv, "code": code, "label": code.replace("_", " ").title(), "reason": "Rule matched."} for lv, code in flags],
        "metrics": {
            "orders": n, "on_time_orders": on_time, "on_time_pct": round(on_time / n * 100), "quality_issues": sum(issues),
            "issue_pct": round(sum(issues) / n * 100), "product_orders": 1, "product_on_time": 1, "product_issues": 0,
            "receipts": 0, "receipt_issues": 0, "wrong_brand_count": 0, "avg_rating": None,
            "avg_delay_days": round(sum(delays) / n, 2), "lead_days": 2.0, "distance_km": 7.2,
            "trend_earlier_pct": trend[0], "trend_later_pct": trend[1],
        },
        "history": rows, "receipts": [],
    }


def seed_request():
    return {"request_number": "PR-2026-0002", "request_type": "reorder", "product_name": "Maggi 2-Minute Noodles 12-pack",
            "quantity": 96, "unit": "pack", "priority": "high", "required_date": "2026-12-06"}


def seed_candidates():
    return [
        candidate(SALCETE, "Salcete FMCG Distributors", 1, 92.4, 0.86, 146, [0, 0, -1, 0, 0, 0, 0, 0], [0] * 8, [("green", "reliable")]),
        candidate(NAVELIM, "Navelim Supply Co.", 2, 78.1, 0.71, 145, [4, 3, 2, 1, 0, 0, -1, 0], [1, 0, 1, 0, 0, 0, 0, 0], [("red", "damaged_goods"), ("red", "often_late"), ("green", "improving")]),
        candidate(VARCA, "Varca Wholesale Traders", 3, 77.0, 0.7, 139, [0, 0, 0, 1, 0, 0, 0, 0], [0, 1, 1, 0, 0, 1, 0, 1], [("red", "damaged_goods")]),
        candidate(COLVA, "Colva Agencies", 4, 70.2, 0.65, 143, [3, 4, 0, 2, 5, 3, 0, 4], [0] * 8, [("red", "often_late")]),
        candidate(VERNA, "Verna Trade Links", 5, 69.5, 0.35, 147, [0], [0], [("amber", "thin_history")]),
    ]


@pytest.fixture
def performance_input():
    return {"request": seed_request(), "candidates": seed_candidates()}


@pytest.fixture
def selection_input(client, performance_input):
    analysis = client.post("/procurement/supplier-performance", json=performance_input).json()["result"]["suppliers"]
    return {**performance_input, "analysis": analysis, "code_top3": [SALCETE, NAVELIM, VARCA]}


def seed_po():
    return {
        "po_number": "PO-2026-0007", "supplier_name": "Salcete FMCG Distributors", "total_amount": 14016, "expected_delivery": "2026-12-06",
        "lines": [{"description": "Maggi 2-Minute Noodles 12-pack", "quantity": 96, "unit": "pack", "unit_price": 146, "line_total": 14016}],
    }


@pytest.fixture
def po():
    return seed_po()


@pytest.fixture
def classify(client, po):
    def call(text):
        r = client.post("/procurement/email/classify-reply", json={"reply_text": text, "po": po, "today": "2026-12-02"})
        assert r.status_code == 200, r.text
        return r.json()["result"]

    return call
