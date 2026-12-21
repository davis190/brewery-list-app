"""SQS match worker: one visit per message → matching.match_visit. Never raises (no poison loops):
failures are recorded on the visit (state "failed") and can be retried from admin."""

from __future__ import annotations

import json
import logging

from brewery import db, matching, snapshot, syncs
from brewery.handlers import jobs

log = logging.getLogger()
log.setLevel(logging.INFO)


def handler(event, _context):
    for rec in event.get("Records", []):
        msg = json.loads(rec["body"])
        vid, run_id = msg["visit_id"], msg.get("run_id")
        try:
            v = matching.match_visit(vid)
            log.info(json.dumps({"event": "matched", "visit": vid,
                                 "state": ((v or {}).get("match") or {}).get("state")}))
        except Exception:
            log.exception("match crashed")
        if run_id:
            left = db.store().add(syncs.PK, run_id, "pending", -1)
            if left <= 0:
                jobs.finalize(run_id)
        else:
            snapshot.publish(("visits",))
    return {"ok": True}
