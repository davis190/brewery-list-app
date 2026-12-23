"""Admin API (HTTP API, Cognito JWT). Every route also checks the email claim against the admin list in SSM.

Routes (all under /api/admin):
  GET   /me                         who am I
  GET   /overview                   review count, run status, totals
  GET   /visits                     every visit, full (match details + proposals)
  PATCH /visits/{id}                first_visit {date, source?, evidence?} | notes | rating | ashley_override | closed
  POST  /visits/{id}/approve        accept the agent's proposal
  POST  /visits/{id}/reject         not this — leave unmatched
  POST  /visits/{id}/choose         {ref: {type: ba|bourbon, id, state?}, closed?}
  POST  /visits/{id}/place          {place: {address, city, region, country, lat?, lon?}, closed?}
  POST  /visits/{id}/rematch        queue the agent again
  POST  /first-visits               {items: [{id, date, source, evidence}], overwrite?: bool}  (timeline import)
  GET   /directory?state=&q=        search BA rows (manual choose)
  GET   /bourbon                    the catalog
  GET   /runs                       recent sync/import/rebuild runs
  POST  /jobs                       {job: sync | ba_import | bourbon_rebuild}
  POST  /feedback                   {text, page?, screenshot?} → App Hub feedback (apphub-feedback table + bucket)
"""

from __future__ import annotations

import base64
import json
import logging
import os
import re

import boto3

from brewery import bourbon, directory, matching, settings, snapshot, syncs, trips, visits
from brewery.handlers import jobs

log = logging.getLogger()
log.setLevel(logging.INFO)
DATE = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$")


class HttpError(Exception):
    def __init__(self, status: int, msg: str):
        super().__init__(msg)
        self.status = status


def _resp(status: int, body) -> dict:
    return {"statusCode": status, "headers": {"content-type": "application/json", "cache-control": "no-store"},
            "body": json.dumps(body, default=str)}


def _email(event) -> str:
    claims = ((event.get("requestContext") or {}).get("authorizer") or {}).get("jwt", {}).get("claims", {})
    return (claims.get("email") or "").lower()


def _body(event) -> dict:
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode()
    try:
        b = json.loads(raw)
    except json.JSONDecodeError as e:
        raise HttpError(400, "Body must be JSON") from e
    if not isinstance(b, dict):
        raise HttpError(400, "Body must be a JSON object")
    return b


def _visit(vid: str) -> dict:
    v = visits.get(vid)
    if not v:
        raise HttpError(404, "No such visit")
    return v


def _saved(v: dict) -> dict:
    visits.save(v)
    snapshot.publish(("visits",))
    return v


def _first_visit(date: str, source: str = "manual", evidence: str | None = None) -> dict | None:
    if not date:
        return None
    if not DATE.match(date):
        raise HttpError(400, "Dates are YYYY, YYYY-MM or YYYY-MM-DD")
    return {"date": date, "source": source, "evidence": (evidence or "")[:300] or None, "set_at": settings.now()}


def patch_visit(v: dict, b: dict) -> dict:
    if "first_visit" in b:
        fv = b["first_visit"] or {}
        v["first_visit"] = _first_visit(fv.get("date") or "", fv.get("source") or "manual", fv.get("evidence"))
    if "notes" in b:
        v["notes"] = (b["notes"] or "").strip()[:2000] or None
    if "rating" in b:
        r = b["rating"]
        if r is not None and (not isinstance(r, int | float) or not 0 <= r <= 5):
            raise HttpError(400, "Rating is 0–5")
        v["rating"] = r
    if "ashley_override" in b:
        o = b["ashley_override"]
        v["ashley_override"] = None if o is None else bool(o)
    if "closed" in b:
        v["closed"] = bool(b["closed"])
    return v


def _keep_reason(cur: str, cur_src: str | None, new: str, new_src: str) -> str | None:
    """Why the current first-visit date stays (None → replace it). Dates may be YYYY, YYYY-MM or YYYY-MM-DD."""
    if cur_src == "manual":
        return "has a manual date"
    if cur_src == "nearby_trip" and new_src != "nearby_trip":
        return None                                    # real evidence beats a guess from a nearby trip
    n = min(len(cur), len(new))
    if new[:n] < cur[:n]:
        return None                                    # earlier
    if new[:n] == cur[:n] and len(new) > len(cur):
        return None                                    # same period, more precise
    return "existing date is earlier or as precise"


def first_visits(b: dict) -> dict:
    items = b.get("items") or []
    overwrite = bool(b.get("overwrite"))
    done, skipped = [], []
    for it in items[:1000]:
        v = visits.get(it.get("id") or "")
        if not v:
            skipped.append({"id": it.get("id"), "why": "unknown visit"})
            continue
        cur = (v.get("first_visit") or {}).get("date")
        new = it.get("date") or ""
        cur_src = (v.get("first_visit") or {}).get("source")
        why = None if overwrite or not cur else _keep_reason(cur, cur_src, new, it.get("source") or "timeline")
        if why:
            skipped.append({"id": v["id"], "why": why})
            continue
        v["first_visit"] = _first_visit(new, it.get("source") or "timeline", it.get("evidence"))
        visits.save(v)
        done.append(v["id"])
    if done:
        snapshot.publish(("visits",))
    return {"updated": done, "skipped": skipped}


