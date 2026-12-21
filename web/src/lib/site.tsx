// Which site am I on, and whose list am I showing? brewery. / ashley-brewery. / bourbon(trail).
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Who = "clayton" | "ashley";
const host = typeof location !== "undefined" ? location.hostname : "";
export const isAshleyHost = host.startsWith("ashley");
const local = host === "localhost" || host === "127.0.0.1";
// Local preview of the bourbon site: open with ?site=bourbon (remembered for the tab).
if (local && typeof location !== "undefined") {
  const q = new URLSearchParams(location.search).get("site");
  if (q) sessionStorage.setItem("site", q);
}
export const isBourbonHost = /^bourbon(trail)?\./.test(host) || (local && sessionStorage.getItem("site") === "bourbon");
export const BOURBON_ORIGIN = "https://bourbon.claytondavis.dev";
export const BREWERY_ORIGIN = "https://brewery.claytondavis.dev";
export const ADMIN_ORIGIN = "https://brewery.claytondavis.dev";
export const isAdminHost = host === "brewery.claytondavis.dev" || host === "localhost" || host === "127.0.0.1";

interface Ctx { who: Who; setWho: (w: Who) => void; name: string }
const WhoCtx = createContext<Ctx>({ who: "clayton", setWho: () => {}, name: "Clayton" });

export function WhoProvider({ children }: { children: ReactNode }) {
  const initial = (): Who => {
    const q = new URLSearchParams(location.search).get("who");
    if (q === "ashley" || q === "clayton") return q;
    const saved = localStorage.getItem("brewery.who");
    if (saved === "ashley" || saved === "clayton") return saved;
    return isAshleyHost ? "ashley" : "clayton";
  };
  const [who, setWhoState] = useState<Who>(initial);
  const setWho = (w: Who) => { setWhoState(w); try { localStorage.setItem("brewery.who", w); } catch { /* */ } };
  useEffect(() => { document.documentElement.dataset.who = who; }, [who]);
  return <WhoCtx.Provider value={{ who, setWho, name: who === "ashley" ? "Ashley" : "Clayton" }}>{children}</WhoCtx.Provider>;
}

export const useWho = () => useContext(WhoCtx);

/** Visits that count for the current viewer (Ashley: only where she's been; archived never count). */
export function forWho<T extends { ashley: boolean; archived: boolean }>(rows: T[], who: Who): T[] {
  return rows.filter((v) => !v.archived && (who === "clayton" || v.ashley));
}
