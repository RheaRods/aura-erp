"""FastAPI router for the Trend Analyzer.

The engine runs in three stages so the page can show the agent working, with
real numbers, instead of a spinner:

    1. POST /trends/collect   read every source          -> headlines + per-source status
    2. POST /trends/extract   Trend Spotter (AI)         -> the products named in them
    3. POST /trends/analyze   Trend Judge (AI) + scoring -> cards for the manager

Laravel calls them in order and keeps the result of each one. The AI reads and
judges; every score, quantity and priority is worked out by code, so the same
news always gives the same numbers.

/trends/scan still runs all three in one call, for scripts and tests.

This service never touches the database. Laravel sends the products and the
stock/sales snapshot, and stores whatever comes back. Nothing is ordered.
"""
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from datetime import date as _date

from datetime import datetime, timedelta, timezone

from trends.ai import judge_products, spot_products
from trends.blocklist import block, blocked_categories, blocked_names, is_blocked, list_blocked, unblock
from trends.collectors.news_rss import decide_direction
from trends.models import Signal
from trends.pipeline import DISCLAIMER, NEW_PRODUCT_TEST_QTY, NewProductIdea
from trends.recommend import recommend_existing
from trends.scoring import score_signals
from trends.matching import match_keywords
from trends.events import NewEvent, add_event, list_events, remove_event, update_event
from trends.gather import gather_articles
from trends.matching import load_sample_products
from trends.pipeline import ScanResult, run_scan
from trends.recommend import ProductSnapshot, load_sample_snapshot

router = APIRouter(prefix="/trends", tags=["trends"])


class ProductIn(BaseModel):
    product_id: int
    product_name: str
    brand: Optional[str] = None
    category: Optional[str] = None


class ScanRequest(BaseModel):
    region: str = "Goa"
    products: list[ProductIn] = Field(default_factory=list)
    snapshots: list[ProductSnapshot] = Field(default_factory=list)
    use_sample_data: bool = Field(
        default=False,
        description="Testing only: use the SYNTHETIC demo catalogue and snapshot instead of sending your own.",
    )


@router.post("/scan", response_model=ScanResult)
def scan(request: ScanRequest) -> ScanResult:
    # A plain `def` on purpose: the news collector blocks while it fetches, so
    # FastAPI runs this in a worker thread and the server stays responsive.
    if request.use_sample_data:
        products = load_sample_products()
        snapshots, _ = load_sample_snapshot()
    elif request.products:
        products = [p.model_dump() for p in request.products]
        snapshots = [s.model_dump() for s in request.snapshots]
    else:
        raise HTTPException(
            status_code=400,
            detail="Send 'products' (and 'snapshots'), or set use_sample_data to true for a demo run.",
        )
    return run_scan(region=request.region, products=products, snapshots=snapshots)


# ---- Events calendar (read by the festival collector on the next scan) ----
@router.get("/events")
def get_events():
    return {"events": list_events()}


@router.post("/events", status_code=201)
def post_event(event: NewEvent):
    try:
        return add_event(event)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.delete("/events")
def delete_event(name: str, on: _date):
    if not remove_event(name, on):
        raise HTTPException(status_code=404, detail="Event not found.")
    return {"removed": True}


@router.put("/events")
def put_event(name: str, on: _date, event: NewEvent):
    try:
        return update_event(name, on, event)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc.args[0]))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


# --------------------------------------------------------------------------- #
# The three stages
# --------------------------------------------------------------------------- #

class CollectRequest(BaseModel):
    region: str = "Goa"


@router.post("/collect")
def collect(request: CollectRequest):
    """Stage 1. Read every source. No AI, no judging: raw headlines only."""
    articles, statuses = gather_articles(region=request.region)
    return {
        "region": request.region,
        "articles": articles,
        "sources": statuses,
        "counts": {"articles": len(articles), "sources_ok": sum(1 for s in statuses if s.status == "ok")},
    }


class ExtractRequest(BaseModel):
    articles: list[dict] = Field(default_factory=list)


@router.post("/extract")
def extract(request: ExtractRequest):
    """Stage 2. The Trend Spotter names the products in the headlines."""
    if not request.articles:
        return {"candidates": [], "counts": {"candidates": 0, "blocked": 0}}

    spotted = spot_products(request.articles)
    by_index = {a.get("index"): a for a in request.articles}
    blocked_now = blocked_names()
    blocked_shelves = blocked_categories()

    candidates, blocked_out = [], []
    for p in spotted.products:
        if is_blocked(p.name, blocked_now, category=p.category, categories=blocked_shelves):
            blocked_out.append(p.name)
            continue
        evidence = [by_index[i] for i in p.article_indexes if i in by_index]
        if not evidence:
            continue          # a name with no article behind it is dropped, not shown
        candidates.append({
            "name": p.name,
            "category": p.category,
            "why": p.why,
            "evidence": [{"title": a["title"], "source": a["source"], "url": a.get("url"),
                          "published": a.get("published")} for a in evidence[:8]],
            "sources": sorted({a["source"] for a in evidence}),
            "mentions": len(evidence),
        })

    return {
        "candidates": candidates,
        "blocked_out": blocked_out,
        "counts": {"candidates": len(candidates), "blocked": len(blocked_out)},
    }


