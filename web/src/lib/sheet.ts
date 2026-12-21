// The visit detail sheet is URL state (?visit=<id>) so the back button / swipe-back closes it and links can share it.
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

export function useSheet() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const loc = useLocation();
  const id = params.get("visit");
  const open = (vid: string) => {
    const p = new URLSearchParams(params);
    p.set("visit", vid);
    nav({ pathname: loc.pathname, search: p.toString() }, { state: { sheet: true }, preventScrollReset: true });
  };
  const close = () => {
    if ((loc.state as { sheet?: boolean } | null)?.sheet) return nav(-1);
    const p = new URLSearchParams(params);
    p.delete("visit");
    nav({ pathname: loc.pathname, search: p.toString() }, { replace: true, preventScrollReset: true });
  };
  return { id, open, close };
}
