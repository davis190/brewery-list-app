import { useMemo } from "react";
import { loadBa, loadBourbon, loadVisits, useData } from "./data";
import { forWho, useWho } from "./site";
import { stateStats, summary } from "./stats";

export function useVisits() {
  const { who } = useWho();
  const { data: snap, error } = useData(loadVisits);
  return useMemo(() => {
    if (!snap) return { snap, error, mine: [], stats: [], sum: null };
    const mine = forWho(snap.visits, who);
    const stats = stateStats(mine, snap.directory_counts, snap.states);
    return { snap, error, mine, stats, sum: summary(mine, stats) };
  }, [snap, error, who]);
}

export const useBa = () => useData(loadBa);
export const useBourbon = () => useData(loadBourbon);
