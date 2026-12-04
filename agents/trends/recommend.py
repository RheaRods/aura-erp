"""Suggested reorder quantities for EXISTING products with a rising trend.

This only SUGGESTS. It never places an order, drafts a PO or changes stock.
A person approves, edits or rejects every suggestion.

Only EXACT product matches get a quantity. Related/category matches are shown
for a human to look at, with no quantity.

Formula (documented, every number is an editable assumption, not measured):

  avg_daily_sales = units sold in the last 30 days / 30
  uplift          = 1 + 0.5 x (trend score / 100)   if the trend is "increasing"
                    1.0                              otherwise (no reduction is made)
  target_stock    = avg_daily_sales x uplift x TARGET_COVER_DAYS
  suggested_qty   = target_stock - stock_now, rounded up (0 if stock is enough)

Blank quantity, marked "needs human review", when data is thin:
  fewer than MIN_HISTORY_DAYS of sales history, fewer than MIN_SALE_LINES
  sales in the last 30 days, or 30-day units that are zero or negative
  (sales_order has no cancelled flag, so a net-negative total means returns
  outweighed sales and no honest daily rate can be worked out).

Flags added to the note (information only):
  * stock expires before it would sell (earliest batch expiry < days of cover)
  * stock is already below the product's reorder level

Limits: suppliers and lead times are empty in the database, so
TARGET_COVER_DAYS (21 = 14 days of selling + 7 days assumed lead time) is a
placeholder. Sales are summed across all stores because stock has no store column.

Test it LIVE from the agents folder (needs internet):
    python -m trends.recommend
"""
import json
import math
from datetime import date
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel

from trends.matching import MatchedKeyword, ProductMatch

SNAPSHOT_FILE = Path(__file__).resolve().parent / "data" / "sample_snapshot.json"

TARGET_COVER_DAYS = 21
UPLIFT_PER_SCORE = 0.5
MIN_HISTORY_DAYS = 14
MIN_SALE_LINES = 5
WINDOW_DAYS = 30

Action = Literal["suggest_reorder", "enough_stock", "needs_human_review"]


class ProductSnapshot(BaseModel):
    product_id: int
    stock_now: int
    earliest_expiry: Optional[str] = None
    units_sold_30d: int
    sale_lines_30d: int
    days_of_sales_history: int
    reorder_level: int


class Recommendation(BaseModel):
    keyword: str
    trend_score: int
    trend_confidence: str
    trend_direction: str
    product_id: int
    product_name: str
    match_type: str
    stock_now: Optional[int] = None
    avg_daily_sales: Optional[float] = None
    days_of_cover: Optional[float] = None
    suggested_qty: Optional[int] = None   # None = no number offered
    action: Action
    note: str                              # plain-language reason, with the arithmetic
    status: str = "Pending"                # a person must approve, edit or reject


def load_sample_snapshot() -> tuple[list[dict], date]:
    raw = json.loads(SNAPSHOT_FILE.read_text(encoding="utf-8"))
    return raw["products"], date.fromisoformat(raw["as_of"])


