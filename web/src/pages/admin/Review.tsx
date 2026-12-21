import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Empty, ErrorBox, Loading } from "../../components/bits";
import { api } from "../../lib/api";
import { ChooseDirectory, Proposal, SetPlace } from "./MatchTools";
import type { AdminVisit } from "./types";

export default function Review({ onCount }: { onCount: (n: number) => void }) {
  const [rows, setRows] = useState<AdminVisit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ visits: AdminVisit[] }>("/visits").then((r) => setRows(r.visits.filter((v) => !v.archived && ["needs_review", "failed"].includes(v.match?.state ?? ""))))
      .catch((e) => setErr(e.message));
  }, []);
  useEffect(() => { if (rows) onCount(rows.length); }, [rows, onCount]);
  if (err) return <ErrorBox error={err} />;
  if (!rows) return <Loading />;
  if (!rows.length) return <Empty>All caught up — nothing needs review. 🎉</Empty>;
  const done = (id: string) => setRows((r) => r!.filter((x) => x.id !== id));
  return <div className="review">{rows.map((v) => <ReviewCard key={v.id} v={v} onDone={() => done(v.id)} />)}</div>;
}

function ReviewCard({ v, onDone }: { v: AdminVisit; onDone: () => void }) {
  const [mode, setMode] = useState<"" | "choose" | "place">("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const act = async (path: string) => {
    setBusy(true); setErr(null);
    try { await api(`/visits/${encodeURIComponent(v.id)}/${path}`, { method: "POST" }); onDone(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const p = v.match?.proposal;
  const canApprove = !!(p?.ref || p?.place?.lat != null);
  return (
    <article className="card pad review-card">
      <header>
        <div><h3>{v.name}</h3><span className="muted small">{v.tab === "us" ? v.region : v.tab === "bourbon" ? "Bourbon trail" : v.group} · <Link to={`/admin/visits/${encodeURIComponent(v.id)}`}>edit</Link></span></div>
      </header>
      <Proposal v={v} />
      <div className="actions wrap">
        {canApprove && <button className="btn primary" disabled={busy} onClick={() => act("approve")}>Approve</button>}
        <button className="btn" disabled={busy} onClick={() => setMode(mode === "choose" ? "" : "choose")}>Pick another</button>
        <button className="btn" disabled={busy} onClick={() => setMode(mode === "place" ? "" : "place")}>Set location</button>
        <button className="btn" disabled={busy} onClick={() => act("rematch")}>Ask agent again</button>
        <button className="btn ghost" disabled={busy} onClick={() => act("reject")}>Not a match</button>
      </div>
      {err && <p className="error small">{err}</p>}
      {mode === "choose" && <ChooseDirectory v={v} onDone={onDone} />}
      {mode === "place" && <SetPlace v={v} onDone={onDone} />}
    </article>
  );
}
