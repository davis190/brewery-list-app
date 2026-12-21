"""Public data snapshots → the site bucket under /data/ (served by CloudFront; no API on the public path).

  data/visits.json   every visit (public fields) + per-state directory counts + last sync time + trips
  data/ba.json       the BA directory, compact: {fields, states: {ST: [[id, name, city, lat, lon, type, visitable,
                     listed], ...]}}
  data/bourbon.json  the bourbon trail catalog
Republished after any change; CloudFront /data/* is invalidated each time.
"""

from __future__ import annotations

import gzip
import json
import logging
import os
import time

import boto3

from brewery import bourbon, db, regions, settings, syncs, trips, visits

log = logging.getLogger(__name__)
BA_FIELDS = ["id", "name", "city", "lat", "lon", "type", "visitable", "listed"]


def build_visits() -> dict:
    vs = visits.all_visits()
    rows = [visits.public(v) for v in vs]
    rows.sort(key=lambda r: (r["tab"], r.get("group") or "", r["name"].lower()))
    meta = db.store().get("DIRMETA", "counts") or {}
    last = syncs.last("sheet")
    return {"generated_at": settings.now(), "visits": rows, "directory_counts": meta.get("visitable", {}),
            "directory_updated": meta.get("updated_at"),
            "last_sync": last and {k: last.get(k) for k in ("finished_at", "status", "started_at")},
            "states": regions.STATES, "trips": trips.public(vs)}


def build_ba() -> dict:
    out: dict[str, list] = {}
    for st in regions.STATES:
        out[st] = [[r.get(f) for f in BA_FIELDS] for r in db.store().query(f"DIR#{st}")]
        out[st].sort(key=lambda x: (x[1] or "").lower())
    return {"generated_at": settings.now(), "fields": BA_FIELDS, "states": out}


def build_bourbon() -> dict:
    rows = sorted((bourbon.public(r) for r in bourbon.catalog()), key=lambda r: (r["tour"], r["name"]))
    return {"generated_at": settings.now(), "tours": bourbon.TOURS, "distilleries": rows}


BUILDERS = {"visits": build_visits, "ba": build_ba, "bourbon": build_bourbon}


def publish(parts: tuple[str, ...] = ("visits",)) -> list[str]:
    bucket = os.environ.get("SITE_BUCKET")
    keys = []
    s3 = boto3.client("s3")
    for p in parts:
        body = gzip.compress(json.dumps(BUILDERS[p](), separators=(",", ":")).encode())
        key = f"data/{p}.json"
        if bucket:
            s3.put_object(Bucket=bucket, Key=key, Body=body, ContentType="application/json",
                          ContentEncoding="gzip", CacheControl="public, max-age=60")
        keys.append(key)
    dist = os.environ.get("DISTRIBUTION_ID")
    if bucket and dist:
        boto3.client("cloudfront").create_invalidation(DistributionId=dist, InvalidationBatch={
            "Paths": {"Quantity": len(keys), "Items": [f"/{k}" for k in keys]},
            "CallerReference": f"data-{int(time.time() * 1000)}"})
    log.info(json.dumps({"event": "snapshot", "parts": list(parts)}))
    return keys
