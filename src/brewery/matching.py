"""Matching a visit to a directory row (BA or bourbon catalog) or, failing that, to a real place on the map.

Code does everything deterministic: candidate generation, the exact-name shortcut, validation of what the model
says, the accept/review policy, and all writes. The agent (AgentCore Runtime, Sonnet 4.6 + web search) only
investigates and proposes. Policy:
  * exact unique core-name match in the state's directory → matched (no model)
  * agent "match" to a known candidate, confidence high, not closed → matched
  * agent "located" (not in any directory: closed, too new, non-US) with geocoded coordinates, high confidence
    → located (closed flag kept)
  * anything else (medium/low, a match to a closed row, an id we didn't offer, unknown) → needs_review
Closed / renamed places are never removed; they keep a pin on the map.
"""

from __future__ import annotations

import logging

from brewery import agentcore, bourbon, directory, geo, names, regions, visits

log = logging.getLogger(__name__)


def place_from_ba(r: dict) -> dict:
    p = {"name": r["name"], "address": r.get("street"), "city": r.get("city"), "region": r.get("state"),
         "country": "US", "lat": r.get("lat"), "lon": r.get("lon"), "website": r.get("website"), "source": "ba"}
    if p["lat"] is None:
        hit = geo.geocode(", ".join(x for x in (r.get("street"), r.get("city"), r.get("state")) if x), "US")
        if hit:
            p.update(lat=hit["lat"], lon=hit["lon"], source="ba+geocode")
    return p


def place_from_bourbon(r: dict) -> dict:
    return {"name": r["name"], "address": r.get("address"), "city": r.get("city"), "region": "KY", "country": "US",
            "lat": r.get("lat"), "lon": r.get("lon"), "website": r.get("website"), "source": "bourbon",
            "tour": r.get("tour")}


def resolve_ref(ref: dict) -> tuple[dict | None, dict | None]:
    """ref → (directory row, place)."""
    if ref.get("type") == "ba":
        r = directory.get(ref["state"], ref["id"])
        return (r, place_from_ba(r)) if r else (None, None)
    if ref.get("type") == "bourbon":
        r = bourbon.get(ref["id"])
        return (r, place_from_bourbon(r)) if r else (None, None)
    return None, None


def candidates_for(v: dict) -> list[dict]:
    if v["kind"] == "bourbon":
        rows = bourbon.catalog()
        ranked = names.rank(v["name"], rows, limit=12)
        return [{**bourbon.public(r), "type": "bourbon", "score": round(s, 3)} for s, r in ranked]
    if v["tab"] == "us" and v.get("region"):
        return [{**c, "type": "ba"} for c in directory.candidates(v["name"], v["region"])]
    return []


def exact_ref(v: dict) -> dict | None:
    if v["kind"] == "bourbon":
        c = names.core(v["name"])
        hits = [r for r in bourbon.catalog() if r.get("listed", True) and c and names.core(r["name"]) == c]
        return {"type": "bourbon", "id": hits[0]["id"]} if len(hits) == 1 else None
    if v["tab"] == "us" and v.get("region"):
        r = directory.exact(v["name"], v["region"])
        return {"type": "ba", "id": r["id"], "state": r["state"]} if r else None
    return None


def decide(v: dict, result: dict, cands: list[dict]) -> dict:
    """Apply policy to the agent's answer. Mutates and returns v (not saved)."""
    if result.get("extra_candidate"):
        cands = [*cands, result["extra_candidate"]]
    by_id = {c["id"]: c for c in cands}
    decision = result.get("decision")
    conf = result.get("confidence") or "low"
    closed = bool(result.get("closed"))
    proposal = {k: result.get(k) for k in ("decision", "confidence", "reasoning", "sources", "closed")}
    base = {"method": "agent", "confidence": conf, "reasoning": result.get("reasoning"),
            "sources": result.get("sources") or [], "model": result.get("model"), "attempts":
            int((v.get("match") or {}).get("attempts", 0)) + 1}

    if decision == "match" and result.get("candidate_id") in by_id:
        c = by_id[result["candidate_id"]]
        ref = {"type": c["type"], "id": c["id"], **({"state": c["state"]} if c["type"] == "ba" else {})}
        _, place = resolve_ref(ref)
        if conf == "high" and not closed:
            return visits.set_match(v, {**base, "state": "matched", "ref": ref}, place=place, closed=False)
        proposal.update(ref=ref, place=place, candidate=c)
        return visits.set_match(v, {**base, "state": "needs_review", "proposal": proposal})

    if decision == "match":      # an id we didn't offer — never trusted
        proposal["reasoning"] = f"(model chose an unknown candidate) {proposal.get('reasoning') or ''}"

    place = result.get("place") or None
    if decision == "located" and place and place.get("lat") is not None:
        place = {**place, "source": "agent"}
        # High confidence + a geocoded address is trusted, closed or not (closed places keep their pin, flagged) —
        # unless it sits in a different state than the sheet column says (a sheet mistake or a wrong place).
        other_state = v["tab"] == "us" and place.get("region") and \
            regions.state_code(place["region"]) not in (None, v.get("region"))
        if other_state:
            proposal["reasoning"] = (f"Found in {place['region']}, but the sheet lists it under {v.get('region')}. "
                                     f"{proposal.get('reasoning') or ''}")
        elif conf == "high":
            return visits.set_match(v, {**base, "state": "located"}, place=place, closed=closed)
        proposal["place"] = place
    elif place:
        proposal["place"] = place
    proposal["candidates"] = cands[:5]
    return visits.set_match(v, {**base, "state": "needs_review", "proposal": proposal})