class AnalyzeRequest(BaseModel):
    region: str = "Goa"
    candidates: list[dict] = Field(default_factory=list)
    products: list[ProductIn] = Field(default_factory=list)
    snapshots: list[ProductSnapshot] = Field(default_factory=list)


@router.post("/analyze")
def analyze(request: AnalyzeRequest):
    """Stage 3. The Trend Judge keeps what this shop could sell; code does the rest.

    The AI never scores anything. Once it has said which products matter, the
    direction of each one is MEASURED from the dates of its own articles (the
    same 7-day rule the news collector uses), and the score, the match against
    Item Master and the suggested quantity all come from the existing formulas.
    So the same news always gives the same numbers.
    """
    products = [p.model_dump() for p in request.products]
    snapshots = [s.model_dump() for s in request.snapshots]
    shelves = sorted({(p.get("category") or "").strip() for p in products if p.get("category")})
    names = [p["product_name"].lower() for p in products]

    sells_already = [
        c["name"] for c in request.candidates
        if any(c["name"] in n or n in c["name"] for n in names)
    ]

    judged = judge_products(request.candidates, shelves, sells_already)
    by_name = {d.name.lower(): d for d in judged.decisions}

    kept, dropped = [], []
    for c in request.candidates:
        d = by_name.get(c["name"].lower())
        if d is None or not d.keep:
            dropped.append({"name": c["name"], "reason": d.reason if d else "The judge did not answer for this one."})
            continue
        kept.append({**c, "kind": d.kind, "fit": d.fit, "reason": d.reason})

    signals = _signals_from(kept, request.region)
    matched = match_keywords(score_signals(signals, region=request.region), products)
    recommendations = recommend_existing(matched, snapshots)

    reason_for = {k["name"].lower(): k.get("reason", "") for k in kept}
    ideas = [
        NewProductIdea(
            keyword=m.scored.keyword,
            category=m.scored.category,
            score=m.scored.score,
            confidence=m.scored.confidence,
            direction=m.scored.direction,
            evidence=[s.evidence for s in m.scored.signals],
            evidence_urls=[s.url for s in m.scored.signals if s.url],
            data_origins=sorted({s.data_origin for s in m.scored.signals}),
        )
        for m in matched
        if m.status == "new_product_opportunity"
    ]

    return {
        "run_at": datetime.now(timezone.utc),
        "region": request.region,
        "kept": kept,
        "dropped": dropped,
        "shelves": shelves,
        "trends": matched,
        "recommendations": recommendations,
        "new_product_ideas": ideas,
        "why_kept": reason_for,
        "counts": {
            "kept": len(kept),
            "dropped": len(dropped),
            "recommendations": len(recommendations),
            "new_product_ideas": len(ideas),
        },
        "disclaimer": DISCLAIMER,
    }


def _signals_from(kept: list[dict], region: str) -> list[Signal]:
    """One signal per product per source, with the direction measured, not assumed.

      news          counted over two 7-day windows, the documented rule
      google_trends "increasing": Google's Trending Now list is rising searches by definition
      youtube       "unknown": most-watched is attention right now, not a measured rise
    """
    now = datetime.now(timezone.utc)
    today = now.date()
    out: list[Signal] = []

    for c in kept:
        by_source: dict[str, list[dict]] = {}
        for e in c.get("evidence", []):
            by_source.setdefault(e.get("source") or "news", []).append(e)

        for source, items in by_source.items():
            if source == "google_trends":
                direction = "increasing"
            elif source == "youtube":
                direction = "unknown"
            else:
                last7 = prev7 = 0
                for e in items:
                    try:
                        age = (today - datetime.strptime(e["published"], "%Y-%m-%d").date()).days
                    except (KeyError, TypeError, ValueError):
                        continue
                    if 0 <= age < 7:
                        last7 += 1
                    elif 7 <= age < 14:
                        prev7 += 1
                direction = decide_direction(last7, prev7) or "unknown"

            first = items[0]
            out.append(Signal(
                keyword=c["name"],
                category=c.get("fit") or c.get("category"),
                region=region,
                source_type=source,
                source_name={"news": "Google News", "google_trends": "Google Trends - Trending Now (India)",
                             "youtube": "YouTube most popular (India)"}.get(source, source),
                collected_at=now,
                trend_direction=direction,
                evidence=f'"{first.get("title", "")}"'
                         + (f' and {len(items) - 1} more' if len(items) > 1 else ''),
                url=first.get("url"),
                data_origin="real",
            ))
    return out


# --------------------------------------------------------------------------- #
# Blocked list: things the manager never wants suggested again
# --------------------------------------------------------------------------- #

class BlockRequest(BaseModel):
    name: str
    reason: Optional[str] = None
    by: Optional[str] = None
    kind: str = "product"          # "product" or "category"


@router.get("/blocked")
def get_blocked():
    return {"blocked": list_blocked()}


@router.post("/blocked", status_code=201)
def post_blocked(request: BlockRequest):
    try:
        return block(request.name, request.reason, request.by, request.kind)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.delete("/blocked")
def delete_blocked(name: str, kind: Optional[str] = None):
    if not unblock(name, kind):
        raise HTTPException(status_code=404, detail="That name is not on the blocked list.")
    return {"unblocked": True}
