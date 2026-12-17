"""Towns used to say how close a vendor is to the shop (Varca, Goa).

The shop's home town, state and the nearby places outside Goa come from env, so another
shop can change them without touching code:
  VENDOR_HOME_TOWN=Margao   VENDOR_HOME_STATE=Goa   VENDOR_NEARBY_PLACES=Karwar,Belagavi
A town is only detected when its name is written in the result text. Otherwise the city stays
empty and the screen shows "Location not known". Nothing is guessed.
"""
import os
import re

GOA_TOWNS = [
    "Margao", "Madgaon", "Varca", "Colva", "Benaulim", "Curtorim", "Verna", "Vasco", "Vasco da Gama", "Panaji", "Panjim",
    "Mapusa", "Ponda", "Quepem", "Cuncolim", "Canacona", "Chaudi", "Mormugao", "Bicholim", "Pernem", "Sanguem",
    "Valpoi", "Sanquelim", "Calangute", "Porvorim", "Old Goa", "Fatorda", "Navelim", "Chinchinim", "Cavelossim",
    "Salcete", "Bardez", "Tiswadi", "Dabolim", "Goa",
]
NEARBY_DEFAULT = ["Karwar", "Belagavi"]
OTHER_PLACES = [
    "Belgaum", "Hubli", "Hubballi", "Dharwad", "Kolhapur", "Sawantwadi", "Sindhudurg", "Kudal", "Ratnagiri", "Mumbai",
    "Pune", "Bengaluru", "Bangalore", "Mangaluru", "Mangalore", "Hyderabad", "Chennai", "Delhi", "New Delhi", "Kolkata",
    "Ahmedabad", "Kochi", "Surat", "Nashik", "Nagpur", "Jaipur", "Lucknow", "Indore", "Thane", "Navi Mumbai",
]
_SAME_TOWN = {"Madgaon": "Margao", "Panjim": "Panaji", "Belgaum": "Belagavi", "Bangalore": "Bengaluru", "Mangalore": "Mangaluru"}


def home() -> tuple[str, str]:
    return os.getenv("VENDOR_HOME_TOWN", "Margao").strip(), os.getenv("VENDOR_HOME_STATE", "Goa").strip()


def nearby_places() -> list[str]:
    raw = os.getenv("VENDOR_NEARBY_PLACES")
    return [p.strip() for p in raw.split(",") if p.strip()] if raw else list(NEARBY_DEFAULT)


def _canon(name: str) -> str:
    return _SAME_TOWN.get(name, name)


def group_of(place: str | None) -> str | None:
    """local = the home town, goa = elsewhere in the home state, nearby = the listed places, india = anywhere else."""
    if not place:
        return None
    town, state = home()
    p = _canon(place).lower()
    if p == _canon(town).lower():
        return "local"
    if p in {_canon(t).lower() for t in GOA_TOWNS} or p == state.lower():
        return "goa"
    if p in {_canon(t).lower() for t in nearby_places()}:
        return "nearby"
    return "india"


def find_place(text: str) -> str | None:
    """First known town written in the text; the general word 'Goa' only counts when no town is named."""
    town, _ = home()
    names = [town] + [t for t in GOA_TOWNS if t != "Goa"] + nearby_places() + OTHER_PLACES + ["Goa"]
    seen = set()
    best: tuple[int, str] | None = None
    for n in names:
        if n.lower() in seen:
            continue
        seen.add(n.lower())
        m = re.search(r"(?<![A-Za-z])" + re.escape(n) + r"(?![A-Za-z])", text, re.I)
        if m and (best is None or (n != "Goa" and (best[1] == "Goa" or m.start() < best[0]))):
            best = (m.start(), n)
    return _canon(best[1]) if best else None
