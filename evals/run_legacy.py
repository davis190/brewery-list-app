"""Agent eval on the 2023 app's confirmed matches that the exact-name rule can't solve.

  AWS_PROFILE=... DATA_TABLE=... AGENT_RUNTIME_ARN=... .venv/bin/python evals/run_legacy.py [limit]
Scores: correct (same BA id), wrong, and how often a wrong answer was still marked high-confidence (the dangerous case).
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor

from brewery import agentcore, matching

cases = [json.loads(line) for line in open("evals/legacy_cases.jsonl")]
limit = int(sys.argv[1]) if len(sys.argv) > 1 else 999
hard = []
for c in cases:
    v = {"id": "eval", "name": c["visit"]["name"], "kind": "brewery", "tab": "us", "region": c["visit"]["region"], "group": None}
    if not matching.exact_ref(v):
        hard.append((c, v))
hard = hard[:limit]
print(f"{len(cases)} legacy cases, {len(hard)} need the agent")


def run(cv):
    c, v = cv
    cands = matching.candidates_for(v)
    r = agentcore.invoke({"task": "match", "visit": v, "candidates": cands})
    got = r.get("candidate_id") if r.get("decision") == "match" else None
    return c, r, got


res = list(ThreadPoolExecutor(4).map(run, hard))
ok = sum(1 for c, r, got in res if got == c["expected_id"])
auto_ok = sum(1 for c, r, got in res if got == c["expected_id"] and r.get("confidence") == "high")
bad_high = [(c, r) for c, r, got in res if got != c["expected_id"] and r.get("confidence") == "high" and r.get("decision") == "match"]
print(f"correct {ok}/{len(res)} · auto-accepted correct {auto_ok} · WRONG but high-confidence {len(bad_high)}")
for c, r, got in res:
    if got != c["expected_id"]:
        print(f"- {c['visit']['name']} ({c['visit']['region']}) expected {c['expected_name']!r}; got {r.get('decision')} "
              f"{r.get('candidate_id')} [{r.get('confidence')}] {(r.get('reasoning') or r.get('error') or '')[:160]}")
