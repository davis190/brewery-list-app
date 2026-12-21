import { lazy, Suspense, useMemo } from "react";
import { Empty, ErrorBox, Loading, Ring, Section, VisitRow } from "../components/bits";
import { Icon } from "../components/Icon";
import { directionsUrl } from "../lib/geo";
import { useBourbon, useVisits } from "../lib/hooks";
import { useWho } from "../lib/site";
import type { Distillery, Visit } from "../lib/types";

const MapView = lazy(() => import("../components/MapView"));
const TOUR_LABEL = { bourbon_trail: "Kentucky Bourbon Trail", craft_tour: "Craft Tour" } as const;

export default function Bourbon() {
  const { snap, error, mine } = useVisits();
  const { data: cat, error: catErr } = useBourbon();
  const { name } = useWho();
  const visits = useMemo(() => mine.filter((v) => v.kind === "bourbon"), [mine]);
  const byRef = useMemo(() => new Map(visits.filter((v) => v.ref).map((v) => [v.ref!.id, v])), [visits]);
  const offList = visits.filter((v) => !v.ref);
  const years = useMemo(() => {
    const m = new Map<number, Visit[]>();
    for (const v of visits) for (const y of v.years ?? []) (m.get(y) ?? m.set(y, []).get(y)!).push(v);
    return [...m.entries()].sort((a, b) => b[0] - a[0]);
  }, [visits]);
  if (error || catErr) return <ErrorBox error={(error || catErr)!} />;
  if (!snap) return <Loading />;
  const listed = (cat?.distilleries ?? []).filter((d) => d.listed || byRef.has(d.id));
  const tours = (["bourbon_trail", "craft_tour"] as const).map((t) => {
    const rows = listed.filter((d) => d.tour === t).sort((a, b) => Number(byRef.has(b.id)) - Number(byRef.has(a.id)) || a.name.localeCompare(b.name));
    return { t, rows, done: rows.filter((d) => byRef.has(d.id)).length };
  });
  return (
    <div className="page bourbon">
      <section className="hero card hero-bourbon">
        <div className="hero-copy">
          <p className="eyebrow">{name}'s Kentucky Bourbon Trail</p>
          <h1>{visits.length} distilleries visited</h1>
          <p className="muted">Official Kentucky Bourbon Trail® and Craft Tour® members, from the Kentucky Distillers' Association.</p>
        </div>
        <div className="rings">
          {tours.map(({ t, rows, done }) => (
            <div key={t} className="ring-wrap"><Ring value={done} total={rows.length} size={84}><strong>{done}</strong><span>of {rows.length || "–"}</span></Ring><span className="ring-cap">{TOUR_LABEL[t]}</span></div>
          ))}
        </div>
      </section>
      {!cat ? <Loading what="Loading the trail" /> : (
        <Suspense fallback={<div className="map map-sm" />}>
          <MapView className="map map-sm" layers={[
            { id: "todo", color: "#9a8f80", radius: 5, points: listed.filter((d) => d.lat != null && !byRef.has(d.id)).map((d) => ({ id: d.id, lat: d.lat!, lon: d.lon!, title: d.name, sub: `${TOUR_LABEL[d.tour]} · ${d.city ?? ""}`, href: directionsUrl(d) })) },
            { id: "done", color: "#8a3b12", radius: 7, points: visits.filter((v) => v.lat != null).map((v) => ({ id: v.id, lat: v.lat!, lon: v.lon!, title: v.name, sub: `Visited ${v.years?.join(", ") ?? ""}`, href: directionsUrl(v) })) },
          ]} />
        </Suspense>
      )}
      <div className="two-col">
        {tours.map(({ t, rows, done }) => (
          <Section key={t} title={`${TOUR_LABEL[t]} · ${done}/${rows.length}`}>
            {rows.length ? <ul className="list card">{rows.map((d) => <DistRow key={d.id} d={d} v={byRef.get(d.id)} />)}</ul> : <Empty>The list is being built.</Empty>}
          </Section>
        ))}
      </div>
      {years.length > 0 && (
        <Section title="By year">
          <div className="years">
            {years.map(([y, list]) => (
              <div key={y} className="card pad"><h3>{y}</h3><ul className="plain">{list.map((v) => <li key={v.id}>{v.name}</li>)}</ul></div>
            ))}
          </div>
        </Section>
      )}
      {offList.length > 0 && (
        <Section title="Also visited (not on either tour)">
          <ul className="list card">{offList.map((v) => <VisitRow key={v.id} v={v} />)}</ul>
        </Section>
      )}
    </div>
  );
}

function DistRow({ d, v }: { d: Distillery; v?: Visit }) {
  return (
    <li className={`row ${v ? "" : "dim"}`}>
      <span className={`check ${v ? "on" : ""}`} aria-label={v ? "Visited" : "Not yet"}>{v && <Icon name="check" size={14} />}</span>
      <div className="row-main">
        <div className="row-title">{d.name}{!d.listed && <span className="badge muted-badge">No longer listed</span>}</div>
        <div className="row-sub">{d.city}{v?.years?.length ? ` · ${v.years.join(", ")}` : ""}</div>
      </div>
      <a className="icon-btn" href={d.website || directionsUrl(d)} target="_blank" rel="noreferrer" aria-label={`Open ${d.name}`}><Icon name="ext" size={18} /></a>
    </li>
  );
}
