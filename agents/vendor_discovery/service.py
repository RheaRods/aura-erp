import os
import re
from .cache import TTLCache
from .extract import candidate_from_result
from .filtering import apply_exclusions
from .normalize import norm_name
from .places import home, nearby_places
from .sample import sample_candidates
from .schemas import Candidate, SearchRequest, SearchResponse
from .tavily_client import TavilyClient, TavilyError

_cache = TTLCache()
_RANK = {"local": 0, "goa": 1, "nearby": 2, "india": 3, None: 4}
NOT_SET_UP = "Search is not set up yet."


def build_stages(req: SearchRequest) -> list[tuple[str, str]]:
    """(area, query) from nearest to farthest. Tavily has no 'near me' option, so the town goes in the query.
    All India is added only when the manager asked for a wider search."""
    p = " ".join(x for x in [req.brand, req.product_name] if x)
    town, state = home()
    base = f"{p} wholesale supplier distributor"
    stages = [
        ("local", f"{base} {town} {state}"),
        ("goa", f"{base} {state}"),
        ("nearby", f"{base} {' '.join(nearby_places())}"),
    ]
    if req.wider:
        stages.append(("india", f"{base} India"))
    return stages


def _mode() -> str:
    """'sample' only when VENDOR_SEARCH_MODE=sample (testing on a PC). 'tavily' with a key. Else 'off': no fake vendors."""
    if os.getenv("VENDOR_SEARCH_MODE", "").lower() == "sample":
        return "sample"
    return "tavily" if os.getenv("TAVILY_API_KEY") else "off"


def _key(c: Candidate) -> tuple:
    """Same company = same website; a marketplace company page has none, so use name + phone."""
    if c.domain:
        return ("d", c.domain)
    return ("n", norm_name(c.name), re.sub(r"\D", "", c.phone or ""))


def _merge(cands: list[Candidate]) -> list[Candidate]:
    """One candidate per company; keep the one with the most facts and pool the source URLs."""
    best: dict[tuple, Candidate] = {}
    for c in cands:
        k = _key(c)
        cur = best.get(k)
        if cur is None:
            best[k] = c
            continue
        urls = list(dict.fromkeys(cur.evidence.source_urls + c.evidence.source_urls))
        keep = c if _richness(c) > _richness(cur) else cur
        if cur.evidence.nearness and _RANK[cur.evidence.nearness] < _RANK[keep.evidence.nearness]:
            keep.evidence.nearness = cur.evidence.nearness      # keep the nearest place it was found in
        keep.evidence.source_urls = urls
        best[k] = keep
    return list(best.values())


def _richness(c: Candidate) -> int:
    e = c.evidence
    return sum([c.quoted_price is not None, bool(e.delivery_info), e.rating is not None, bool(e.certifications),
                bool(c.phone), bool(c.email)])


def _order(c: Candidate):
    """Nearest first, then the ones with most facts."""
    return (_RANK[c.evidence.nearness], -_richness(c), c.name)


def search_vendors(req: SearchRequest, client: TavilyClient | None = None) -> SearchResponse:
    mode = _mode() if client is None else "tavily"
    if mode == "off":
        return SearchResponse(status="not_configured", source="none", candidates=[], message=NOT_SET_UP)
    if mode == "sample":
        raw, src, searched = sample_candidates(req.product_name, req.city), "sample", ["local", "goa"]
        kept, dropped = apply_exclusions(raw, req.exclude)
        kept = sorted(kept, key=_order)[: req.max_results]
    else:
        src, searched, found = "tavily", [], []
        use_cache = client is None
        client = client or TavilyClient(os.environ["TAVILY_API_KEY"])
        kept, dropped = [], 0
        for area, q in build_stages(req):
            cands = _cache.get(q) if use_cache else None
            if cands is None:
                cands = []
                for res in client.search(q):          # TavilyError propagates; the route turns it into a 502
                    c = candidate_from_result(res, req.product_name, req.brand, None, area)
                    if c:
                        cands.append(c)
                if use_cache:
                    _cache.set(q, cands)
            searched.append(area)
            found = _merge(found + [c.model_copy(deep=True) for c in cands])
            # exclusion happens AFTER the cache, so a cached search can serve a round-2 request with a bigger list
            kept, dropped = apply_exclusions(found, req.exclude)
            if not req.wider and len(kept) >= req.max_results:
                break                                  # enough vendors close by: don't spend more credits
        kept = sorted(kept, key=_order)[: req.max_results]
    if not kept:
        return SearchResponse(status="none_eligible", source=src, candidates=[], filtered_out=dropped, searched=searched,
                              message="No eligible vendors found. Try \"Search wider\" or add a vendor manually.")
    return SearchResponse(status="ok", source=src, candidates=kept, filtered_out=dropped, searched=searched)
