import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { fmtDate } from "../lib/format";
import { useSheet } from "../lib/sheet";
import { isBourbonHost } from "../lib/site";
import type { Visit } from "../lib/types";
import { Icon } from "./Icon";

/** Shimmering placeholders shaped like the page, so it doesn't jump when data lands. */
export const Loading = ({ what = "Loading" }: { what?: string }) => (
  <div className="skeleton-page" role="status" aria-label={`${what}…`}>
    <div className="sk sk-hero" /><div className="sk-row"><div className="sk sk-tile" /><div className="sk sk-tile" /></div>
    <div className="sk sk-line" /><div className="sk sk-line short" />
  </div>
);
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
  const { open } = useSheet();
  const where = [v.city, showRegion ? (v.region || v.group) : null].filter(Boolean).join(", ");
  return (
    <li className="row row-tap">
      <button className="row-main as-btn" onClick={() => open(v.id)} aria-haspopup="dialog">
        <span className="row-title">
          {v.name}
          {badge}
          {v.closed && <span className="badge closed">Closed</span>}
          {!v.ashley && v.kind !== "bourbon" && !isBourbonHost && <span className="badge muted-badge" title="Ashley hasn't been">Clayton only</span>}
        </span>
        <span className="row-sub">
          {where || <span className="muted">Location pending</span>}
          {v.first_visit && <> · {v.first_visit_approx && "≈ "}{fmtDate(v.first_visit)}</>}
          {v.rating ? <> · <span className="row-stars">{"★".repeat(Math.round(v.rating))}</span></> : null}
        </span>
        {v.notes && <span className="row-note">{v.notes}</span>}
      </button>
      <span className="chev" aria-hidden><Icon name="chev" size={18} /></span>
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
