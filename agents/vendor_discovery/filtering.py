from .normalize import domain_of, norm_name
from .schemas import Candidate, ExcludedVendor


def _url_key(u: str | None) -> str:
    s = (u or "").strip().lower().split("?")[0].rstrip("/")
    return s.split("://")[-1].removeprefix("www.")


def is_excluded(c: Candidate, exclude: list[ExcludedVendor]) -> bool:
    """Match on website domain first (reliable), then on normalised name.
    A marketplace company page has no domain: it matches on its own page link, never on 'indiamart.com'."""
    cd, cn = c.domain, norm_name(c.name)
    for e in exclude:
        if cd is None:
            if e.website and _url_key(e.website) == _url_key(c.website):
                return True
        elif e.website and domain_of(e.website) == cd:
            return True
        if e.name and cn and norm_name(e.name) == cn:
            return True
    return False


def apply_exclusions(cands: list[Candidate], exclude: list[ExcludedVendor]) -> tuple[list[Candidate], int]:
    kept = [c for c in cands if not is_excluded(c, exclude)]
    return kept, len(cands) - len(kept)
