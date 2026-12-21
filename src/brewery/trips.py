"""Trips: breweries visited within a few days of each other, away from home. Detected in code from first-visit
dates and places; the admin can name a trip or hide one (stored as overrides, never deleted).

  detect(visits)       → [{id, start, end, regions, visits: [ids], approx: [ids], members}]
  with_overrides(...)  → detected trips + {name, hidden} from TRIP rows (matched by shared members, so a trip keeps
                         its name when a brewery is added to it later)
  public(...)          → visible trips for the public snapshot
"""

from __future__ import annotations

import datetime as dt
import math

from brewery import db, settings

PK = "TRIP"
HOME = [(43.0389, -87.9065), (41.8781, -87.6298)]     # Milwaukee, Chicago — local visits aren't trips
HOME_MILES = 35
HOME_STATE = "WI"
GAP_DAYS = 3            # a day or two without a brewery still counts as the same trip
HOP_MILES = 300         # …unless the next brewery is this far from the last one
NEAR_MILES = 50         # a ≈ (month) date joins a trip it sits near


def miles(a: tuple[float, float], b: tuple[float, float]) -> float:
    r = math.radians
    h = math.sin(r(b[0] - a[0]) / 2) ** 2 + math.cos(r(a[0])) * math.cos(r(b[0])) * math.sin(r(b[1] - a[1]) / 2) ** 2
    return 2 * 3958.8 * math.asin(math.sqrt(h))


def _pt(v: dict) -> tuple[float, float] | None:
    p = v.get("place") or {}
    if (v.get("match") or {}).get("state") == "needs_review" or p.get("lat") is None:
        return None
    return float(p["lat"]), float(p["lon"])


def _where(v: dict) -> str:
    return v.get("region") or v.get("group") or ""


def detect(vs: list[dict]) -> list[dict]:
    pool = [v for v in vs if not v.get("archived") and v.get("tab") in ("us", "intl") and _pt(v)
            and not any(miles(_pt(v), h) < HOME_MILES for h in HOME)]
    dated = sorted((v for v in pool if len((v.get("first_visit") or {}).get("date") or "") == 10
                    and (v.get("first_visit") or {}).get("source") != "nearby_trip"),
                   key=lambda v: (v["first_visit"]["date"], v["id"]))
    groups: list[list[dict]] = []
    for v in dated:
        d = dt.date.fromisoformat(v["first_visit"]["date"])
        if groups:
            last = groups[-1][-1]
            gap = (d - dt.date.fromisoformat(last["first_visit"]["date"])).days
            if gap <= GAP_DAYS and miles(_pt(v), _pt(last)) <= HOP_MILES:
                groups[-1].append(v)
                continue
        groups.append([v])
    trips = [{"start": g[0]["first_visit"]["date"], "end": g[-1]["first_visit"]["date"],
              "visits": [v["id"] for v in g], "approx": [], "_pts": [_pt(v) for v in g],
              "_regions": [_where(v) for v in g]} for g in groups]
    # a month-only date from a nearby trip joins the trip it came from
    for v in pool:
        fv = v.get("first_visit") or {}
        if fv.get("source") != "nearby_trip" or not fv.get("date"):
            continue
        for t in trips:
            if t["start"][:7] <= fv["date"][:7] <= t["end"][:7] and any(miles(_pt(v), p) <= NEAR_MILES for p in t["_pts"]):
                t["approx"].append(v["id"])
                t["_regions"].append(_where(v))
                break
    out = []
    for t in trips:
        if len(t["visits"]) + len(t["approx"]) < 2:          # one brewery isn't a trip
            continue
        t.pop("_pts")
        t["regions"] = sorted(set(t.pop("_regions")))
        t["members"] = t["visits"] + t["approx"]
        base = f"{t['start']}-{(t['regions'][0] or 'x').lower()}"
        t["id"] = base if base not in {o["id"] for o in out} else f"{base}-{len(out)}"
        # home-state outings (Madison, Green Bay…) are usually not trips: hidden until the admin shows one
        t["home_state"] = t["regions"] == [HOME_STATE]
        out.append(t)
    return out


def overrides() -> list[dict]:
    return db.store().query(PK)


def with_overrides(vs: list[dict]) -> list[dict]:
    ov = overrides()
    out = []
    for t in detect(vs):
        mem = set(t["members"])
        best = max(ov, key=lambda o: len(mem & set(o.get("members") or [])), default=None)
        if best and len(mem & set(best.get("members") or [])) * 2 >= min(len(mem), len(best.get("members") or [])):
            hidden = best.get("hidden")
            t.update(id=best["sk"], name=best.get("name") or None,
                     hidden=t["home_state"] if hidden is None else bool(hidden))
        else:
            t.update(name=None, hidden=t["home_state"])
        out.append(t)
    return out


def set_override(trip_id: str, members: list[str], name: str | None = None, hidden: bool | None = None) -> dict:
    cur = db.store().get(PK, trip_id) or {"pk": PK, "sk": trip_id}
    if name is not None:
        cur["name"] = name.strip()[:80] or None
    if hidden is not None:
        cur["hidden"] = bool(hidden)
    cur["members"] = members
    cur["updated_at"] = settings.now()
    db.store().put(cur)
    return cur


def public(vs: list[dict]) -> list[dict]:
    return [{k: t[k] for k in ("id", "name", "start", "end", "regions", "visits", "approx")}
            for t in with_overrides(vs) if not t["hidden"]]
