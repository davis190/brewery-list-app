// Everything about one visit: where, when, notes, and the actions you'd actually take (directions, website).
import { lazy, Suspense, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { isLoggedIn } from "../lib/auth";
import { fmtDate, fmtRange } from "../lib/format";
import { directionsUrl } from "../lib/geo";
import { useVisits } from "../lib/hooks";
import { useSheet } from "../lib/sheet";
import { ADMIN_ORIGIN, isAdminHost, isBourbonHost } from "../lib/site";
import { PIN } from "../lib/theme";
import { Icon } from "./Icon";
import { tripName } from "./TripCard";

const MapView = lazy(() => import("./MapView"));

export default function VisitSheet() {
  const { id, close } = useSheet();
  const { snap } = useVisits();
  const v = id ? snap?.visits.find((x) => x.id === id) ?? null : null;
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!v) return;
    const prev = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("sheet-open");
    return () => { document.removeEventListener("keydown", onKey); document.body.classList.remove("sheet-open"); prev?.focus?.({ preventScroll: true }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v?.id]);
  if (!id || !snap) return null;
  if (!v) return null;
  const stateName = v.tab === "us" && v.region ? snap.states[v.region] ?? v.region : null;
  const kind = v.kind === "bourbon" ? "Distillery" : v.tab === "intl" ? "Brewery abroad" : "Brewery";
  const where = [v.city, stateName ?? v.group].filter(Boolean).join(", ");
  const core = (n: string) => n.toLowerCase().replace(/&/g, "and").replace(/\b(the|co|company|brewing|brewery|breweries|brewpub|beer|llc|inc)\b/g, "").replace(/[^a-z0-9]/g, "");
  const renamed = v.place_name && core(v.place_name) !== core(v.name) ? v.place_name : null;   // a real rename, not "Co" vs "Company"
  const canEdit = isAdminHost && isLoggedIn();
  const trip = snap.trips?.find((t) => t.visits.includes(v.id) || t.approx.includes(v.id));
  const pinColor = isBourbonHost ? "#9b3d1e" : PIN.visited;
  return (
    <div className="sheet-wrap" onClick={close}>
      <div className="sheet card" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden />
        <header className="sheet-head">
          <div>
            <p className="eyebrow">{kind}{where ? ` · ${where}` : ""}</p>
            <h2 id="sheet-title">{v.name}</h2>
            <div className="sheet-badges">
              {v.closed && <span className="badge closed">Closed</span>}
              {v.archived && <span className="badge muted-badge">Archived</span>}
              {renamed && <span className="badge muted-badge">Now {renamed}</span>}
            </div>
          </div>
          <button ref={closeBtn} className="icon-btn" onClick={close} aria-label="Close"><Icon name="x" /></button>
        </header>
        {v.lat != null && v.lon != null && (
          <Suspense fallback={<div className="map sheet-map" />}>
            <MapView className="map sheet-map" fit={false} center={[v.lon, v.lat]} zoom={12.5}
              layers={[{ id: "here", color: pinColor, radius: 8, points: [{ id: v.id, lat: v.lat, lon: v.lon, title: v.name, sub: v.address ?? "", href: directionsUrl(v) }] }]} />
          </Suspense>
        )}
        <dl className="facts">
          <div><dt>First visit</dt><dd>{v.first_visit ? <>{v.first_visit_approx && "≈ "}{fmtDate(v.first_visit)}{v.first_visit_approx && <span className="muted small"> · same trip as nearby breweries</span>}</> : <span className="muted">Not recorded</span>}</dd></div>
          {trip && <div className="wide"><dt>Trip</dt><dd>{tripName(trip, snap.states)} <span className="muted">· {fmtRange(trip.start, trip.end)} · {trip.visits.length + trip.approx.length} breweries</span></dd></div>}
          {v.years?.length ? <div><dt>Years</dt><dd>{v.years.join(", ")}</dd></div> : null}
          {v.kind !== "bourbon" && !isBourbonHost && <div><dt>Ashley</dt><dd>{v.ashley ? "Been here too" : <span className="muted">Not yet</span>}</dd></div>}
          {v.rating ? <div><dt>Rating</dt><dd className="stars-ro" aria-label={`${v.rating} of 5`}>{"★".repeat(Math.round(v.rating))}<span>{"★".repeat(5 - Math.round(v.rating))}</span></dd></div> : null}
          {v.address && <div className="wide"><dt>Address</dt><dd>{v.address}{v.city ? `, ${v.city}` : ""}</dd></div>}
        </dl>
        {v.notes && <blockquote className="sheet-notes">{v.notes}</blockquote>}
        <div className="sheet-actions">
          <a className="btn primary" href={directionsUrl(v)} target="_blank" rel="noreferrer"><Icon name="pin" size={18} /> Directions</a>
          {v.website && <a className="btn" href={v.website} target="_blank" rel="noreferrer"><Icon name="ext" size={18} /> Website</a>}
          {stateName && !isBourbonHost && <Link className="btn ghost" to={`/states/${v.region}`} replace>All of {stateName}</Link>}
          {canEdit && <a className="btn ghost" href={`${ADMIN_ORIGIN}/admin/visits/${encodeURIComponent(v.id)}`}>Edit</a>}
        </div>
      </div>
    </div>
  );
}
