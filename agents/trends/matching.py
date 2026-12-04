"""Match scored trend keywords to Item Master products.

Rules (documented, deterministic, no AI):

  exact    = a name term from data/keyword_map.json appears as a WHOLE WORD
             in the product name or brand (plural allowed: "chip" ~ "chips")
  related  = a looser related term appears the same way
  category = the product's category is listed for that keyword (broad match)

Keyword status:
  existing_products        -> at least one exact match
  related_only             -> only related or category matches
  new_product_opportunity  -> no match at all (you do not stock it)

A keyword missing from keyword_map.json (for example a newly discovered product
name) is an exact match only when ALL its words appear in one product's name or
brand, so "dubai pistachio kunafa chocolate" does not match "Cadbury Dark Chocolate".

Limits: matching is by words, so a product named oddly will be missed.
Check the "related_only" and "new_product_opportunity" rows by eye: they are
the ones where a wrong match would mislead a buyer.

The products list comes from Laravel later (list of dicts with product_id,
product_name, brand, category). For testing, data/sample_products.json holds
the SYNTHETIC demo catalogue.

Test it LIVE from the agents folder (needs internet):
    python -m trends.matching
"""
import json
import re
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel

from trends.scoring import ScoredKeyword

DATA_DIR = Path(__file__).resolve().parent / "data"
MAP_FILE = DATA_DIR / "keyword_map.json"
SAMPLE_PRODUCTS_FILE = DATA_DIR / "sample_products.json"

MatchType = Literal["exact", "related", "category"]
KeywordStatus = Literal["existing_products", "related_only", "new_product_opportunity"]


class ProductMatch(BaseModel):
    product_id: int
    product_name: str
    brand: Optional[str] = None
    category: Optional[str] = None
    match_type: MatchType


class MatchedKeyword(BaseModel):
    scored: ScoredKeyword
    status: KeywordStatus
    products: list[ProductMatch]


def _contains_word(text: str, term: str) -> bool:
    stem = re.escape(term.strip().lower().rstrip("s"))
    return bool(stem) and re.search(rf"\b{stem}s?\b", text.lower()) is not None


def _contains_all_words(text: str, phrase: str) -> bool:
    """Every word of the phrase appears as a whole word in the text (any order)."""
    words = [w for w in phrase.lower().split() if w]
    return bool(words) and all(_contains_word(text, w) for w in words)


def load_keyword_map() -> dict:
    try:
        return json.loads(MAP_FILE.read_text(encoding="utf-8"))["keywords"]
    except Exception:
        return {}


def load_sample_products() -> list[dict]:
    return json.loads(SAMPLE_PRODUCTS_FILE.read_text(encoding="utf-8"))["products"]


def match_keywords(scored: list[ScoredKeyword], products: list[dict]) -> list[MatchedKeyword]:
    keyword_map = load_keyword_map()
    results: list[MatchedKeyword] = []
    for item in scored:
        rules = keyword_map.get(item.keyword.strip().lower())
        discovered = rules is None
        if discovered:  # not in the map (a newly discovered name): all of its words must be in a product's name
            rules = {"name_terms": [], "related_terms": [], "categories": []}
        name_terms = rules.get("name_terms", [])
        related_terms = rules.get("related_terms", [])
        categories = {c.lower() for c in rules.get("categories", [])}

        found: list[ProductMatch] = []
        for p in products:
            haystack = f"{p.get('product_name', '')} {p.get('brand') or ''}"
            if (discovered and _contains_all_words(haystack, item.keyword)) or any(_contains_word(haystack, t) for t in name_terms):
                kind: Optional[MatchType] = "exact"
            elif any(_contains_word(haystack, t) for t in related_terms):
                kind = "related"
            elif (p.get("category") or "").lower() in categories:
                kind = "category"
            else:
                kind = None
            if kind:
                found.append(
                    ProductMatch(
                        product_id=p["product_id"],
                        product_name=p["product_name"],
                        brand=p.get("brand"),
                        category=p.get("category"),
                        match_type=kind,
                    )
                )

        order = {"exact": 0, "related": 1, "category": 2}
        found.sort(key=lambda m: (order[m.match_type], m.product_id))
        if any(m.match_type == "exact" for m in found):
            status: KeywordStatus = "existing_products"
        elif found:
            status = "related_only"
        else:
            status = "new_product_opportunity"
        results.append(MatchedKeyword(scored=item, status=status, products=found))
    return results


if __name__ == "__main__":
    from trends.collectors.festivals import collect_festival_signals
    from trends.collectors.news_rss import collect_news_signals
    from trends.scoring import score_signals

    signals = []
    for collect in (collect_festival_signals, collect_news_signals):
        found, status = collect()
        print(status.model_dump_json())
        signals.extend(found)

    matched = match_keywords(score_signals(signals), load_sample_products())
    print()
    for m in matched:
        s = m.scored
        print(f"{s.score:>3} {s.confidence:<6} {s.keyword:<16} -> {m.status}")
        for p in m.products[:6]:
            print(f"        [{p.match_type:<8}] #{p.product_id} {p.product_name} ({p.category})")
        if len(m.products) > 6:
            print(f"        ... and {len(m.products) - 6} more")