export function miles(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 3958.8, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const meters = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => miles(a, b) * 1609.34;

export function directionsUrl(p: { lat?: number | null; lon?: number | null; name?: string; city?: string | null }) {
  const q = p.lat != null && p.lon != null ? `${p.lat},${p.lon}` : `${p.name ?? ""} ${p.city ?? ""}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