def match_visit(vid: str, invoke=agentcore.invoke) -> dict | None:
    """Run matching for one visit and save it. Returns the saved visit (None if missing/archived)."""
    v = visits.get(vid)
    if not v or v.get("archived"):
        return None
    ref = exact_ref(v)
    if ref:
        _, place = resolve_ref(ref)
        visits.set_match(v, {"state": "matched", "ref": ref, "method": "exact", "confidence": "high",
                             "reasoning": "Unique exact name match in the directory"}, place=place, closed=False)
        return visits.save(v)
    cands = candidates_for(v)
    task = {"task": "match", "visit": {k: v.get(k) for k in ("id", "name", "kind", "tab", "group", "region",
                                                             "notes")},
            "candidates": cands}
    try:
        result = invoke(task)
    except Exception as e:
        log.exception("agent match failed")
        m = v.get("match") or {}
        visits.set_match(v, {**m, "state": "failed", "error": type(e).__name__,
                             "attempts": int(m.get("attempts", 0)) + 1})
        return visits.save(v)
    if result.get("error"):
        visits.set_match(v, {"state": "failed", "error": str(result["error"])[:300]})
        return visits.save(v)
    decide(v, result, cands)
    return visits.save(v)


# ── admin decisions ──────────────────────────────────────────────────────────

def approve(v: dict) -> dict:
    m = v.get("match") or {}
    p = m.get("proposal") or {}
    if p.get("ref"):
        _, place = resolve_ref(p["ref"])
        return visits.set_match(v, {**_admin(m), "state": "matched", "ref": p["ref"]}, place=place,
                                closed=bool(p.get("closed")))
    if (p.get("place") or {}).get("lat") is not None:
        return visits.set_match(v, {**_admin(m), "state": "located"}, place=p["place"], closed=bool(p.get("closed")))
    raise ValueError("Nothing to approve — choose a directory entry or set a location")


def choose(v: dict, ref: dict, closed: bool | None = None) -> dict:
    row, place = resolve_ref(ref)
    if not row:
        raise ValueError("That directory entry doesn't exist")
    clean = {"type": ref["type"], "id": ref["id"], **({"state": row["state"]} if ref["type"] == "ba" else {})}
    return visits.set_match(v, {**_admin(v.get("match") or {}), "state": "matched", "ref": clean}, place=place,
                            closed=bool(closed) if closed is not None else bool(v.get("closed")))


def set_place(v: dict, place: dict, closed: bool | None = None) -> dict:
    p = {k: place.get(k) for k in ("name", "address", "city", "region", "country", "website")}
    lat, lon = place.get("lat"), place.get("lon")
    if lat is None or lon is None:
        hit = geo.geocode(", ".join(x for x in (p.get("address"), p.get("city"), p.get("region"), p.get("country"))
                                    if x), p.get("country"))
        if not hit:
            raise ValueError("Couldn't find that address — add coordinates")
        lat, lon = hit["lat"], hit["lon"]
    p.update(lat=float(lat), lon=float(lon), source="admin")
    return visits.set_match(v, {**_admin(v.get("match") or {}), "state": "located"}, place=p,
                            closed=bool(closed) if closed is not None else bool(v.get("closed")))


def reject(v: dict) -> dict:
    m = v.get("match") or {}
    return visits.set_match(v, {**m, "state": "unmatched", "method": "admin"})


def _admin(m: dict) -> dict:
    return {"method": "admin", "confidence": "high", "reasoning": m.get("reasoning"),
            "sources": m.get("sources") or [], "proposal": m.get("proposal")}
