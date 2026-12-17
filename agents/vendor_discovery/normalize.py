import re
from urllib.parse import urlparse

_LEGAL = re.compile(r"\b(pvt|private|ltd|limited|llp|inc|co|company|traders?|enterprises?|distributors?|suppliers?|wholesalers?|and|the)\b", re.I)


def domain_of(url_or_domain: str | None) -> str | None:
    """'https://www.Example.com/a?b' -> 'example.com'. None if it isn't a usable host."""
    if not url_or_domain:
        return None
    s = url_or_domain.strip().lower()
    if "://" not in s:
        s = "https://" + s
    host = urlparse(s).hostname or ""
    host = host.removeprefix("www.")
    return host if "." in host else None


def norm_name(name: str | None) -> str:
    """Name used only to compare vendors: lowercase, no punctuation, no legal / generic words."""
    if not name:
        return ""
    s = re.sub(r"[^a-z0-9 ]+", " ", name.lower())
    s = _LEGAL.sub(" ", s)
    return re.sub(r"\s+", " ", s).strip()
