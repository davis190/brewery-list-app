// Public data = static snapshots published by the backend (/data/*.json). Loaded once, cached in memory.
import { useEffect, useState } from "react";
import type { BaRow, BourbonSnapshot, VisitsSnapshot } from "./types";

const cache = new Map<string, Promise<unknown>>();

function load<T>(path: string): Promise<T> {
  if (!cache.has(path)) {
    cache.set(path, fetch(path).then((r) => {
      if (!r.ok) throw new Error(`Couldn't load ${path} (${r.status})`);
      return r.json();
    }).catch((e) => { cache.delete(path); throw e; }));
  }
  return cache.get(path) as Promise<T>;
}

export function refreshData() { cache.clear(); }

interface BaRaw { fields: string[]; states: Record<string, unknown[][]> }
let baFlat: Promise<BaRow[]> | null = null;
export function loadBa(): Promise<BaRow[]> {
  if (!baFlat) {
    baFlat = load<BaRaw>("/data/ba.json").then((raw) => {
      const out: BaRow[] = [];
      for (const [st, rows] of Object.entries(raw.states)) {
        for (const r of rows) {
          const o: Record<string, unknown> = { state: st };
          raw.fields.forEach((f, i) => (o[f] = r[i]));
          out.push(o as unknown as BaRow);
        }
      }
      return out;
    });
    baFlat.catch(() => (baFlat = null));
  }
  return baFlat;
}

export const loadVisits = () => load<VisitsSnapshot>("/data/visits.json");
// The catalog may not exist yet (first rebuild pending) — treat that as an empty list, not an error.
export const loadBourbon = () => load<BourbonSnapshot>("/data/bourbon.json")
  .catch(() => ({ generated_at: "", tours: {}, distilleries: [] }) as BourbonSnapshot);

export function useData<T>(fn: () => Promise<T>, deps: unknown[] = []): { data: T | null; error: string | null } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fn().then((d) => live && setData(d)).catch((e) => live && setError(String(e.message || e)));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}
