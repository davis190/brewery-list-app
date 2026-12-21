"""Run records for the admin "Sync status" page: sheet syncs, BA imports, bourbon catalog rebuilds."""

from __future__ import annotations

import uuid

from brewery import db, settings

PK = "SYNC"


def start(kind: str, trigger: str, store: db.Store | None = None) -> dict:
    now = settings.now()
    run = {"pk": PK, "sk": f"{now}#{kind}#{uuid.uuid4().hex[:6]}", "kind": kind, "trigger": trigger,
           "status": "running", "started_at": now, "notes": [], "counts": {}}
    run["id"] = run["sk"]
    (store or db.store()).put(run)
    return run


def finish(run: dict, status: str, counts: dict | None = None, notes: list[str] | None = None,
           store: db.Store | None = None) -> dict:
    run.update(status=status, finished_at=settings.now())
    if counts:
        run["counts"] = {**run.get("counts", {}), **counts}
    if notes:
        run["notes"] = [*run.get("notes", []), *notes][:200]
    (store or db.store()).put(run)
    return run


def get(run_id: str) -> dict | None:
    return db.store().get(PK, run_id)


def recent(limit: int = 25, kind: str | None = None) -> list[dict]:
    rows = db.store().query(PK, desc=True, limit=limit * (3 if kind else 1))
    return [r for r in rows if not kind or r["kind"] == kind][:limit]


def last(kind: str) -> dict | None:
    r = recent(5, kind)
    return r[0] if r else None
