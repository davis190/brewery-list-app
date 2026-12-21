"""Brewers Association directory: monthly import of the public BA JSON, per-state lookup + candidate search.

Everything US is stored (so a visit can match a brand / office / contract row), but only "visitable" types count
toward the unvisited lists and per-state progress. Rows that disappear from the feed are delisted, never deleted.
"""

from __future__ import annotations

import functools
import json
import urllib.request

from brewery import db, names, regions, settings

BA_URL = "https://www.brewersassociation.org/wp-content/themes/ba2019/json-store/breweries/breweries.json"
VISITABLE = {"Taproom", "Brewpub", "Micro", "Regional", "Large", "Location", "Alt Prop"}


def fetch_feed() -> list[dict]:
    req = urllib.request.Request(BA_URL, headers={"User-Agent": "Mozilla/5.0 (brewery-list)"})
    with urllib.request.urlopen(req, timeout=60) as r:  # noqa: S310 — fixed https URL
        return json.load(r)


def _row(b: dict, now: str) -> dict | None:
    a = b.get("BillingAddress") or {}
    st = (a.get("stateCode") or "").upper()
    if a.get("countryCode") != "US" or st not in regions.STATES or not b.get("Id") or not b.get("Name"):
        return None
    t = b.get("Brewery_Type__c")
    lat, lon = a.get("latitude"), a.get("longitude")
    return {
        "pk": f"DIR#{st}", "sk": b["Id"], "id": b["Id"], "state": st, "name": " ".join(b["Name"].split()),
        "city": a.get("city"), "street": a.get("street"), "zip": a.get("postalCode"),
        "lat": round(float(lat), 6) if lat is not None else None,
        "lon": round(float(lon), 6) if lon is not None else None,
        "type": t, "website": b.get("Website"), "phone": b.get("Phone"),
        "visitable": t in VISITABLE, "listed": True, "last_seen": now,
    }


def import_feed(feed: list[dict], store: db.Store | None = None, now: str | None = None) -> dict:
    """Upsert the feed; delist rows that vanished. Returns counts for the sync record."""
    store = store or db.store()
    now = now or settings.now()
    rows = [r for r in (_row(b, now) for b in feed) if r]
    by_state: dict[str, list[dict]] = {}
    for r in rows:
        by_state.setdefault(r["state"], []).append(r)
    added = delisted = relisted = 0
    out: list[dict] = []
    for st in regions.STATES:
        existing = {e["id"]: e for e in store.query(f"DIR#{st}")}
        fresh = {r["id"]: r for r in by_state.get(st, [])}
        for rid, r in fresh.items():
            old = existing.get(rid)
            if not old:
                added += 1
                r["first_seen"] = now
            else:
                r["first_seen"] = old.get("first_seen", now)
                if not old.get("listed", True):
                    relisted += 1
            out.append(r)
        for rid, old in existing.items():
            if rid not in fresh and old.get("listed", True):
                old.update(listed=False, delisted_at=now)
                out.append(old)
                delisted += 1
    store.batch_put(out)
    counts = {st: sum(1 for r in by_state.get(st, []) if r["visitable"]) for st in regions.STATES}
    store.put({"pk": "DIRMETA", "sk": "counts", "visitable": counts, "updated_at": now, "total": len(rows)})
    state_dir.cache_clear()
    return {"rows": len(rows), "added": added, "delisted": delisted, "relisted": relisted,
            "visitable": sum(counts.values())}


@functools.lru_cache(maxsize=64)
def _state_dir_cached(st: str) -> tuple[dict, ...]:
    return tuple(db.store().query(f"DIR#{st}"))


def state_dir(st: str) -> list[dict]:
    return list(_state_dir_cached(st))


state_dir.cache_clear = _state_dir_cached.cache_clear  # type: ignore[attr-defined]


def get(st: str, rid: str) -> dict | None:
    return db.store().get(f"DIR#{st}", rid)


def public(r: dict) -> dict:
    return {k: r.get(k) for k in ("id", "state", "name", "city", "street", "zip", "lat", "lon", "type", "website",
                                  "visitable", "listed")}


def candidates(name: str, st: str, limit: int = 8, city: str | None = None) -> list[dict]:
    rows = state_dir(st)
    ranked = names.rank(name, rows, limit=limit * 2)
    out = []
    for score, r in ranked:
        bonus = 0.05 if city and (r.get("city") or "").lower() == city.lower() else 0.0
        out.append({**public(r), "score": round(min(1.0, score + bonus), 3)})
    out.sort(key=lambda r: -r["score"])
    return out[:limit]


def exact(name: str, st: str) -> dict | None:
    """The unique LISTED row whose normalized core name equals this one — the only automatic, model-free match."""
    c = names.core(name)
    if not c:
        return None
    hits = [r for r in state_dir(st) if r.get("listed", True) and names.core(r["name"]) == c]
    return hits[0] if len(hits) == 1 else None
