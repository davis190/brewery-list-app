// Shared bourbon-site data: Clayton's distillery visits joined to the official trail list.
import { useMemo } from "react";
import { useBourbon, useVisits } from "../../lib/hooks";
import type { Distillery, Visit } from "../../lib/types";

export const REGIONS = ["Louisville", "Bardstown", "Central", "Lexington", "Northern", "Western"];
export const label = (d: Distillery) =>
  [d.region ? `${d.region} region` : null, d.tour === "craft_tour" ? "Craft Tour" : null, d.city].filter(Boolean).join(" · ");
export const COLORS = { done: "#9b3d1e", todo: "#a89585", room: "#c99a6b" };

export function useTrail() {
  const { snap, error, mine } = useVisits();
  const { data: cat, error: catErr } = useBourbon();
  return useMemo(() => {
    const visits = mine.filter((v) => v.kind === "bourbon");
    const byRef = new Map(visits.filter((v) => v.ref).map((v) => [v.ref!.id, v] as const));
    const listed = (cat?.distilleries ?? []).filter((d) => d.listed || byRef.has(d.id));
    // Every member is on the one trail now; satellite tasting rooms don't count toward "all of them".
    const main = listed.filter((d) => !d.secondary);
    const done = main.filter((d) => byRef.has(d.id)).length;
    const sort = (a: Distillery, b: Distillery) => Number(byRef.has(b.id)) - Number(byRef.has(a.id))
      || Number(!!a.secondary) - Number(!!b.secondary) || a.name.localeCompare(b.name);
    const regionOf = (d: Distillery) => (d.region && REGIONS.includes(d.region) ? d.region : "Other");
    const groups = [...REGIONS, "Other"].map((r) => {
      const rows = listed.filter((d) => regionOf(d) === r).sort(sort);
      return { r, rows, done: rows.filter((d) => !d.secondary && byRef.has(d.id)).length, total: rows.filter((d) => !d.secondary).length };
    }).filter((g) => g.rows.length);
    const yearMap = new Map<number, Visit[]>();
    for (const v of visits) for (const y of v.years ?? []) (yearMap.get(y) ?? yearMap.set(y, []).get(y)!).push(v);
    const years = [...yearMap.entries()].sort((a, b) => b[0] - a[0]);
    return { snap, cat, error: error || catErr, visits, byRef, listed, main, done, groups, years, offList: visits.filter((v) => !v.ref) };
  }, [snap, cat, error, catErr, mine]);
}
