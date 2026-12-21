// bourbon.claytondavis.dev — its own site (own header, tabs and palette), sharing data and components.
import { useEffect, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ADMIN_ORIGIN, BREWERY_ORIGIN } from "../lib/site";
import { Icon } from "./Icon";
import VisitSheet from "./VisitSheet";

const TABS = [
  { to: "/", label: "Trail", icon: "glass", end: true },
  { to: "/map", label: "Map", icon: "map" },
  { to: "/nearby", label: "Nearby", icon: "pin" },
  { to: "/years", label: "Trips", icon: "clock" },
] as const;

export default function BourbonLayout({ children }: { children: ReactNode }) {
  const full = useLocation().pathname === "/map";
  useEffect(() => {
    document.documentElement.dataset.site = "bourbon";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#2a1610");
  }, []);
  return (
    <div className={`app app-bourbon ${full ? "app-full" : ""}`}>
      <header className="top">
        <Link to="/" className="brand">
          <span className="logo" aria-hidden>🥃</span>
          <span className="brand-text">Clayton's Bourbon Trail</span>
        </Link>
        <nav className="desk-nav">
          {TABS.map((t) => <NavLink key={t.to} to={t.to} end={"end" in t}>{t.label}</NavLink>)}
        </nav>
        <a className="sister" href={BREWERY_ORIGIN}>🍺 <span>Breweries</span></a>
      </header>
      <main className={full ? "main-full" : "main"}>{children}</main>
      <VisitSheet />
      {!full && (
        <footer className="foot">
          <span>Distillery list from the <a href="https://kybourbontrail.com" rel="noreferrer">Kentucky Bourbon Trail®</a> (Kentucky Distillers' Association).</span>
          <span className="foot-links">
            <a href={BREWERY_ORIGIN}>Clayton's Brewery List</a>
            <a href={`${ADMIN_ORIGIN}/admin`}>Admin</a>
          </span>
        </footer>
      )}
      <nav className="tabbar tabbar-4" aria-label="Sections">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={"end" in t}><Icon name={t.icon} /><span>{t.label}</span></NavLink>
        ))}
      </nav>
    </div>
  );
}
