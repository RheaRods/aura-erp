"""Built-in sample vendors for building and testing the UI without spending Tavily credits.

All use the reserved .invalid TLD and are flagged is_sample=True. The database has a check
that stops a sample row from ever becoming a real supplier.
"""
from .schemas import Candidate, Evidence


def sample_candidates(product: str, city: str | None) -> list[Candidate]:
    rows = [
        ("Sample Wholesale Traders", "sample-wholesale.invalid", 112.0, "Delivery in 2-3 days", 4.4, ["FSSAI"], "high", "Margao", "local"),
        ("Sample Bulk Foods", "sample-bulkfoods.invalid", 118.5, "Delivers within 5 days", 4.0, ["FSSAI", "ISO 22000"], "medium", "Panaji", "goa"),
        ("Sample Supply Co", "sample-supply.invalid", None, None, None, [], "low", None, "india"),
    ]
    return [
        Candidate(
            name=n, domain=d, website=f"https://{d}", city=c, product_name_raw=product,
            quoted_price=p, product_match_score=m,
            evidence=Evidence(listed_price=p, delivery_info=dl, rating=r, certifications=cert, nearness=near,
                              source_urls=[f"https://{d}/sample"]),
            is_sample=True,
        )
        for n, d, p, dl, r, cert, m, c, near in rows
    ]
