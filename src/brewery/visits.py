"""Visits: one row per place in the sheet, plus the app-owned fields the sheet doesn't have.

Sheet-owned: name, tab, group, region, ashley (from colour), years (bourbon), seen_first/seen_last, archived.
App-owned:   first_visit {date, source, evidence}, notes, rating, ashley_override, match, place, closed,
             alt_locations [{address, city, years, note, lat, lon}] (former taprooms — used to match location history).
Visit ids are stable: <tab>:<region or group slug>:<name slug>. A rename in the sheet is a new id; the old row is
archived and, when the names are clearly the same place, its app-owned fields carry over (noted in the sync).
"""

from __future__ import annotations

from brewery import db, names, settings
from brewery.sheet import Entry

PK = "VISIT"
APP_FIELDS = ("first_visit", "notes", "rating", "ashley_override", "match", "place", "closed", "alt_locations")

# match.state: pending → matched | located | needs_review | unmatched | failed
AUTO_STATES = {"matched", "located"}


def visit_id(tab: str, group: str, region: str | None, name: str) -> str:
    where = region if tab == "us" else ("ky" if tab == "bourbon" else names.slug(group))
    return f"{tab}:{where.lower()}:{names.slug(name)}"


def all_visits(store: db.Store | None = None, include_archived: bool = True) -> list[dict]:
    rows = (store or db.store()).query(PK)
    return rows if include_archived else [r for r in rows if not r.get("archived")]


def get(vid: str, store: db.Store | None = None) -> dict | None:
    return (store or db.store()).get(PK, vid)


def save(v: dict, store: db.Store | None = None) -> dict:
    v["pk"], v["sk"] = PK, v["id"]
    v["updated_at"] = settings.now()
    (store or db.store()).put(v)
    return v


def ashley(v: dict) -> bool:
    o = v.get("ashley_override")
    return bool(o) if o is not None else bool(v.get("ashley_sheet"))


def needs_match(v: dict) -> bool:
    m = v.get("match") or {}
    return not v.get("archived") and m.get("state") in (None, "pending", "failed")


def apply_sheet(entries: list[Entry], store: db.Store | None = None, now: str | None = None) -> dict:
    """Upsert sheet entries. Returns {new, returned, archived, renamed, changed, notes, to_match}."""
    store = store or db.store()
    now = now or settings.now()
    today = now[:10]
    existing = {v["id"]: v for v in all_visits(store)}
    seen: dict[str, dict] = {}
    res: dict = {"new": [], "returned": [], "archived": [], "renamed": [], "changed": [], "notes": []}

    for e in entries:
        vid = visit_id(e.tab, e.group, e.region, e.name)
        if vid in seen:             # same place twice (bourbon across years, or a duplicate cell)
            v = seen[vid]
            if e.year and e.year not in v.get("years", []):
                v["years"] = sorted([*v.get("years", []), e.year])
            elif not e.year:
                res["notes"].append(f"Duplicate in sheet: '{e.name}' ({e.group}) — counted once")
            continue
        v = existing.get(vid) or {"id": vid, "seen_first": today, "match": {"state": "pending"}}
        is_new = vid not in existing
        before = (v.get("ashley_sheet"), v.get("archived"), v.get("group"))
        v.update(name=e.name, tab=e.tab, kind=e.kind, group=e.group, region=e.region, seen_last=today,
                 ashley_sheet=(not e.yellow) if e.ashley_from_color else False, sheet_pos=[e.col, e.row])
        if e.year:
            v["years"] = [e.year]       # rebuilt every sync from the sheet; more years appended above
        if is_new:
            res["new"].append(vid)
        elif v.get("archived"):
            v["archived"] = False
            v.pop("archived_at", None)
            res["returned"].append(vid)
        elif before[0] is not None and before[0] != v["ashley_sheet"]:
            res["changed"].append(vid)
        seen[vid] = v

    gone = [v for vid, v in existing.items() if vid not in seen and not v.get("archived")]
    for old in gone:
        old.update(archived=True, archived_at=now)
        res["archived"].append(old["id"])
        # rename detection: a new id in the same tab/group with a near-identical name inherits app fields
        best, score = None, 0.0
        for nid in res["new"]:
            n = seen[nid]
            if n["tab"] == old["tab"] and n["group"] == old.get("group"):
                s = names.similarity(n["name"], old["name"])
                if s > score:
                    best, score = n, s
        if best and score >= 0.85 and not best.get("renamed_from"):
            for f in APP_FIELDS:
                if old.get(f) is not None:
                    best[f] = old[f]
            best["renamed_from"] = old["id"]
            best["seen_first"] = old.get("seen_first", best["seen_first"])
            res["renamed"].append([old["id"], best["id"]])

    for v in [*seen.values(), *gone]:
        v["pk"], v["sk"] = PK, v["id"]
        v["updated_at"] = now
    store.batch_put([*seen.values(), *gone])

    # bourbon: the sheet's year column is a first-visit date (year precision) unless an admin set something better
    for v in seen.values():
        fv = v.get("first_visit") or {}
        if v.get("years") and (not fv.get("date") or fv.get("source") == "sheet_year") \
                and fv.get("date") != str(min(v["years"])):
            v["first_visit"] = {"date": str(min(v["years"])), "source": "sheet_year"}
            save(v, store)

    res["to_match"] = [vid for vid, v in seen.items() if needs_match(v)]
    res["active"] = len(seen)
    return res


def set_match(v: dict, match: dict, place: dict | None = None, closed: bool | None = None) -> dict:
    v["match"] = {**match, "updated_at": settings.now()}
    if place is not None:
        v["place"] = place
    if closed is not None:
        v["closed"] = closed
    return v


def public(v: dict) -> dict:
    """What the public site sees (snapshot). No match internals, no review proposals."""
    m = v.get("match") or {}
    # A place still waiting in the review queue is unconfirmed (e.g. found in another state than the sheet says):
    # keep it off the public map until an admin approves or sets it.
    p = {} if m.get("state") == "needs_review" else (v.get("place") or {})
    fv = v.get("first_visit") or {}
    return {
        "id": v["id"], "name": v["name"], "kind": v["kind"], "tab": v["tab"], "group": v.get("group"),
        "region": v.get("region"), "ashley": ashley(v), "years": v.get("years"),
        "first_visit": fv.get("date"), "first_visit_approx": fv.get("source") == "nearby_trip",
        "seen_first": v.get("seen_first"),
        "ref": m.get("ref") if m.get("state") == "matched" else None,
        "status": m.get("state"), "closed": bool(v.get("closed")),
        "city": p.get("city"), "country": p.get("country"), "address": p.get("address"),
        "lat": p.get("lat"), "lon": p.get("lon"), "website": p.get("website"), "place_name": p.get("name"),
        "notes": v.get("notes"), "rating": v.get("rating"), "archived": bool(v.get("archived")),
    }
