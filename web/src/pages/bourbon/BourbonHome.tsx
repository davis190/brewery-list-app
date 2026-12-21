import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { Empty, ErrorBox, Loading, Ring, Section, VisitRow } from "../../components/bits";
import { Icon } from "../../components/Icon";
import { directionsUrl } from "../../lib/geo";
import type { Distillery, Visit } from "../../lib/types";
import { COLORS, label, useTrail } from "./trail";

const MapView = lazy(() => import("../../components/MapView"));

export default function BourbonHome() {
  const t = useTrail();
  if (t.error) return <ErrorBox error={t.error} />;
  if (!t.snap) return <Loading />;
  const left = t.main.length - t.done;
  const regions = t.groups.filter((g) => g.r !== "Other");
  const regionsDone = regions.filter((g) => g.total && g.done === g.total).length;
  return (
    <div className="page">
      <section className="hero card hero-trail">
        <div className="hero-copy">
          <p className="eyebrow">Kentucky Bourbon Trail®</p>
          <h1>{t.done} of {t.main.length || "–"} trail distilleries</h1>
          <p className="muted">{t.main.length ? `${left} to go across ${regions.length} regions.` : "The trail list is being built."}
            {" "}{t.visits.length} distillery visits in all, since {t.years.at(-1)?.[0] ?? "—"}.</p>
        </div>
        <Ring value={t.done} total={t.main.length} size={104}><strong>{t.done}</strong><span>of {t.main.length || "–"}</span></Ring>
      </section>

      <div className="stats">
        <Link to="/map" className="stat card"><div className="stat-value">{t.visits.length}</div><div className="stat-label">Distilleries visited</div></Link>
        <Link to="/years" className="stat card"><div className="stat-value">{t.years.length}</div><div className="stat-label">Trips</div><div className="stat-sub">{t.years.map(([y]) => y).slice(0, 3).join(" · ")}</div></Link>
        <a href="#regions" className="stat card"><div className="stat-value">{regionsDone}/{regions.length}</div><div className="stat-label">Regions complete</div></a>
        <Link to="/nearby" className="stat card"><div className="stat-value">{left}</div><div className="stat-label">Still to visit</div><div className="stat-sub">Find nearby →</div></Link>
      </div>

      {t.cat && (
        <Section title="On the map" right={<Link to="/map" className="link">Full map →</Link>}>
          <Suspense fallback={<div className="map map-sm" />}>
            <MapView className="map map-sm" layers={[
              { id: "todo", color: COLORS.todo, radius: 5, points: t.listed.filter((d) => d.lat != null && !t.byRef.has(d.id)).map((d) => ({ id: d.id, lat: d.lat!, lon: d.lon!, title: d.name, sub: label(d), href: directionsUrl(d) })) },
              { id: "done", color: COLORS.done, radius: 7, points: t.visits.filter((v) => v.lat != null).map((v) => ({ id: v.id, lat: v.lat!, lon: v.lon!, title: v.name, sub: `Visited ${v.years?.join(", ") ?? ""}`, href: directionsUrl(v) })) },
            ]} />
          </Suspense>
        </Section>
      )}

      <div id="regions" className="two-col">
        {t.cat && !t.groups.length && <Empty>The trail list is being built.</Empty>}
        {t.groups.map(({ r, rows, done, total }) => (
          <Section key={r} title={`${r === "Other" ? "Other members" : `${r} region`} · ${done}/${total}`}>
            <ul className="list card">{rows.map((d) => <DistRow key={d.id} d={d} v={t.byRef.get(d.id)} />)}</ul>
          </Section>
        ))}
      </div>
      {t.offList.length > 0 && (
        <Section title="Also visited (not on the trail)">
          <ul className="list card">{t.offList.map((v) => <VisitRow key={v.id} v={v} />)}</ul>
        </Section>
      )}
      <p className="muted small center">Tasting rooms are listed but don't count toward the total. The list is refreshed from kybourbontrail.com every quarter.</p>
    </div>
  );
}

export function DistRow({ d, v }: { d: Distillery; v?: Visit }) {
  return (
    <li className={`row ${v ? "" : "dim"}`}>
      <span className={`check ${v ? "on" : ""}`} aria-label={v ? "Visited" : "Not yet"}>{v && <Icon name="check" size={14} />}</span>
      <div className="row-main">
        <div className="row-title">{d.name}{d.secondary && <span className="badge muted-badge">Tasting room</span>}{d.tour === "craft_tour" && <span className="badge muted-badge">Craft Tour</span>}{!d.listed && <span className="badge muted-badge">No longer listed</span>}</div>
        <div className="row-sub">{d.city}{v?.years?.length ? ` · ${v.years.join(", ")}` : ""}</div>
      </div>
      <a className="icon-btn" href={d.website || directionsUrl(d)} target="_blank" rel="noreferrer" aria-label={`Open ${d.name}`}><Icon name="ext" size={18} /></a>
    </li>
  );
}
