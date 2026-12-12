import os
from .cache import TTLCache
from .extract import candidate_from_result
from .filtering import apply_exclusions
from .sample import sample_candidates
from .schemas import Candidate, SearchRequest, SearchResponse
from .tavily_client import TavilyClient, TavilyError

_cache = TTLCache()


def build_queries(req: SearchRequest) -> list[str]:
    p = " ".join(x for x in [req.brand, req.product_name] if x)
    where = f" {req.city}" if req.city else ""
    return [
        f"{p} wholesaler distributor dealer{where}",
        f"{p} bulk supplier stockist price list{where}",
        f"{p} B2B wholesale FSSAI GST delivery{where}",
    ]


def _mode() -> str:
    """'sample' if VENDOR_SEARCH_MODE=sample or there is no key; otherwise 'tavily'."""
    if os.getenv("VENDOR_SEARCH_MODE", "").lower() == "sample" or not os.getenv("TAVILY_API_KEY"):
        return "sample"
    return "tavily"


def _merge_by_domain(cands: list[Candidate]) -> list[Candidate]:
    """One candidate per website; keep the one with the most facts and pool the source URLs."""
    best: dict[str, Candidate] = {}
    for c in cands:
        cur = best.get(c.domain)
        if cur is None:
            best[c.domain] = c
            continue
        urls = list(dict.fromkeys(cur.evidence.source_urls + c.evidence.source_urls))
        keep = c if _richness(c) > _richness(cur) else cur
        keep.evidence.source_urls = urls
        best[c.domain] = keep
    return list(best.values())


def _richness(c: Candidate) -> int:
    e = c.evidence
    return sum([c.quoted_price is not None, bool(e.delivery_info), e.rating is not None, bool(e.certifications),
                bool(c.phone), bool(c.email)])


def search_vendors(req: SearchRequest, client: TavilyClient | None = None) -> SearchResponse:
    mode = _mode() if client is None else "tavily"
    if mode == "sample":
        raw, src = sample_candidates(req.product_name, req.city), "sample"
    else:
        key = (req.product_name.lower(), (req.brand or "").lower(), (req.city or "").lower())
        raw = _cache.get(key) if client is None else None
        if raw is None:
            client = client or TavilyClient(os.environ["TAVILY_API_KEY"])
            found: list[Candidate] = []
            for q in build_queries(req):
                for res in client.search(q):          # TavilyError propagates; the route turns it into a 502
                    c = candidate_from_result(res, req.product_name, req.brand, req.city)
                    if c:
                        found.append(c)
            raw = _merge_by_domain(found)
            if _mode() == "tavily" and os.getenv("TAVILY_API_KEY"):
                _cache.set(key, raw)
        src = "tavily"

    # exclusion happens AFTER the cache, so a cached search can serve a round-2 request with a bigger list
    kept, dropped = apply_exclusions(raw, req.exclude)
    kept = sorted(kept, key=lambda c: (-_richness(c), c.name))[: req.max_results]
    if not kept:
        return SearchResponse(status="none_eligible", source=src, candidates=[], filtered_out=dropped,
                              message="No eligible vendors found. Revise the search or add a vendor manually.")
    return SearchResponse(status="ok", source=src, candidates=kept, filtered_out=dropped)
