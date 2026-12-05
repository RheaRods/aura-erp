"""Things the manager never wants suggested again.

Two kinds live here. A blocked PRODUCT drops that one thing; a blocked
CATEGORY drops everything the spotter files under that shelf, so a manager
who never wants pet food can say so once instead of refusing each brand of
it in turn.

When a manager ignores a suggestion, the name goes in here and the engine
drops it at the judging stage of every future run. The decision row stays in
the database, so there is still a record of what the AI proposed and what the
manager decided.

Deleting the suggestion instead would NOT do this: nothing would remember the
answer, and the same story would come back on the next run.

Rows written before categories existed have no "kind" field. They are read as
products, which is what they were.
"""
import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

DATA_FILE = Path(__file__).resolve().parent / "data" / "blocked.json"


def _norm(name: str) -> str:
    return " ".join((name or "").lower().split())


def _read(path: Path) -> dict:
    if not path.exists():
        return {"blocked": []}
    return json.loads(path.read_text(encoding="utf-8"))


def _write(path: Path, raw: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(raw, f, indent=2, ensure_ascii=False)
        os.replace(tmp, path)      # never leaves a half-written file
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


PRODUCT = "product"
CATEGORY = "category"


def _kind(row: dict) -> str:
    """Rows saved before categories existed are products."""
    return CATEGORY if row.get("kind") == CATEGORY else PRODUCT


def list_blocked(path: Path = DATA_FILE) -> list[dict]:
    rows = [{**b, "kind": _kind(b)} for b in _read(path)["blocked"]]
    return sorted(rows, key=lambda b: (b["kind"], b["name"]))


def blocked_names(path: Path = DATA_FILE) -> set[str]:
    """Blocked product names only."""
    return {_norm(b["name"]) for b in _read(path)["blocked"] if _kind(b) == PRODUCT}


def blocked_categories(path: Path = DATA_FILE) -> set[str]:
    """Blocked shelves. Everything filed under one of these is dropped."""
    return {_norm(b["name"]) for b in _read(path)["blocked"] if _kind(b) == CATEGORY}


def block(
    name: str,
    reason: Optional[str] = None,
    by: Optional[str] = None,
    kind: str = PRODUCT,
    path: Path = DATA_FILE,
) -> dict:
    """Add a product or a category. Blocking something already blocked returns it."""
    if kind not in (PRODUCT, CATEGORY):
        raise ValueError('kind must be "product" or "category".')
    clean = _norm(name)
    if len(clean) < 2:
        raise ValueError("Give it a name of at least 2 characters.")
    raw = _read(path)
    for b in raw["blocked"]:
        if _norm(b["name"]) == clean and _kind(b) == kind:
            return {**b, "kind": kind}
    row = {
        "name": clean,
        "kind": kind,
        "reason": (reason or "").strip() or None,
        "blocked_by": (by or "").strip() or None,
        "blocked_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
    }
    raw["blocked"].append(row)
    _write(path, raw)
    return row


def unblock(name: str, kind: Optional[str] = None, path: Path = DATA_FILE) -> bool:
    """Let it be suggested again. False if it was not blocked.

    Without a kind, a bare name unblocks whichever row carries it, so an old
    link that knows only the name still works.
    """
    clean = _norm(name)
    raw = _read(path)
    keep = [
        b for b in raw["blocked"]
        if not (_norm(b["name"]) == clean and (kind is None or _kind(b) == kind))
    ]
    if len(keep) == len(raw["blocked"]):
        return False
    raw["blocked"] = keep
    _write(path, raw)
    return True


def is_blocked(
    name: str,
    blocked: Optional[set[str]] = None,
    category: Optional[str] = None,
    categories: Optional[set[str]] = None,
    path: Path = DATA_FILE,
) -> bool:
    """True if this product, or the shelf it sits on, is blocked.

    A blocked product name also catches longer names containing it, so
    "probiotic soda" blocks "mango probiotic soda" too and a manager does not
    have to block every wording of the same thing. It does not catch "soda",
    because a whole word is matched, never a fragment.

    A blocked category is matched whole: blocking "Pet food" drops everything
    the spotter files under pet food, and nothing else.
    """
    clean = _norm(name)
    shelf = _norm(category)
    if shelf:
        cats = categories if categories is not None else blocked_categories(path)
        if shelf in cats:
            return True
    if not clean:
        return False
    names = blocked if blocked is not None else blocked_names(path)
    return any(b == clean or b in clean.split(" ") or f" {b} " in f" {clean} " for b in names)
