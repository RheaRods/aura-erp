"""Shared data shapes for the Trend Analyzer.

A Signal is ONE piece of outside evidence (for example "Christmas is in 23 days").
Every signal says where it came from and whether the data is real, manually
supplied, or simulated, so nothing is ever passed off as live data.
"""
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel

DataOrigin = Literal["real", "manual", "simulated"]
Direction = Literal["increasing", "stable", "decreasing", "unknown"]


class Signal(BaseModel):
    keyword: str                      # product or idea, e.g. "plum cake"
    category: Optional[str] = None    # rough category, matched to Item Master later
    region: str                       # e.g. "Goa"
    source_type: str                  # festival | news | google_trends | ...
    source_name: str                  # human-readable source
    collected_at: datetime
    trend_direction: Direction
    evidence: str                     # one plain sentence explaining the signal
    url: Optional[str] = None         # source link, when there is one
    data_origin: DataOrigin           # real | manual | simulated
    days_until: Optional[int] = None  # for event-based signals


class SourceStatus(BaseModel):
    """What happened when we tried a source. A failure is recorded, never hidden."""
    source: str
    status: Literal["ok", "failed", "unavailable"]
    signals_found: int = 0
    error: Optional[str] = None      # why it failed (or which parts failed)
    detail: Optional[str] = None     # extra note, e.g. how many keywords were checked