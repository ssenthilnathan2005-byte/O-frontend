// One place that asks the server for the wait time, so every screen shows the same number.
const API = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

export type LiveWait = { avgMinutes: number; patientsAhead: number; waitMinutes: number | null; closed: boolean; started: boolean; basedOn: string };

const cache = new Map<string, { at: number; value: Promise<LiveWait | null> }>();

// Never throws: returns null when the server cannot answer, so callers can fall back.
export function fetchLiveWait(doctorId: string, date: string, session: string, token?: number): Promise<LiveWait | null> {
  const key = `${doctorId}|${date}|${session}|${token ?? ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5000) return hit.value;
  const url = `${API}/doctors/${encodeURIComponent(doctorId)}/wait?date=${date}&session=${session}${token !== undefined ? `&token=${token}` : ""}`;
  const value: Promise<LiveWait | null> = fetch(url)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  cache.set(key, { at: Date.now(), value });
  value.then((v) => { if (!v) cache.delete(key); });
  return value;
}