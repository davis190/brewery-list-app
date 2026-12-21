"""Kentucky Bourbon Trail catalog: the official trail + the Craft Tour, labelled by tour.

Rebuilt by the agent (web research on the official site) quarterly or on demand. Distilleries that drop off the
official lists are delisted with a date, never deleted — a past visit still points at them.
"""

from __future__ import annotations

from brewery import db, geo, names, settings

PK = "BOURBON"
# Since 2023 every member is on the one Kentucky Bourbon Trail; "craft_tour" is kept only for older data.
TOURS = {"bourbon_trail": "Kentucky Bourbon Trail", "craft_tour": "Bourbon Trail Craft Tour"}


def catalog(store: db.Store | None = None) -> list[dict]:
    return (store or db.store()).query(PK)


def get(cid: str) -> dict | None:
    return db.store().get(PK, cid)


def public(r: dict) -> dict:
    return {k: r.get(k) for k in ("id", "name", "tour", "region", "secondary", "city", "address", "lat", "lon",
                                  "website", "listed")}


def apply_catalog(entries: list[dict], store: db.Store | None = None, now: str | None = None,
                  geocoder=geo.geocode) -> dict:
    """entries: [{name, tour, city, address, website}] from the agent. Returns counts + notes."""
    store = store or db.store()
    now = now or settings.now()
    existing = {r["id"]: r for r in catalog(store)}
    seen: set[str] = set()
    out, notes = [], []
    added = changed = 0
    for e in entries:
        name = " ".join((e.get("name") or "").split())
        tour = e.get("tour")
        if not name or tour not in TOURS:
            notes.append(f"Skipped catalog entry without a name/tour: {e!r}"[:200])
            continue
        cid = names.slug(name)
        if cid in seen:
            continue
        seen.add(cid)
        old = existing.get(cid) or {}
        r = {**old, "pk": PK, "sk": cid, "id": cid, "name": name, "tour": tour, "city": e.get("city"),
             "address": e.get("address"), "website": e.get("website"), "region": e.get("region"),
             "secondary": bool(e.get("secondary")), "listed": True, "last_seen": now}
        if e.get("lat") is not None and e.get("lon") is not None:      # official coordinates beat geocoding
            r["lat"], r["lon"] = round(float(e["lat"]), 6), round(float(e["lon"]), 6)
        r.pop("delisted_at", None)
        if not old:
            added += 1
            r["first_seen"] = now
        elif old.get("tour") != tour or old.get("address") != r["address"]:
            changed += 1
        if e.get("lat") is None and (r.get("lat") is None or old.get("address") != r["address"]):
            hit = geocoder(", ".join(x for x in (r.get("address"), r.get("city"), "Kentucky") if x), "US")
            if hit:
                r["lat"], r["lon"] = hit["lat"], hit["lon"]
            else:
                notes.append(f"Couldn't place {name} on the map")
        out.append(r)
    delisted = 0
    for cid, old in existing.items():
        if cid not in seen and old.get("listed", True):
            old.update(listed=False, delisted_at=now)
            out.append(old)
            delisted += 1
            notes.append(f"{old['name']} is no longer on the official {TOURS.get(old.get('tour'), 'tour')} list")
    store.batch_put(out)
    return {"listed": len(seen), "added": added, "changed": changed, "delisted": delisted, "notes": notes}
