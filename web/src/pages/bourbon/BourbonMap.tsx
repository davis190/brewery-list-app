import { lazy, Suspense, useState } from "react";
import { Loading } from "../../components/bits";
import { directionsUrl } from "../../lib/geo";
import { COLORS, label, useTrail } from "./trail";

const MapView = lazy(() => import("../../components/MapView"));

export default function BourbonMap() {
  const t = useTrail();
  const [show, setShow] = useState({ done: true, todo: true, rooms: true });
  const todo = t.listed.filter((d) => d.lat != null && !t.byRef.has(d.id));
  const pt = (d: (typeof todo)[number]) => ({ id: d.id, lat: d.lat!, lon: d.lon!, title: d.name, sub: label(d), href: directionsUrl(d) });
  const layers = [
    { id: "rooms", color: COLORS.room, radius: 4, visible: show.rooms, points: todo.filter((d) => d.secondary).map(pt) },
    { id: "todo", color: COLORS.todo, radius: 5, visible: show.todo, points: todo.filter((d) => !d.secondary).map(pt) },
    { id: "done", color: COLORS.done, radius: 7, visible: show.done, points: t.visits.filter((v) => v.lat != null).map((v) => ({ id: v.id, lat: v.lat!, lon: v.lon!, title: v.name, sub: `Visited ${v.years?.join(", ") ?? ""}`, href: directionsUrl(v) })) },
  ];
  const toggle = (k: keyof typeof show) => setShow((s) => ({ ...s, [k]: !s[k] }));
  return (
    <div className="map-page">
      <Suspense fallback={<Loading what="Loading map" />}>
        <MapView className="map map-full" layers={layers} fitTo={(p) => p.lat > 36 && p.lat < 39.5 && p.lon > -90 && p.lon < -82} />
      </Suspense>
      <div className="map-legend card">
        <button className={show.done ? "on" : ""} onClick={() => toggle("done")}><i style={{ background: COLORS.done }} />Visited</button>
        <button className={show.todo ? "on" : ""} onClick={() => toggle("todo")}><i style={{ background: COLORS.todo }} />Not yet</button>
        <button className={show.rooms ? "on" : ""} onClick={() => toggle("rooms")}><i style={{ background: COLORS.room }} />Tasting rooms</button>
      </div>
    </div>
  );
}
