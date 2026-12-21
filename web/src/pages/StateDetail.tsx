import { lazy, Suspense, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, Chips, Empty, ErrorBox, Loading, VisitRow } from "../components/bits";
import { Icon } from "../components/Icon";
import TripCard, { useTrips } from "../components/TripCard";
import { pct } from "../lib/format";
import { directionsUrl } from "../lib/geo";
import { useBa, useVisits } from "../lib/hooks";
import { useSheet } from "../lib/sheet";
import { PIN } from "../lib/theme";

const MapView = lazy(() => import("../components/MapView"));

export default function StateDetail() {
  const { code = "" } = useParams();
  const st = code.toUpperCase();
  const { snap, error, mine, stats } = useVisits();
  const { data: ba } = useBa();
  const { open } = useSheet();
  const [tab, setTab] = useState<"visited" | "todo">("visited");
  const [q, setQ] = useState("");
  const trips = useTrips().filter((t) => t.trip.regions.includes(st)).reverse();
  const visited = useMemo(() => mine.filter((v) => v.tab === "us" && v.region === st).sort((a, b) => a.name.localeCompare(b.name)), [mine, st]);
  const hit = useMemo(() => new Set(visited.map((v) => v.ref?.id).filter(Boolean)), [visited]);
  const todo = useMemo(() => (ba ?? []).filter((r) => r.state === st && r.visitable && r.listed && !hit.has(r.id)), [ba, st, hit]);
  if (error) return <ErrorBox error={error} />;
  if (!snap) return <Loading />;
  const s = stats.find((x) => x.code === st);
  if (!s) return <Empty>Unknown state.</Empty>;
  const needle = q.trim().toLowerCase();
  const f = <T extends { name: string; city: string | null }>(rows: T[]) => needle ? rows.filter((r) => `${r.name} ${r.city ?? ""}`.toLowerCase().includes(needle)) : rows;
  const vis = f(visited), un = f(todo);
  return (
    <div className="page">
      <Link to="/states" className="back"><Icon name="back" size={16} /> States</Link>
      <h1>{s.name}</h1>
      <div className="card pad">
        <div className="kpi-row">
          <div><strong>{s.visited}</strong><span>visited</span></div>
          <div><strong>{todo.length.toLocaleString()}</strong><span>to go</span></div>
          <div><strong>{pct(s.matched, s.total)}%</strong><span>of BA list</span></div>
        </div>
        <Bar value={s.matched} total={s.total} />
      </div>
      <Suspense fallback={<div className="map map-sm" />}>
        <MapView className="map map-sm" layers={[
          { id: "todo", color: PIN.todo, radius: 4, cluster: true, visible: tab === "todo",
            points: todo.filter((r) => r.lat != null).map((r) => ({ id: r.id, lat: r.lat!, lon: r.lon!, title: r.name, sub: r.city ?? "", href: directionsUrl(r) })) },
          { id: "visited", color: PIN.visited, onPick: open, points: visited.filter((v) => v.lat != null).map((v) => ({ id: v.id, lat: v.lat!, lon: v.lon!, title: v.name, sub: v.city ?? "", href: directionsUrl(v) })) },
        ]} />
      </Suspense>
      {trips.length > 0 && (
        <section className="trips">
          <div className="section-head"><h2>{trips.length === 1 ? "Trip" : "Trips"}</h2><span className="muted small">Breweries visited within a few days of each other</span></div>
          {trips.map((t, i) => <TripCard key={t.trip.id} {...t} state={st} open={trips.length === 1 && i === 0} />)}
        </section>
      )}
      <div className="toolbar">
        <Chips value={tab} onChange={setTab} options={[["visited", `Visited (${visited.length})`], ["todo", `Not yet (${todo.length.toLocaleString()})`]]} />
        <input className="filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name or city" />
      </div>
      {tab === "visited" ? (
        vis.length ? <ul className="list card">{vis.map((v) => <VisitRow key={v.id} v={v} />)}</ul> : <Empty>Nothing here yet.</Empty>
      ) : !ba ? <Loading what="Loading the directory" /> : (
        <ul className="list card">
          {un.slice(0, 400).map((r) => (
            <li key={r.id} className="row">
              <div className="row-main"><div className="row-title">{r.name}</div><div className="row-sub">{r.city}{r.type ? ` · ${r.type}` : ""}</div></div>
              <a className="icon-btn" href={directionsUrl(r)} target="_blank" rel="noreferrer" aria-label={`Open ${r.name} in Maps`}><Icon name="ext" size={18} /></a>
            </li>
          ))}
          {un.length > 400 && <li className="row muted">…and {un.length - 400} more — filter to narrow it down.</li>}
        </ul>
      )}
    </div>
  );
}
