import { useEffect, useMemo, useState } from "react";
import { ErrorBox, Loading } from "../../components/bits";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { suggestTrips, tripDate, type Suggestion, type Trip } from "../../lib/trips";
import type { AdminVisit } from "./types";

const span = (t: Trip) => (t.start === t.end ? fmtDate(t.start) : `${fmtDate(t.start)} – ${fmtDate(t.end).replace(/, \d{4}$/, "")}`);
const evidence = (t: Trip) => `Same trip as ${t.near.slice(0, 3).map((n) => `${n.name} (${fmtDate(n.date)}, ${n.mi.toFixed(0)} mi)`).join("; ")}${t.near.length > 3 ? ` +${t.near.length - 3} more` : ""}`;

export default function DateSuggestions() {
  const [visits, setVisits] = useState<AdminVisit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [choice, setChoice] = useState<Map<string, number | null>>(new Map());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const load = () => api<{ visits: AdminVisit[] }>("/visits").then((r) => setVisits(r.visits)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const { suggestions, skipped } = useMemo(() => suggestTrips(visits ?? []), [visits]);
  useEffect(() => {   // preselect confident single-trip suggestions
    setChoice(new Map(suggestions.map((s) => [s.id, s.kind === "one" && s.confidence !== "low" ? 0 : null])));
  }, [suggestions]);
  const chosen = suggestions.filter((s) => choice.get(s.id) != null);
  const set = (id: string, i: number | null) => setChoice((m) => new Map(m).set(id, i));

  const save = async () => {
    setBusy(true); setResult(null);
    try {
      const items = chosen.map((s) => { const t = s.trips[choice.get(s.id)!]; return { id: s.id, date: tripDate(t), source: "nearby_trip", evidence: evidence(t) }; });
      const r = await api<{ updated: string[]; skipped: { id: string; why: string }[] }>("/first-visits", { method: "POST", body: JSON.stringify({ items }) });
      setResult(`Saved ${r.updated.length} date${r.updated.length === 1 ? "" : "s"}.${r.skipped.length ? ` Skipped ${r.skipped.length} (already dated).` : ""}`);
      await load();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  if (err) return <ErrorBox error={err} />;
  if (!visits) return <Loading />;
  const one = suggestions.filter((s) => s.kind === "one"), pick = suggestions.filter((s) => s.kind === "pick");
  return (
    <div className="suggest">
      <div className="card pad">
        <h3>Dates from nearby trips</h3>
        <p className="muted small">Breweries without a date that sit near breweries you visited within a few days of each other — probably
          the same trip. Saved as the month (shown as ≈ on the site). A Google Timeline match or a date you type later replaces it.
          Skipped: {skipped.home} around Milwaukee/Chicago, {skipped.many} near too many trips to guess, {skipped.none} with no dated brewery within 50 mi.</p>
        <div className="toolbar">
          <span className="muted small">{chosen.length} selected</span>
          <button className="btn primary" disabled={!chosen.length || busy} onClick={save}>{busy ? "Saving…" : `Save ${chosen.length} date${chosen.length === 1 ? "" : "s"}`}</button>
        </div>
        {result && <p className="ok">{result}</p>}
      </div>

      {one.length > 0 && <h3 className="suggest-h">One trip nearby · {one.length}</h3>}
      <ul className="list card">
        {one.map((s) => <OneRow key={s.id} s={s} on={choice.get(s.id) === 0} toggle={(on) => set(s.id, on ? 0 : null)} />)}
      </ul>

      {pick.length > 0 && <h3 className="suggest-h">Which trip? · {pick.length}</h3>}
      {pick.length > 0 && <p className="muted small">A couple of trips went near these — pick the one, or leave “Not sure”.</p>}
      <ul className="list card">
        {pick.map((s) => (
          <li key={s.id} className="row col">
            <div><b>{s.name}</b> <span className="muted small">{s.where}</span></div>
            <div className="chips trip-chips">
              {s.trips.map((t, i) => (
                <button key={t.start} className={`chip ${choice.get(s.id) === i ? "on" : ""}`} onClick={() => set(s.id, i)}
                  title={evidence(t)}>{span(t)} · {t.near.length} nearby · {t.closest.toFixed(0)} mi</button>
              ))}
              <button className={`chip ${choice.get(s.id) == null ? "on" : ""}`} onClick={() => set(s.id, null)}>Not sure</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OneRow({ s, on, toggle }: { s: Suggestion; on: boolean; toggle: (on: boolean) => void }) {
  const t = s.trips[0];
  return (
    <li className={`row ${on ? "" : "dim"}`}>
      <input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} aria-label={`Use ${span(t)} for ${s.name}`} />
      <div className="row-main">
        <div className="row-title">{s.name} <span className="muted small">{s.where}</span>
          <span className={`badge conf-${s.confidence}`}>{s.confidence}</span></div>
        <div className="row-sub"><b>≈ {fmtDate(tripDate(t))}</b> · {evidence(t)}</div>
      </div>
    </li>
  );
}
