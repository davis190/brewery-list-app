import { useNavigate } from "react-router-dom";
import type { StateStat } from "../lib/stats";
import { TILES } from "../lib/tiles";

export default function StateTiles({ stats }: { stats: StateStat[] }) {
  const nav = useNavigate();
  const max = Math.max(1, ...stats.map((s) => s.visited));
  return (
    <div className="tiles" role="list" aria-label="States">
      {stats.filter((s) => TILES[s.code]).map((s) => {
        const [c, r] = TILES[s.code];
        const heat = s.visited ? 0.25 + 0.75 * Math.sqrt(s.visited / max) : 0;
        return (
          <button key={s.code} role="listitem" className={`tile ${s.visited ? "hit" : ""} ${heat >= 0.5 ? "hot" : ""}`}
            style={{ gridColumn: c + 1, gridRow: r + 1, ["--heat" as string]: heat }}
            onClick={() => nav(`/states/${s.code}`)} title={`${s.name}: ${s.visited} visited`}>
            <span className="tile-code">{s.code}</span>
            {s.visited > 0 && <span className="tile-n">{s.visited}</span>}
          </button>
        );
      })}
    </div>
  );
}
