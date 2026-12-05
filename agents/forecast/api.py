"""FastAPI router for Demand Forecasting.

    POST /forecast/run     the whole answer for the Demand Forecast page

Not an agent: no language model is called anywhere on this path. It is plain
statistics over the shop's own sales, so the same data always gives the same
forecast.

Like the other routers this service never touches the database. Laravel reads
the tables, sends them here, and decides what to save. Nothing here changes a
reorder level or places an order.
"""
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from forecast.engine import NotEnoughHistory, run

router = APIRouter(prefix="/forecast", tags=["forecast"])

MAX_ROWS = 250_000


class _In(BaseModel):
    model_config = ConfigDict(extra="ignore")      # Laravel may send more columns than we read


class SaleIn(_In):
    product_id: int
    qty_sold: float
    sale_date: str
    order_id: Optional[int] = None


class LedgerIn(_In):
    ledger_id: int
    product_id: int
    transaction_type: str
    qty: float
    current_stock: float
    transaction_date: str


class ItemIn(_In):
    product_id: int
    product_name: str
    category: Optional[str] = None
    selling_price: float = 0
    reorder_level: Optional[int] = None


class BatchIn(_In):
    batch_id: Optional[int] = None
    product_id: int
    expiry_date: Optional[str] = None
    quantity_available: float = 0
    unit_cost: Optional[float] = None


class RunRequest(_In):
    sales: list[SaleIn] = Field(max_length=MAX_ROWS)
    ledger: list[LedgerIn] = Field(max_length=MAX_ROWS)
    items: list[ItemIn] = Field(max_length=5000)
    batches: list[BatchIn] = Field(default_factory=list, max_length=20000)
    today: Optional[str] = Field(default=None, description="YYYY-MM-DD; defaults to the last day of sales.")
    lead_days: int = Field(default=3, ge=1, le=60, description="Days from ordering to stock on the shelf.")


@router.post("/run")
def forecast_run(req: RunRequest) -> dict:
    try:
        return run([r.model_dump() for r in req.sales], [r.model_dump() for r in req.ledger],
                   [r.model_dump() for r in req.items], [r.model_dump() for r in req.batches],
                   today=req.today, lead_days=req.lead_days)
    except NotEnoughHistory as e:
        raise HTTPException(status_code=422, detail={"error": "not_enough_history", "message": str(e)})
    except ValueError as e:
        raise HTTPException(status_code=422, detail={"error": "invalid_input", "message": str(e)})
