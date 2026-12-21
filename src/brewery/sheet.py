"""Google Sheet reader — the source of truth for WHERE we've been (for now).

Tabs (column-per-group layout):
  USA            row 1 totals, row 2 headers "Wisconsin (83)", names below. Yellow cell = Ashley hasn't been.
  Not USA        same shape; headers are countries/provinces.
  Bourbon Trail  row 1 headers are years ("2024"), names below.
Ashley: colour is meaningful on USA only; she hasn't been to any Not USA / Bourbon place (owner, 2026-12),
so those default to False — the admin can override per visit.
"""

from __future__ import annotations

import json
import urllib.parse
import urllib.request
from dataclasses import dataclass

from brewery import regions


@dataclass(frozen=True)
class Tab:
    key: str            # us | intl | bourbon
    title: str
    header_row: int     # 0-based row index of the group headers
    kind: str           # brewery | bourbon
    ashley_from_color: bool


TABS = [
    Tab("us", "USA", 1, "brewery", True),
    Tab("intl", "Not USA", 1, "brewery", False),
    Tab("bourbon", "Bourbon Trail", 0, "bourbon", False),
]


@dataclass
class Entry:
    tab: str
    kind: str
    group: str          # header label: state name, country/province, or year
    name: str
    yellow: bool
    ashley_from_color: bool
    row: int
    col: int

    @property
    def region(self) -> str | None:
        if self.tab == "us":
            return regions.state_code(self.group)
        if self.tab == "bourbon":
            return "KY"
        return None

    @property
    def year(self) -> int | None:
        return int(self.group) if self.tab == "bourbon" and self.group.isdigit() else None


def is_yellow(cell: dict) -> bool:
    bg = (cell.get("effectiveFormat") or {}).get("backgroundColor") or {}
    r, g, b = bg.get("red", 0), bg.get("green", 0), bg.get("blue", 0)
    return r >= 0.85 and g >= 0.75 and b <= 0.6


def fetch_grid(sheet_id: str, api_key: str) -> dict:
    q = [("includeGridData", "true"), ("key", api_key),
         ("fields", "sheets(properties.title,data.rowData.values(formattedValue,effectiveFormat.backgroundColor))")]
    q += [("ranges", f"'{t.title}'!A1:ZZ400") for t in TABS]
    url = f"https://sheets.googleapis.com/v4/spreadsheets/{urllib.parse.quote(sheet_id)}?{urllib.parse.urlencode(q)}"
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.load(r)


def parse(grid: dict) -> tuple[list[Entry], list[str]]:
    """→ (entries, notes). Notes describe anything skipped so the sync status can show it."""
    entries: list[Entry] = []
    notes: list[str] = []
    by_title = {s["properties"]["title"]: s for s in grid.get("sheets", [])}
    for tab in TABS:
        s = by_title.get(tab.title)
        if not s:
            notes.append(f"Tab '{tab.title}' not found in the sheet")
            continue
        rows = [r.get("values", []) for r in (s.get("data") or [{}])[0].get("rowData", [])]
        if len(rows) <= tab.header_row:
            notes.append(f"Tab '{tab.title}' is empty")
            continue
        headers = [regions.header_label(c.get("formattedValue", "")) for c in rows[tab.header_row]]
        for ci, group in enumerate(headers):
            if not group:
                continue
            if tab.key == "us" and not regions.state_code(group):
                notes.append(f"USA column '{group}' isn't a recognised state — skipped")
                continue
            for ri in range(tab.header_row + 1, len(rows)):
                cell = rows[ri][ci] if ci < len(rows[ri]) else {}
                name = " ".join((cell.get("formattedValue") or "").split())
                if not name:
                    continue
                entries.append(Entry(tab.key, tab.kind, group, name, is_yellow(cell), tab.ashley_from_color, ri, ci))
    return entries, notes
