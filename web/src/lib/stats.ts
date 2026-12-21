import type { Visit } from "./types";
import { GOAL_STATES } from "./tiles";

export interface StateStat { code: string; name: string; visited: number; matched: number; total: number }

export function stateStats(visits: Visit[], counts: Record<string, number>, names: Record<string, string>): StateStat[] {
  const by: Record<string, StateStat> = {};
  for (const code of Object.keys(names)) by[code] = { code, name: names[code], visited: 0, matched: 0, total: counts[code] ?? 0 };
  for (const v of visits) {
    if (v.tab !== "us" || !v.region || !by[v.region]) continue;
    by[v.region].visited++;
    if (v.ref?.type === "ba") by[v.region].matched++;
  }
  return Object.values(by);
}

export function summary(visits: Visit[], stats: StateStat[]) {
  const us = visits.filter((v) => v.tab === "us");
  const goal = stats.filter((s) => GOAL_STATES.includes(s.code));
  const states = goal.filter((s) => s.visited > 0).length;
  const matched = stats.reduce((a, s) => a + s.matched, 0);
  const total = stats.reduce((a, s) => a + s.total, 0);
  const intl = visits.filter((v) => v.tab === "intl");
  const countries = new Set(intl.map((v) => v.country || v.group)).size;
  return { breweries: us.length, states, matched, total, intl: intl.length, countries,
           bourbon: visits.filter((v) => v.tab === "bourbon").length, closed: visits.filter((v) => v.closed).length };
}

export const visitDate = (v: Visit) => v.first_visit || null;
export function byRecent(visits: Visit[]) {
  return [...visits].sort((a, b) => (b.first_visit || b.seen_first || "").localeCompare(a.first_visit || a.seen_first || ""));
}
