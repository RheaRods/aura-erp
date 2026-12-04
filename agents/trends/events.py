"""Add, list and remove events in the festival/events calendar (data/festivals.json).

The Trend Analyzer reads this same file, so an event added here is picked up on
the next scan. A person (or Claude, when asked) adds events; nothing is guessed.
"""
import json
import os
import tempfile
from datetime import date
from pathlib import Path
from typing import Optional

from pydantic import BaseModel, Field, field_validator

DATA_FILE = Path(__file__).resolve().parent / "data" / "festivals.json"


class EventKeyword(BaseModel):
    keyword: str = Field(min_length=2, max_length=60)
    category: Optional[str] = Field(default=None, max_length=60)

    @field_validator("keyword")
    @classmethod
    def _clean(cls, v: str) -> str:
        return " ".join(v.lower().split())


class NewEvent(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    date: date
    date_type: str = Field(default="fixed", pattern="^(fixed|movable)$")
    region: str = Field(default="Goa", min_length=2, max_length=40)
    keywords: list[EventKeyword] = Field(min_length=1, max_length=15)


def _read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _write(path: Path, raw: dict) -> None:
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(raw, f, indent=2, ensure_ascii=False)
        os.replace(tmp, path)  # never leaves a half-written calendar
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def list_events(path: Path = DATA_FILE) -> list[dict]:
    return sorted(_read(path)["events"], key=lambda e: e["date"])


def add_event(event: NewEvent, path: Path = DATA_FILE) -> dict:
    raw = _read(path)
    iso = event.date.isoformat()
    for e in raw["events"]:
        if e["name"].strip().lower() == event.name.strip().lower() and e["date"] == iso:
            raise ValueError(f"'{event.name}' on {iso} is already in the calendar.")
    row = {
        "name": event.name.strip(),
        "date": iso,
        "date_type": event.date_type,
        "region": event.region.strip(),
        "keywords": [{k: v for k, v in kw.model_dump().items() if v} for kw in event.keywords],
    }
    raw["events"].append(row)
    raw["events"].sort(key=lambda e: e["date"])
    _write(path, raw)
    return row


def remove_event(name: str, on: date, path: Path = DATA_FILE) -> bool:
    raw = _read(path)
    keep = [e for e in raw["events"] if not (e["name"].strip().lower() == name.strip().lower() and e["date"] == on.isoformat())]
    if len(keep) == len(raw["events"]):
        return False
    raw["events"] = keep
    _write(path, raw)
    return True


def update_event(old_name: str, old_on: date, event: NewEvent, path: Path = DATA_FILE) -> dict:
    """Replace one event with new details (used by the calendar's Edit)."""
    raw = _read(path)
    idx = next((i for i, e in enumerate(raw["events"])
                if e["name"].strip().lower() == old_name.strip().lower() and e["date"] == old_on.isoformat()), None)
    if idx is None:
        raise KeyError("Event not found.")
    iso = event.date.isoformat()
    for i, e in enumerate(raw["events"]):
        if i != idx and e["name"].strip().lower() == event.name.strip().lower() and e["date"] == iso:
            raise ValueError(f"'{event.name}' on {iso} is already in the calendar.")
    row = {
        "name": event.name.strip(), "date": iso, "date_type": event.date_type, "region": event.region.strip(),
        "keywords": [{k: v for k, v in kw.model_dump().items() if v} for kw in event.keywords],
    }
    raw["events"][idx] = row
    raw["events"].sort(key=lambda e: e["date"])
    _write(path, raw)
    return row
