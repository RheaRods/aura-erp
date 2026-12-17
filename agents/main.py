"""AURA ERP agents service (FastAPI + CrewAI).

LLM judgment and language only. Called by the Laravel backend, never by the
React app. It has no database access: Laravel sends the data, checks the JSON
that comes back, and saves it.

Run: uvicorn main:app --port 8001
"""
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from core.llm import AgentError, preload
from core.security import require_token
from chatbot.router import router as chatbot_router
from core.settings import get_settings
from procurement.router import router as procurement_router
from vendor_discovery.router import router as vendor_discovery_router



@asynccontextmanager
async def lifespan(_: FastAPI):
    preload()
    yield


# No /docs or /openapi.json: every route needs the shared token.
app = FastAPI(title="AURA ERP Agents", version="0.4.0", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan, dependencies=[Depends(require_token)])


@app.exception_handler(AgentError)
def agent_error(_: Request, e: AgentError) -> JSONResponse:
    return JSONResponse(status_code=502 if e.kind == "invalid_output" else 503, content={"error": e.kind, "message": e.message})


@app.exception_handler(RequestValidationError)
def bad_input(_: Request, e: RequestValidationError) -> JSONResponse:
    # Field names and problems only; the input itself is not echoed back.
    return JSONResponse(status_code=422, content={
        "error": "invalid_input",
        "message": "The request data is not valid.",
        "fields": [{"field": ".".join(map(str, x["loc"])), "problem": x["msg"]} for x in e.errors()[:20]],
    })


@app.get("/health")
def health() -> dict:
    """Laravel checks this before offering AI. status is "ok" only if a model (or fake mode) is configured."""
    s = get_settings()
    return {"status": "unavailable" if s.problem else "ok", "fake": s.fake, "model": s.model_label, "problem": s.problem}


app.include_router(procurement_router)
app.include_router(chatbot_router)
app.include_router(vendor_discovery_router)
