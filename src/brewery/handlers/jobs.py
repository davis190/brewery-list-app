"""Background jobs: sheet sync, BA directory import, bourbon catalog rebuild. Scheduled or started from admin.

Event: {"job": "sync" | "ba_import" | "bourbon_rebuild", "trigger": "schedule" | "admin"}
Matching is fanned out to the match queue; the run record counts down `pending` and the worker finalizes it.
"""

from __future__ import annotations

import json
import logging
import os

import boto3

from brewery import agentcore, bourbon, directory, kbt, notify, settings, sheet, snapshot, syncs, visits

log = logging.getLogger()
log.setLevel(logging.INFO)
SITE = "https://brewery.claytondavis.dev/admin"


def enqueue(ids: list[str], run_id: str | None) -> None:
    q = os.environ.get("MATCH_QUEUE_URL")
    if not q:
        return
    sqs = boto3.client("sqs")
    for i in range(0, len(ids), 10):
        sqs.send_message_batch(QueueUrl=q, Entries=[
            {"Id": str(n), "MessageBody": json.dumps({"visit_id": vid, "run_id": run_id})}
            for n, vid in enumerate(ids[i:i + 10])])


def run_sync(trigger: str) -> dict:
    run = syncs.start("sheet", trigger)
    try:
        grid = sheet.fetch_grid(settings.param("sheet-id"), settings.param("api-key"))
        entries, notes = sheet.parse(grid)
        active = [v for v in visits.all_visits() if not v.get("archived")]
        # Safety: a broken/blank read must never archive the whole list.
        if active and len(entries) < 0.5 * len(active):
            raise RuntimeError(f"Sheet returned {len(entries)} places but {len(active)} are active — not applied")
        res = visits.apply_sheet(entries)
        for old, new in res["renamed"]:
            notes.append(f"Renamed in sheet: {old} → {new} (dates/notes carried over)")
        for vid in res["archived"]:
            if not any(vid == o for o, _ in res["renamed"]):
                notes.append(f"No longer in the sheet (archived, not deleted): {vid}")
        for vid in res["returned"]:
            notes.append(f"Back in the sheet: {vid}")
        counts = {"active": res["active"], "new": len(res["new"]), "archived": len(res["archived"]),
                  "returned": len(res["returned"]), "ashley_changed": len(res["changed"]),
                  "to_match": len(res["to_match"])}
        run["new_ids"] = res["new"]
        run["match_ids"] = res["to_match"]
        run["pending"] = len(res["to_match"])
        syncs.finish(run, "matching" if res["to_match"] else "ok", counts, notes)
        enqueue(res["to_match"], run["id"])
        snapshot.publish(("visits",))
        if not res["to_match"] and (res["new"] or res["archived"]):
            notify.email("Brewery sync: changes", summary(run))
        return run
    except Exception as e:
        log.exception("sync failed")
        syncs.finish(run, "failed", notes=[f"{type(e).__name__}: {e}"[:400]])
        notify.email("Brewery sync FAILED", f"{type(e).__name__}: {e}\n\n{SITE}")
        return run


def run_ba_import(trigger: str) -> dict:
    run = syncs.start("ba", trigger)
    try:
        counts = directory.import_feed(directory.fetch_feed())
        notes = []
        for v in visits.all_visits(include_archived=False):
            ref = (v.get("match") or {}).get("ref") or {}
            if (v.get("match") or {}).get("state") == "matched" and ref.get("type") == "ba":
                row = directory.get(ref["state"], ref["id"])
                if row and not row.get("listed", True) and not v.get("closed"):
                    notes.append(f"{v['name']} ({ref['state']}) dropped out of the BA directory — closed?")
        syncs.finish(run, "ok", counts, notes)
        snapshot.publish(("ba", "visits"))
        if notes:
            notify.email("Brewery directory: visited breweries delisted", "\n".join(notes) + f"\n\n{SITE}")
        return run
    except Exception as e:
        log.exception("ba import failed")
        syncs.finish(run, "failed", notes=[f"{type(e).__name__}: {e}"[:400]])
        notify.email("Brewers Association import FAILED", f"{type(e).__name__}: {e}")
        return run


