"""Official Kentucky Bourbon Trail® member list, read from kybourbontrail.com's own JSON API (no model needed).

The site's API (/wp-json/kbt/v1/distilleries) returns paged HTML cards (name, region, category, link) plus a
`locations` array with the official address and coordinates of every member. Since 2023 the KDA lists every member
under the one Kentucky Bourbon Trail — the separate Craft Tour list no longer exists — so the useful split is by
region, and between distilleries and satellite tasting rooms / warehouses.
If the API changes shape, jobs.run_bourbon_rebuild falls back to the agent (web research).
"""

from __future__ import annotations

import html
import json
import re
import urllib.request

BASE = "https://kybourbontrail.com/wp-json/kbt/v1/distilleries"
UA = {"User-Agent": "Mozilla/5.0 (compatible; brewery-list/2.0)"}
SECONDARY = re.compile(r"tasting|listening room|warehouse|bottling facility|depot|vault|whiskey row|\s[–-]\s", re.I)


def is_secondary(name: str) -> bool:
    """Satellite tasting rooms / warehouses / second locations — not a distillery of their own."""
    return bool(SECONDARY.search(name)) and not re.search(r"distillery\s*&", name, re.I)


def _get(url: str) -> dict:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:  # noqa: S310 — fixed https
        return json.load(r)


def _clean(s: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", s or "")).split())


def _key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", _clean(name).lower().replace("’", "'"))


def parse_cards(results_html: str) -> list[dict]:
    out = []
    for li in re.findall(r'<li id="distillery_\d+".*?</li>', results_html or "", re.S):
        name = re.search(r"<h4>(.*?)</h4>", li, re.S)
        if not name:
            continue
        region = re.search(r'data-pregion="(.*?)"', li)
        cat = re.search(r'data-pcategory="(.*?)"', li)
        link = re.search(r'class="l-btn l-btn--explore" href="(.*?)"', li)
        out.append({"name": _clean(name.group(1)), "region": _clean(region.group(1)) if region else None,
                    "category": _clean(cat.group(1)) if cat else None, "link": link.group(1) if link else None})
    return out


def parse_locations(locations: list[dict]) -> dict[str, dict]:
    out = {}
    for loc in locations or []:
        name = re.search(r"<p[^>]*>(.*?)</p>", loc.get("infoboxcontent") or "", re.S)
        addr = re.search(r's:7:"address";s:\d+:"(.*?)";', loc.get("meta_value") or "")
        if not name:
            continue
        a = addr.group(1) if addr else None
        city = None
        if a:   # "2815 Witty Lane, Hopkinsville, KY 42240, USA"
            parts = [p.strip() for p in a.split(",")]
            ky = next((i for i, p in enumerate(parts) if re.match(r"^KY\b", p)), None)
            city = parts[ky - 1] if ky else None
        out[_key(name.group(1))] = {"address": a, "city": city, "lat": loc.get("lat"), "lon": loc.get("lng")}
    return out


def fetch(get=_get) -> list[dict]:
    """→ [{name, tour, region, category, secondary, city, address, lat, lon, website}] for every current member."""
    first = get(BASE)
    pages = int(first.get("totalpage") or 1)
    cards = parse_cards(first.get("results", ""))
    for p in range(2, min(pages, 40) + 1):
        cards += parse_cards(get(f"{BASE}?page={p}").get("results", ""))
    locs = parse_locations(first.get("locations") or [])
    out, seen = [], set()
    for c in cards:
        k = _key(c["name"])
        if k in seen:
            continue
        seen.add(k)
        loc = locs.get(k, {})
        out.append({"name": c["name"], "tour": "bourbon_trail", "region": c["region"] or None, "category": c["category"],
                    "secondary": is_secondary(c["name"]), "website": c["link"], **loc})
    # members that only appear on the map (not in the card pages)
    for k, loc in locs.items():
        if k not in seen:
            out.append({"name": None, **loc})
    return [o for o in out if o.get("name")]