def _recommend_one(item: MatchedKeyword, match: ProductMatch, snap: Optional[ProductSnapshot], today: date) -> Recommendation:
    s = item.scored
    base = dict(
        keyword=s.keyword, trend_score=s.score, trend_confidence=s.confidence,
        trend_direction=s.direction, product_id=match.product_id,
        product_name=match.product_name, match_type=match.match_type,
    )
    if match.match_type != "exact":
        return Recommendation(**base, action="needs_human_review",
                              note=f"Only a {match.match_type} match for '{s.keyword}', so no quantity is suggested. A person should decide if it is relevant.")
    if snap is None:
        return Recommendation(**base, action="needs_human_review", note="No stock and sales data was supplied for this product.")

    if snap.units_sold_30d <= 0:
        # Net zero or negative units (returns outweighing sales). A daily rate worked out from
        # this would be meaningless and days_of_cover would come out negative, so no number is offered.
        return Recommendation(**base, stock_now=snap.stock_now, action="needs_human_review",
                              note=f"Net units sold in the last 30 days is {snap.units_sold_30d}, so no reliable daily sales rate can be worked out. No quantity suggested.")

    if snap.days_of_sales_history < MIN_HISTORY_DAYS or snap.sale_lines_30d < MIN_SALE_LINES:
        return Recommendation(**base, stock_now=snap.stock_now, action="needs_human_review",
                              note=f"Too little sales data ({snap.days_of_sales_history} days of history, {snap.sale_lines_30d} sales in 30 days). No quantity suggested.")

    daily = snap.units_sold_30d / WINDOW_DAYS
    uplift = 1 + UPLIFT_PER_SCORE * s.score / 100 if s.direction == "increasing" else 1.0
    target = daily * uplift * TARGET_COVER_DAYS
    qty = max(0, math.ceil(target - snap.stock_now))
    cover = snap.stock_now / daily if daily > 0 else None
    without_trend = max(0, math.ceil(daily * TARGET_COVER_DAYS - snap.stock_now))

    notes = [f"Sells about {daily:.1f}/day; trend uplift x{uplift:.2f}; target {target:.0f} for {TARGET_COVER_DAYS} days; stock now {snap.stock_now}."]
    if qty > 0:
        notes.append(f"Of the {qty} suggested, {qty - without_trend} come from the trend uplift and {without_trend} from normal restocking.")
    if snap.stock_now < snap.reorder_level:
        notes.append(f"Already below reorder level ({snap.reorder_level}).")
    if snap.earliest_expiry and cover is not None:
        days_to_expiry = (date.fromisoformat(snap.earliest_expiry) - today).days
        if days_to_expiry < cover:
            notes.append(f"Warning: a batch expires in {days_to_expiry} days, before current stock would sell ({cover:.0f} days of cover).")

    return Recommendation(
        **base, stock_now=snap.stock_now, avg_daily_sales=round(daily, 2),
        days_of_cover=round(cover, 1) if cover is not None else None,
        suggested_qty=qty if qty > 0 else None,
        action="suggest_reorder" if qty > 0 else "enough_stock",
        note=" ".join(notes),
    )


def recommend_existing(matched: list[MatchedKeyword], snapshots: list[dict], today: Optional[date] = None) -> list[Recommendation]:
    today = today or date.today()
    by_id = {p["product_id"]: ProductSnapshot(**p) for p in snapshots}
    out: list[Recommendation] = []
    for item in matched:
        if item.status == "new_product_opportunity":
            continue
        for match in item.products:
            if match.match_type == "category":
                continue  # whole-category matches are too broad to suggest on
            out.append(_recommend_one(item, match, by_id.get(match.product_id), today))
    return sorted(out, key=lambda r: (r.suggested_qty is None, -(r.suggested_qty or 0)))


if __name__ == "__main__":
    from trends.collectors.festivals import collect_festival_signals
    from trends.collectors.news_rss import collect_news_signals
    from trends.matching import load_sample_products, match_keywords
    from trends.scoring import score_signals

    signals = []
    for collect in (collect_festival_signals, collect_news_signals):
        found, status = collect()
        print(status.model_dump_json())
        signals.extend(found)

    matched = match_keywords(score_signals(signals), load_sample_products())
    snaps, as_of = load_sample_snapshot()
    print(f"\nDemo stock/sales snapshot as of {as_of}\n")
    for r in recommend_existing(matched, snaps, today=date.today()):
        qty = r.suggested_qty if r.suggested_qty is not None else "-"
        print(f"{r.action:<19} qty {qty!s:>5} | {r.product_name} (via '{r.keyword}', score {r.trend_score})")
        print(f"        {r.note}")

    print("\nNew product ideas (nothing is ordered or added to Item Master):")
    for m in matched:
        if m.status == "new_product_opportunity":
            print(f"  Pending | {m.scored.keyword} (score {m.scored.score}, {m.scored.confidence} confidence)")