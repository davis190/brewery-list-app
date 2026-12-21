import { useMemo, useState } from "react";
import { Empty, ErrorBox, Loading, Section, VisitRow } from "../components/bits";
import StatesChart, { type StateEvent } from "../components/StatesChart";
import { fmtDate } from "../lib/format";
import { useVisits } from "../lib/hooks";
import type { Visit } from "../lib/types";

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function Timeline() {
  const { snap, error, mine: all } = useVisits();
  const mine = useMemo(() => all.filter((v) => v.kind !== "bourbon"), [all]);   // distilleries live on the bourbon site
  const [showUnknown, setShowUnknown] = useState(false);
  const { years, unknown, perYear, events, opener, undatedStates } = useMemo(() => {
    const dated = mine.filter((v) => v.first_visit).sort((a, b) => b.first_visit!.localeCompare(a.first_visit!));
    const years = new Map<string, Map<string, Visit[]>>();
    for (const v of dated) {
      const y = v.first_visit!.slice(0, 4), m = v.first_visit!.length >= 7 ? v.first_visit!.slice(5, 7) : "";
      if (!years.has(y)) years.set(y, new Map());
      const ym = years.get(y)!;
      (ym.get(m) ?? ym.set(m, []).get(m)!).push(v);
    }
    const counted = new Map([...years.entries()].map(([y, ms]) => [y, [...ms.values()].reduce((a, l) => a + l.length, 0)] as const));
    const ys = [...counted.keys()].map(Number);
    const perYear = ys.length ? Array.from({ length: Math.max(...ys) - Math.min(...ys) + 1 }, (_, i) => String(Math.min(...ys) + i))
      .map((y) => [y, counted.get(y) ?? 0] as const) : [];   // empty years stay visible as gaps
    // A state's date = its earliest dated visit (an undated older visit could make the real date earlier).
    const firstBy = new Map<string, Visit>();
    for (const v of [...dated].reverse()) if (v.tab === "us" && v.region && !firstBy.has(v.region)) firstBy.set(v.region, v);
    const events: StateEvent[] = [...firstBy.entries()].map(([code, v], i) => (
      { code, n: i + 1, date: v.first_visit!, name: snap?.states[code] ?? code, brewery: v.name }));
    const opener = new Map([...firstBy.entries()].map(([code, v]) => [v.id, code]));
    const visitedStates = new Set(mine.filter((v) => v.tab === "us" && v.region).map((v) => v.region!));
    const undatedStates = [...visitedStates].filter((c) => !firstBy.has(c)).sort();
    return { years, unknown: mine.filter((v) => !v.first_visit), perYear, events, opener, undatedStates };
  }, [mine, snap]);
  if (error) return <ErrorBox error={error} />;
  if (!snap) return <Loading />;
  const max = Math.max(1, ...perYear.map(([, n]) => n));
  return (
    <div className="page">
      <h1>Timeline</h1>
      {perYear.length > 0 && (
        <div className="card pad yearbars" aria-label="Visits per year">
          {perYear.map(([y, n]) => (
            <a key={y} href={n ? `#y${y}` : undefined} className="yearbar"><span className="yb-n">{n || ""}</span><span className="yb" style={{ height: `${(n / max) * 100}%` }} /><span className="yb-y">{y.slice(2)}</span></a>
          ))}
        </div>
      )}
      {events.length > 0 && (
        <Section title="States over time" right={<span className="muted small">{events.length} dated of {events.length + undatedStates.length} visited</span>}>
          <div className="card pad">
            <StatesChart events={events} />
            {undatedStates.length > 0 && (
              <p className="muted small">Not on the chart yet — no dated visit: {undatedStates.map((c) => snap.states[c] ?? c).join(", ")}.</p>
            )}
          </div>
          <details className="card pad states-order">
            <summary>All {events.length} states, in order</summary>
            <ol>{[...events].map((e) => <li key={e.code}><strong>{e.name}</strong> <span className="muted">· {fmtDate(e.date)} · {e.brewery}</span></li>)}</ol>
          </details>
        </Section>
      )}
      {[...years.entries()].map(([y, months]) => (
        <Section key={y} title={<span id={`y${y}`}>{y}</span>}>
          {[...months.entries()].map(([m, list]) => (
            <div key={m} className="month">
              {m && <h3>{MONTH[+m - 1]}</h3>}
              <ul className="list card">{list.map((v) => <VisitRow key={v.id} v={v} showRegion
                badge={opener.has(v.id) ? <span className="badge new-state">New state #{events.find((e) => e.code === opener.get(v.id))?.n}</span> : undefined} />)}</ul>
            </div>
          ))}
        </Section>
      ))}
      {!years.size && <Empty>No visit dates yet — they're added from the admin side (or imported from Google Timeline).</Empty>}
      {unknown.length > 0 && (
        <Section title={`Date unknown (${unknown.length})`} right={<button className="link" onClick={() => setShowUnknown((s) => !s)}>{showUnknown ? "Hide" : "Show"}</button>}>
          {showUnknown && <ul className="list card">{unknown.sort((a, b) => a.name.localeCompare(b.name)).map((v) => <VisitRow key={v.id} v={v} showRegion />)}</ul>}
        </Section>
      )}
    </div>
  );
}
