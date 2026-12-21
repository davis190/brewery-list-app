"""One-time: seed the new table from the 2023 app's GoogleSheetsBreweries table.

For each old row: a matched row whose BA entry still exists (by id, else by unique exact BA name in the state)
becomes match {state: matched, method: legacy}; a row the old app marked "closed" keeps its pin as located+closed.
Everything else is left for the agent. Writes only VISIT rows that don't already have a decided match.
Also writes the legacy pairs to evals/legacy_cases.jsonl (agent eval set).

  AWS_PROFILE=143237551823_AWSAdministratorAccess DATA_TABLE=<table> .venv/bin/python scripts/migrate_legacy.py [--dry-run]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import boto3

from brewery import directory, matching, settings, visits
from brewery.names import normalize


def main(dry: bool) -> None:
    old = boto3.resource("dynamodb").Table("GoogleSheetsBreweries")
    rows, kw = [], {}
    while True:
        r = old.scan(**kw)
        rows += r["Items"]
        if "LastEvaluatedKey" not in r:
            break
        kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]
    seeded = closed = skipped = 0
    cases = []
    for o in rows:
        st, name = o.get("state"), (o.get("brewery_name") or "").strip()
        if not st or not name:
            continue
        vid = visits.visit_id("us", "", st, name)
        v = visits.get(vid) or {"id": vid, "name": " ".join(name.split()), "tab": "us", "kind": "brewery",
                                "region": st, "group": None}
        if (v.get("match") or {}).get("state") in ("matched", "located"):
            skipped += 1
            continue
        status = o.get("status")
        if status == "match_found":
            row = directory.get(st, o["brewery_id"]) if o.get("brewery_id") else None
            if not row and o.get("ba_name"):
                hits = [r for r in directory.state_dir(st) if normalize(r["name"]) == normalize(o["ba_name"])]
                row = hits[0] if len(hits) == 1 else None
            if row:
                visits.set_match(v, {"state": "matched", "method": "legacy", "confidence": "high",
                                     "ref": {"type": "ba", "id": row["id"], "state": st},
                                     "reasoning": f"Matched by the 2023 app as '{o.get('ba_name') or row['name']}'"},
                                 place=matching.place_from_ba(row), closed=False)
                cases.append({"visit": {"name": v["name"], "region": st}, "expected_id": row["id"],
                              "expected_name": row["name"]})
                seeded += 1
            else:
                continue
        elif status == "closed":
            lat, lon = o.get("lat"), o.get("lon")
            place = {"name": name, "address": o.get("address"), "city": o.get("city"), "region": st, "country": "US",
                     "lat": float(lat) if lat else None, "lon": float(lon) if lon else None, "source": "legacy"}
            state = "located" if place["lat"] is not None else "pending"
            visits.set_match(v, {"state": state, "method": "legacy", "confidence": "high",
                                 "reasoning": "Marked closed in the 2023 app"}, place=place, closed=True)
            closed += 1
        else:
            continue
        v.setdefault("seen_first", None)
        if not dry:
            visits.save(v)
    Path("evals").mkdir(exist_ok=True)
    Path("evals/legacy_cases.jsonl").write_text("".join(json.dumps(c) + "\n" for c in cases))
    print(json.dumps({"old_rows": len(rows), "seeded_matched": seeded, "closed": closed, "skipped": skipped,
                      "dry_run": dry, "at": settings.now()}))


if __name__ == "__main__":
    main("--dry-run" in sys.argv)
