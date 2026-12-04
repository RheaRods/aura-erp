"""One full trend scan: collect -> score -> match -> recommend.

Pure function: JSON in, JSON out. It never touches the database, never orders
anything and never changes stock. Laravel sends the products and the
stock/sales snapshot, and stores whatever comes back.
"""
from datetime import date, datetime, timezone
from typing import Callable, Optional

from pydantic import BaseModel

from trends.collectors.discovery import collect_discovery_signals
from trends.collectors.google_trends import collect_google_trends_signals
from trends.collectors.festivals import collect_festival_signals
from trends.collectors.news_rss import collect_news_signals
from trends.matching import MatchedKeyword, match_keywords
from trends.models import Signal, SourceStatus
from trends.recommend import Recommendation, recommend_existing
from trends.scoring import score_signals

# A new product has no sales history, so any starter quantity is a placeholder, not a forecast.
NEW_PRODUCT_TEST_QTY = 20

Collector = Callable[..., tuple[list[Signal], SourceStatus]]

DISCLAIMER = (
    "Suggestions only. Nothing is ordered, no purchase order is drafted and stock is not changed. "
    "A person must approve, edit or reject each item. News volume is a weak proxy for demand."
)


class NewProductIdea(BaseModel):
    keyword: str
    score: int
    confidence: str
    direction: str
    evidence: list[str]
    evidence_urls: list[str]
    data_origins: list[str]
    suggested_test_qty: int = NEW_PRODUCT_TEST_QTY   # illustrative starter quantity, subject to review
    category: Optional[str] = None
    status: str = "Pending"   # no product_id, SKU or supplier until a person approves


class ScanResult(BaseModel):
    run_at: datetime
    region: str
    source_statuses: list[SourceStatus]
    trends: list[MatchedKeyword]
    recommendations: list[Recommendation]
    new_product_ideas: list[NewProductIdea]
    disclaimer: str = DISCLAIMER


def run_scan(
    region: str,
    products: list[dict],
    snapshots: list[dict],
    today: Optional[date] = None,
    collectors: Optional[list[Collector]] = None,
) -> ScanResult:
    today = today or date.today()
    collectors = collectors or [collect_festival_signals, collect_news_signals, collect_discovery_signals, collect_google_trends_signals]

    signals: list[Signal] = []
    statuses: list[SourceStatus] = []
    for collect in collectors:
        try:
            found, status = collect(region=region)
        except Exception as exc:  # a collector must never take the whole scan down
            found, status = [], SourceStatus(source=getattr(collect, "__name__", "unknown"), status="failed", error=f"{type(exc).__name__}: {exc}")
        signals.extend(found)
        statuses.append(status)

    matched = match_keywords(score_signals(signals, region=region), products)
    recommendations = recommend_existing(matched, snapshots, today=today)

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
    return ScanResult(
        run_at=datetime.now(timezone.utc),
        region=region,
        source_statuses=statuses,
        trends=matched,
        recommendations=recommendations,
        new_product_ideas=ideas,
    )