// Google Timeline → first-visit dates, entirely in the browser (location history never leaves the device).
// Supports: Google Maps "Export Timeline data" (Timeline.json, semanticSegments), the older iOS export (array of
// segments with "geo:lat,lng"), and Takeout "Semantic Location History" monthly files (timelineObjects/placeVisit).
import { meters } from "./geo";

export interface StayPoint { lat: number; lon: number; start: string; minutes: number | null; name?: string }

function parseLatLng(s: unknown): { lat: number; lon: number } | null {
  if (typeof s !== "string") return null;
  const m = s.replace(/°/g, "").replace(/^geo:/, "").match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  return m ? { lat: +m[1], lon: +m[2] } : null;
}

function mins(a?: string, b?: string) {
  if (!a || !b) return null;
  const d = (new Date(b).getTime() - new Date(a).getTime()) / 60000;
  return Number.isFinite(d) ? Math.round(d) : null;
}

// Local calendar date of the visit: the export's timestamps carry the local offset, so the first 10 chars are it.
function localDate(ts: string): string {
  if (/[+-]\d\d:\d\d$/.test(ts)) return ts.slice(0, 10);
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function extractStays(json: unknown): StayPoint[] {
  const out: StayPoint[] = [];
  const segs: unknown[] = Array.isArray(json) ? json
    : (json as { semanticSegments?: unknown[] })?.semanticSegments ?? [];
  for (const s of segs as Record<string, any>[]) {
    const v = s?.visit;
    if (!v) continue;
    const ll = parseLatLng(v.topCandidate?.placeLocation?.latLng ?? v.topCandidate?.placeLocation);
    if (ll && s.startTime) out.push({ ...ll, start: s.startTime, minutes: mins(s.startTime, s.endTime) });
  }
  for (const o of ((json as { timelineObjects?: unknown[] })?.timelineObjects ?? []) as Record<string, any>[]) {
    const pv = o?.placeVisit;
    const loc = pv?.location;
    if (!loc || loc.latitudeE7 == null) continue;
    const start = pv.duration?.startTimestamp ?? pv.duration?.startTimestampMs;
    if (!start) continue;
    out.push({ lat: loc.latitudeE7 / 1e7, lon: loc.longitudeE7 / 1e7, start: String(start),
               minutes: mins(pv.duration?.startTimestamp, pv.duration?.endTimestamp), name: loc.name });
  }
  return out;
}

export interface Proposal { id: string; name: string; current: string | null; date: string; times: number;
  evidence: string; distance: number }

/** Earliest stay within `radius` m (and ≥ minMinutes) of each place → a proposed first-visit date.
 *  A visit may appear several times (current + former addresses, `label` says which); the earliest stay wins. */
export function propose(stays: StayPoint[], places: { id: string; name: string; lat: number; lon: number;
  current: string | null; label?: string }[], radius = 120, minMinutes = 15): Proposal[] {
  const cell = (lat: number, lon: number) => `${Math.floor(lat * 100)}:${Math.floor(lon * 100)}`;   // ~1 km
  const grid = new Map<string, StayPoint[]>();
  for (const s of stays) {
    if (s.minutes != null && s.minutes < minMinutes) continue;
    const k = cell(s.lat, s.lon);
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(s);
  }
  const best = new Map<string, { p: (typeof places)[number]; first: { s: StayPoint; d: number }; times: number }>();
  for (const p of places) {
    const near: { s: StayPoint; d: number }[] = [];
    const la = Math.floor(p.lat * 100), lo = Math.floor(p.lon * 100);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const s of grid.get(`${la + i}:${lo + j}`) ?? []) {
        const d = meters(p, s);
        if (d <= radius) near.push({ s, d });
      }
    }
    if (!near.length) continue;
    near.sort((a, b) => a.s.start.localeCompare(b.s.start));
    const prev = best.get(p.id);
    const times = (prev?.times ?? 0) + near.length;
    if (!prev || near[0].s.start < prev.first.s.start) best.set(p.id, { p, first: near[0], times });
    else prev.times = times;
  }
  return [...best.values()].map(({ p, first, times }) => ({
    id: p.id, name: p.name, current: p.current, date: localDate(first.s.start), times, distance: Math.round(first.d),
    evidence: `Timeline: ${first.s.minutes ?? "?"} min stay ${Math.round(first.d)} m away${p.label ? ` from ${p.label}` : ""}${first.s.name ? ` (${first.s.name})` : ""}; ${times} visit${times === 1 ? "" : "s"} total`,
  })).sort((a, b) => a.name.localeCompare(b.name));
}
