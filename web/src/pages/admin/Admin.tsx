import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { ErrorBox, Loading } from "../../components/bits";
import { FeedbackLink } from "../../components/FeedbackLink";
import { api } from "../../lib/api";
import { isLoggedIn, loadConfig, login, logout } from "../../lib/auth";
import { ADMIN_ORIGIN, isAdminHost } from "../../lib/site";
import Review from "./Review";
import Sync from "./Sync";
import DateSuggestions from "./DateSuggestions";
import TimelineImport from "./TimelineImport";
import Trips from "./Trips";
import Visits from "./Visits";

export default function Admin() {
  const [me, setMe] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reviewN, setReviewN] = useState<number | null>(null);
  const [googleOn, setGoogleOn] = useState<boolean | null>(null);
  useEffect(() => { loadConfig().then((c) => setGoogleOn(c?.google === "yes")); }, []);
  useEffect(() => {
    if (!isLoggedIn()) return;
    api<{ email: string }>("/me").then((r) => setMe(r.email)).catch((e) => setErr(e.message));
    api<{ match_states: Record<string, number> }>("/overview").then((o) => setReviewN((o.match_states.needs_review ?? 0) + (o.match_states.failed ?? 0))).catch(() => {});
  }, []);
  if (!isAdminHost) { location.replace(`${ADMIN_ORIGIN}/admin`); return <Loading what="Redirecting" />; }
  if (!isLoggedIn()) return (
    <div className="page"><div className="card pad center signin">
      <h1>Admin</h1>
      <p className="muted">Review matches, add first-visit dates and run syncs.</p>
      {googleOn === false ? <p className="error">Google sign-in isn't switched on yet.</p>
        : <button className="btn primary" onClick={() => login("/admin").catch((e) => setErr(e.message))}>Sign in with Google</button>}
      {err && <p className="error">{err}</p>}
    </div></div>
  );
  if (err) return <div className="page"><ErrorBox error={err} /><button className="btn" onClick={logout}>Sign out</button></div>;
  if (!me) return <Loading what="Signing in" />;
  return (
    <div className="page admin">
      <div className="admin-head">
        <h1>Admin</h1>
        <span className="muted small">{me} · <button className="link" onClick={logout}>Sign out</button></span>
      </div>
      <nav className="subnav">
        <NavLink to="/admin/review">Review{reviewN ? <span className="pill">{reviewN}</span> : null}</NavLink>
        <NavLink to="/admin/visits">Visits</NavLink>
        <NavLink to="/admin/sync">Sync</NavLink>
        <NavLink to="/admin/timeline">Timeline import</NavLink>
        <NavLink to="/admin/dates">Date suggestions</NavLink>
        <NavLink to="/admin/trips">Trips</NavLink>
      </nav>
      <Routes>
        <Route index element={<Navigate to={reviewN ? "review" : "visits"} replace />} />
        <Route path="review" element={<Review onCount={setReviewN} />} />
        <Route path="visits" element={<Visits />} />
        <Route path="visits/:id" element={<Visits />} />
        <Route path="sync" element={<Sync />} />
        <Route path="timeline" element={<TimelineImport />} />
        <Route path="dates" element={<DateSuggestions />} />
        <Route path="trips" element={<Trips />} />
      </Routes>
      <footer className="muted small center" style={{ padding: "32px 0 16px" }}>
        <FeedbackLink send={(b) => api<{ id: string }>("/feedback", { method: "POST", body: JSON.stringify(b) })} />
      </footer>
    </div>
  );
}