def overview() -> dict:
    vs = visits.all_visits()
    states: dict[str, int] = {}
    for v in vs:
        if not v.get("archived"):
            s = (v.get("match") or {}).get("state", "pending")
            states[s] = states.get(s, 0) + 1
    return {"visits": len([v for v in vs if not v.get("archived")]), "archived": sum(1 for v in vs
            if v.get("archived")), "match_states": states,
            "no_first_visit": sum(1 for v in vs if not v.get("archived") and not (v.get("first_visit") or {}).get("date")),
            "last": {k: syncs.last(k) for k in ("sheet", "ba", "bourbon")}}


def start_job(job: str) -> dict:
    if job not in jobs.JOBS:
        raise HttpError(400, "Unknown job")
    fn = os.environ.get("JOBS_FUNCTION")
    if not fn:
        return jobs.handler({"job": job, "trigger": "admin"}, None)
    boto3.client("lambda").invoke(FunctionName=fn, InvocationType="Event",
                                  Payload=json.dumps({"job": job, "trigger": "admin"}).encode())
    return {"started": job}


def route(method: str, path: str, event: dict):
    parts = [p for p in path.split("/") if p][2:]      # drop "api", "admin"
    q = event.get("queryStringParameters") or {}
    match (method, parts):
        case ("GET", ["me"]):
            return {"email": _email(event)}
        case ("GET", ["overview"]):
            return overview()
        case ("GET", ["visits"]):
            return {"visits": visits.all_visits()}
        case ("GET", ["visits", vid]):
            return _visit(vid)
        case ("PATCH", ["visits", vid]):
            return _saved(patch_visit(_visit(vid), _body(event)))
        case ("POST", ["visits", vid, "approve"]):
            try:
                return _saved(matching.approve(_visit(vid)))
            except ValueError as e:
                raise HttpError(400, str(e)) from e
        case ("POST", ["visits", vid, "reject"]):
            return _saved(matching.reject(_visit(vid)))
        case ("POST", ["visits", vid, "choose"]):
            b = _body(event)
            try:
                return _saved(matching.choose(_visit(vid), b.get("ref") or {}, b.get("closed")))
            except (ValueError, KeyError) as e:
                raise HttpError(400, str(e) or "Bad reference") from e
        case ("POST", ["visits", vid, "place"]):
            b = _body(event)
            try:
                return _saved(matching.set_place(_visit(vid), b.get("place") or {}, b.get("closed")))
            except (ValueError, TypeError) as e:
                raise HttpError(400, str(e)) from e
        case ("POST", ["visits", vid, "rematch"]):
            v = _visit(vid)
            v["match"] = {**(v.get("match") or {}), "state": "pending"}
            visits.save(v)
            jobs.enqueue([vid], None)
            return v
        case ("GET", ["trips"]):
            return {"trips": trips.with_overrides(visits.all_visits())}
        case ("PUT", ["trips", tid]):
            b = _body(event)
            t = next((t for t in trips.with_overrides(visits.all_visits()) if t["id"] == tid), None)
            if not t:
                raise HttpError(404, "Unknown trip")
            trips.set_override(tid, t["members"], b.get("name"), b.get("hidden"))
            snapshot.publish(("visits",))
            return {"trip": next(x for x in trips.with_overrides(visits.all_visits()) if x["id"] == tid)}
        case ("POST", ["first-visits"]):
            return first_visits(_body(event))
        case ("GET", ["directory"]):
            st = (q.get("state") or "").upper()
            if not st:
                raise HttpError(400, "state is required")
            return {"rows": directory.candidates(q.get("q") or "", st, limit=25)}
        case ("GET", ["bourbon"]):
            return {"distilleries": [bourbon.public(r) for r in bourbon.catalog()], "tours": bourbon.TOURS}
        case ("GET", ["runs"]):
            return {"runs": syncs.recent(int(q.get("limit") or 30))}
        case ("POST", ["jobs"]):
            return start_job(_body(event).get("job") or "")
        case ("POST", ["feedback"]):
            from brewery import apphub_feedback

            try:
                fid = apphub_feedback.web_submit(app="brewery", body=_body(event), email=_email(event))
            except ValueError as e:
                raise HttpError(400, str(e)) from e
            log.info(json.dumps({"event": "feedback_logged", "id": fid}))
            return {"id": fid}
    raise HttpError(404, "Not found")


# App Hub Activity: these admin actions count (name only, never content)
WEB_ACTIONS = {("POST", "approve"): "visit_approve", ("POST", "reject"): "visit_reject", ("POST", "choose"): "visit_choose",
               ("POST", "rematch"): "visit_rematch", ("PUT", "trips"): "trip_save", ("POST", "first-visits"): "visit_add"}


def _activity(method: str, path: str, email: str) -> None:
    parts = [p for p in path.split("/") if p][2:]
    action = WEB_ACTIONS.get((method, parts[-1] if parts else "")) or WEB_ACTIONS.get((method, parts[0] if parts else ""))
    if action:
        from brewery import apphub_usage

        apphub_usage.event(app="brewery", action=action, email=email)


def handler(event, _context):
    try:
        if _email(event) not in settings.admin_emails():
            raise HttpError(403, "Not an admin")
        method = event.get("requestContext", {}).get("http", {}).get("method", "GET")
        out = _resp(200, route(method, event.get("rawPath", ""), event))
        _activity(method, event.get("rawPath", ""), _email(event))
        return out
    except HttpError as e:
        return _resp(e.status, {"error": str(e)})
    except Exception:
        log.exception("admin api error")
        return _resp(500, {"error": "Something went wrong"})
