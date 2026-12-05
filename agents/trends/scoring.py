"""Trend scoring: turns many Signals into ONE 0-100 score per keyword.

The score comes ONLY from this documented formula. The AI never sets it
(it will only write the explanation later).

For each keyword, every signal earns points:

  points = direction_points x source_weight (+ event_proximity_bonus)

  direction_points : increasing 60 | stable 25 | unknown 10 | decreasing 0
  source_weight    : google_trends 1.0 | festival 0.8 | news 0.6 | news_discovery 0.6 | other 0.5
                     (news is weakest: article volume is only a proxy for demand)
  event_proximity  : festival signal only, event within 7 days +20, within 21 days +10

The keyword's score = the BEST single signal's points
                      + 20 if two or more DIFFERENT source types say "increasing"
                      (capped at 100). A keyword with only "decreasing" signals scores 0.

Confidence (separate from the score):
  low    = signals disagree (mixed), or one manual/simulated source only
  medium = one real source, or two sources of any kind
  high   = two or more different source types AND at least one is real

Overall direction: increasing / stable / decreasing, or "mixed" when
some signals say increasing and others say decreasing.

Limits: these weights are judgement calls, not measured. Change them in the
constants below and the whole system follows. A high score means "worth a
human look", not "will sell".

Test it LIVE from the agents folder (needs internet):
    python -m trends.scoring
"""
from collections import defaultdict
from typing import Literal, Optional

from pydantic import BaseModel

from trends.models import Signal

DIRECTION_POINTS = {"increasing": 60, "stable": 25, "unknown": 10, "decreasing": 0}
SOURCE_WEIGHT = {"google_trends": 1.0, "festival": 0.8, "youtube": 0.7, "news": 0.6, "news_discovery": 0.6}
# youtube sits between the two: being among today's most-watched is real behaviour, but it is
# a snapshot of attention, not a measured rise, so its signals carry an "unknown" direction.
DEFAULT_SOURCE_WEIGHT = 0.5
CORROBORATION_BONUS = 20
PROXIMITY_BONUS = [(7, 20), (21, 10)]  # (within N days, bonus)

OverallDirection = Literal["increasing", "stable", "decreasing", "mixed"]
Confidence = Literal["low", "medium", "high"]


class ScoredKeyword(BaseModel):
    keyword: str
    category: Optional[str] = None
    region: str
    score: int                      # 0-100, from the formula only
    confidence: Confidence
    direction: OverallDirection
    source_types: list[str]
    breakdown: str                  # the arithmetic, so anyone can check it
    signals: list[Signal]           # all evidence, with sources and URLs


def _signal_points(s: Signal) -> tuple[float, str]:
    weight = SOURCE_WEIGHT.get(s.source_type, DEFAULT_SOURCE_WEIGHT)
    base = DIRECTION_POINTS.get(s.trend_direction, 0) * weight
    note = f"{s.source_type} {s.trend_direction}: {DIRECTION_POINTS.get(s.trend_direction, 0)} x {weight} = {base:.0f}"
    bonus = 0
    if s.source_type == "festival" and s.days_until is not None and s.trend_direction == "increasing":
        for within, points in PROXIMITY_BONUS:
            if s.days_until <= within:
                bonus = points
                break
        if bonus:
            note += f" + {bonus} (event in {s.days_until} days)"
    return base + bonus, note


def _overall_direction(signals: list[Signal]) -> OverallDirection:
    dirs = {s.trend_direction for s in signals}
    if "increasing" in dirs and "decreasing" in dirs:
        return "mixed"
    if "increasing" in dirs:
        return "increasing"
    if "decreasing" in dirs:
        return "decreasing"
    return "stable"


def _confidence(signals: list[Signal], direction: OverallDirection) -> Confidence:
    types = {s.source_type for s in signals}
    has_real = any(s.data_origin == "real" for s in signals)
    if direction == "mixed":
        return "low"
    if len(types) >= 2 and has_real:
        return "high"
    if len(types) >= 2 or has_real:
        return "medium"
    return "low"


def score_signals(signals: list[Signal], region: str = "Goa") -> list[ScoredKeyword]:
    """Group signals by keyword and score each group. Highest score first."""
    groups: dict[str, list[Signal]] = defaultdict(list)
    for s in signals:
        groups[s.keyword.strip().lower()].append(s)

    results: list[ScoredKeyword] = []
    for key, group in groups.items():
        direction = _overall_direction(group)
        scored = [(_signal_points(s), s) for s in group]
        (best_points, best_note), _best = max(scored, key=lambda item: item[0][0])

        total = best_points
        parts = [best_note]
        increasing_types = {s.source_type for s in group if s.trend_direction == "increasing"}
        if len(increasing_types) >= 2:
            total += CORROBORATION_BONUS
            parts.append(f"+ {CORROBORATION_BONUS} ({len(increasing_types)} sources agree: {', '.join(sorted(increasing_types))})")
        if direction == "decreasing":
            total = 0
            parts = ["all signals decreasing -> 0"]

        final = max(0, min(100, round(total)))
        results.append(
            ScoredKeyword(
                keyword=group[0].keyword,
                category=next((s.category for s in group if s.category), None),
                region=region,
                score=final,
                confidence=_confidence(group, direction),
                direction=direction,
                source_types=sorted({s.source_type for s in group}),
                breakdown=" ".join(parts) + f" = {final}",
                signals=group,
            )
        )
    return sorted(results, key=lambda r: r.score, reverse=True)


if __name__ == "__main__":
    from trends.collectors.festivals import collect_festival_signals
    from trends.collectors.news_rss import collect_news_signals

    all_signals: list[Signal] = []
    for collect in (collect_festival_signals, collect_news_signals):
        found, status = collect()
        print(status.model_dump_json())
        all_signals.extend(found)

    print()
    print(f"{'score':>5} | {'conf':<6} | {'direction':<10} | keyword")
    for r in score_signals(all_signals):
        print(f"{r.score:>5} | {r.confidence:<6} | {r.direction:<10} | {r.keyword}")
        print(f"        {r.breakdown}")