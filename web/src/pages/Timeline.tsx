import { useMemo, useState } from "react";
import { Empty, ErrorBox, Loading, Section, VisitRow } from "../components/bits";
import { useVisits } from "../lib/hooks";
import type { Visit } from "../lib/types";

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function Timeline() {
  const { snap, error, mine: all } = useVisits();
  const mine = useMemo(() => all.filter((v) => v.kind !== "bourbon"), [all]);   // distilleries live on the bourbon site
  const [showUnknown, setShowUnknown] = useState(false);
  const { years, unknown, perYear } = useMemo(() => {
    const dated = mine.filter((v) => v.first_visit).sort((a, b) => b.first_visit!.localeCompare(a.first_visit!));
    const years = new Map<string, Map<string, Visit[]>>();
    for (const v of dated) {
      const y = v.first_visit!.slice(0, 4), m = v.first_visit!.length >= 7 ? v.first_visit!.slice(5, 7) : "";
      if (!years.has(y)) years.set(y, new Map());
      const ym = years.get(y)!;
      (ym.get(m) ?? ym.set(m, []).get(m)!).push(v);
    }
    const perYear = [...years.entries()].map(([y, ms]) => [y, [...ms.values()].reduce((a, l) => a + l.length, 0)] as const).reverse();
    return { years, unknown: mine.filter((v) => !v.first_visit), perYear };
  }, [mine]);
  if (error) return <ErrorBox error={error} />;
  if (!snap) return <Loading />;
  const max = Math.max(1, ...perYear.map(([, n]) => n));
  return (
    <div className="page">
      <h1>Timeline</h1>
      {perYear.length > 0 && (
        <div className="card pad yearbars" aria-label="Visits per year">
          {perYear.map(([y, n]) => (
            <a key={y} href={`#y${y}`} className="yearbar"><span className="yb-n">{n}</span><span className="yb" style={{ height: `${(n / max) * 100}%` }} /><span className="yb-y">{y.slice(2)}</span></a>
          ))}
        </div>
      )}
      {[...years.entries()].map(([y, months]) => (
        <Section key={y} title={<span id={`y${y}`}>{y}</span>}>
          {[...months.entries()].map(([m, list]) => (
            <div key={m} className="month">
              {m && <h3>{MONTH[+m - 1]}</h3>}
              <ul className="list card">{list.map((v) => <VisitRow key={v.id} v={v} showRegion />)}</ul>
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
