import { lazy, Suspense, useMemo, useState } from "react";
import { Chips, Empty, Loading, Section } from "../components/bits";
import { Icon } from "../components/Icon";
import { directionsUrl, miles } from "../lib/geo";
import { useBa, useBourbon, useVisits } from "../lib/hooks";
import { useSheet } from "../lib/sheet";
import { PIN } from "../lib/theme";

const MapView = lazy(() => import("../components/MapView"));
type R = "10" | "25" | "50" | "100";

/** brewery site: Brewers Association breweries; bourbon site: Kentucky Bourbon Trail members. */
export default function Nearby({ mode = "brewery" }: { mode?: "brewery" | "bourbon" }) {
  const isB = mode === "bourbon";
  const { open } = useSheet();
  const { mine: all } = useVisits();
  const mine = useMemo(() => all.filter((v) => (v.kind === "bourbon") === isB), [all, isB]);
  const { data: baData } = useBa();
  const { data: bourbon } = useBourbon();
  const ba = isB ? [] : baData;
  // Remember the last fix for this browser session, so coming back to Nearby doesn't re-prompt.
  const [me, setMeState] = useState<{ lat: number; lon: number } | null>(() => {
    try { return JSON.parse(sessionStorage.getItem("near.me") || "null"); } catch { return null; }
  });
  const setMe = (p: { lat: number; lon: number }) => { setMeState(p); try { sessionStorage.setItem("near.me", JSON.stringify(p)); } catch { /* */ } };
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [radius, setRadius] = useState<R>(isB ? "50" : "25");
  const locate = () => {
    if (!navigator.geolocation) return setErr("This browser can't share its location.");
    setBusy(true); setErr(null);
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lon: p.coords.longitude }); setBusy(false); },
      (e) => { setErr(e.code === 1 ? "Location permission was denied." : "Couldn't get your location."); setBusy(false); },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
  };
  const hit = useMemo(() => new Set(mine.map((v) => v.ref?.id).filter(Boolean)), [mine]);
  const near = useMemo(() => {
    if (!me) return { todo: [], done: [] };
    const r = +radius;
    const todo = [
      ...(ba ?? []).filter((b) => b.visitable && b.listed && b.lat != null && !hit.has(b.id)).map((b) => ({ id: b.id, name: b.name, city: b.city, sub: b.type ?? "", lat: b.lat!, lon: b.lon!, bourbon: false })),
      ...(isB ? bourbon?.distilleries ?? [] : []).filter((d) => d.listed && d.lat != null && !hit.has(d.id)).map((d) => ({ id: d.id, name: d.name, city: d.city, sub: d.secondary ? "Bourbon Trail tasting room" : "Bourbon Trail distillery", lat: d.lat!, lon: d.lon!, bourbon: true })),
    ].map((x) => ({ ...x, d: miles(me, x) })).filter((x) => x.d <= r).sort((a, b) => a.d - b.d);
    const done = mine.filter((v) => v.lat != null).map((v) => ({ v, d: miles(me, { lat: v.lat!, lon: v.lon! }) })).filter((x) => x.d <= r).sort((a, b) => a.d - b.d);
    return { todo, done };
  }, [me, radius, ba, bourbon, hit, mine]);

  if (!me) return (
    <div className="page">
      <h1>Nearby</h1>
      <div className="card locate-card">
        <div className="locate-art" aria-hidden><Icon name="pin" size={34} /></div>
        <h2>{isB ? "Which distillery is next?" : "Thirsty? Find the next one."}</h2>
        <p className="muted">{isB ? "Bourbon Trail distilleries near you that you haven't been to yet, closest first."
          : `Every brewery near you that isn't on ${mine.length ? "the list" : "your list"} yet, closest first, with directions.`}</p>
        <button className="btn primary big" onClick={locate} disabled={busy}><Icon name="locate" /> {busy ? "Finding you…" : "Use my location"}</button>
        {err && <p className="error">{err}</p>}
        <p className="muted small">Your location stays on this device.</p>
      </div>
    </div>
  );
  return (
    <div className="page">
      <h1>Nearby</h1>
      <div className="toolbar">
        <Chips value={radius} onChange={setRadius} options={isB ? [["25", "25 mi"], ["50", "50 mi"], ["100", "100 mi"]] : [["10", "10 mi"], ["25", "25 mi"], ["50", "50 mi"]]} />
        <button className="btn" onClick={locate}><Icon name="locate" size={16} /> Refresh</button>
      </div>
      <Suspense fallback={<div className="map map-sm" />}>
        <MapView className="map map-sm" user={me} layers={[
          { id: "todo", color: isB ? "#a89585" : PIN.todo, radius: 5, points: near.todo.map((x) => ({ id: x.id, lat: x.lat, lon: x.lon, title: x.name, sub: `${x.d.toFixed(1)} mi · ${x.city ?? ""}`, href: directionsUrl(x) })) },
          { id: "done", color: isB ? "#9b3d1e" : PIN.visited, onPick: open, points: near.done.map(({ v, d }) => ({ id: v.id, lat: v.lat!, lon: v.lon!, title: v.name, sub: `Visited · ${d.toFixed(1)} mi`, href: directionsUrl(v) })) },
        ]} />
      </Suspense>
      {(isB ? !bourbon : !ba) ? <Loading what={isB ? "Loading the trail" : "Loading breweries"} /> : (
        <Section title={`Not yet visited (${near.todo.length})`}>
          {near.todo.length ? (
            <ul className="list card">
              {near.todo.slice(0, 150).map((x) => (
                <li key={x.id} className="row">
                  <div className="row-main"><div className="row-title">{x.name}</div><div className="row-sub">{x.d.toFixed(1)} mi · {x.city}{x.sub ? ` · ${x.sub}` : ""}</div></div>
                  <a className="icon-btn" href={directionsUrl(x)} target="_blank" rel="noreferrer" aria-label={`Directions to ${x.name}`}><Icon name="ext" size={18} /></a>
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing new within {radius} miles — try a bigger radius.</Empty>}
        </Section>
      )}
      {near.done.length > 0 && <p className="muted center">{near.done.length} visited within {radius} mi.</p>}
    </div>
  );
}
