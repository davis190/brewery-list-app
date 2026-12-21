import { lazy, Suspense, useMemo, useState } from "react";
import { Loading } from "../components/bits";
import { directionsUrl } from "../lib/geo";
import { useBa, useBourbon, useVisits } from "../lib/hooks";

const MapView = lazy(() => import("../components/MapView"));

export default function MapPage() {
  const { mine } = useVisits();
  const [show, setShow] = useState({ breweries: true, bourbon: true, todo: false });
  const { data: ba } = useBa();
  const { data: bourbon } = useBourbon();
  const hit = useMemo(() => new Set(mine.map((v) => v.ref?.id).filter(Boolean)), [mine]);
  const pts = (rows: typeof mine) => rows.filter((v) => v.lat != null).map((v) => ({ id: v.id, lat: v.lat!, lon: v.lon!, title: v.name,
    sub: [v.city, v.region || v.group].filter(Boolean).join(", ") + (v.closed ? " · closed" : ""), href: directionsUrl(v) }));
  const layers = [
    { id: "todo", color: "#9a8f80", radius: 4, cluster: true, visible: show.todo,
      points: show.todo || ba ? (ba ?? []).filter((r) => r.visitable && r.listed && r.lat != null && !hit.has(r.id))
        .map((r) => ({ id: r.id, lat: r.lat!, lon: r.lon!, title: r.name, sub: `${r.city ?? ""}, ${r.state}`, href: directionsUrl(r) })) : [] },
    { id: "trail", color: "#6b4a2b", radius: 5, visible: show.bourbon,
      points: (bourbon?.distilleries ?? []).filter((d) => d.lat != null && !hit.has(d.id)).map((d) => ({ id: d.id, lat: d.lat!, lon: d.lon!, title: d.name, sub: `Not yet · ${d.city ?? ""}`, href: directionsUrl(d) })) },
    { id: "bourbon", color: "#8a3b12", visible: show.bourbon, points: pts(mine.filter((v) => v.kind === "bourbon")) },
    { id: "breweries", color: "#c2700f", visible: show.breweries, points: pts(mine.filter((v) => v.kind === "brewery")) },
  ];
  const toggle = (k: keyof typeof show) => setShow((s) => ({ ...s, [k]: !s[k] }));
  return (
    <div className="map-page">
      <Suspense fallback={<Loading what="Loading map" />}>
        <MapView className="map map-full" layers={layers} fitTo={(p) => p.lat > 24 && p.lat < 50 && p.lon > -125 && p.lon < -66} />
      </Suspense>
      <div className="map-legend card">
        <button className={show.breweries ? "on" : ""} onClick={() => toggle("breweries")}><i style={{ background: "#c2700f" }} />Breweries</button>
        <button className={show.bourbon ? "on" : ""} onClick={() => toggle("bourbon")}><i style={{ background: "#8a3b12" }} />Bourbon</button>
        <button className={show.todo ? "on" : ""} onClick={() => toggle("todo")}><i style={{ background: "#9a8f80" }} />Not yet{show.todo && !ba ? "…" : ""}</button>
      </div>
    </div>
  );
}
