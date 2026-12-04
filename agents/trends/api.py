"""FastAPI router for the Trend Analyzer.

Add these two lines to agents/main.py (after `app = FastAPI(...)`):

    from trends.api import router as trends_router
    app.include_router(trends_router)

Then open http://127.0.0.1:8001/docs and try POST /trends/scan.

FastAPI never touches the database. Laravel sends products and a stock/sales
snapshot; this returns JSON. Nothing is ordered or written anywhere.
"""
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from datetime import date as _date

from trends.events import NewEvent, add_event, list_events, remove_event, update_event
from trends.matching import load_sample_products
from trends.pipeline import ScanResult, run_scan
from trends.recommend import ProductSnapshot, load_sample_snapshot

router = APIRouter(prefix="/trends", tags=["trends"])


class ProductIn(BaseModel):
    product_id: int
    product_name: str
    brand: Optional[str] = None
    category: Optional[str] = None


class ScanRequest(BaseModel):
    region: str = "Goa"
    products: list[ProductIn] = Field(default_factory=list)
    snapshots: list[ProductSnapshot] = Field(default_factory=list)
    use_sample_data: bool = Field(
        default=False,
        description="Testing only: use the SYNTHETIC demo catalogue and snapshot instead of sending your own.",
    )


@router.post("/scan", response_model=ScanResult)
def scan(request: ScanRequest) -> ScanResult:
    # A plain `def` on purpose: the news collector blocks while it fetches, so
    # FastAPI runs this in a worker thread and the server stays responsive.
    if request.use_sample_data:
        products = load_sample_products()
        snapshots, _ = load_sample_snapshot()
    elif request.products:
        products = [p.model_dump() for p in request.products]
        snapshots = [s.model_dump() for s in request.snapshots]
    else:
        raise HTTPException(
            status_code=400,
            detail="Send 'products' (and 'snapshots'), or set use_sample_data to true for a demo run.",
        )
    return run_scan(region=request.region, products=products, snapshots=snapshots)


# ---- Events calendar (read by the festival collector on the next scan) ----
@router.get("/events")
def get_events():
    return {"events": list_events()}


@router.post("/events", status_code=201)
def post_event(event: NewEvent):
    try:
        return add_event(event)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.delete("/events")
def delete_event(name: str, on: _date):
    if not remove_event(name, on):
        raise HTTPException(status_code=404, detail="Event not found.")
    return {"removed": True}


@router.put("/events")
def put_event(name: str, on: _date, event: NewEvent):
    try:
        return update_event(name, on, event)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc.args[0]))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
