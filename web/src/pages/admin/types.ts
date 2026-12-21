export interface Place { name?: string; address?: string | null; city?: string | null; region?: string | null; country?: string | null;
  lat?: number | null; lon?: number | null; website?: string | null; source?: string; tour?: string }
export interface Candidate { id: string; name: string; city?: string | null; street?: string | null; address?: string | null;
  type?: string | null; tour?: string; listed?: boolean; score?: number | null; state?: string }
export interface Match {
  state: "pending" | "matched" | "located" | "needs_review" | "unmatched" | "failed";
  method?: string; confidence?: string; reasoning?: string; sources?: string[]; error?: string; updated_at?: string;
  ref?: { type: "ba" | "bourbon"; id: string; state?: string }; model?: string; attempts?: number;
  proposal?: { decision?: string; confidence?: string; reasoning?: string; sources?: string[]; closed?: boolean;
    ref?: Match["ref"]; place?: Place; candidate?: Candidate; candidates?: Candidate[] };
}
export interface AdminVisit {
  id: string; name: string; tab: "us" | "intl" | "bourbon"; kind: string; group: string | null; region: string | null;
  ashley_sheet: boolean; ashley_override: boolean | null; years?: number[]; seen_first?: string | null; seen_last?: string;
  archived?: boolean; archived_at?: string; first_visit?: { date: string; source: string; evidence?: string | null } | null;
  notes?: string | null; rating?: number | null; closed?: boolean; match?: Match; place?: Place; renamed_from?: string;
  alt_locations?: { address: string; city: string; years?: string; note?: string; lat: number; lon: number }[];
}
export interface Run { id: string; kind: "sheet" | "ba" | "bourbon"; trigger: string; status: string; started_at: string;
  finished_at?: string; counts: Record<string, number>; notes: string[]; pending?: number }
