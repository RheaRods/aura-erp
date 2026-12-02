"""Shared secret between Laravel and this service."""
from __future__ import annotations

import hmac

from fastapi import Header, HTTPException

from .settings import get_settings


def require_token(authorization: str = Header(default="")) -> None:
    """Every endpoint needs `Authorization: Bearer <AGENTS_API_TOKEN>`. No token configured = closed."""
    expected = get_settings().token
    if not expected:
        raise HTTPException(status_code=503, detail="AGENTS_API_TOKEN is not set in agents/.env.")
    if not hmac.compare_digest(authorization.encode(), f"Bearer {expected}".encode()):
        raise HTTPException(status_code=401, detail="Invalid agents token.")
