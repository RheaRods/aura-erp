"""Rule-based fact extraction from search snippets.

No guessing: a fact is only filled when the text states it. Each result's URL is
recorded as the source. (An LLM step can be added later, but it must keep this rule.)
"""
import re
from .normalize import domain_of
from .schemas import Candidate, Evidence

# Pages that are not vendors (reference, social, news-like). Marketplaces are kept: they list vendors.
NOT_VENDOR_DOMAINS = {
    "wikipedia.org", "en.wikipedia.org", "youtube.com", "reddit.com", "quora.com", "pinterest.com",
    "facebook.com", "instagram.com", "twitter.com", "x.com", "linkedin.com", "medium.com",
    # Shops that sell to shoppers, not to a store. B2B marketplaces (IndiaMART, TradeIndia) are kept on purpose.
    "swiggy.com", "zepto.com", "zeptonow.com", "blinkit.com", "bigbasket.com", "amazon.in", "amazon.com",
    "flipkart.com", "jiomart.com", "dmart.in", "dmartindia.com", "meesho.com", "snapdeal.com", "myntra.com",
    "nykaa.com", "1mg.com", "pharmeasy.in", "netmeds.com", "licious.in", "freshtohome.com", "grofers.com",
}

# Pages that explain a product instead of selling it in bulk.
_INFO_TITLE = re.compile(r"\b(ingredients|nutrition facts|health benefits|benefits of|recipe|how to|what is|review|vs\.?|guide)\b", re.I)
_B2B_WORDS = re.compile(r"\b(wholesale|wholesaler|bulk|distributor|dealer|supplier|stockist|trader|b2b|manufacturer|moq)\b", re.I)
_CONSUMER_TITLE = re.compile(r"\bbuy\b.*\b(online|at best price)\b", re.I)

CERTS = {
    "FSSAI": r"\bfssai\b", "ISO 9001": r"\biso\s*9001\b", "ISO 22000": r"\biso\s*22000\b",
    "HACCP": r"\bhaccp\b", "GMP": r"\bgmp\b", "GST registered": r"\bgst(?:in)?\s*(?:registered|number|no)\b",
    "BIS": r"\bbis\s*(?:certified|licen[cs]e)\b",
}
_PRICE = re.compile(r"(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)", re.I)
_DELIVERY = re.compile(r"([^.\n]{0,40}\b(?:deliver(?:y|ed|s)?|dispatch(?:ed)?|ships?)\b[^.\n]{0,60}\b\d+\s*(?:-|to)?\s*\d*\s*(?:hours?|days?|weeks?)\b[^.\n]{0,20})", re.I)
_RATING = re.compile(r"\b([1-5](?:\.\d)?)\s*(?:/\s*5|out of 5|stars?)\b", re.I)
_PHONE = re.compile(r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)")
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def is_vendor_domain(domain: str | None) -> bool:
    if not domain:
        return False
    return not any(domain == d or domain.endswith("." + d) for d in NOT_VENDOR_DOMAINS)


def match_score(text: str, product: str, brand: str | None) -> str | None:
    t = text.lower()
    words = [w for w in re.findall(r"[a-z0-9]+", product.lower()) if len(w) > 2]
    if not words:
        return None
    hit = sum(w in t for w in words) / len(words)
    brand_ok = (not brand) or brand.lower() in t
    if hit == 1 and brand_ok:
        return "high"
    if hit >= 0.5:
        return "medium"
    return "low" if hit > 0 else None


def extract_evidence(text: str, url: str) -> Evidence:
    ev = Evidence(source_urls=[url])
    if m := _PRICE.search(text):
        ev.listed_price = float(m.group(1).replace(",", ""))
        ev.price_text = m.group(0)
    if m := _DELIVERY.search(text):
        ev.delivery_info = " ".join(m.group(1).split())
    if m := _RATING.search(text):
        ev.rating = float(m.group(1))
    ev.certifications = [name for name, pat in CERTS.items() if re.search(pat, text, re.I)]
    return ev


def candidate_from_result(res: dict, product: str, brand: str | None, city: str | None) -> Candidate | None:
    url = res.get("url") or ""
    domain = domain_of(url)
    if not is_vendor_domain(domain):
        return None
    text = f"{res.get('title', '')}. {res.get('content', '')}"
    title0 = res.get("title") or ""
    if _INFO_TITLE.search(title0) and not _B2B_WORDS.search(title0):
        return None                      # an article, not a seller
    if _CONSUMER_TITLE.search(title0) and not _B2B_WORDS.search(text):
        return None                      # a shopper-facing product page with no sign of bulk selling
    ev = extract_evidence(text, url)
    title = (res.get("title") or domain).strip()
    name = re.split(r"\s[|\-–—:]\s", title)[0].strip() or domain
    phone = _PHONE.search(text)
    email = _EMAIL.search(text)
    return Candidate(
        name=name[:200], domain=domain, website=f"https://{domain}",
        phone=phone.group(0).strip() if phone else None,
        email=email.group(0) if email else None,
        city=city, product_name_raw=title[:200],
        quoted_price=ev.listed_price,
        product_match_score=match_score(text, product, brand),
        evidence=ev,
    )
