from typing import Literal, Optional
from pydantic import BaseModel, Field


class ExcludedVendor(BaseModel):
    """A vendor already rejected / declined / unavailable for this request."""
    supplier_id: Optional[int] = None
    name: Optional[str] = None
    website: Optional[str] = None   # URL or bare domain


class SearchRequest(BaseModel):
    request_id: str
    product_name: str = Field(min_length=2, max_length=200)
    brand: Optional[str] = None
    category: Optional[str] = None
    city: Optional[str] = None
    quantity: Optional[float] = None
    search_round: int = Field(default=1, ge=1)
    exclude: list[ExcludedVendor] = Field(default_factory=list)
    max_results: int = Field(default=5, ge=1, le=10)


class Evidence(BaseModel):
    """Every fact carries its source URL. A fact that wasn't found stays None."""
    listed_price: Optional[float] = None
    price_text: Optional[str] = None
    delivery_info: Optional[str] = None
    rating: Optional[float] = None          # out of 5
    certifications: list[str] = Field(default_factory=list)
    source_urls: list[str] = Field(default_factory=list)


class Candidate(BaseModel):
    name: str
    domain: str
    website: str
    phone: Optional[str] = None
    email: Optional[str] = None
    city: Optional[str] = None
    product_name_raw: Optional[str] = None
    quoted_price: Optional[float] = None
    product_match_score: Optional[Literal["high", "medium", "low"]] = None
    evidence: Evidence = Field(default_factory=Evidence)
    is_sample: bool = False


class SearchResponse(BaseModel):
    status: Literal["ok", "none_eligible"]
    source: Literal["tavily", "sample"]
    candidates: list[Candidate]
    filtered_out: int = 0        # results dropped because they were on the exclusion list
    message: Optional[str] = None
