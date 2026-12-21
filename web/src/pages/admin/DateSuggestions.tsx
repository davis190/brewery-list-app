import { useEffect, useMemo, useState } from "react";
import { ErrorBox, Loading } from "../../components/bits";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { suggestTrips, tripDate, type Suggestion, type Trip } from "../../lib/trips";
import type { AdminVisit } from "./types";

const span = (t: Trip) => (t.start === t.end ? fmtDate(t.start) : `${fmtDate(t.start)} – ${fmtDate(t.end).replace(/, \d{4}$/, "")}`);
const evidence = (t: Trip) => `Same trip as ${t.near.slice(0, 3).map((n) => `${n.name} (${fmtDate(n.date)}, ${n.mi.toFixed(0)} mi)`).join("; ")}${t.near.length > 3 ? ` +${t.near.length - 3} more` : ""}`;

type Saved = Record<string, "saving" | string>;   // id → "saving" | saved month | "error: …"

export default function DateSuggestions() {
  const [visits, setVisits] = useState<AdminVisit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved>({});
  useEffect(() => { api<{ visits: AdminVisit[] }>("/visits").then((r) => setVisits(r.visits)).catch((e) => setErr(e.message)); }, []);
  // computed once from the loaded list; confirmed rows stay in place (marked saved) instead of jumping away
  const { suggestions, skipped } = useMemo(() => suggestTrips(visits ?? []), [visits]);

  const confirm = async (s: Suggestion, t: Trip) => {
    setSaved((m) => ({ ...m, [s.id]: "saving" }));
    try {
      const r = await api<{ updated: string[]; skipped: { id: string; why: string }[] }>("/first-visits",
        { method: "POST", body: JSON.stringify({ items: [{ id: s.id, date: tripDate(t), source: "nearby_trip", evidence: evidence(t) }] }) });
      setSaved((m) => ({ ...m, [s.id]: r.updated.length ? tripDate(t) : `error: ${r.skipped[0]?.why ?? "not saved"}` }));
    } catch (e) { setSaved((m) => ({ ...m, [s.id]: `error: ${(e as Error).message}` })); }
  };

  if (err) return <ErrorBox error={err} />;
  if (!visits) return <Loading />;
  const one = suggestions.filter((s) => s.kind === "one"), pick = suggestions.filter((s) => s.kind === "pick");
  const done = Object.values(saved).filter((v) => v !== "saving" && !v.startsWith("error")).length;
  return (
    <div className="suggest">
      <div className="card pad">
        <h3>Dates from nearby trips</h3>
        <p className="muted small">Breweries without a date that sit near breweries you visited within a few days of each other — probably
          the same trip. Confirm the ones that are right; each is saved as the month (shown as ≈ on the site). A Google Timeline match or a
          date you type later replaces it. Skipped: {skipped.home} around Milwaukee/Chicago, {skipped.many} near too many trips to guess,
          {" "}{skipped.none} with no dated brewery within 50 mi.</p>
        {done > 0 && <p className="ok">{done} confirmed this session.</p>}
      </div>

      {one.length > 0 && <h3 className="suggest-h">One trip nearby · {one.length}</h3>}
      <ul className="list card">
        {one.map((s) => (
          <li key={s.id} className="row suggest-row">
            <div className="row-main">
              <div className="row-title">{s.name} <span className="muted small">{s.where}</span>
                <span className={`badge conf-${s.confidence}`}>{s.confidence}</span></div>
              <div className="row-sub"><b>≈ {fmtDate(tripDate(s.trips[0]))}</b> · {evidence(s.trips[0])}</div>
            </div>
            <ConfirmButton state={saved[s.id]} onClick={() => confirm(s, s.trips[0])} />
          </li>
        ))}
      </ul>

      {pick.length > 0 && <h3 className="suggest-h">Which trip? · {pick.length}</h3>}
      {pick.length > 0 && <p className="muted small">A couple of trips went near these — pick one and confirm, or leave it.</p>}
      <ul className="list card">
        {pick.map((s) => <PickRow key={s.id} s={s} state={saved[s.id]} onConfirm={(t) => confirm(s, t)} />)}
      </ul>
    </div>
  );
}

function PickRow({ s, state, onConfirm }: { s: Suggestion; state?: string; onConfirm: (t: Trip) => void }) {
  const [i, setI] = useState<number | null>(null);
  const locked = !!state && !state.startsWith("error");
  return (
    <li className="row suggest-row">
      <div className="row-main">
        <div className="row-title">{s.name} <span className="muted small">{s.where}</span></div>
        <div className="chips trip-chips">
          {s.trips.map((t, k) => (
            <button key={t.start} className={`chip ${i === k ? "on" : ""}`} disabled={locked} onClick={() => setI(i === k ? null : k)}
              title={evidence(t)}>{span(t)} · {t.near.length} nearby · {t.closest.toFixed(0)} mi</button>
          ))}
        </div>
        {i != null && !locked && <div className="row-sub">{evidence(s.trips[i])}</div>}
      </div>
      <ConfirmButton state={state} disabled={i == null} onClick={() => i != null && onConfirm(s.trips[i])} />
    </li>
  );
}

function ConfirmButton({ state, disabled, onClick }: { state?: string; disabled?: boolean; onClick: () => void }) {
  if (state === "saving") return <button className="btn small" disabled>Saving…</button>;
  if (state && !state.startsWith("error")) return <span className="saved-tag">✓ Saved {fmtDate(state)}</span>;
  return (
    <span className="confirm-wrap">
      {state && <span className="error small">{state.slice(7)}</span>}
      <button className="btn primary small" disabled={disabled} onClick={onClick}>Confirm</button>
    </span>
  );
}
