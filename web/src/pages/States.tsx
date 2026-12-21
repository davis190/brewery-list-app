import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, Chips, ErrorBox, Loading } from "../components/bits";
import { pct } from "../lib/format";
import { useVisits } from "../lib/hooks";
import { GOAL_STATES } from "../lib/tiles";

type Sort = "visited" | "name" | "progress" | "todo";
export default function States() {
  const { snap, error, stats, sum } = useVisits();
  const [sort, setSort] = useState<Sort>("visited");
  const rows = useMemo(() => {
    const r = stats.filter((s) => GOAL_STATES.includes(s.code) || s.visited);
    const key: Record<Sort, (a: typeof r[0], b: typeof r[0]) => number> = {
      visited: (a, b) => b.visited - a.visited || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
      progress: (a, b) => b.matched / (b.total || 1) - a.matched / (a.total || 1),
      todo: (a, b) => (a.visited ? 1 : 0) - (b.visited ? 1 : 0) || a.name.localeCompare(b.name),
    };
    return (sort === "todo" ? r.filter((s) => !s.visited) : r).sort(key[sort]);
  }, [stats, sort]);
  if (error) return <ErrorBox error={error} />;
  if (!snap || !sum) return <Loading />;
  return (
    <div className="page">
      <h1>States <span className="muted">{sum.states}/50</span></h1>
      <Chips value={sort} onChange={setSort} options={[["visited", "Most visited"], ["progress", "Progress"], ["name", "A–Z"], ["todo", `Not yet (${50 - sum.states})`]]} />
      <ul className="list card">
        {rows.map((s) => (
          <li key={s.code} className={`row ${s.visited ? "" : "dim"}`}>
            <Link to={`/states/${s.code}`} className="row-main">
              <div className="row-title">{s.name}<span className="row-count">{s.visited || "—"}</span></div>
              <Bar value={s.matched} total={s.total} />
              <div className="row-sub">{s.visited ? `${pct(s.matched, s.total)}% · ` : ""}{s.total.toLocaleString()} breweries listed</div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
