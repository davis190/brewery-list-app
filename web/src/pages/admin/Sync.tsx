import { useCallback, useEffect, useState } from "react";
import { ErrorBox, Loading } from "../../components/bits";
import { api } from "../../lib/api";
import { ago } from "../../lib/format";
import type { Run } from "./types";

const KIND = { sheet: "Google Sheet sync", ba: "Brewers Association directory", bourbon: "Bourbon trail list" } as const;
const JOB = { sheet: "sync", ba: "ba_import", bourbon: "bourbon_rebuild" } as const;
const SCHEDULE = { sheet: "Monthly (1st, 07:00 UTC)", ba: "Monthly (1st, 06:00 UTC)", bourbon: "Quarterly (Jan/Apr/Jul/Oct)" } as const;

export default function Sync() {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const load = useCallback(() => api<{ runs: Run[] }>("/runs?limit=40").then((r) => setRuns(r.runs)).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const running = runs?.some((r) => r.status === "running" || r.status === "matching");
  useEffect(() => { if (!running && !starting) return; const t = setInterval(load, 5000); return () => clearInterval(t); }, [running, starting, load]);
  const start = async (k: keyof typeof JOB) => {
    setStarting(k);
    try { await api("/jobs", { method: "POST", body: JSON.stringify({ job: JOB[k] }) }); setTimeout(load, 2500); }
    catch (e) { setErr((e as Error).message); } finally { setTimeout(() => setStarting(null), 6000); }
  };
  if (err) return <ErrorBox error={err} />;
  if (!runs) return <Loading />;
  return (
    <div>
      <div className="sync-cards">
        {(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => {
          const last = runs.find((r) => r.kind === k);
          const busy = last && (last.status === "running" || last.status === "matching");
          return (
            <div key={k} className="card pad sync-card">
              <h3>{KIND[k]}</h3>
              <p className="muted small">{SCHEDULE[k]}</p>
              {last ? <p><span className={`badge run-${last.status}`}>{last.status}{last.status === "matching" && last.pending != null ? ` · ${last.pending} left` : ""}</span> {ago(last.finished_at || last.started_at)} · {last.trigger}</p> : <p className="muted">Never run</p>}
              <button className="btn primary" disabled={!!busy || starting === k} onClick={() => start(k)}>
                {busy ? "Running…" : starting === k ? "Starting…" : k === "sheet" ? "Sync now" : k === "ba" ? "Refresh directory" : "Rebuild list"}</button>
            </div>
          );
        })}
      </div>
      <h3>History</h3>
      <ul className="list card">
        {runs.map((r) => (
          <li key={r.id} className="row col">
            <button className="row-main as-btn" onClick={() => setOpen(open === r.id ? null : r.id)}>
              <div className="row-title">{KIND[r.kind]}<span className={`badge run-${r.status}`}>{r.status}</span></div>
              <div className="row-sub">{new Date(r.started_at).toLocaleString()} · {r.trigger} · {Object.entries(r.counts || {}).filter(([, n]) => n).map(([k, n]) => `${k.replace(/_/g, " ")} ${n}`).join(" · ")}</div>
            </button>
            {open === r.id && (r.notes?.length ? <ul className="notes">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : <p className="muted small">No notes.</p>)}
          </li>
        ))}
      </ul>
    </div>
  );
}