def run_bourbon_rebuild(trigger: str) -> dict:
    run = syncs.start("bourbon", trigger)
    try:
        source_notes = []
        try:                                   # 1) the official site's own API — exact, free
            rows, out = kbt.fetch(), {"sources": [kbt.BASE]}
            source = "kybourbontrail.com API"
        except Exception as e:                 # 2) fallback: the agent researches the official pages
            source_notes.append(f"Official API failed ({type(e).__name__}) — used web research instead")
            out = agentcore.invoke({"task": "bourbon_catalog"})
            if out.get("error"):
                raise RuntimeError(out["error"]) from e
            rows, source = out.get("distilleries") or [], "agent web research"
        if len(rows) < 20:
            raise RuntimeError(f"Got only {len(rows)} distilleries from {source} — looks incomplete, not applied")
        res = bourbon.apply_catalog(rows)
        notes = [*source_notes, f"Source: {source}", *res.pop("notes")]
        if out.get("notes"):
            notes.append(f"Agent: {out['notes']}"[:500])
        redo = [v["id"] for v in visits.all_visits(include_archived=False) if v["kind"] == "bourbon"
                and (v.get("match") or {}).get("method") not in ("admin",)
                and (v.get("match") or {}).get("state") in (None, "pending", "failed", "needs_review", "located")]
        run.update(match_ids=redo, pending=len(redo))
        res["sources"] = len(out.get("sources") or [])
        syncs.finish(run, "matching" if redo else "ok", res, notes)
        snapshot.publish(("bourbon", "visits"))
        enqueue(redo, run["id"])
        return run
    except Exception as e:
        log.exception("bourbon rebuild failed")
        syncs.finish(run, "failed", notes=[f"{type(e).__name__}: {e}"[:400]])
        notify.email("Bourbon trail rebuild FAILED", f"{type(e).__name__}: {e}")
        return run


def summary(run: dict) -> str:
    c = run.get("counts", {})
    lines = [f"{run['kind']} run {run['id']} — {run['status']}", ""]
    lines += [f"{k.replace('_', ' ')}: {v}" for k, v in c.items()]
    if run.get("notes"):
        lines += ["", "Notes:", *[f"• {n}" for n in run["notes"][:60]]]
    lines += ["", SITE]
    return "\n".join(lines)


def finalize(run_id: str) -> None:
    """Called by the match worker when the last queued match of a run is done."""
    run = syncs.get(run_id)
    if not run or run.get("status") != "matching":
        return
    states: dict[str, int] = {}
    review = []
    for vid in run.get("match_ids", []):
        v = visits.get(vid)
        s = ((v or {}).get("match") or {}).get("state", "missing")
        states[s] = states.get(s, 0) + 1
        if s in ("needs_review", "failed"):
            review.append(f"{s.replace('_', ' ')}: {v['name']} ({v.get('region') or v.get('group')})")
    syncs.finish(run, "ok", {f"match_{k}": n for k, n in states.items()}, review[:100])
    snapshot.publish(("visits",))
    if run.get("new_ids") or review:
        notify.email(f"Brewery {run['kind']}: {states.get('needs_review', 0)} to review", summary(syncs.get(run_id)))


JOBS = {"sync": run_sync, "ba_import": run_ba_import, "bourbon_rebuild": run_bourbon_rebuild}


def handler(event, _context):
    job = (event or {}).get("job")
    if job not in JOBS:
        raise ValueError(f"unknown job {job!r}")
    run = JOBS[job]((event or {}).get("trigger", "schedule"))
    log.info(json.dumps({"event": "job_done", "job": job, "status": run.get("status")}))
    return {"run_id": run["id"], "status": run["status"]}
