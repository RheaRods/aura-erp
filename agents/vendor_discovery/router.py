from fastapi import APIRouter, HTTPException
from .schemas import SearchRequest, SearchResponse
from .service import search_vendors
from .tavily_client import TavilyError

# The shared-token check is applied to the whole app in main.py (Depends(require_token)).
router = APIRouter(prefix="/vendor-discovery", tags=["vendor-discovery"])


@router.post("/search", response_model=SearchResponse)
def search(req: SearchRequest) -> SearchResponse:
    try:
        return search_vendors(req)
    except TavilyError as e:
        # Same shape as the other agents' errors ({"error", "message"}); no key or query text in it.
        raise HTTPException(502, {"error": "search_failed", "message": str(e)})
