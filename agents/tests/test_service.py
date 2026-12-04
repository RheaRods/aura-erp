"""Access, health and the shared LLM plumbing."""
import time

from fastapi.testclient import TestClient

import core.llm
from core.grounding import allowed_numbers, ground
from main import app

ROUTES = [("get", "/health"), ("post", "/procurement/supplier-performance"), ("post", "/procurement/vendor-selection"),
          ("post", "/procurement/email/draft-po"), ("post", "/procurement/email/classify-reply")]


def test_every_endpoint_needs_the_token():
    for headers in ({}, {"Authorization": "Bearer wrong"}, {"Authorization": "test-token"}):
        for method, path in ROUTES:
            assert getattr(TestClient(app, headers=headers), method)(path).status_code == 401, path


def test_no_token_configured_means_closed(client, monkeypatch):
    monkeypatch.setenv("AGENTS_API_TOKEN", "")
    assert client.get("/health").status_code == 503


def test_health_reports_fake_mode_and_missing_key(client, monkeypatch):
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/health").json()["fake"] is True

    monkeypatch.setenv("AGENTS_FAKE_LLM", "false")
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("LLM_MODEL", "some-model")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    body = client.get("/health").json()
    assert (body["status"], body["problem"]) == ("unavailable", "OPENAI_API_KEY is not set.")


def test_unknown_input_fields_are_rejected(client, performance_input):
    performance_input["candidates"][0]["secret_boost"] = 10
    r = client.post("/procurement/supplier-performance", json=performance_input)
    assert (r.status_code, r.json()["error"]) == (422, "invalid_input")


def test_provider_errors_do_not_leak_details(client, llm_says, performance_input):
    llm_says(RuntimeError("bad key not-a-real-key"))
    r = client.post("/procurement/supplier-performance", json=performance_input)
    assert (r.status_code, r.json()["error"]) == (503, "llm_unavailable")
    assert "not-a-real-key" not in r.text


def test_slow_model_times_out(client, llm_says, monkeypatch, performance_input):
    llm_says("{}")
    monkeypatch.setenv("LLM_TIMEOUT_SECONDS", "1")
    monkeypatch.setattr(core.llm, "call_crewai", lambda *_: time.sleep(2))
    r = client.post("/procurement/supplier-performance", json=performance_input)
    assert (r.status_code, r.json()["error"]) == (503, "llm_unavailable")


def test_sentences_with_unknown_numbers_or_links_are_dropped():
    allowed = allowed_numbers({"price": 146.0, "share": 0.86}, count_up_to=5)
    assert ground("The price is ₹146. Confidence is 86%. 2 of 5 were late.", allowed) == ("The price is ₹146. Confidence is 86%. 2 of 5 were late.", 0)
    assert ground("The price is ₹146. It will fall to ₹120. See www.example.com.", allowed) == ("The price is ₹146.", 2)
