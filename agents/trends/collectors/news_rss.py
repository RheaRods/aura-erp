"""News collector (Google News RSS search, no API key).

For each watch keyword it fetches recent headlines and counts how many were
published in the last 7 days versus the 7 days before. Rule (documented, not arbitrary):

  fewer than 3 articles in 14 days          -> no signal (too little news to judge)
  last 7 days >= 3 and >= 1.5 x previous 7  -> "increasing"
  previous 7 days >= 3 and last 7 days == 0
     or last 7 days <= 0.5 x previous 7     -> "decreasing"
  otherwise                                 -> "stable"

Relevance filter (added after the first live run): a headline only counts if it
names the product as a whole word, and for price searches also uses a price/supply word.

Important limits:
  * News volume is a weak proxy for demand. Price or supply news is NOT demand.
  * If a request fails it is reported in the status. Nothing is invented.
  * Uses only the Python standard library (no new packages).
  * Please check Google's terms for RSS use before relying on this commercially.

Test it LIVE from the agents folder (needs internet):
    python -m trends.collectors.news_rss
"""
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Callable, Optional

from trends.models import Signal, SourceStatus

KEYWORD_FILE = Path(__file__).resolve().parent.parent / "data" / "watch_keywords.json"
SOURCE_NAME = "Google News RSS search"
MIN_ARTICLES = 3
REQUEST_TIMEOUT_SECONDS = 10
PAUSE_BETWEEN_REQUESTS_SECONDS = 0.5


def fetch_rss(query: str) -> str:
    """Download the RSS XML for one search query (last 14 days, India edition)."""
    url = (
        "https://news.google.com/rss/search?q="
        + urllib.parse.quote(f"{query} when:14d")
        + "&hl=en-IN&gl=IN&ceid=IN:en"
    )
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (AURA trend analyzer)"})
    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
        return response.read().decode("utf-8", errors="replace")


def parse_articles(xml_text: str) -> list[dict]:
    """Turn RSS XML into [{title, link, published}] (skips items with no usable date)."""
    articles = []
    for item in ET.fromstring(xml_text).iter("item"):
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        try:
            published = parsedate_to_datetime(item.findtext("pubDate") or "")
        except (TypeError, ValueError):
            continue
        if published.tzinfo is None:
            published = published.replace(tzinfo=timezone.utc)
        if title and link:
            articles.append({"title": title, "link": link, "published": published})
    return articles


PRICE_WORDS = r"(price|prices|rate|rates|cost|costs|hike|surge|rise|rises|fall|falls|drop|demand|sales|supply|shortage|export|exports|import|imports|duty|msp|inflation)"


def is_relevant(title: str, keyword: str, query: str) -> bool:
    """Headline must actually mention the product (whole word, plural allowed).
    If the search was a price search, it must also use a price/supply word.
    This removes noise such as 'tea stall shooting' for 'tea price India'."""
    text = title.lower()
    stem = re.escape(keyword.lower().rstrip("s"))
    if not re.search(rf"\b{stem}s?\b", text):
        return False
    if "price" in query.lower() and not re.search(rf"\b{PRICE_WORDS}\b", text):
        return False
    return True


def decide_direction(last7: int, prev7: int) -> Optional[str]:
    """The documented rule above. Returns None when there is too little news."""
    if last7 + prev7 < MIN_ARTICLES:
        return None
    if last7 >= 3 and last7 >= 1.5 * prev7:
        return "increasing"
    if (prev7 >= 3 and last7 == 0) or (prev7 >= 3 and last7 <= 0.5 * prev7):
        return "decreasing"
    return "stable"


def collect_news_signals(
    region: str = "Goa",
    fetch: Callable[[str], str] = fetch_rss,
    now: Optional[datetime] = None,
    pause: float = PAUSE_BETWEEN_REQUESTS_SECONDS,
) -> tuple[list[Signal], SourceStatus]:
    now = now or datetime.now(timezone.utc)
    try:
        watch = json.loads(KEYWORD_FILE.read_text(encoding="utf-8"))["keywords"]
    except Exception as exc:
        return [], SourceStatus(source="news_rss", status="failed", error=f"watch list: {exc}")

    watch = [w for w in watch if w["region"] in (region, "India")]
    signals: list[Signal] = []
    failed: list[str] = []
    checked = 0
    for i, entry in enumerate(watch):
        if i and pause:
            time.sleep(pause)
        try:
            all_articles = parse_articles(fetch(entry["query"]))
            articles = [a for a in all_articles if is_relevant(a["title"], entry["keyword"], entry["query"])]
        except Exception as exc:
            failed.append(f"{entry['query']}: {type(exc).__name__}")
            continue
        checked += 1
        week_ago, two_weeks_ago = now - timedelta(days=7), now - timedelta(days=14)
        last7 = [a for a in articles if a["published"] >= week_ago]
        prev7 = [a for a in articles if two_weeks_ago <= a["published"] < week_ago]
        direction = decide_direction(len(last7), len(prev7))
        if direction is None:
            continue
        newest = max(last7 or prev7, key=lambda a: a["published"])
        signals.append(
            Signal(
                keyword=entry["keyword"],
                category=entry.get("category"),
                region=entry["region"],
                source_type="news",
                source_name=SOURCE_NAME,
                collected_at=now,
                trend_direction=direction,
                evidence=(
                    f"{len(last7)} relevant news article(s) in the last 7 days vs {len(prev7)} in the 7 days before "
                    f"(search: '{entry['query']}', {len(all_articles)} fetched, {len(articles)} relevant). "
                    f"Latest: \"{newest['title']}\""
                ),
                url=newest["link"],
                data_origin="real",
            )
        )

    detail = f"{checked} of {len(watch)} searches completed"
    if watch and checked == 0:
        return [], SourceStatus(source="news_rss", status="failed", error="; ".join(failed), detail=detail)
    return signals, SourceStatus(
        source="news_rss",
        status="ok",
        signals_found=len(signals),
        error="; ".join(failed) or None,
        detail=detail,
    )


if __name__ == "__main__":
    found, status = collect_news_signals()
    print(status.model_dump_json())
    for s in found:
        print(f"{s.trend_direction:<10} | {s.keyword:<16} | {s.evidence}\n           {s.url}")