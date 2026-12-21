import { useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ADMIN_ORIGIN, BOURBON_ORIGIN, isAdminHost, useWho } from "../lib/site";
import { Icon } from "./Icon";
import VisitSheet from "./VisitSheet";

const TABS = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/states", label: "States", icon: "grid" },
  { to: "/map", label: "Map", icon: "map" },
  { to: "/nearby", label: "Nearby", icon: "pin" },
  { to: "/timeline", label: "Timeline", icon: "clock" },
] as const;
const MORE = [
  { to: "/world", label: "Outside the US" },
  { to: "/search", label: "Search" },
];

export function WhoToggle() {
  const { who, setWho } = useWho();
  return (
    <div className="seg" role="radiogroup" aria-label="Whose list">
      {(["clayton", "ashley"] as const).map((w) => (
        <button key={w} role="radio" aria-checked={who === w} className={who === w ? "on" : ""} onClick={() => setWho(w)}>
          {w === "clayton" ? "Clayton" : "Ashley"}
        </button>
      ))}
    </div>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const nav = useNavigate();
  const loc = useLocation();
  const [q, setQ] = useState("");
  const { name } = useWho();
  const adminHref = isAdminHost ? "/admin" : `${ADMIN_ORIGIN}/admin`;
  const full = loc.pathname === "/map";
  return (
    <div className={`app ${full ? "app-full" : ""}`}>
      <header className="top">
        <Link to="/" className="brand" aria-label={`${name}'s Brewery List — home`}>
          <span className="mark" aria-hidden><Icon name="glass" size={18} /></span>
          <span className="brand-text"><span className="brand-who">{name}'s </span>Brewery List</span>
        </Link>
        <nav className="desk-nav">
          {TABS.map((t) => <NavLink key={t.to} to={t.to} end={"end" in t}>{t.label}</NavLink>)}
          {MORE.slice(0, 1).map((t) => <NavLink key={t.to} to={t.to}>{t.label}</NavLink>)}
        </nav>
        <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); }}>
          <Icon name="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search breweries" aria-label="Search" />
        </form>
        <Link to="/search" className="icon-btn search-btn" aria-label="Search"><Icon name="search" /></Link>
        <WhoToggle />
      </header>
      <main className={full ? "main-full" : "main"}>{children}</main>
      <VisitSheet />
      {!full && (
        <footer className="foot">
          <span>Brewery data from the <a href="https://www.brewersassociation.org/directories/breweries/" rel="noreferrer">Brewers Association</a>.</span>
          <span className="foot-links">
            {MORE.map((t) => <Link key={t.to} to={t.to}>{t.label}</Link>)}
            <a href={BOURBON_ORIGIN}>🥃 Bourbon Trail</a>
            <a href={adminHref}>Admin</a>
          </span>
        </footer>
      )}
      <nav className="tabbar" aria-label="Sections">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={"end" in t}>
            <Icon name={t.icon} /><span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
