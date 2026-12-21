import { useState } from "react";
import { api } from "../../lib/api";
import type { AdminVisit, Candidate } from "./types";

const conf = (c?: string) => <span className={`badge conf-${c ?? "low"}`}>{c ?? "?"} confidence</span>;

export function Proposal({ v }: { v: AdminVisit }) {
  const m = v.match;
  const p = m?.proposal;
  if (!m) return null;
  return (
    <div className="proposal">
      {m.state === "failed" && <p className="error small">Agent failed: {m.error ?? "unknown error"}</p>}
      {p?.ref && p.candidate && (
        <div className="cand chosen">
          <div className="cand-name">{p.candidate.name}</div>
          <div className="muted small">{[p.candidate.street ?? p.candidate.address, p.candidate.city, p.candidate.state].filter(Boolean).join(", ")}
            {p.candidate.type ? ` · ${p.candidate.type}` : ""}{p.candidate.listed === false ? " · no longer listed" : ""}</div>
        </div>
      )}
      {!p?.ref && p?.place && (
        <div className="cand chosen">
          <div className="cand-name">📍 {p.place.name || v.name}</div>
          <div className="muted small">{[p.place.address, p.place.city, p.place.region, p.place.country].filter(Boolean).join(", ") || "no address"}
            {p.place.lat != null ? ` · ${p.place.lat.toFixed(4)}, ${p.place.lon?.toFixed(4)}` : " · no coordinates"}</div>
        </div>
      )}
      <p className="reason">{p?.closed && <span className="badge closed">Closed?</span>} {conf(p?.confidence)} {p?.reasoning ?? m.reasoning}</p>
      {!!(p?.sources ?? m.sources)?.length && (
        <div className="sources">{(p?.sources ?? m.sources)!.slice(0, 5).map((s) => <a key={s} href={s} target="_blank" rel="noreferrer">{new URL(s, "https://x").hostname.replace(/^www\./, "")}</a>)}</div>
      )}
    </div>
  );
}

export function ChooseDirectory({ v, onDone }: { v: AdminVisit; onDone: (v: AdminVisit) => void }) {
  const [q, setQ] = useState(v.name);
  const [st, setSt] = useState(v.region ?? "");
  const [rows, setRows] = useState<Candidate[] | null>(v.match?.proposal?.candidates ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const bourbon = v.kind === "bourbon";
  const search = async () => {
    setBusy(true); setErr(null);
    try {
      if (bourbon) {
        const r = await api<{ distilleries: Candidate[] }>("/bourbon");
        const n = q.toLowerCase();
        setRows(r.distilleries.filter((d) => d.name.toLowerCase().includes(n) || !n));
      } else {
        setRows((await api<{ rows: Candidate[] }>(`/directory?state=${encodeURIComponent(st)}&q=${encodeURIComponent(q)}`)).rows);
      }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const choose = async (c: Candidate) => {
    setBusy(true);
    try {
      onDone(await api<AdminVisit>(`/visits/${encodeURIComponent(v.id)}/choose`, { method: "POST",
        body: JSON.stringify({ ref: bourbon ? { type: "bourbon", id: c.id } : { type: "ba", id: c.id, state: c.state ?? st } }) }));
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="tool">
      <div className="inline-form">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name" />
        {!bourbon && <input className="w-st" value={st} onChange={(e) => setSt(e.target.value.toUpperCase().slice(0, 2))} placeholder="ST" />}
        <button className="btn" onClick={search} disabled={busy}>Search</button>
      </div>
      {err && <p className="error small">{err}</p>}
      {rows && <ul className="cands">{rows.map((c) => (
        <li key={c.id}><button className="cand" onClick={() => choose(c)} disabled={busy}>
          <span className="cand-name">{c.name}</span>
          <span className="muted small">{[c.street ?? c.address, c.city].filter(Boolean).join(", ")}{c.type ? ` · ${c.type}` : ""}{c.tour ? ` · ${c.tour === "craft_tour" ? "Craft Tour" : "Bourbon Trail"}` : ""}{c.listed === false ? " · delisted" : ""}{c.score != null ? ` · ${Math.round(c.score * 100)}%` : ""}</span>
        </button></li>))}
        {!rows.length && <li className="muted small">No matches.</li>}
      </ul>}
    </div>
  );
}

export function SetPlace({ v, onDone }: { v: AdminVisit; onDone: (v: AdminVisit) => void }) {
  const p = v.match?.proposal?.place ?? v.place ?? {};
  const [f, setF] = useState({ name: p.name ?? v.name, address: p.address ?? "", city: p.city ?? "", region: p.region ?? v.region ?? "",
    country: p.country ?? (v.tab === "intl" ? "" : "US"), lat: p.lat != null ? String(p.lat) : "", lon: p.lon != null ? String(p.lon) : "" });
  const [closed, setClosed] = useState(!!(v.closed || v.match?.proposal?.closed));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const place = { ...f, lat: f.lat ? +f.lat : null, lon: f.lon ? +f.lon : null };
      onDone(await api<AdminVisit>(`/visits/${encodeURIComponent(v.id)}/place`, { method: "POST", body: JSON.stringify({ place, closed }) }));
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const field = (k: keyof typeof f, label: string, cls = "") => (
    <label className={cls}>{label}<input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  );
  return (
    <div className="tool grid-form">
      {field("name", "Name")}{field("address", "Street address")}{field("city", "City")}{field("region", "State / region")}
      {field("country", "Country (ISO)")}{field("lat", "Latitude (optional)")}{field("lon", "Longitude (optional)")}
      <label className="check-label"><input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} /> Closed</label>
      <div className="actions"><button className="btn primary" onClick={save} disabled={busy}>Save location</button>
        <span className="muted small">Leave coordinates empty to look the address up.</span></div>
      {err && <p className="error small">{err}</p>}
    </div>
  );
}
