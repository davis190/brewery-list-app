"""Re-apply the current matching policy to stored review proposals (no model calls).

  AWS_PROFILE=... DATA_TABLE=... .venv/bin/python scripts/reapply_policy.py [--dry-run]
"""

import sys

from brewery import matching, visits

dry = "--dry-run" in sys.argv
changed = 0
for v in visits.all_visits(include_archived=False):
    m = v.get("match") or {}
    p = m.get("proposal") or {}
    if m.get("state") != "needs_review" or m.get("method") == "admin":
        continue
    result = {**p, "candidate_id": (p.get("ref") or {}).get("id"), "model": m.get("model")}
    cands = [c for c in [p.get("candidate"), *(p.get("candidates") or [])] if c]
    before = m.get("state")
    matching.decide(v, result, cands)
    v["match"]["attempts"] = m.get("attempts", 1)
    if v["match"]["state"] != before:
        changed += 1
        print(f"{v['name']}: {before} → {v['match']['state']}{' (closed)' if v.get('closed') else ''}")
        if not dry:
            visits.save(v)
print(f"{changed} changed{' (dry run)' if dry else ''}")
