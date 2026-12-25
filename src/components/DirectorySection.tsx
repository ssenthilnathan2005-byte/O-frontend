import { Loader2, MapPin, Navigation, Phone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getDirectory, getDistricts, type DirectoryDistrict, type DirectoryItem } from "../directoryApi";

// Approximate district headquarters. The directory has no map points, so "near" means "same district".
const CENTRES: Record<string, [number, number]> = {
  Ariyalur: [11.14, 79.08], Chennai: [13.08, 80.27], Coimbatore: [11.02, 76.96], Cuddalore: [11.75, 79.77],
  Dharmapuri: [12.13, 78.16], Dindigul: [10.37, 77.98], Erode: [11.34, 77.72], Kanchipuram: [12.83, 79.70],
  Kanyakumari: [8.18, 77.41], Karur: [10.96, 78.08], Krishnagiri: [12.52, 78.21], Madurai: [9.93, 78.12],
  Nagapattinam: [10.77, 79.84], Namakkal: [11.22, 78.17], Perambalur: [11.23, 78.88], Pudukkottai: [10.38, 78.82],
  Ramanathapuram: [9.37, 78.83], Salem: [11.66, 78.15], Sivaganga: [9.85, 78.48], Thanjavur: [10.79, 79.14],
  "The Nilgiris": [11.41, 76.70], Theni: [10.01, 77.48], Thiruvallur: [13.14, 79.91], Thiruvarur: [10.77, 79.64],
  Thoothukkudi: [8.76, 78.13], Tiruchirappalli: [10.79, 78.70], Tirunelveli: [8.71, 77.76],
  Tiruvannamalai: [12.23, 79.07], Vellore: [12.92, 79.13], Viluppuram: [11.94, 79.49], Virudhunagar: [9.58, 77.96],
};

function nearestDistrict(lat: number, lng: number) {
  let best = "", bestKm = 80; // farther than this: do not guess
  for (const [name, [a, b]] of Object.entries(CENTRES)) {
    const km = 111 * Math.hypot(lat - a, (lng - b) * Math.cos((lat * Math.PI) / 180));
    if (km < bestKm) { best = name; bestKm = km; }
  }
  return best;
}

export default function DirectorySection({ query, coords }: { query: string; coords: { lat: number; lng: number } | null }) {
  const near = coords ? nearestDistrict(coords.lat, coords.lng) : "";
  const [picked, setPicked] = useState<string | null>(null);
  const [q, setQ] = useState(query.trim());
  const [districts, setDistricts] = useState<DirectoryDistrict[]>([]);
  const [items, setItems] = useState<DirectoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const latest = useRef(0);
  const district = coords ? "" : picked ?? (q ? "" : near); // a typed search looks in every district

  useEffect(() => { getDistricts().then((r) => setDistricts(r.districts)).catch(() => {}); }, []);
  useEffect(() => {
    const t = setTimeout(() => { setQ(query.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    const id = ++latest.current;
    setStatus("loading");
    if (page === 1) setItems([]);
    getDirectory({ q, district, bookable: false, page, lat: coords?.lat, lng: coords?.lng })
      .then((r) => {
        if (id !== latest.current) return;
        setTotal(r.total);
        setItems((old) => (page === 1 ? r.items : [...old, ...r.items]));
        setStatus("ok");
      })
      .catch(() => { if (id === latest.current) setStatus("error"); });
  }, [q, district, page, coords?.lat, coords?.lng]);

  const shown = items.filter((h) => !h.hospitalId && (!coords || (h.distanceKm != null && h.distanceKm <= 10))); // Doctor Booked hospitals are already listed above

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-lg font-bold text-gray-900">
          {coords ? "Other hospitals within 10 km (approx.)" : district ? `Other hospitals in ${district}` : "Other hospitals in Tamil Nadu"}
        </h2>
        <select value={district} onChange={(e) => { setPicked(e.target.value); setPage(1); }} aria-label="District"
          className="h-10 rounded-full border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700">
          <option value="">All districts</option>
          {districts.map((d) => <option key={d.district} value={d.district}>{d.district} ({d.total})</option>)}
        </select>
      </div>
      <p className="text-xs text-gray-500 mb-3">Listed from data.gov.in. Online booking is not available for these.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {shown.map((h) => (
          <div key={h.id} className="flex flex-col bg-white rounded-2xl border border-gray-100 shadow-sm p-3">
            <p className="font-semibold text-gray-900 text-[15px] leading-snug">{h.name}</p>
            <p className="text-xs text-gray-500 mt-1 flex gap-1">
              <MapPin className="w-3 h-3 mt-0.5 shrink-0" />{[h.address, h.district, h.pincode].filter(Boolean).join(", ")}{h.distanceKm != null && ` · approx ${h.distanceKm.toFixed(1)} km`}
            </p>
            <div className="flex gap-2 mt-auto pt-3">
              {h.phone && (
                <a href={"tel:" + h.phone} className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 text-teal-700 text-sm font-semibold py-2">
                  <Phone className="w-4 h-4" /> Call
                </a>
              )}
              <a target="_blank" rel="noopener noreferrer"
                href={"https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent([h.name, h.address, h.district, h.pincode].filter(Boolean).join(", "))}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 text-teal-700 text-sm font-semibold py-2 hover:bg-teal-50">
                <Navigation className="w-4 h-4" /> Directions
              </a>
            </div>
          </div>
        ))}
      </div>
      {status === "loading" && <div className="flex justify-center py-6" role="status" aria-label="Loading"><Loader2 className="w-6 h-6 animate-spin text-teal-600" /></div>}
      {status === "error" && <p className="py-6 text-center text-sm text-gray-500">Could not load these hospitals. Please refresh the page.</p>}
      {status === "ok" && shown.length === 0 && <p className="py-6 text-center text-sm text-gray-500">No other hospitals match. Try another district or name.</p>}
      {status === "ok" && items.length < total && (!coords || (items[items.length - 1]?.distanceKm ?? 99) <= 10) && (
        <div className="flex justify-center mt-4">
          <button type="button" onClick={() => setPage((n) => n + 1)} className="rounded-xl border border-teal-200 bg-white text-teal-700 text-sm font-semibold px-6 py-2">Show more</button>
        </div>
      )}
    </section>
  );
}
