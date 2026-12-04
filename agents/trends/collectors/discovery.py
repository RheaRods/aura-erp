"""News DISCOVERY collector: finds products that are trending in the news, even
ones we do not stock and nobody told us to watch.

How it works (no AI key, no guessing, every claim has a headline and a link):

  1. Search Google News RSS with the discovery queries in data/discovery.json.
  2. From each real headline, pick out product names: a "head word" such as
     chocolate or mushroom plus up to 3 words before it
     ("Dubai pistachio kunafa chocolate").
  3. Count how many DIFFERENT articles mention each name.
  4. Keep names found in at least 3 articles. If a longer, more specific name
     (starting or ending with a shorter one) covers most of its articles, keep
     only the longer one.
  5. Direction uses the same documented rule as the watch-list news collector:
     last 7 days versus the 7 days before (see news_rss.decide_direction).

The name is later compared with your Item Master (matching.py): a name that is
not in your inventory becomes a NEW PRODUCT idea, a name that is becomes an
inventory product that is trending.

Limits (honest):
  * Needs the product to be covered by NEWS. Instagram itself is not read.
  * Only head words listed in data/discovery.json are recognised. Add more there.
  * News volume is a weak proxy for demand, and a headline can mention a product
    without it really trending. A person must still approve.
  * Phrases are cut out of headlines by word rules, so an odd phrase can appear.
    Every one comes with the headlines it was found in.

Test it LIVE from the agents folder (needs internet):
    python -m trends.collectors.discovery
"""
import json
import re
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Optional

from trends.collectors.news_rss import decide_direction, fetch_rss, parse_articles
from trends.models import Signal, SourceStatus

SETTINGS_FILE = Path(__file__).resolve().parent.parent / "data" / "discovery.json"
SOURCE_NAME = "Google News RSS discovery"
MIN_ARTICLES = 3            # a name must appear in at least this many different articles
MAX_MODIFIERS = 3           # words allowed before the head word
SUPPRESS_RATIO = 0.3        # a longer name replaces a shorter one if it has >= 30% of its articles
MAX_CANDIDATES = 15         # keep the strongest few
PAUSE_BETWEEN_REQUESTS_SECONDS = 0.5

_TOKEN = re.compile(r"[a-z0-9]+(?:['’][a-z]+)?")
_BREAKS = re.compile(r"[:;,|()\[\]\"“”!?.…–—/]+")


def _load_settings() -> dict:
    raw = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
    heads, alias_to_head = raw["head_words"], {}
    for head, info in heads.items():
        alias_to_head[head] = head
        for alias in info.get("aliases", []):
            alias_to_head[alias] = head
    raw["_alias_to_head"] = alias_to_head
    raw["_generic"] = set(raw["generic_words"])
    raw["_stop"] = set(raw["stopwords"])
    raw["_standalone"] = set(raw["standalone_words"])
    return raw


def clean_title(title: str, multiword_heads: list) -> str:
    """Lowercase, drop the ' - Publisher' tail, split hyphenated words, join two-word heads."""
    text = title.strip()
    if " - " in text:
        text = text.rsplit(" - ", 1)[0]
    text = text.lower()
    text = re.sub(r"(?<=\w)-(?=\w)", " ", text)
    for phrase in multiword_heads:
        text = text.replace(phrase, phrase.replace(" ", "_"))
    return text


def extract_phrases(title: str, cfg: dict) -> set:
    """Product-name candidates in one headline: [up to 3 words] + head word."""
    text = clean_title(title, cfg["multiword_heads"])
    segments: list = []
    for part in _BREAKS.split(text):
        current: list = []
        for raw in _TOKEN.findall(part):
            token = re.split(r"['’]", raw)[0]
            if token in cfg["_stop"]:
                if current:
                    segments.append(current)
                    current = []
            elif len(token) >= 2 and not token.isdigit() and token not in cfg["_generic"]:
                current.append(token)
        if current:
            segments.append(current)

    phrases = set()
    for seg in segments:
        for i, token in enumerate(seg):
            head = cfg["_alias_to_head"].get(token)
            if not head:
                continue
            mods = seg[max(0, i - MAX_MODIFIERS):i]
            for k in range(len(mods) + 1):
                if k == 0 and head not in cfg["_standalone"]:
                    continue
                words = mods[len(mods) - k:] + [head]
                phrases.add(" ".join(words).replace("_", " "))
    return phrases


