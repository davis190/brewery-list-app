"""Geocoding via Amazon Location Service (Places v2 — no resource to create). Addresses only, never people."""

from __future__ import annotations

import functools
import logging

import boto3

from brewery import settings

log = logging.getLogger(__name__)
COUNTRY3 = {"US": "USA", "CA": "CAN", "AR": "ARG", "BR": "BRA", "MX": "MEX", "GB": "GBR", "DE": "DEU"}


@functools.cache
def _client():
    return boto3.client("geo-places", region_name=settings.REGION)


def geocode(text: str, country: str | None = None) -> dict | None:
    """'1208 10th St, Snohomish, WA' → {lat, lon, label} or None."""
    text = " ".join((text or "").split())[:200]
    if not text:
        return None
    kw: dict = {"QueryText": text, "MaxResults": 1}
    c3 = COUNTRY3.get((country or "").upper()) or (country if country and len(country) == 3 else None)
    if c3:
        kw["Filter"] = {"IncludeCountries": [c3.upper()]}
    try:
        items = _client().geocode(**kw).get("ResultItems") or []
    except Exception as e:
        log.warning("geocode failed: %s", type(e).__name__)
        return None
    if not items or not items[0].get("Position"):
        return None
    lon, lat = items[0]["Position"]
    return {"lat": round(lat, 6), "lon": round(lon, 6), "label": items[0].get("Title")}
