import { useEffect, useState } from "react";
import { ErrorBox, Loading } from "../../components/bits";
import { api } from "../../lib/api";
import { fmtDate, fmtRange } from "../../lib/format";
import { useVisits } from "../../lib/hooks";
import type { AdminVisit } from "./types";

interface AdminTrip { id: string; name: string | null; hidden: boolean; start: string; end: string;
  regions: string[]; visits: string[]; approx: string[] }

export default function Trips() {
  const [trips, setTrips] = useState<AdminTrip[] | null>(null);
  const [byId, setById] = useState<Map<string, AdminVisit>>(new Map());
  const [err, setErr] = useState<string | null>(null);
  const { snap } = useVisits();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "unnamed" | "shown" | "hidden">("all");
  useEffect(() => {
    Promise.all([api<{ trips: AdminTrip[] }>("/trips"), api<{ visits: AdminVisit[] }>("/visits")])
      .then(([t, v]) => { setTrips(t.trips.reverse()); setById(new Map(v.visits.map((x) => [x.id, x]))); })
      .catch((e) => setErr(e.message));
  }, []);
  const save = async (id: string, body: { name?: string; hidden?: boolean }) => {
    const r = await api<{ trip: AdminTrip }>(`/trips/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) });
    setTrips((ts) => ts!.map((t) => (t.id === id ? r.trip : t)));
  };
  if (err) return <ErrorBox error={err} />;
  if (!trips) return <Loading />;
  const shown = trips.filter((t) => !t.hidden).length;
  const unnamed = trips.filter((t) => !t.name && !t.hidden).length;
  const needle = q.trim().toLowerCase();
  const isCode = needle.length === 2 && !!snap?.states[needle.toUpperCase()];   // "co" = Colorado, not every "Co."
  // what a search can hit: the name, state codes + names, and every brewery on the trip
  const hay = (t: AdminTrip) => [t.name ?? "", ...t.regions, ...t.regions.map((r) => snap?.states[r] ?? ""),
    ...[...t.visits, ...t.approx].map((id) => byId.get(id)?.name ?? "")].join(" ").toLowerCase();
  const list = trips.filter((t) => filter === "all" || (filter === "unnamed" ? !t.name && !t.hidden : (filter === "hidden") === t.hidden))
    .filter((t) => !needle || (isCode ? t.regions.includes(needle.toUpperCase()) : hay(t).includes(needle)));
  return (
    <div className="trips-admin">
      <div className="card pad">
        <h3>Trips</h3>
        <p className="muted small">Found automatically: two or more breweries visited within a few days of each other, away from
          Milwaukee and Chicago. Name a trip, or hide one that isn't really a trip.
          Shown trips appear on each state's page. {shown} shown · {trips.length - shown} hidden.</p>
        <input className="filter trips-search" type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Search by trip name, state or brewery" aria-label="Search trips" />
        <div className="chips">
          {(["all", "unnamed", "shown", "hidden"] as const).map((f) => <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>
            {f[0].toUpperCase() + f.slice(1)}{f === "unnamed" ? ` (${unnamed})` : ""}</button>)}
        </div>
      </div>
      {!list.length && <p className="muted">No trips match{needle ? ` “${q.trim()}”` : ""}.</p>}
      {list.map((t) => <TripEditor key={t.id} t={t} byId={byId} onSave={(b) => save(t.id, b)} />)}
    </div>
  );
}

function TripEditor({ t, byId, onSave }: { t: AdminTrip; byId: Map<string, AdminVisit>; onSave: (b: { name?: string; hidden?: boolean }) => Promise<void> }) {
  const [name, setName] = useState(t.name ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (b: { name?: string; hidden?: boolean }, ok: string) => {
    setBusy(true); setMsg(null);
    try { await onSave(b); setMsg(ok); } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const members = [...t.visits, ...t.approx].map((id) => byId.get(id)).filter(Boolean) as AdminVisit[];
  return (
    <details className={`trip card ${t.hidden ? "is-hidden" : ""}`}>
      <summary>
        <span className="trip-dates">{fmtRange(t.start, t.end)} · {t.regions.join(", ")}{t.hidden ? " · hidden" : ""}</span>
        <span className="trip-name">{t.name || <span className="muted">Unnamed trip</span>}</span>
        <span className="trip-sub">{members.length} breweries: {members.slice(0, 4).map((v) => v.name).join(", ")}{members.length > 4 ? "…" : ""}</span>
      </summary>
      <div className="trip-edit">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this trip (e.g. Ski week in Breck)" maxLength={80}
          onKeyDown={(e) => e.key === "Enter" && run({ name }, "Name saved")} />
        <button className="btn primary small" disabled={busy || name === (t.name ?? "")} onClick={() => run({ name }, "Name saved")}>Save name</button>
        <button className="btn small" disabled={busy} onClick={() => run({ hidden: !t.hidden }, t.hidden ? "Shown on the site" : "Hidden from the site")}>
          {t.hidden ? "Show as a trip" : "Not a trip — hide"}</button>
        {msg && <span className="muted small">{msg}</span>}
      </div>
      <ul className="list">
        {members.map((v) => (
          <li key={v.id} className="row">
            <div className="row-main"><div className="row-title">{v.name}</div>
              <div className="row-sub">{[v.place?.city, v.region].filter(Boolean).join(", ")} · {t.approx.includes(v.id) ? "≈ " : ""}{fmtDate(v.first_visit?.date)}</div></div>
          </li>
        ))}
      </ul>
    </details>
  );
}