def suppress_shorter(counts: dict) -> dict:
    """Drop a short name when a longer name that starts or ends with it covers >= SUPPRESS_RATIO of its articles."""
    kept = {}
    for phrase, n in counts.items():
        words = phrase.split()
        covered = any(
            other != phrase
            and len(other.split()) > len(words)
            and (other.split()[-len(words):] == words or other.split()[:len(words)] == words)
            and counts[other] >= SUPPRESS_RATIO * n
            for other in counts
        )
        if not covered:
            kept[phrase] = n
    return kept


def collect_discovery_signals(
    region: str = "Goa",
    fetch: Callable[[str], str] = fetch_rss,
    now: Optional[datetime] = None,
    pause: float = PAUSE_BETWEEN_REQUESTS_SECONDS,
) -> tuple:
    now = now or datetime.now(timezone.utc)
    try:
        cfg = _load_settings()
    except Exception as exc:
        return [], SourceStatus(source="news_discovery", status="failed", error=f"settings: {exc}")

    week_ago, two_weeks_ago = now - timedelta(days=7), now - timedelta(days=14)
    articles: dict = {}          # unique headline -> article
    failed: list = []
    done = 0
    for i, query in enumerate(cfg["queries"]):
        if i and pause:
            time.sleep(pause)
        try:
            found = parse_articles(fetch(query))
        except Exception as exc:
            failed.append(f"{query}: {type(exc).__name__}")
            continue
        done += 1
        for a in found:
            if a["published"] >= two_weeks_ago:
                articles.setdefault(clean_title(a["title"], cfg["multiword_heads"]), a)

    if cfg["queries"] and done == 0:
        return [], SourceStatus(source="news_discovery", status="failed", error="; ".join(failed),
                                detail=f"0 of {len(cfg['queries'])} searches completed")

    mentions: dict = defaultdict(list)   # phrase -> articles that mention it
    for a in articles.values():
        for phrase in extract_phrases(a["title"], cfg):
            mentions[phrase].append(a)

    counts = suppress_shorter({p: len(v) for p, v in mentions.items() if len(v) >= MIN_ARTICLES})

    signals = []
    for phrase in sorted(counts, key=lambda p: -counts[p]):
        found = mentions[phrase]
        last7 = [a for a in found if a["published"] >= week_ago]
        prev7 = [a for a in found if two_weeks_ago <= a["published"] < week_ago]
        direction = decide_direction(len(last7), len(prev7))
        if direction is None:
            continue
        newest = max(last7 or prev7, key=lambda a: a["published"])
        head = cfg["_alias_to_head"].get(phrase.split()[-1].replace(" ", "_")) or cfg["_alias_to_head"].get(phrase.split()[-1])
        category = cfg["head_words"].get(head, {}).get("category") if head else None
        signals.append(
            Signal(
                keyword=phrase,
                category=category,
                region="India",
                source_type="news_discovery",
                source_name=SOURCE_NAME,
                collected_at=now,
                trend_direction=direction,
                evidence=(
                    f"Named in {len(last7)} different news article(s) in the last 7 days vs {len(prev7)} in the 7 days before. "
                    f"Latest: \"{re.sub(r' - [^-]+$', '', newest['title'])}\""
                ),
                url=newest["link"],
                data_origin="real",
            )
        )
        if len(signals) >= MAX_CANDIDATES:
            break

    detail = f"{done} of {len(cfg['queries'])} searches, {len(articles)} articles read, {len(signals)} product names found"
    return signals, SourceStatus(
        source="news_discovery", status="ok", signals_found=len(signals),
        error="; ".join(failed) or None, detail=detail,
    )


if __name__ == "__main__":
    found, status = collect_discovery_signals()
    print(status.model_dump_json())
    for s in found:
        print(f"{s.trend_direction:<10} | {s.keyword:<34} | {s.category}\n           {s.evidence}\n           {s.url}")
        