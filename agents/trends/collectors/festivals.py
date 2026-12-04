"""Festival / event collector.

Reads data/festivals.json (maintained by hand) and returns one Signal per
related product keyword for every event that is coming up soon.

This is a CALENDAR signal: it says an event is approaching, not that demand has
been measured rising. Direction rule (documented, not arbitrary):
  event within 21 days -> "increasing", otherwise -> "stable".
Data origin is always "manual" because a person maintains the file.

Test it from the agents folder:
    python -m trends.collectors.festivals
"""
import json
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Optional

from trends.models import Signal, SourceStatus

DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "festivals.json"
SOURCE_NAME = "Festival calendar (manually maintained)"
INCREASING_WITHIN_DAYS = 21


def collect_festival_signals(
    region: str = "Goa",
    today: Optional[date] = None,
    window_days: int = 60,
) -> tuple[list[Signal], SourceStatus]:
    today = today or date.today()
    try:
        raw = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        events = raw["events"]
    except Exception as exc:  # file missing, bad JSON, wrong shape
        return [], SourceStatus(source="festival_calendar", status="failed", error=str(exc))

    now = datetime.now(timezone.utc)
    signals: list[Signal] = []
    for event in events:
        if event["region"] not in (region, "All India"):
            continue
        days_until = (date.fromisoformat(event["date"]) - today).days
        if not 0 <= days_until <= window_days:
            continue
        direction = "increasing" if days_until <= INCREASING_WITHIN_DAYS else "stable"
        for item in event["keywords"]:
            signals.append(
                Signal(
                    keyword=item["keyword"],
                    category=item.get("category"),
                    region=region,
                    source_type="festival",
                    source_name=SOURCE_NAME,
                    collected_at=now,
                    trend_direction=direction,
                    evidence=f"{event['name']} is in {days_until} days ({event['date']}).",
                    url=None,
                    data_origin="manual",
                    days_until=days_until,
                )
            )
    status = SourceStatus(source="festival_calendar", status="ok", signals_found=len(signals))
    return signals, status


if __name__ == "__main__":
    found, status = collect_festival_signals()
    print(status.model_dump_json())
    for s in found:
        print(f"{s.days_until:>3} days | {s.trend_direction:<10} | {s.keyword:<12} | {s.evidence}")