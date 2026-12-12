import json
import httpx
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from core.security import require_token
from vendor_discovery.extract import candidate_from_result, extract_evidence
from vendor_discovery.filtering import apply_exclusions
from vendor_discovery.normalize import domain_of, norm_name
from vendor_discovery.router import router
from vendor_discovery.schemas import ExcludedVendor, SearchRequest
from vendor_discovery.service import search_vendors
from vendor_discovery.tavily_client import TavilyClient, TavilyError


def res(url, title, content):
    return {"url": url, "title": title, "content": content}


GOOD = res("https://www.goafoods.example/choc", "Goa Foods Pvt Ltd | Dark Chocolate Bar wholesale",
           "Dark Chocolate Bar at Rs. 1,180.50 per carton. Delivery within 2-3 days. Rated 4.3/5. FSSAI and ISO 22000 certified. Call 98765 43210 or sales@goafoods.example")


def test_domain_and_name_normalisation():
    assert domain_of("https://www.Example.com/a?b=1") == "example.com"
    assert domain_of("Example.com") == "example.com"
    assert domain_of("not a url") is None
    assert norm_name("Goa Foods Pvt. Ltd.") == norm_name("goa foods")


def test_extraction_only_fills_what_the_text_says():
    ev = extract_evidence(GOOD["content"], GOOD["url"])
    assert ev.listed_price == 1180.5 and ev.rating == 4.3
    assert "2-3 days" in ev.delivery_info
    assert set(ev.certifications) == {"FSSAI", "ISO 22000"}
    assert ev.source_urls == [GOOD["url"]]


def test_no_facts_means_none_not_a_guess():
    ev = extract_evidence("We sell many things. Contact us today.", "https://x.example")
    assert ev.listed_price is None and ev.rating is None and ev.delivery_info is None and ev.certifications == []


def test_non_vendor_pages_are_dropped():
    assert candidate_from_result(res("https://en.wikipedia.org/wiki/Chocolate", "Chocolate", "x"), "chocolate", None, None) is None
    assert candidate_from_result(res("https://www.youtube.com/watch?v=1", "vid", "x"), "chocolate", None, None) is None


def test_candidate_fields():
    c = candidate_from_result(GOOD, "Dark Chocolate Bar", None, "Goa")
    assert c.name == "Goa Foods Pvt Ltd" and c.domain == "goafoods.example"
    assert c.quoted_price == 1180.5 and c.product_match_score == "high"
    assert c.phone and c.email == "sales@goafoods.example" and c.is_sample is False


def test_exclusion_by_domain_and_by_name():
    c = candidate_from_result(GOOD, "Dark Chocolate Bar", None, None)
    kept, dropped = apply_exclusions([c], [ExcludedVendor(website="http://goafoods.example/about")])
    assert kept == [] and dropped == 1
    kept, dropped = apply_exclusions([c], [ExcludedVendor(name="GOA FOODS Private Limited")])
    assert kept == [] and dropped == 1
    kept, dropped = apply_exclusions([c], [ExcludedVendor(name="Other Vendor", website="other.example")])
    assert len(kept) == 1 and dropped == 0


class FakeClient:
    def __init__(self, results): self.results, self.calls = results, 0
    def search(self, q, max_results=8):
        self.calls += 1
        return self.results


def req(**kw):
    return SearchRequest(request_id="r1", product_name="Dark Chocolate Bar", **kw)


def test_same_site_found_by_three_queries_is_one_candidate():
    out = search_vendors(req(), client=FakeClient([GOOD]))
    assert out.status == "ok" and out.source == "tavily" and len(out.candidates) == 1
    assert out.candidates[0].evidence.source_urls == [GOOD["url"]]


def test_all_excluded_gives_none_eligible():
    out = search_vendors(req(exclude=[ExcludedVendor(website="goafoods.example")]), client=FakeClient([GOOD]))
    assert out.status == "none_eligible" and out.candidates == [] and out.filtered_out == 1
    assert "No eligible vendors found" in out.message


def test_sample_mode_without_key_is_flagged(monkeypatch):
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    out = search_vendors(req())
    assert out.source == "sample" and out.candidates and all(c.is_sample for c in out.candidates)
    assert all(c.domain.endswith(".invalid") for c in out.candidates)


def test_sample_mode_still_honours_exclusions(monkeypatch):
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    out = search_vendors(req(exclude=[ExcludedVendor(website="sample-wholesale.invalid")]))
    assert "sample-wholesale.invalid" not in [c.domain for c in out.candidates]


def test_tavily_client_uses_basic_depth_and_bearer_key():
    seen = {}
    def handler(request: httpx.Request):
        seen["body"] = json.loads(request.content); seen["auth"] = request.headers["authorization"]
        return httpx.Response(200, json={"results": [GOOD]})
    out = TavilyClient("KEY", transport=httpx.MockTransport(handler)).search("q")
    assert seen["body"]["search_depth"] == "basic" and seen["auth"] == "Bearer KEY" and out == [GOOD]


def test_tavily_http_error_raises():
    t = httpx.MockTransport(lambda r: httpx.Response(429))
    with pytest.raises(TavilyError):
        TavilyClient("KEY", transport=t).search("q")


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("AGENTS_API_TOKEN", "secret")
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    # Same wiring as main.py: the shared token guards the whole app.
    app = FastAPI(dependencies=[Depends(require_token)]); app.include_router(router)
    return TestClient(app)

BODY = {"request_id": "r1", "product_name": "Dark Chocolate Bar", "exclude": []}


def test_route_requires_token(api):
    assert api.post("/vendor-discovery/search", json=BODY).status_code == 401
    assert api.post("/vendor-discovery/search", json=BODY, headers={"Authorization": "Bearer wrong"}).status_code == 401


def test_route_works_with_token(api):
    r = api.post("/vendor-discovery/search", json=BODY, headers={"Authorization": "Bearer secret"})
    assert r.status_code == 200 and r.json()["source"] == "sample"


def test_route_rejects_bad_input(api):
    r = api.post("/vendor-discovery/search", json={"request_id": "r1", "product_name": "x"}, headers={"Authorization": "Bearer secret"})
    assert r.status_code == 422


def test_route_turns_tavily_failure_into_502(api, monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", "k")
    def boom(*a, **k): raise TavilyError("Tavily returned HTTP 500")
    monkeypatch.setattr("vendor_discovery.router.search_vendors", boom)
    r = api.post("/vendor-discovery/search", json=BODY, headers={"Authorization": "Bearer secret"})
    assert r.status_code == 502
    assert r.json()["detail"]["error"] == "search_failed"


def test_retail_shops_and_articles_are_not_vendors():
    from vendor_discovery.extract import candidate_from_result
    assert candidate_from_result(res("https://www.swiggy.com/x", "Buy Amul Butter Online", "Amul butter 200 g Rs 120"), "Amul butter", None, None) is None
    assert candidate_from_result(res("https://gharstuff.com/a", "Amul Butter 2026: Ingredients, Nutrition Facts", "all about butter"), "Amul butter", None, None) is None
    assert candidate_from_result(res("https://shop.example/b", "Buy Amul Butter Online at best price", "Rs 120 each"), "Amul butter", None, None) is None
    assert candidate_from_result(res("https://abc-distributors.example/b", "Buy Amul Butter Online", "Wholesale distributor of Amul butter, bulk orders"), "Amul butter", None, None) is not None
