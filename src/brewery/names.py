"""Name normalization + similarity for candidate generation. Deterministic — the model never sees raw scans."""

from __future__ import annotations

import re
import unicodedata
from difflib import SequenceMatcher

# Words that describe the kind of business, not which one it is. Dropped for the "core" comparison only.
GENERIC = {
    "brewing", "brewery", "breweries", "brewers", "brewer", "brew", "brews", "company", "co", "llc", "inc", "ltd",
    "the", "brewpub", "brewhouse", "beer", "beers", "ale", "ales", "taproom", "tap", "and", "of", "craft",
    "distillery", "distilling", "distillers", "distilled", "spirits", "corp", "corporation", "works", "project",
}


def slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "x"


def normalize(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = s.replace("&", " and ").replace("'", "").replace("’", "")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def core(s: str) -> str:
    toks = [t for t in normalize(s).split() if t not in GENERIC]
    return " ".join(toks)


def similarity(a: str, b: str) -> float:
    """0..1. Max of full-string ratio, core ratio, and core token-set overlap (order/extra-word tolerant)."""
    na, nb = normalize(a), normalize(b)
    ca, cb = core(a), core(b)
    full = SequenceMatcher(None, na, nb).ratio()
    if not ca or not cb:
        return full
    c = SequenceMatcher(None, ca, cb).ratio()
    ta, tb = set(ca.split()), set(cb.split())
    inter = len(ta & tb)
    tokset = inter / min(len(ta), len(tb)) if inter else 0.0
    # Token overlap alone is generous ("Blue Moon" ⊂ "Blue Moon Grill Works"): weight it below exact core equality.
    return max(full, c, 0.9 * tokset if inter else 0.0, 1.0 if ca == cb else 0.0)


def rank(query: str, items: list[dict], key: str = "name", limit: int = 8) -> list[tuple[float, dict]]:
    scored = [(similarity(query, it.get(key) or ""), it) for it in items]
    scored.sort(key=lambda p: -p[0])
    return scored[:limit]
