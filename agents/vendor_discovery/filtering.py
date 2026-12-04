from .normalize import domain_of, norm_name
from .schemas import Candidate, ExcludedVendor


def is_excluded(c: Candidate, exclude: list[ExcludedVendor]) -> bool:
    """Match on website domain first (reliable), then on normalised name."""
    cd, cn = c.domain, norm_name(c.name)
    for e in exclude:
        if e.website and domain_of(e.website) == cd:
            return True
        if e.name and cn and norm_name(e.name) == cn:
            return True
    return False


def apply_exclusions(cands: list[Candidate], exclude: list[ExcludedVendor]) -> tuple[list[Candidate], int]:
    kept = [c for c in cands if not is_excluded(c, exclude)]
    return kept, len(cands) - len(kept)
