// One trip: a tappable summary (name, dates, how many breweries) that opens into the breweries in visit order.
import { useMemo } from "react";
import { fmtRange, plural } from "../lib/format";
import { useVisits } from "../lib/hooks";
import type { TripInfo, Visit } from "../lib/types";
import { VisitRow } from "./bits";

const NEW_ENGLAND = new Set(["CT", "MA", "ME", "NH", "RI", "VT"]);

export function tripName(t: TripInfo, states: Record<string, string>): string {
  if (t.name) return t.name;
  const names = t.regions.map((r) => states[r] ?? r);
  if (t.regions.length >= 3 && t.regions.every((r) => NEW_ENGLAND.has(r))) return "New England trip";
  if (names.length <= 2) return `${names.join(" & ")} trip`;
  return `${names[0]} + ${names.length - 1} more states`;
}

/** The trips this person was on (Ashley's view keeps only trips with ≥2 of her breweries), with their visits. */
export function useTrips(): { trip: TripInfo; visits: Visit[] }[] {
  const { snap, mine } = useVisits();
  return useMemo(() => {
    const byId = new Map(mine.map((v) => [v.id, v]));
    return (snap?.trips ?? []).map((trip) => ({
      trip,
      visits: [...trip.visits, ...trip.approx].map((id) => byId.get(id)).filter((v): v is Visit => !!v)
        .sort((a, b) => (a.first_visit ?? "").localeCompare(b.first_visit ?? "")),
    })).filter((x) => x.visits.length >= 2);
  }, [snap, mine]);
}

export default function TripCard({ trip, visits, state, open = false }: { trip: TripInfo; visits: Visit[]; state?: string; open?: boolean }) {
  const { snap } = useVisits();
  const states = snap?.states ?? {};
  const here = state ? visits.filter((v) => v.region === state).length : visits.length;
  const others = trip.regions.filter((r) => r !== state);
  return (
    <details className="trip card" open={open}>
      <summary>
        <span className="trip-dates">{fmtRange(trip.start, trip.end)}</span>
        <span className="trip-name">{tripName(trip, states)}</span>
        <span className="trip-sub">
          {plural(visits.length, "brewery", "breweries")}
          {state && others.length > 0 && <> · {here} here, also {others.map((r) => states[r] ?? r).join(", ")}</>}
        </span>
      </summary>
      <ul className="list">
        {visits.map((v) => <VisitRow key={v.id} v={v} showRegion={!!state && v.region !== state}
          badge={state && v.region !== state ? <span className="badge">{v.region}</span> : undefined} />)}
      </ul>
    </details>
  );
}
