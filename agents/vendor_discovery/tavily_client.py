import httpx

TAVILY_URL = "https://api.tavily.com/search"


class TavilyError(RuntimeError):
    pass


class TavilyClient:
    """Basic-depth search only (1 credit per call). Advanced depth costs 2, so it is never used here."""

    def __init__(self, api_key: str, timeout: float = 15.0, transport: httpx.BaseTransport | None = None):
        self.api_key = api_key
        self.timeout = timeout
        self.transport = transport

    def search(self, query: str, max_results: int = 8) -> list[dict]:
        body = {"query": query, "search_depth": "basic", "max_results": max_results, "include_answer": False}
        try:
            with httpx.Client(timeout=self.timeout, transport=self.transport) as c:
                r = c.post(TAVILY_URL, json=body, headers={"Authorization": f"Bearer {self.api_key}"})
        except httpx.HTTPError as e:
            raise TavilyError(f"Tavily unreachable: {e.__class__.__name__}") from e
        if r.status_code != 200:
            raise TavilyError(f"Tavily returned HTTP {r.status_code}")
        return r.json().get("results", [])
