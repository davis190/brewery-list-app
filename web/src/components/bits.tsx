import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { fmtDate } from "../lib/format";
import { directionsUrl } from "../lib/geo";
import type { Visit } from "../lib/types";
import { Icon } from "./Icon";

export const Loading = ({ what = "Loading" }: { what?: string }) => <div className="loading"><span className="spinner" />{what}…</div>;
export const ErrorBox = ({ error }: { error: string }) => <div className="error-box">{error}</div>;

export function Bar({ value, total, label }: { value: number; total: number; label?: string }) {
  const p = total ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div className="bar" role="progressbar" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div style={{ width: `${p}%` }} />
    </div>
  );
}

export function Ring({ value, total, size = 92, children }: { value: number; total: number; size?: number; children?: ReactNode }) {
  const r = 42, c = 2 * Math.PI * r, p = total ? Math.min(1, value / total) : 0;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r={r} className="ring-bg" />
        <circle cx="50" cy="50" r={r} className="ring-fg" strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 50 50)" /></svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

export function Stat({ value, label, sub, to, href }: { value: ReactNode; label: string; sub?: ReactNode; to?: string; href?: string }) {
  const body = <><div className="stat-value">{value}</div><div className="stat-label">{label}</div>{sub && <div className="stat-sub">{sub}</div>}</>;
  if (href) return <a href={href} className="stat card">{body}</a>;
  return to ? <Link to={to} className="stat card">{body}</Link> : <div className="stat card">{body}</div>;
}

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="chips">
      {options.map(([k, l]) => <button key={k} className={value === k ? "chip on" : "chip"} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}

export function VisitRow({ v, showRegion = false, badge }: { v: Visit; showRegion?: boolean; badge?: ReactNode }) {
  const where = [v.city, showRegion ? (v.region || v.group) : null].filter(Boolean).join(", ");
  return (
    <li className="row">
      <div className="row-main">
        <div className="row-title">
          {v.name}
          {badge}
          {v.closed && <span className="badge closed">Closed</span>}
          {!v.ashley && <span className="badge muted-badge" title="Ashley hasn't been">Clayton only</span>}
        </div>
        <div className="row-sub">
          {where || <span className="muted">Location pending</span>}
          {v.first_visit && <> · First visit {fmtDate(v.first_visit)}</>}
          {v.rating ? <> · {"★".repeat(Math.round(v.rating))}</> : null}
        </div>
        {v.notes && <div className="row-note">{v.notes}</div>}
      </div>
      {(v.lat != null || v.city) && (
        <a className="icon-btn" href={directionsUrl({ lat: v.lat, lon: v.lon, name: v.name, city: v.city })} target="_blank" rel="noreferrer" aria-label={`Open ${v.name} in Maps`}>
          <Icon name="ext" size={18} />
        </a>
      )}
    </li>
  );
}

export function Section({ title, right, children }: { title: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head"><h2>{title}</h2>{right}</div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }
