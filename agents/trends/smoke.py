"""Run the three stages for real, from the command line.

Checks your keys and the live feeds without Laravel, the browser or a database.

    cd C:\\aura-erp\\agents
    python -m trends.smoke

AGENTS_FAKE_LLM=true  -> no model is called (word matching stands in for it)
AGENTS_FAKE_LLM=false -> the real Gemini model reads the headlines
"""
import sys

from core.settings import get_settings
from trends.ai import judge_products, spot_products
from trends.blocklist import is_blocked, list_blocked
from trends.gather import gather_articles

SHELVES = ["Dairy", "Snacks", "Beverages", "Confectionery", "Grains", "Household"]


def main() -> int:
    s = get_settings()
    print(f"Model: {'FAKE (no model called)' if s.fake else s.model_label}")
    if s.problem:
        print(f"  Problem: {s.problem}")
    print()

    print("STAGE 1  reading the sources ...")
    articles, statuses = gather_articles()
    for st in statuses:
        print(f"   {st.source:<15} {st.status:<12} {st.detail or st.error or ''}")
    print(f"   {len(articles)} headlines after removing duplicates\n")
    if not articles:
        print("Nothing to read. Check the internet connection.")
        return 1

    print("STAGE 2  the Trend Spotter reads them ...")
    spotted = spot_products(articles)
    blocked = {b["name"] for b in list_blocked()}
    kept_candidates = []
    for p in spotted.products:
        if is_blocked(p.name, blocked):
            print(f"   blocked  {p.name}")
            continue
        titles = [articles[i]["title"] for i in p.article_indexes if 0 <= i < len(articles)]
        if not titles:
            continue
        kept_candidates.append({"name": p.name, "category": p.category, "why": p.why,
                                "evidence": [{"title": titles[0]}]})
        print(f"   found    {p.name:<32} {p.category or '-':<15} {titles[0][:60]}")
    print(f"   {len(kept_candidates)} products named\n")
    if not kept_candidates:
        print("No products in today's headlines. That is a real answer, not a failure.")
        return 0

    print("STAGE 3  the Trend Judge decides what matters here ...")
    judged = judge_products(kept_candidates, SHELVES, sells_already=[])
    for d in judged.decisions:
        mark = "KEEP " if d.keep else "drop "
        print(f"   {mark} {d.name:<32} {d.reason[:70]}")
    print(f"\n   {sum(1 for d in judged.decisions if d.keep)} worth showing the manager")
    return 0


if __name__ == "__main__":
    sys.exit(main())
