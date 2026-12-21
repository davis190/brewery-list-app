// Cumulative "states reached" step line (0–50 goal scale) with a hover/tap tooltip per new state.
import { useEffect, useRef, useState } from "react";
import { fmtDate } from "../lib/format";

export interface StateEvent { date: string; code: string; name: string; n: number; brewery: string }

const H = 220, PAD = { l: 30, r: 64, t: 14, b: 26 };
const t = (d: string) => Date.UTC(+d.slice(0, 4), d.length >= 7 ? +d.slice(5, 7) - 1 : 0, d.length >= 10 ? +d.slice(8, 10) : 1);

export default function StatesChart({ events, goal = 50 }: { events: StateEvent[]; goal?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (!events.length) return null;
  const y0 = +events[0].date.slice(0, 4), y1 = new Date().getUTCFullYear();
  const t0 = Date.UTC(y0, 0, 1), t1 = Date.UTC(y1 + 1, 0, 1);
  const x = (ms: number) => PAD.l + ((ms - t0) / (t1 - t0)) * (w - PAD.l - PAD.r);
  const y = (n: number) => PAD.t + (1 - n / goal) * (H - PAD.t - PAD.b);
  const now = x(Date.now());
  let d = `M${x(t0)},${y(0)}`;
  for (const e of events) d += `H${x(t(e.date))}V${y(e.n)}`;
  d += `H${now}`;
  const area = `${d}V${y(0)}H${x(t0)}Z`;
  const years: number[] = [];
  const step = w < 480 ? (y1 - y0 > 8 ? 3 : 2) : y1 - y0 > 12 ? 2 : 1;
  for (let yr = y0; yr <= y1; yr += step) years.push(yr);
  const last = events[events.length - 1];
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect(), px = clientX - r.left;
    let best = 0;
    events.forEach((e, i) => { if (Math.abs(x(t(e.date)) - px) < Math.abs(x(t(events[best].date)) - px)) best = i; });
    setHover(best);
  };
  const he = hover != null ? events[hover] : null;
  return (
    <div className="states-chart" ref={box} onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setHover(null)}>
      <svg width={w} height={H} role="img" aria-label={`States reached over time: ${last.n} by ${fmtDate(last.date)}`}>
        {[0, 10, 20, 30, 40, 50].map((g) => (
          <g key={g}>
            <line x1={PAD.l} x2={w - PAD.r} y1={y(g)} y2={y(g)} className={g === goal ? "sc-goal" : "sc-grid"} />
            <text x={PAD.l - 6} y={y(g) + 4} className="sc-axis" textAnchor="end">{g}</text>
          </g>
        ))}
        <text x={w - PAD.r + 6} y={y(goal) + 4} className="sc-axis">All 50</text>
        {years.map((yr) => <text key={yr} x={x(Date.UTC(yr, 0, 1))} y={H - 8} className="sc-axis" textAnchor="start">{yr}</text>)}
        <path d={area} className="sc-area" />
        <path d={d} className="sc-line" />
        {events.map((e, i) => <circle key={e.code} cx={x(t(e.date))} cy={y(e.n)} r={hover === i ? 6 : 4.5} className="sc-dot" />)}
        <text x={now + 6} y={y(last.n) + 4} className="sc-end">{last.n} states</text>
        {he && <line x1={x(t(he.date))} x2={x(t(he.date))} y1={PAD.t} y2={H - PAD.b} className="sc-cross" />}
      </svg>
      {he && (
        <div className="sc-tip card" style={{ left: Math.min(Math.max(x(t(he.date)) - 90, 0), w - 190), top: Math.max(0, y(he.n) - 78) }}>
          <strong>#{he.n} · {he.name}</strong>
          <span>{fmtDate(he.date)}</span>
          <span className="muted">{he.brewery}</span>
        </div>
      )}
    </div>
  );
}
