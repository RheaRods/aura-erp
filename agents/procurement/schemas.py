"""Every input and output of the procurement agents. Unknown fields are rejected."""
from __future__ import annotations

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=400)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=900)]
Level = Literal["green", "amber", "red"]
Intent = Literal["confirm", "decline", "counter", "partial", "question", "unclear"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------- shared input


class RequestInfo(Strict):
    request_number: str = Field(max_length=40)
    request_type: Literal["reorder", "new_item"]
    product_name: str = Field(max_length=300)
    quantity: float = Field(gt=0)
    unit: str | None = Field(default=None, max_length=50)
    priority: Literal["low", "medium", "high", "urgent"]
    required_date: date | None = None


class CodeFlag(Strict):
    level: Level
    code: str = Field(max_length=40)
    label: str = Field(max_length=80)
    reason: str = Field(max_length=300)


class SubScores(Strict):
    """0..1, from code. None = no data."""

    price: float | None = None
    lead_time: float | None = None
    on_time: float | None = None
    quality: float | None = None
    rating: float | None = None
    distance: float | None = None
    match: float | None = None


class Metrics(Strict):
    orders: int = Field(ge=0)
    on_time_orders: int = Field(ge=0)
    on_time_pct: float | None
    quality_issues: int = Field(ge=0)
    issue_pct: float | None
    product_orders: int = Field(ge=0)
    product_on_time: int = Field(ge=0)
    product_issues: int = Field(ge=0)
    receipts: int = Field(ge=0)
    receipt_issues: int = Field(ge=0)
    wrong_brand_count: int = Field(ge=0)
    avg_rating: float | None
    avg_delay_days: float | None
    lead_days: float | None
    distance_km: float | None
    trend_earlier_pct: float | None
    trend_later_pct: float | None


class HistoryRow(Strict):
    order_date: date
    promised_delivery_date: date | None
    actual_delivery_date: date | None
    delay_days: int | None
    on_time: bool | None
    quality_issue: bool
    same_product: bool


class ReceiptRow(Strict):
    received_date: date | None
    condition: Literal["good", "partially_damaged", "damaged"] | None
    quantity_received: float
    damaged_qty: float
    wrong_brand: bool
    rating: int | None = Field(ge=1, le=5)
    review_comments: str | None = Field(max_length=2000)
    same_product: bool


class Candidate(Strict):
    """Scored by code. `code_rank`, `composite` and `confidence` are final: agents can't change them."""

    supplier_id: int
    name: str = Field(max_length=255)
    city: str | None = Field(default=None, max_length=100)
    code_rank: int = Field(ge=1)
    composite: float = Field(ge=0, le=100)
    confidence: float = Field(ge=0, le=1)
    relation: Literal["supplied_before", "lists_product", "catalogue_match"]
    quoted_price: float | None
    sub_scores: SubScores
    code_flags: list[CodeFlag]
    metrics: Metrics
    history: list[HistoryRow] = Field(default_factory=list, max_length=20)
    receipts: list[ReceiptRow] = Field(default_factory=list, max_length=20)


# ---------------------------------------------------- 1. supplier performance


class Pattern(Strict):
    type: Literal["improving", "declining", "seasonal_delays", "brand_substitution", "damage", "consistent", "other"]
    note: Text


class SupplierAnalysis(Strict):
    supplier_id: int
    flag: Level
    reasons: list[Text] = Field(min_length=1, max_length=4)
    patterns: list[Pattern] = Field(max_length=3)
    data_gaps: list[Text] = Field(max_length=4)


class PerformanceInput(Strict):
    request: RequestInfo
    candidates: list[Candidate] = Field(min_length=1, max_length=10)


class PerformanceOutput(Strict):
    suppliers: list[SupplierAnalysis] = Field(min_length=1, max_length=10)


# -------------------------------------------------------- 2. vendor selection


class SelectionInput(Strict):
    request: RequestInfo
    candidates: list[Candidate] = Field(min_length=1, max_length=10)
    analysis: list[SupplierAnalysis] = Field(min_length=1, max_length=10)
    code_top3: list[int] = Field(min_length=1, max_length=3)


class Pick(Strict):
    rank: int = Field(ge=1, le=3)
    supplier_id: int
    rationale: LongText
    caution: Text | None


class LeftOut(Strict):
    supplier_id: int
    reason: Text


class SelectionOutput(Strict):
    """No score and no confidence here: those stay the code's values."""

    picks: list[Pick] = Field(min_length=1, max_length=3)
    left_out: list[LeftOut] = Field(max_length=10)
    difference_reason: LongText | None


# ------------------------------------------------------------------ 3. emails


class PoLine(Strict):
    description: str = Field(max_length=300)
    quantity: float = Field(gt=0)
    unit: str | None = Field(default=None, max_length=50)
    unit_price: float = Field(gt=0)
    line_total: float = Field(gt=0)


class PoFacts(Strict):
    po_number: str = Field(max_length=40)
    supplier_name: str = Field(max_length=255)
    lines: list[PoLine] = Field(min_length=1, max_length=50)
    total_amount: float = Field(gt=0)
    expected_delivery: date


class DraftInput(Strict):
    po: PoFacts
    priority: Literal["low", "medium", "high", "urgent"]
    store_name: str = Field(max_length=150)
    store_address: str = Field(max_length=300)


class EmailProse(Strict):
    """What the LLM writes. The order details are put in by code."""

    subject: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=150)]
    opening: LongText
    closing: LongText


class EmailDraft(Strict):
    subject: str
    body: str


class ClassifyInput(Strict):
    reply_text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    po: PoFacts
    today: date


class ReplyReading(Strict):
    """What the LLM returns for a supplier's reply."""

    intent: Intent
    counter_price: float | None = Field(gt=0, le=10_000_000)
    counter_qty: float | None = Field(gt=0, le=1_000_000)
    new_delivery_date: date | None
    confidence: float = Field(ge=0, le=1)
    summary: Text


class ReplyClassification(ReplyReading):
    """After the code checks. needs_review = a manager has to look before it is used."""

    needs_review: bool
    review_reasons: list[str]


# ------------------------------------------------------------------- envelope


class Meta(Strict):
    agent: str
    model: str
    fake: bool
    generated_at: str
    duration_ms: int
    dropped_statements: int  # sentences removed because a number or link wasn't in the data


class PerformanceResponse(Strict):
    meta: Meta
    result: PerformanceOutput


class SelectionResponse(Strict):
    meta: Meta
    result: SelectionOutput


class DraftResponse(Strict):
    meta: Meta
    result: EmailDraft


class ClassifyResponse(Strict):
    meta: Meta
    result: ReplyClassification
