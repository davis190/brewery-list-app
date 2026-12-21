import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Chips, ErrorBox, Loading } from "../../components/bits";
import { Icon } from "../../components/Icon";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { ChooseDirectory, Proposal, SetPlace } from "./MatchTools";
import type { AdminVisit } from "./types";

type F = "all" | "nodate" | "review" | "unmatched" | "archived";
const STATE_LABEL: Record<string, string> = { matched: "Matched", located: "Located", needs_review: "Review", pending: "Pending",
  unmatched: "Unmatched", failed: "Failed" };

export default function Visits() {
  const { id } = useParams();
  const nav = useNavigate();
  const [rows, setRows] = useState<AdminVisit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [f, setF] = useState<F>("all");
  useEffect(() => { api<{ visits: AdminVisit[] }>("/visits").then((r) => setRows(r.visits)).catch((e) => setErr(e.message)); }, []);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (rows ?? []).filter((v) => {
      if (f === "archived" ? !v.archived : v.archived) return false;
      if (f === "nodate" && v.first_visit?.date) return false;
      if (f === "review" && !["needs_review", "failed"].includes(v.match?.state ?? "")) return false;
      if (f === "unmatched" && !["unmatched", "pending", "failed"].includes(v.match?.state ?? "pending")) return false;
      return !n || `${v.name} ${v.region ?? ""} ${v.group ?? ""} ${v.place?.city ?? ""}`.toLowerCase().includes(n);
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, q, f]);
  if (err) return <ErrorBox error={err} />;
  if (!rows) return <Loading />;
  const sel = id ? rows.find((v) => v.id === id) : null;
  const update = (v: AdminVisit) => setRows((r) => r!.map((x) => (x.id === v.id ? v : x)));
  if (sel) return <Editor v={sel} onSaved={update} onBack={() => nav("/admin/visits")} />;
  return (
    <div>
      <div className="toolbar">
        <input className="filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${rows.length} visits`} />
        <Chips value={f} onChange={setF} options={[["all", "All"], ["nodate", "No date"], ["review", "Review"], ["unmatched", "Unmatched"], ["archived", "Archived"]]} />
      </div>
      <ul className="list card">
        {shown.map((v) => (
          <li key={v.id} className="row">
            <Link to={`/admin/visits/${encodeURIComponent(v.id)}`} className="row-main">
              <div className="row-title">{v.name}<span className={`badge st-${v.match?.state ?? "pending"}`}>{STATE_LABEL[v.match?.state ?? "pending"]}</span>{v.closed && <span className="badge closed">Closed</span>}</div>
              <div className="row-sub">{v.tab === "us" ? v.region : v.tab === "bourbon" ? "Bourbon" : v.group}{v.place?.city ? ` · ${v.place.city}` : ""} · {v.first_visit?.date ? fmtDate(v.first_visit.date) : <span className="warn">no date</span>}</div>
            </Link>
          </li>
        ))}
        {!shown.length && <li className="row muted">Nothing matches.</li>}
      </ul>
    </div>
  );
}

