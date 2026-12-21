import { lazy, Suspense, useMemo } from "react";
import { Empty, ErrorBox, Loading, Section, VisitRow } from "../components/bits";
import { directionsUrl } from "../lib/geo";
import { useVisits } from "../lib/hooks";
import type { Visit } from "../lib/types";
import { useSheet } from "../lib/sheet";
import { PIN } from "../lib/theme";

const MapView = lazy(() => import("../components/MapView"));

export default function World() {
  const { open } = useSheet();
  const { snap, error, mine } = useVisits();
  const intl = useMemo(() => mine.filter((v) => v.tab === "intl"), [mine]);
  const groups = useMemo(() => {
    const m = new Map<string, Visit[]>();
    for (const v of intl) { const k = v.group || "Elsewhere"; (m.get(k) ?? m.set(k, []).get(k)!).push(v); }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }, [intl]);
  if (error) return <ErrorBox error={error} />;
  if (!snap) return <Loading />;
  return (
    <div className="page">
      <h1>Outside the US <span className="muted">{intl.length}</span></h1>
      {intl.some((v) => v.lat != null) && (
        <Suspense fallback={<div className="map map-sm" />}>
          <MapView className="map map-sm" layers={[{ id: "intl", color: PIN.visited, onPick: open, points: intl.filter((v) => v.lat != null).map((v) => ({ id: v.id, lat: v.lat!, lon: v.lon!, title: v.name, sub: [v.city, v.group].filter(Boolean).join(", "), href: directionsUrl(v) })) }]} />
        </Suspense>
      )}
      {groups.length ? groups.map(([g, list]) => (
        <Section key={g} title={`${g} · ${list.length}`}><ul className="list card">{list.map((v) => <VisitRow key={v.id} v={v} />)}</ul></Section>
      )) : <Empty>No breweries outside the US on {"this"} list yet.</Empty>}
    </div>
  );
}
