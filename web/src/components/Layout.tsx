import { useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ADMIN_ORIGIN, isAdminHost, isBourbonHost, useWho } from "../lib/site";
import { Icon } from "./Icon";

const TABS = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/states", label: "States", icon: "grid" },
  { to: "/map", label: "Map", icon: "map" },
  { to: "/nearby", label: "Nearby", icon: "pin" },
  { to: "/bourbon", label: "Bourbon", icon: "barrel" },
] as const;
const MORE = [
  { to: "/timeline", label: "Timeline" },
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
        <Link to={isBourbonHost ? "/bourbon" : "/"} className="brand">
          <span className="logo" aria-hidden>{isBourbonHost ? "🥃" : "🍺"}</span>
          <span className="brand-text">{name}'s {isBourbonHost ? "Bourbon Trail" : "Brewery List"}</span>
        </Link>
        <nav className="desk-nav">
          {TABS.map((t) => <NavLink key={t.to} to={t.to} end={"end" in t}>{t.label}</NavLink>)}
          {MORE.slice(0, 2).map((t) => <NavLink key={t.to} to={t.to}>{t.label}</NavLink>)}
        </nav>
        <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); }}>
          <Icon name="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search breweries" aria-label="Search" />
        </form>
        <WhoToggle />
      </header>
      <main className={full ? "main-full" : "main"}>{children}</main>
      {!full && (
        <footer className="foot">
          <span>Brewery data from the <a href="https://www.brewersassociation.org/directories/breweries/" rel="noreferrer">Brewers Association</a>.
            Bourbon trail from the <a href="https://kybourbontrail.com" rel="noreferrer">Kentucky Distillers' Association</a>.</span>
          <span className="foot-links">
            {MORE.map((t) => <Link key={t.to} to={t.to}>{t.label}</Link>)}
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
