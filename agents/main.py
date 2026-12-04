"""AURA ERP agents service (FastAPI).

LLM reasoning only. Called by the Laravel backend, never by the React app.
Run: uvicorn main:app --port 8001 --reload
"""
from fastapi import FastAPI

from trends.api import router as trends_router

app = FastAPI(title="AURA ERP Agents", version="0.1.0")
app.include_router(trends_router)


@app.get("/health")
def health() -> dict:
    """Laravel health-checks this before calling any agent."""
    return {"status": "ok"}