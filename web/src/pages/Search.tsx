import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Empty, Loading, Section, VisitRow } from "../components/bits";
import { Icon } from "../components/Icon";
import { directionsUrl } from "../lib/geo";
import { useBa, useBourbon, useVisits } from "../lib/hooks";
import { BOURBON_ORIGIN } from "../lib/site";

const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function Search() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const { snap, mine } = useVisits();
  const { data: ba } = useBa();
  const { data: bourbon } = useBourbon();
  const needle = norm(q.trim());
  const res = useMemo(() => {
    if (needle.length < 2) return null;
    const m = (s: string) => norm(s).includes(needle);
    const visited = mine.filter((v) => m(`${v.name} ${v.city ?? ""} ${v.group ?? ""} ${v.place_name ?? ""}`));
    const hit = new Set(mine.map((v) => v.ref?.id));
    const dir = (ba ?? []).filter((r) => r.listed && !hit.has(r.id) && m(`${r.name} ${r.city ?? ""}`)).slice(0, 100);
    const dist = (bourbon?.distilleries ?? []).filter((d) => !hit.has(d.id) && m(`${d.name} ${d.city ?? ""}`));
    return { visited, dir, dist };
  }, [needle, mine, ba, bourbon]);
  return (
    <div className="page">
      <h1>Search</h1>
      <form className="search big" onSubmit={(e) => { e.preventDefault(); setParams({ q }); }}>
        <Icon name="search" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Brewery, distillery or city" aria-label="Search" />
      </form>
      {!snap ? <Loading /> : !res ? <p className="muted">Type at least two letters.</p> : (
        <>
          <Section title={`Visited (${res.visited.length})`}>
            {res.visited.length ? <ul className="list card">{res.visited.map((v) => <VisitRow key={v.id} v={v} showRegion />)}</ul> : <Empty>No visited places match.</Empty>}
          </Section>
          {res.dist.length > 0 && (
            <Section title={`Bourbon trail, not yet (${res.dist.length})`}>
              <ul className="list card">{res.dist.map((d) => <li key={d.id} className="row"><div className="row-main"><div className="row-title">{d.name}</div><div className="row-sub">{d.city}</div></div><a className="link" href={BOURBON_ORIGIN}>Trail ↗</a></li>)}</ul>
            </Section>
          )}
          <Section title={`In the directory, not yet${ba ? ` (${res.dir.length}${res.dir.length === 100 ? "+" : ""})` : ""}`}>
            {!ba ? <Loading what="Loading directory" /> : res.dir.length ? (
              <ul className="list card">
                {res.dir.map((r) => (
                  <li key={r.id} className="row">
                    <div className="row-main"><div className="row-title">{r.name}</div><div className="row-sub">{r.city}, {r.state}{r.type ? ` · ${r.type}` : ""}</div></div>
                    <a className="icon-btn" href={directionsUrl(r)} target="_blank" rel="noreferrer" aria-label={`Open ${r.name} in Maps`}><Icon name="ext" size={18} /></a>
                  </li>
                ))}
              </ul>
            ) : <Empty>Nothing else matches.</Empty>}
          </Section>
        </>
      )}
    </div>
  );
}
