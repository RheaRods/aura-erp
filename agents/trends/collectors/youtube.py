"""YouTube "most popular in India" collector (free key, no billing).

What people are watching right now is a real social signal, and unlike
Instagram it has a public API anyone can check. One call per scan:

    GET /youtube/v3/videos?part=snippet&chart=mostPopular&regionCode=IN

That costs about 1 unit of the free 10,000 a day, so a scan every few minutes
would still never run out.

This returns RAW VIDEO TITLES, not products. The Trend Spotter agent reads the
titles and names the products in them, because a title like "I tried the viral
Dubai chocolate" needs reading, not pattern matching.

Honest limits:
  * most-popular is all of India and every subject, so most titles are music,
    film and comedy. Only a few will ever be about food.
  * a view count is attention, not buying.
  * no key set = this source reports "skipped" and the scan carries on.

Test it from the agents folder:
    python -m trends.collectors.youtube
"""
import json
import os
import urllib.parse
import urllib.request
from typing import Callable, Optional

from trends.models import SourceStatus

API_URL = "https://www.googleapis.com/youtube/v3/videos"
SOURCE_NAME = "YouTube most popular (India)"
REQUEST_TIMEOUT_SECONDS = 10
MAX_RESULTS = 50


def _key() -> str:
    return (os.getenv("YOUTUBE_API_KEY") or "").strip()


def fetch_popular(region_code: str = "IN", key: Optional[str] = None) -> dict:
    params = {
        "part": "snippet",
        "chart": "mostPopular",
        "regionCode": region_code,
        "maxResults": str(MAX_RESULTS),
        "key": key or _key(),
    }
    request = urllib.request.Request(
        f"{API_URL}?{urllib.parse.urlencode(params)}",
        headers={"User-Agent": "AURA ERP trend analyzer"},
    )
    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
        return json.loads(response.read().decode("utf-8", errors="replace"))


def parse_videos(payload: dict) -> list[dict]:
    """[{title, channel, url}] - the title is what the AI reads."""
    out = []
    for item in payload.get("items", []):
        snippet = item.get("snippet") or {}
        title = (snippet.get("title") or "").strip()
        if not title:
            continue
        out.append({
            "title": title,
            "channel": (snippet.get("channelTitle") or "").strip(),
            "url": f"https://www.youtube.com/watch?v={item.get('id', '')}",
            "published": (snippet.get("publishedAt") or "")[:10],
        })
    return out


def collect_youtube_articles(
    region: str = "Goa",
    fetch: Callable[[], dict] = None,
) -> tuple[list[dict], SourceStatus]:
    """Raw titles for the Trend Spotter, plus whether the source worked."""
    if fetch is None and not _key():
        return [], SourceStatus(
            source="youtube",
            status="unavailable",
            detail="No YOUTUBE_API_KEY in agents/.env, so YouTube was not read.",
        )
    try:
        payload = fetch() if fetch else fetch_popular()
        videos = parse_videos(payload)
    except Exception as exc:
        return [], SourceStatus(source="youtube", status="failed", error=f"{type(exc).__name__}: {exc}")

    articles = [
        {"title": v["title"], "source": "youtube", "url": v["url"], "published": v["published"], "via": v["channel"]}
        for v in videos
    ]
    return articles, SourceStatus(
        source="youtube",
        status="ok",
        signals_found=len(articles),
        detail=f"{len(articles)} most-watched videos in India read",
    )


if __name__ == "__main__":
    found, status = collect_youtube_articles()
    print(status.model_dump_json())
    for a in found[:15]:
        print(f"  {a['title'][:90]}")
