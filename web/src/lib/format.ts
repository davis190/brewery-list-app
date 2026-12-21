const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(d: string | null | undefined): string {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  if (!m) return y;
  if (!day) return `${MONTHS[+m - 1]} ${y}`;
  return `${MONTHS[+m - 1]} ${+day}, ${y}`;
}
export const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
export const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export function ago(iso: string | null | undefined) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}
/** "Feb 21 – 25, 2018" · "Feb 28 – Mar 2, 2018" · "Dec 30, 2017 – Jan 1, 2018" · "Jul 8, 2018" */
export function fmtRange(a: string, b: string): string {
  if (a === b || !b) return fmtDate(a);
  const [ya, ma] = a.split("-"), [yb, mb, db] = b.split("-");
  if (ya !== yb) return `${fmtDate(a)} – ${fmtDate(b)}`;
  const left = fmtDate(a).replace(/, \d{4}$/, "");
  return ma === mb ? `${left} – ${+db}, ${yb}` : `${left} – ${fmtDate(b)}`;
}
