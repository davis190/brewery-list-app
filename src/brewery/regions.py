"""US states (+ DC): names, codes, and parsing of sheet column headers like "Wisconsin (83)"."""

from __future__ import annotations

import re

STATES: dict[str, str] = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado",
    "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia",
    "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas",
    "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts",
    "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana",
    "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico",
    "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma",
    "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota",
    "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington",
    "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}
BY_NAME = {v.lower(): k for k, v in STATES.items()} | {"washington dc": "DC", "washington d.c.": "DC"}
# The "visit every state" goal counts the 50 states; DC is tracked but not counted.
GOAL_STATES = [c for c in STATES if c != "DC"]


def header_label(header: str) -> str:
    """'Wisconsin (83)' → 'Wisconsin'. Totals in parentheses are the sheet's own formulas — ignored."""
    return re.sub(r"\s*\(.*?\)\s*$", "", (header or "").strip()).strip()


def state_code(label: str) -> str | None:
    s = (label or "").strip()
    if s.upper() in STATES:
        return s.upper()
    return BY_NAME.get(s.lower())
