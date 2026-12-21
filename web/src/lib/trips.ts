// "Same trip" date suggestions: an undated brewery near breweries you visited within a few days of each other
// was probably part of that trip. Code only proposes; the admin picks.
import { miles } from "./geo";

export interface NearVisit { name: string; date: string; mi: number }
export interface Trip { start: string; end: string; near: NearVisit[]; closest: number }
export interface Suggestion { id: string; name: string; where: string; kind: "one" | "pick"; confidence: "high" | "medium" | "low"; trips: Trip[] }
interface V { id: string; name: string; archived?: boolean; tab: string; region: string | null; group: string | null;
  first_visit?: { date: string; source: string } | null; place?: { lat?: number | null; lon?: number | null; city?: string | null } }

const HOME = [{ lat: 43.0389, lon: -87.9065 }, { lat: 41.8781, lon: -87.6298 }];   // Milwaukee, Chicago: too many trips
const GAP_DAYS = 4;
const day = (d: string) => Date.parse(d + "T12:00:00Z") / 864e5;

function tripsNear(p: { lat: number; lon: number }, dated: (V & { lat: number; lon: number })[], radius: number): Trip[] {
  const near = dated.map((v) => ({ name: v.name, date: v.first_visit!.date, mi: miles(p, v) })).filter((x) => x.mi <= radius)
    .sort((a, b) => a.date.localeCompare(b.date));
  const trips: Trip[] = [];
  for (const n of near) {
    const t = trips[trips.length - 1];
    if (t && day(n.date) - day(t.end) <= GAP_DAYS) { t.end = n.date; t.near.push(n); t.closest = Math.min(t.closest, n.mi); }
    else trips.push({ start: n.date, end: n.date, near: [n], closest: n.mi });
  }
  return trips;
}

export function suggestTrips(visits: V[]): { suggestions: Suggestion[]; skipped: { many: number; none: number; home: number } } {
  const located = visits.filter((v) => !v.archived && (v.tab === "us" || v.tab === "intl") && v.place?.lat != null)
    .map((v) => ({ ...v, lat: v.place!.lat!, lon: v.place!.lon! }));
  // only real day-precision dates anchor a trip (not other guesses)
  const dated = located.filter((v) => v.first_visit?.date?.length === 10 && v.first_visit.source !== "nearby_trip");
  const skipped = { many: 0, none: 0, home: 0 };
  const suggestions: Suggestion[] = [];
  for (const u of located.filter((v) => !v.first_visit?.date)) {
    if (HOME.some((h) => miles(h, u) < 35)) { skipped.home++; continue; }
    const wide = tripsNear(u, dated, 50);
    const close = tripsNear(u, dated, 15);
    const where = [u.place?.city, u.region || u.group].filter(Boolean).join(", ");
    const base = { id: u.id, name: u.name, where };
    if (close.length === 1) {
      suggestions.push({ ...base, kind: "one", confidence: wide.length === 1 ? "high" : "medium", trips: close });
    } else if (!close.length && wide.length === 1) {
      const lone = wide[0].near.length === 1 && wide[0].closest > 25;
      suggestions.push({ ...base, kind: "one", confidence: lone ? "low" : "medium", trips: wide });
    } else if (wide.length >= 2 && wide.length <= 3) {
      suggestions.push({ ...base, kind: "pick", confidence: "low", trips: wide });
    } else if (wide.length > 3) skipped.many++;
    else skipped.none++;
  }
  return { suggestions: suggestions.sort((a, b) => a.where.split(", ").pop()!.localeCompare(b.where.split(", ").pop()!) || a.trips[0].start.localeCompare(b.trips[0].start)), skipped };
}

/** Saved at month precision (marked ≈ on the site): the trip is known, the day isn't. */
export const tripDate = (t: Trip) => t.start.slice(0, 7);
