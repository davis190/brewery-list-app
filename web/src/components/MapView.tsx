// MapLibre + OpenFreeMap vector tiles (free, no key). Loaded lazily — the bundle only ships when a map shows.
import { PIN } from "../lib/theme";
import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

export interface Pt { id: string; lat: number; lon: number; title: string; sub?: string; href?: string }
export interface Layer { id: string; color: string; points: Pt[]; cluster?: boolean; radius?: number; visible?: boolean;
  /** Tap a point → this instead of the popup (e.g. open the visit sheet). Read at click time, so it may change. */
  onPick?: (id: string) => void }

const dark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches;
const style = () => `https://tiles.openfreemap.org/styles/${dark() ? "dark" : "positron"}`;

function fc(points: Pt[]) {
  return {
    type: "FeatureCollection" as const,
    features: points.map((p) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
      properties: { id: p.id, title: p.title, sub: p.sub ?? "", href: p.href ?? "" } })),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function MapView({ layers, fit = true, fitTo, center, zoom, user, className = "map", onReady }: {
  layers: Layer[]; fit?: boolean; fitTo?: (p: Pt) => boolean; center?: [number, number]; zoom?: number;
  user?: { lat: number; lon: number } | null; className?: string; onReady?: (m: MlMap) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const ready = useRef(false);
  const fitted = useRef(false);
  const userMarker = useRef<maplibregl.Marker | null>(null);
  const latestSync = useRef<() => void>(() => {});
  const layersRef = useRef(layers);
  layersRef.current = layers;

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({ container: el.current, style: style(), center: center ?? [-96, 38.5], zoom: zoom ?? 3,
      attributionControl: { compact: true }, cooperativeGestures: false });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => {
      ready.current = true;
      // compact attribution starts expanded and covers small maps — start collapsed (the ⓘ still opens it)
      el.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      latestSync.current(); onReady?.(m);   // the latest render's layers, not the first render's (data may land first)
    });
    map.current = m;
    return () => { m.remove(); map.current = null; ready.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function sync() {
    const m = map.current;
    if (!m || !ready.current) return;
    // bottom layers first so visited pins draw on top
    for (const L of layers) {
      const data = fc(L.points);
      const src = m.getSource(L.id) as GeoJSONSource | undefined;
      if (src) src.setData(data);
      else {
        m.addSource(L.id, { type: "geojson", data, cluster: !!L.cluster, clusterRadius: 40, clusterMaxZoom: 9 });
        if (L.cluster) {
          m.addLayer({ id: `${L.id}-clusters`, type: "circle", source: L.id, filter: ["has", "point_count"],
            paint: { "circle-color": L.color, "circle-opacity": 0.35, "circle-radius": ["step", ["get", "point_count"], 12, 25, 16, 100, 22],
                     "circle-stroke-width": 1, "circle-stroke-color": L.color } });
          m.addLayer({ id: `${L.id}-count`, type: "symbol", source: L.id, filter: ["has", "point_count"],
            layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 11, "text-font": ["Noto Sans Regular"] },
            paint: { "text-color": PIN.ink } });
          m.on("click", `${L.id}-clusters`, async (e) => {
            const f = e.features?.[0];
            if (!f) return;
            const z = await (m.getSource(L.id) as GeoJSONSource).getClusterExpansionZoom(f.properties!.cluster_id);
            m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z });
          });
        }
        m.addLayer({ id: `${L.id}-pts`, type: "circle", source: L.id, filter: ["!", ["has", "point_count"]],
          paint: { "circle-color": L.color, "circle-radius": L.radius ?? 6, "circle-stroke-width": 1.5,
                   "circle-stroke-color": PIN.ring } });
        m.on("click", `${L.id}-pts`, (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const p = f.properties as { id: string; title: string; sub: string; href: string };
          const pick = layersRef.current.find((x) => x.id === L.id)?.onPick;
          if (pick) return pick(p.id);
          new maplibregl.Popup({ offset: 10, closeButton: false })
            .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
            .setHTML(`<strong>${esc(p.title)}</strong>${p.sub ? `<div>${esc(p.sub)}</div>` : ""}${p.href ? `<a href="${esc(p.href)}" target="_blank" rel="noreferrer">Directions ↗</a>` : ""}`)
            .addTo(m);
        });
        for (const sfx of ["-pts", "-clusters"]) {
          m.on("mouseenter", L.id + sfx, () => (m.getCanvas().style.cursor = "pointer"));
          m.on("mouseleave", L.id + sfx, () => (m.getCanvas().style.cursor = ""));
        }
      }
      for (const sfx of ["-pts", "-clusters", "-count"]) {
        if (m.getLayer(L.id + sfx)) m.setLayoutProperty(L.id + sfx, "visibility", L.visible === false ? "none" : "visible");
      }
    }
    if (fit && !fitted.current) {
      const all = layers.filter((l) => l.visible !== false && !l.cluster).flatMap((l) => l.points);
      const pts = fitTo && all.some(fitTo) ? all.filter(fitTo) : all;
      if (pts.length) {
        fitted.current = true;
        const lons = pts.map((p) => p.lon), lats = pts.map((p) => p.lat);
        const b: LngLatBoundsLike = [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]];
        m.fitBounds(b, { padding: 40, maxZoom: 12, duration: 0 });
      }
    }
  }

  latestSync.current = sync;
  useEffect(sync);   // every render: cheap (setData on existing sources)

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    userMarker.current?.remove();
    if (user) {
      const dot = document.createElement("div");
      dot.className = "you-are-here";
      userMarker.current = new maplibregl.Marker({ element: dot }).setLngLat([user.lon, user.lat]).addTo(m);
    }
  }, [user]);

  return <div ref={el} className={className} />;
}
