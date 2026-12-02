"""Agents do language, code does numbers.

Every sentence an agent writes is checked against the data it was given. A
sentence with a number (or a link / email address) that isn't in that data is
dropped, and the caller is told how many were dropped.
"""
from __future__ import annotations

import re
from typing import Any, Iterable

NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
CONTACT = re.compile(r"https?://|www\.|\S+@\S+", re.IGNORECASE)
SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-Z\"'(])")


def numbers_in(text: str) -> set[float]:
    return {float(n.replace(",", "")) for n in NUMBER.findall(text) if n.strip(",")}


def allowed_numbers(*sources: Any, count_up_to: int = 3) -> set[float]:
    """Numbers found anywhere in `sources`, their usual roundings, and small counts (e.g. "2 of the last 5")."""
    out: set[float] = {float(i) for i in range(count_up_to + 1)}

    def walk(v: Any) -> None:
        if isinstance(v, bool) or v is None:
            return
        if isinstance(v, (int, float)):
            x = abs(float(v))
            out.update({x, round(x), round(x, 1), round(x, 2)})
            if x <= 1:  # 0.86 may be written as 86%
                out.update({round(x * 100), round(x * 100, 1)})
        elif isinstance(v, str):
            out.update(numbers_in(v))
        elif isinstance(v, dict):
            for item in v.values():
                walk(item)
        elif isinstance(v, Iterable):
            for item in v:
                walk(item)

    for source in sources:
        walk(source)
    return out


def ground(text: str, allowed: set[float]) -> tuple[str, int]:
    """Keep only sentences whose numbers are all in `allowed`. Returns (text, sentences dropped)."""
    kept, dropped = [], 0
    for sentence in SENTENCE.split(text.strip()):
        if numbers_in(sentence) <= allowed and not CONTACT.search(sentence):
            kept.append(sentence)
        else:
            dropped += 1
    return " ".join(kept).strip(), dropped


def ground_list(items: list[str], allowed: set[float]) -> tuple[list[str], int]:
    out, dropped = [], 0
    for item in items:
        text, n = ground(item, allowed)
        dropped += n
        if text:
            out.append(text)
    return out, dropped
