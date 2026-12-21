export type Tab = "us" | "intl" | "bourbon";
export interface Visit {
  id: string; name: string; kind: "brewery" | "bourbon"; tab: Tab; group: string | null; region: string | null;
  ashley: boolean; years: number[] | null; first_visit: string | null; first_visit_approx?: boolean; seen_first: string | null;
  ref: { type: "ba" | "bourbon"; id: string; state?: string } | null; status: string | null; closed: boolean;
  city: string | null; country: string | null; address: string | null; lat: number | null; lon: number | null;
  website: string | null; place_name: string | null; notes: string | null; rating: number | null; archived: boolean;
}
export interface VisitsSnapshot {
  generated_at: string; visits: Visit[]; directory_counts: Record<string, number>;
  directory_updated: string | null; last_sync: { finished_at?: string; status?: string } | null;
  states: Record<string, string>; trips?: TripInfo[];
}
/** A trip: breweries visited within a few days of each other away from home (detected; admin names / hides). */
export interface TripInfo { id: string; name: string | null; start: string; end: string; regions: string[];
  visits: string[]; approx: string[] }
export interface BaRow { id: string; name: string; city: string | null; lat: number | null; lon: number | null;
  type: string | null; visitable: boolean; listed: boolean; state: string }
export interface Distillery { id: string; name: string; tour: "bourbon_trail" | "craft_tour"; region: string | null; secondary: boolean | null; city: string | null;
  address: string | null; lat: number | null; lon: number | null; website: string | null; listed: boolean }
export interface BourbonSnapshot { generated_at: string; tours: Record<string, string>; distilleries: Distillery[] }
