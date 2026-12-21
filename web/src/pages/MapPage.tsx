import { lazy, Suspense, useMemo, useState } from "react";
import { Loading } from "../components/bits";
import { directionsUrl } from "../lib/geo";
import { useBa, useVisits } from "../lib/hooks";
import { useSheet } from "../lib/sheet";
import { PIN } from "../lib/theme";

const MapView = lazy(() => import("../components/MapView"));

export default function MapPage() {
  const { mine } = useVisits();
  const { open } = useSheet();
  const [show, setShow] = useState({ breweries: true, todo: false });
  const { data: ba } = useBa();
  const hit = useMemo(() => new Set(mine.map((v) => v.ref?.id).filter(Boolean)), [mine]);
  const pts = (rows: typeof mine) => rows.filter((v) => v.lat != null).map((v) => ({ id: v.id, lat: v.lat!, lon: v.lon!, title: v.name,
    sub: [v.city, v.region || v.group].filter(Boolean).join(", ") + (v.closed ? " · closed" : ""), href: directionsUrl(v) }));
  const layers = [
    { id: "todo", color: PIN.todo, radius: 4, cluster: true, visible: show.todo,
      points: show.todo || ba ? (ba ?? []).filter((r) => r.visitable && r.listed && r.lat != null && !hit.has(r.id))
        .map((r) => ({ id: r.id, lat: r.lat!, lon: r.lon!, title: r.name, sub: `${r.city ?? ""}, ${r.state}`, href: directionsUrl(r) })) : [] },
    { id: "breweries", color: PIN.visited, radius: 6, onPick: open, visible: show.breweries, points: pts(mine.filter((v) => v.kind === "brewery")) },
  ];
  const toggle = (k: keyof typeof show) => setShow((s) => ({ ...s, [k]: !s[k] }));
  return (
    <div className="map-page">
      <Suspense fallback={<Loading what="Loading map" />}>
        <MapView className="map map-full" layers={layers} fitTo={(p) => p.lat > 24 && p.lat < 50 && p.lon > -125 && p.lon < -66} />
      </Suspense>
      <div className="map-legend card">
        <button className={show.breweries ? "on" : ""} onClick={() => toggle("breweries")}><i style={{ background: PIN.visited }} />Visited</button>
        <button className={show.todo ? "on" : ""} onClick={() => toggle("todo")}><i style={{ background: PIN.todo }} />Not yet{show.todo && !ba ? "…" : ""}</button>
      </div>
    </div>
  );
}
