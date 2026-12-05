"""Stage 1 of a run: collect raw headlines from every source.

The page shows each source finishing with its real count, so the manager can
see the agent working instead of staring at a spinner.

This stage reads only. It names no products and judges nothing: the Trend
Spotter agent does that in stage 2, from the titles collected here.

One source failing never stops a run. Each one reports ok / skipped / failed
and the rest carry on.
"""
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from trends.collectors.discovery import SETTINGS_FILE
from trends.collectors.google_trends import fetch_feed, parse_items
from trends.collectors.news_rss import fetch_rss, parse_articles
from trends.collectors.youtube import collect_youtube_articles
from trends.models import SourceStatus

MAX_PER_QUERY = 12          # newest few per search, so one noisy topic cannot fill the list
MAX_ARTICLES = 150
NEWS_WORKERS = 6            # the searches just wait on the network, so run them together


def _queries() -> list[str]:
    return json.loads(Path(SETTINGS_FILE).read_text(encoding="utf-8")).get("queries", [])


def _news_articles() -> tuple[list[dict], SourceStatus]:
    queries = _queries()
    if not queries:
        return [], SourceStatus(source="news", status="unavailable", detail="No search queries configured.")

    def one(query: str) -> list[dict]:
        try:
            found = parse_articles(fetch_rss(query))
        except Exception:
            return []
        found.sort(key=lambda a: a["published"], reverse=True)
        return [
            {"title": a["title"], "source": "news", "url": a["link"],
             "published": a["published"].strftime("%Y-%m-%d"), "via": query}
            for a in found[:MAX_PER_QUERY]
        ]

    with ThreadPoolExecutor(max_workers=NEWS_WORKERS) as pool:
        batches = list(pool.map(one, queries))

    articles = [a for batch in batches for a in batch]
    worked = sum(1 for b in batches if b)
    if not articles:
        return [], SourceStatus(source="news", status="failed",
                                error="No articles came back from any search. Check the internet connection.")
    return articles, SourceStatus(
        source="news", status="ok", signals_found=len(articles),
        detail=f"{worked} of {len(queries)} searches answered, {len(articles)} headlines read",
    )


def _google_trends_articles() -> tuple[list[dict], SourceStatus]:
    try:
        items = parse_items(fetch_feed())
    except Exception as exc:
        return [], SourceStatus(source="google_trends", status="failed", error=f"{type(exc).__name__}: {exc}")

    articles = []
    for it in items:
        story = it["news"][0] if it.get("news") else None
        articles.append({
            "title": it["title"] if not story else f"{it['title']} - {story['title']}",
            "source": "google_trends",
            "url": (story or {}).get("url") or it.get("link") or None,
            "published": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "via": f"searched about {it['traffic']} times" if it.get("traffic") else "trending search",
        })
    return articles, SourceStatus(
        source="google_trends", status="ok", signals_found=len(articles),
        detail=f"{len(articles)} searches trending in India right now",
    )


def gather_articles(region: str = "Goa") -> tuple[list[dict], list[SourceStatus]]:
    """Every source, in parallel. Returns numbered articles plus one status each."""
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs = [pool.submit(f) for f in (_news_articles, _google_trends_articles, collect_youtube_articles)]
        results = []
        for job in jobs:
            try:
                results.append(job.result())
            except Exception as exc:
                results.append(([], SourceStatus(source="unknown", status="failed",
                                                 error=f"{type(exc).__name__}: {exc}")))

    articles: list[dict] = []
    statuses: list[SourceStatus] = []
    seen: set[str] = set()
    for found, status in results:
        statuses.append(status)
        for a in found:
            key = " ".join(a["title"].lower().split())
            if key in seen:
                continue
            seen.add(key)
            articles.append(a)

    articles = articles[:MAX_ARTICLES]
    for i, a in enumerate(articles):
        a["index"] = i
    return articles, statuses


if __name__ == "__main__":
    found, statuses = gather_articles()
    for s in statuses:
        print(s.model_dump_json())
    print(f"\n{len(found)} headlines\n")
    for a in found[:20]:
        print(f"  [{a['index']:>3}] {a['source']:<14} {a['title'][:80]}")
