import { Geolocation } from "@capacitor/geolocation";
import { loadGoogleMaps } from "./googleMaps";

export type Point = { lat: number; lng: number };
// label is what the patient typed; point is null when the map could not place it.
export type Place = { point: Point | null; label: string };

const KEY = "db.finderPlace";
export const savedPlace = (): Place | null => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { return null; }
};
export const savePlace = (p: Place | null) => {
  try { p ? sessionStorage.setItem(KEY, JSON.stringify(p)) : sessionStorage.removeItem(KEY); } catch { /* private mode */ }
};

const isNative = async () => (await import("@capacitor/core")).Capacitor.isNativePlatform();

export async function alreadyAllowed(): Promise<boolean> {
  try {
    if (await isNative()) {
      const p = await Geolocation.checkPermissions();
      return p.location === "granted" || p.coarseLocation === "granted";
    }
    return (await navigator.permissions.query({ name: "geolocation" })).state === "granted";
  } catch {
    return false;
  }
}

// Shows the system "Allow location" popup. In the Android app it also offers to switch GPS on.
export async function currentPoint(): Promise<Point> {
  if (await isNative()) await Geolocation.requestPermissions().catch(() => {});
  const pos = await Geolocation.getCurrentPosition({ timeout: 10000, maximumAge: 60000 });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

export async function geocodeArea(text: string): Promise<Point | null> {
  try {
    await loadGoogleMaps();
    const g = (window as any).google;
    const { results } = await new g.maps.Geocoder().geocode({ address: text, componentRestrictions: { country: "IN" } });
    const hit = results?.[0];
    if (!hit || hit.types?.includes("country")) return null;
    return { lat: hit.geometry.location.lat(), lng: hit.geometry.location.lng() };
  } catch {
    return null;
  }
}
