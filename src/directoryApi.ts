// Public hospital directory. No login needed.
const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

export type DirectoryItem = {
  id: string; name: string; district: string | null; pincode: string | null;
  address: string | null; phone: string | null; hospitalId: string | null; bookable: boolean;
  distanceKm?: number | null; approx?: boolean;
};
export type DirectoryDistrict = { district: string; total: number; bookable: number };

async function get<T>(path: string): Promise<T> {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error("Request failed");
  return res.json() as Promise<T>;
}

export const getDistricts = () => get<{ districts: DirectoryDistrict[] }>("/directory/districts");

export function getDirectory(o: { q: string; district: string; bookable: boolean; page: number; lat?: number; lng?: number }) {
  const p = new URLSearchParams({ page: String(o.page) });
  if (o.q) p.set("q", o.q);
  if (o.district) p.set("district", o.district);
  if (o.bookable) p.set("bookable", "1");
  if (o.lat != null && o.lng != null) { p.set("lat", String(o.lat)); p.set("lng", String(o.lng)); }
  return get<{ total: number; items: DirectoryItem[] }>("/directory?" + p.toString());
}