function Editor({ v, onSaved, onBack }: { v: AdminVisit; onSaved: (v: AdminVisit) => void; onBack: () => void }) {
  const [date, setDate] = useState(v.first_visit?.date ?? "");
  const [notes, setNotes] = useState(v.notes ?? "");
  const [rating, setRating] = useState<number | null>(v.rating ?? null);
  const [ashley, setAshley] = useState<"sheet" | "yes" | "no">(v.ashley_override == null ? "sheet" : v.ashley_override ? "yes" : "no");
  const [closed, setClosed] = useState(!!v.closed);
  const [mode, setMode] = useState<"" | "choose" | "place">("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const body = { first_visit: date ? { date, source: date === v.first_visit?.date ? v.first_visit?.source : "manual", evidence: date === v.first_visit?.date ? v.first_visit?.evidence : null } : null,
        notes, rating, closed, ashley_override: ashley === "sheet" ? null : ashley === "yes" };
      onSaved(await api<AdminVisit>(`/visits/${encodeURIComponent(v.id)}`, { method: "PATCH", body: JSON.stringify(body) }));
      setMsg("Saved");
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const rematch = async () => {
    setBusy(true);
    try { onSaved(await api<AdminVisit>(`/visits/${encodeURIComponent(v.id)}/rematch`, { method: "POST" })); setMsg("Queued for the agent"); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const m = v.match;
  return (
    <div className="editor">
      <button className="back" onClick={onBack}><Icon name="back" size={16} /> All visits</button>
      <h2>{v.name}</h2>
      <p className="muted small">{v.tab === "us" ? `US · ${v.region}` : v.tab === "bourbon" ? `Bourbon trail · ${v.years?.join(", ")}` : `Outside US · ${v.group}`}
        {" · "}in the sheet since {v.seen_first ? fmtDate(v.seen_first) : "before 2026"}{v.archived ? ` · archived ${fmtDate(v.archived_at?.slice(0, 10))}` : ""}
        {v.renamed_from ? ` · renamed from ${v.renamed_from}` : ""}</p>
      <div className="card pad grid-form">
        <label>First visit
          <input value={date} onChange={(e) => setDate(e.target.value)} placeholder="YYYY-MM-DD (or YYYY-MM, YYYY)" inputMode="numeric" />
          <span className="muted small">{v.first_visit ? `${v.first_visit.source}${v.first_visit.evidence ? ` — ${v.first_visit.evidence}` : ""}` : "not set"}</span>
        </label>
        <label>Pick a date<input type="date" value={/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ""} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="span2">Notes<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Public — shows on the site" /></label>
        <div><span className="lbl">Rating</span>
          <div className="stars">{[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className={rating && n <= rating ? "on" : ""} onClick={() => setRating(rating === n ? null : n)} aria-label={`${n} stars`}><Icon name="star" /></button>))}</div>
        </div>
        <div><span className="lbl">Ashley has been</span>
          <Chips value={ashley} onChange={setAshley} options={[["sheet", `Sheet (${v.ashley_sheet ? "yes" : "no"})`], ["yes", "Yes"], ["no", "No"]]} /></div>
        <label className="check-label"><input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} /> Closed</label>
        <div className="actions span2"><button className="btn primary" disabled={busy} onClick={save}>Save</button>{msg && <span className="muted">{msg}</span>}</div>
      </div>
      <h3>Match</h3>
      <div className="card pad">
        <p><span className={`badge st-${m?.state ?? "pending"}`}>{STATE_LABEL[m?.state ?? "pending"]}</span>
          {m?.method && <span className="muted small"> via {m.method}{m.model ? ` (${m.model.replace(/^us\.anthropic\./, "")})` : ""}</span>}</p>
        {v.place && <p>{v.place.name} — {[v.place.address, v.place.city, v.place.region, v.place.country].filter(Boolean).join(", ")}
          {v.place.lat != null && <span className="muted small"> ({v.place.lat.toFixed(4)}, {v.place.lon?.toFixed(4)})</span>}</p>}
        {m?.reasoning && m.state !== "needs_review" && <p className="reason">{m.reasoning}</p>}
        {m?.state === "needs_review" || m?.state === "failed" ? <Proposal v={v} /> : null}
        <div className="actions wrap">
          <button className="btn" onClick={() => setMode(mode === "choose" ? "" : "choose")}>Choose directory entry</button>
          <button className="btn" onClick={() => setMode(mode === "place" ? "" : "place")}>Set location</button>
          <button className="btn" disabled={busy} onClick={rematch}>Ask agent again</button>
        </div>
        {mode === "choose" && <ChooseDirectory v={v} onDone={(x) => { onSaved(x); setMode(""); }} />}
        {mode === "place" && <SetPlace v={v} onDone={(x) => { onSaved(x); setMode(""); }} />}
      </div>
    </div>
  );
}
