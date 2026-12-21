import { useEffect, useState } from "react";
import { ErrorBox, Loading } from "../../components/bits";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { extractStays, propose, type Proposal } from "../../lib/timeline";
import type { AdminVisit } from "./types";

export default function TimelineImport() {
  const [visits, setVisits] = useState<AdminVisit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [props, setProps] = useState<Proposal[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [radius, setRadius] = useState(120);
  const [stays, setStays] = useState<ReturnType<typeof extractStays>>([]);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => { api<{ visits: AdminVisit[] }>("/visits").then((r) => setVisits(r.visits)).catch((e) => setErr(e.message)); }, []);

  // current address + any researched former taproom addresses (moved / original / closed second taproom)
  const places = () => (visits ?? []).filter((v) => !v.archived && (v.place?.lat != null || v.alt_locations?.length)).flatMap((v) => [
    ...(v.place?.lat != null ? [{ id: v.id, name: v.name, lat: v.place.lat, lon: v.place.lon!, current: v.first_visit?.date ?? null }] : []),
    ...(v.alt_locations ?? []).map((a) => ({ id: v.id, name: v.name, lat: a.lat, lon: a.lon, current: v.first_visit?.date ?? null,
      label: `former location ${a.address}${a.years ? ` (${a.years})` : ""}` })),
  ]);

  const rerun = (s = stays, r = radius) => {
    const p = propose(s, places(), r);
    setProps(p);
    // preselect: no date yet, or the timeline date is more precise/earlier than a year-only / auto date
    setPick(new Set(p.filter((x) => !x.current || (x.current.length < 10 && x.date.startsWith(x.current.slice(0, 4))) || x.date < x.current).map((x) => x.id)));
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setStatus("Reading…"); setResult(null);
    try {
      const all = [];
      for (const f of Array.from(files)) {
        setStatus(`Reading ${f.name} (${(f.size / 1e6).toFixed(1)} MB)…`);
        all.push(...extractStays(JSON.parse(await f.text())));
      }
      setStays(all);
      setStatus(`${all.length.toLocaleString()} place visits found in ${files.length} file${files.length > 1 ? "s" : ""}.`);
      rerun(all);
    } catch (e) { setStatus(null); setErr(`Couldn't read that file: ${(e as Error).message}`); }
  };

  const apply = async () => {
    const items = (props ?? []).filter((p) => pick.has(p.id)).map((p) => ({ id: p.id, date: p.date, source: "timeline", evidence: p.evidence }));
    if (!items.length) return;
    setStatus("Saving…");
    try {
      const r = await api<{ updated: string[]; skipped: { id: string; why: string }[] }>("/first-visits", { method: "POST", body: JSON.stringify({ items, overwrite: true }) });
      setResult(`Updated ${r.updated.length}. ${r.skipped.length ? `Skipped ${r.skipped.length}.` : ""}`);
      setStatus(null);
      const fresh = await api<{ visits: AdminVisit[] }>("/visits");
      setVisits(fresh.visits);
    } catch (e) { setErr((e as Error).message); setStatus(null); }
  };

  if (err) return <ErrorBox error={err} />;
  if (!visits) return <Loading />;
  const located = new Set(places().map((p) => p.id)).size;
  const formers = (visits ?? []).reduce((n, v) => n + (v.alt_locations?.length ?? 0), 0);
  return (
    <div className="timeline-import">
      <div className="card pad">
        <h3>Fill first-visit dates from Google Timeline</h3>
        <ol className="steps">
          <li>On your phone: Google Maps → your profile → <b>Your Timeline</b> → ⋮ → <b>Export Timeline data</b> (saves <code>Timeline.json</code>).
            Older Takeout exports (<i>Semantic Location History</i> month files) work too — pick several at once.</li>
          <li>Choose the file(s) below. They're read <b>in this browser only</b> — your location history isn't uploaded.
            Only the dates you approve are saved.</li>
        </ol>
        <p className="muted small">{located} of {visits.filter((v) => !v.archived).length} visits have a map location to compare against, plus {formers} researched former addresses (breweries that moved or closed a taproom).</p>
        <input type="file" accept=".json,application/json" multiple onChange={(e) => onFiles(e.target.files)} />
        {status && <p className="muted">{status}</p>}
        {result && <p className="ok">{result}</p>}
      </div>
      {props && (
        <div className="card pad">
          <div className="toolbar">
            <label className="small">Match within <select value={radius} onChange={(e) => { setRadius(+e.target.value); rerun(stays, +e.target.value); }}>
              {[60, 120, 200, 350].map((r) => <option key={r} value={r}>{r} m</option>)}</select></label>
            <span className="muted small">{props.length} matched · {pick.size} selected</span>
            <button className="btn primary" disabled={!pick.size} onClick={apply}>Save {pick.size} date{pick.size === 1 ? "" : "s"}</button>
          </div>
          <table className="tbl">
            <thead><tr><th /><th>Place</th><th>Current</th><th>Timeline</th><th>Evidence</th></tr></thead>
            <tbody>
              {props.map((p) => (
                <tr key={p.id} className={pick.has(p.id) ? "sel" : ""}>
                  <td><input type="checkbox" checked={pick.has(p.id)} onChange={(e) => { const s = new Set(pick); if (e.target.checked) s.add(p.id); else s.delete(p.id); setPick(s); }} /></td>
                  <td>{p.name}</td>
                  <td className="muted">{p.current ? fmtDate(p.current) : "—"}</td>
                  <td><b>{fmtDate(p.date)}</b></td>
                  <td className="muted small">{p.evidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
