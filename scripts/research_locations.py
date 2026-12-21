"""Backfill: research former taproom addresses for visits without a first-visit date (or the given ids).

Runs the `history` agent task in-process (Haiku + web search; addresses geocoded in code) and stores the results
as visit.alt_locations, so the admin Timeline import can match stays at a brewery's old address.

  python scripts/research_locations.py [--limit N] [--ids id1,id2] [--dry-run] [--redo]
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
from concurrent.futures import ThreadPoolExecutor

os.environ.pop("AGENT_RUNTIME_ARN", None)          # in-process

from brewery import settings, snapshot, visits
from brewery.agent.app import history


def _m(a, b) -> float:
    r = math.radians
    h = math.sin(r(b[0] - a[0]) / 2) ** 2 + math.cos(r(a[0])) * math.cos(r(b[0])) * math.sin(r(b[1] - a[1]) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--ids", default="")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--redo", action="store_true", help="research again even if alt_locations was already checked")
    a = ap.parse_args()
    vs = [v for v in visits.all_visits() if not v.get("archived") and v["tab"] in ("us", "intl")]
    if a.ids:
        want = set(a.ids.split(","))
        vs = [v for v in vs if v["id"] in want]
    else:
        vs = [v for v in vs if not (v.get("first_visit") or {}).get("date")
              and (a.redo or v.get("alt_locations_checked") is None)]
    if a.limit:
        vs = vs[: a.limit]
    print(f"researching {len(vs)} visits")

    def run(v):
        out = history({"visit": v})
        return v, out

    total = {"input": 0, "output": 0}
    with ThreadPoolExecutor(3) as ex:
        for v, out in ex.map(run, vs):
            u = out.get("usage") or {}
            total["input"] += u.get("input") or 0
            total["output"] += u.get("output") or 0
            if out.get("error"):
                print(f"! {v['name']}: {out['error']}")
                continue
            here = (v.get("place") or {})
            # street-level only: an address without a number geocodes to a town/street centre → false matches
            locs = [x for x in out.get("former_locations") or [] if re.search(r"\d", x.get("address") or "")
                    and (here.get("lat") is None or _m((here["lat"], here["lon"]), (x["lat"], x["lon"])) > 150)]
            print(f"{'+' if locs else '·'} {v['name']} ({v.get('region') or v.get('group')}) [{out.get('confidence')}] "
                  f"{out.get('summary', '')[:140]}")
            for x in locs:
                print(f"    {x['address']}, {x['city']} {x.get('years') or ''} — {x.get('note') or ''}")
            if not a.dry_run:
                v["alt_locations"] = [{**x, "sources": (out.get("sources") or [])[:4], "found_at": settings.now()}
                                      for x in locs]
                v["alt_locations_checked"] = settings.now()
                visits.save(v)
    print(json.dumps(total), "≈ $%.2f (Haiku 4.5)" % (total["input"] / 1e6 * 1 + total["output"] / 1e6 * 5))
    if not a.dry_run:
        snapshot.publish(("visits",))


if __name__ == "__main__":
    main()
