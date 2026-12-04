"""Google Trends "Trending Now" collector (free, no API key).

Reads Google's public Trending Now RSS feed for India
(https://trends.google.com/trending/rss?geo=IN). The feed lists what people
are searching for right now (about 10 items) with an approximate search count
and the news stories behind each one.

How it is used (documented rule, no guessing):
  * An item counts only if its title is a PRODUCT NAME we can recognise with the same word rules
    as the news discovery step (a head word such as chocolate, mushroom, cheese, plus up to 3 words
    before it, from data/discovery.json). Cricket scores and politics are ignored.
  * A search that is on the Trending Now list is rising right now, so direction = "increasing".
  * Evidence is the title, the approximate search count Google gives, and a news link when the feed has one.

Limits (honest):
  * It is a snapshot of right now, not a history. It shows nothing for last week.
  * Only about 10 searches per country are listed, so a product trend can easily be missing.
  * Only searches that look like a product are kept; the matching is by word rules, not understanding.

Test it LIVE from the agents folder (needs internet):
    python -m trends.collectors.google_trends
"""
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Callable, Optional

from trends.collectors.discovery import _load_settings, extract_phrases
from trends.models import Signal, SourceStatus

FEED_URL = "https://trends.google.com/trending/rss?geo=IN"
SOURCE_NAME = "Google Trends - Trending Now (India)"
REQUEST_TIMEOUT_SECONDS = 10
HT = "{https://trends.google.com/trending/rss}"


def fetch_feed() -> str:
    request = urllib.request.Request(FEED_URL, headers={"User-Agent": "Mozilla/5.0 (AURA trend analyzer)"})
    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
        return response.read().decode("utf-8", errors="replace")


def parse_items(xml_text: str) -> list:
    """[{title, traffic, link, news:[{title,url}]}] from the Trending Now XML."""
    items = []
    for item in ET.fromstring(xml_text).iter("item"):
        title = (item.findtext("title") or "").strip()
        if not title:
            continue
        news = [
            {"title": (n.findtext(f"{HT}news_item_title") or "").strip(), "url": (n.findtext(f"{HT}news_item_url") or "").strip()}
            for n in item.findall(f"{HT}news_item")
        ]
        items.append({
            "title": title,
            "traffic": (item.findtext(f"{HT}approx_traffic") or "").strip(),
            "link": (item.findtext("link") or "").strip(),
            "news": [n for n in news if n["title"]],
        })
    return items


def collect_google_trends_signals(
    region: str = "Goa",
    fetch: Callable[[], str] = fetch_feed,
    now: Optional[datetime] = None,
) -> tuple:
    now = now or datetime.now(timezone.utc)
    try:
        items = parse_items(fetch())
        cfg = _load_settings()
    except Exception as exc:
        return [], SourceStatus(source="google_trends", status="failed", error=f"{type(exc).__name__}: {exc}")

    signals, seen = [], set()
    for it in items:
        phrases = extract_phrases(it["title"], cfg)
        if not phrases:
            continue
        keyword = max(phrases, key=lambda p: (len(p.split()), len(p)))   # the most specific name
        if keyword in seen:
            continue
        seen.add(keyword)
        head = cfg["_alias_to_head"].get(keyword.split()[-1].replace(" ", "_")) or cfg["_alias_to_head"].get(keyword.split()[-1])
        category = cfg["head_words"].get(head, {}).get("category") if head else None
        news = it["news"][0] if it["news"] else None
        traffic = f" (about {it['traffic']} searches)" if it["traffic"] else ""
        signals.append(
            Signal(
                keyword=keyword,
                category=category,
                region="India",
                source_type="google_trends",
                source_name=SOURCE_NAME,
                collected_at=now,
                trend_direction="increasing",
                evidence=f"\"{it['title']}\" is on Google's Trending Now list for India{traffic}."
                         + (f" Story: \"{news['title']}\"" if news else ""),
                url=(news["url"] if news and news["url"] else it["link"] or None),
                data_origin="real",
            )
        )
    return signals, SourceStatus(
        source="google_trends", status="ok", signals_found=len(signals),
        detail=f"{len(items)} trending searches read, {len(signals)} look like products",
    )


if __name__ == "__main__":
    found, status = collect_google_trends_signals()
    print(status.model_dump_json())
    for s in found:
        print(f"{s.trend_direction:<10} | {s.keyword:<30} | {s.evidence}")
