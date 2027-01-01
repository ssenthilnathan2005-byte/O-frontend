import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Search, Phone, MapPin, BedDouble, Loader2, CheckCircle2, Navigation, Siren, Globe, Mail } from "lucide-react";
import { useRouter } from "../../router/RouterContext";
import { TN_GOV_DOCTORS } from "../../data/tnGovDoctors";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

interface Item {
  id: string;
  name: string;
  category: string | null;
  careType: string | null;
  systems: string | null;
  address: string | null;
  state: string | null;
  district: string | null;
  pincode: string | null;
  phones: string[];
  emergencyPhone: string | null;
  ambulancePhone: string | null;
  email: string | null;
  website: string | null;
  lat: number | null;
  lng: number | null;
  specialties: string | null;
  facilities: string | null;
  totalBeds: number | null;
  onPlatform: boolean;
  hospitalId: string | null;
  liveBeds: { available: number; total: number; updatedAt: string | null } | null;
  distanceKm?: number;
  workingHours?: string | null;
  rating?: number | string | null;
  ratingCount?: number | null;
  speciality?: string | null;
}
interface StateRow { state: string; hospital: number; blood_bank: number }
interface DistRow { district: string; count: number }

// Some government names start with a literal "\n"; remove it.
const cleanName = (n: string) => (n || "").replace(/^(\\n|\s)+/, "").trim();
const telHref = (p: string) => "tel:" + p.replace(/[^\d+]/g, "");

function ago(iso: string | null): string {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  if (m < 1440) return Math.round(m / 60) + " h ago";
  return Math.round(m / 1440) + " d ago";
}

function fullAddress(h: Item): string {
  return [h.address, h.district, h.state, h.pincode].filter(Boolean).join(", ");
}

// Match a government hospital to the 2017 doctor list by place name.
const normPlace = (v: string) => (v || "").toLowerCase().replace(/[^a-z]/g, "").replace(/th/g, "t").replace(/ee/g, "i");
function doctorsFor(h: Item) {
  if (!/govern|govt|\bgh\b|taluk|head ?quarters/i.test(h.name) || /medical college/i.test(h.name)) return [];
  if (h.state && h.state !== "Tamil Nadu") return [];
  const text = normPlace(h.name + " " + (h.address || ""));
  return TN_GOV_DOCTORS.filter((d) => {
    const place = normPlace(d.place);
    if (!text.includes(place)) return false;
    return h.district ? normPlace(h.district) === normPlace(d.district) : place.length >= 5;
  });
}

const SPECIALITIES: { label: string; key: string }[] = [
  { label: "Multispeciality", key: "multi" },
  { label: "Maternity", key: "matern" },
  { label: "Gynaecology", key: "gyn" },
  { label: "Orthopaedics", key: "orthop" },
  { label: "Paediatrics", key: "paediatric|pediatric" },
  { label: "ENT", key: "ent" },
  { label: "Eye", key: "eye|ophthal" },
  { label: "Cardiac", key: "cardi" },
  { label: "Urology", key: "urolog" },
  { label: "Surgery", key: "surg|laparoscop" },
  { label: "Dental", key: "dental" },
  { label: "Elderly care", key: "elder|geriatric" },
  { label: "Plastic surgery", key: "plastic" },
];

function HospitalDetail({ h, onBack }: { h: Item; onBack: () => void }) {
  const { navigate } = useRouter();
  const addr = fullAddress(h);
  const hasPoint = h.lat != null && h.lng != null;
  const place = hasPoint ? h.lat + "," + h.lng : cleanName(h.name) + " " + addr;
  const embed = "https://maps.google.com/maps?q=" + encodeURIComponent(place) + "&z=16&output=embed";
  const openMap = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(place);
  const directions = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(place);
  const site = h.website && /^https?:\/\//i.test(h.website) ? h.website : h.website ? "https://" + h.website : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 pb-24">
      <button type="button" onClick={onBack} className="mb-3 flex items-center gap-1 text-sm text-teal-700">
        <ChevronLeft className="h-4 w-4" /> Back to list
      </button>

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900">{cleanName(h.name)}</h1>
          {(h.category || h.careType) && (
            <p className="text-sm text-slate-500">{[h.category, h.careType].filter(Boolean).join(" - ")}</p>
          )}
        </div>
        {h.onPlatform && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
            <CheckCircle2 className="h-3 w-3" /> On Doctor Booked
          </span>
        )}
      </div>

      {(h.rating != null || h.workingHours || h.speciality) && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          {h.rating != null && <p className="mb-1"><span className="font-medium">Rating:</span> {Number(h.rating).toFixed(1)} / 5{h.ratingCount ? " (" + h.ratingCount + " reviews)" : ""}</p>}
          {h.workingHours && <p className="mb-1"><span className="font-medium">Hours:</span> {h.workingHours}</p>}
          {h.speciality && <p><span className="font-medium">Speciality:</span> {h.speciality}</p>}
        </div>
      )}

      {h.onPlatform && h.hospitalId && (
        <button
          type="button"
          onClick={() => navigate({ path: "/patient/hospital", id: h.hospitalId as string })}
          className="mt-3 w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white"
        >
          Book online
        </button>
      )}

      <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
        <p className="mb-1 flex items-center gap-1 text-sm font-medium text-slate-800"><BedDouble className="h-4 w-4" /> Beds</p>
        {h.liveBeds ? (
          <p className="text-sm text-slate-700">
            {h.liveBeds.available} of {h.liveBeds.total} beds free now
            {h.liveBeds.updatedAt ? " (updated " + ago(h.liveBeds.updatedAt) + ")" : ""}
          </p>
        ) : h.totalBeds ? (
          <p className="text-sm text-slate-700">{h.totalBeds} total beds (government data). Live availability is not known, please call to confirm.</p>
        ) : (
          <p className="text-sm text-slate-500">We don't have bed information for this hospital yet.</p>
        )}
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
        <p className="mb-2 flex items-center gap-1 text-sm font-medium text-slate-800"><Phone className="h-4 w-4" /> Contact</p>
        {!h.phones.length && !h.emergencyPhone && !h.ambulancePhone && !h.email && !site && (
          <p className="text-sm text-slate-500">We don't have a phone number for this hospital yet.</p>
        )}
        <div className="space-y-2">
          {h.phones.map((p) => (
            <a key={p} href={telHref(p)} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800">
              <span>{p}</span><span className="text-teal-700">Call</span>
            </a>
          ))}
          {h.emergencyPhone && (
            <a href={telHref(h.emergencyPhone)} className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <span className="flex items-center gap-1"><Siren className="h-4 w-4" /> Emergency: {h.emergencyPhone}</span><span>Call</span>
            </a>
          )}
          {h.ambulancePhone && (
            <a href={telHref(h.ambulancePhone)} className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <span>Ambulance: {h.ambulancePhone}</span><span>Call</span>
            </a>
          )}
          {h.email && (
            <a href={"mailto:" + h.email} className="flex items-center gap-2 text-sm text-slate-700"><Mail className="h-4 w-4" /> {h.email}</a>
          )}
          {site && (
            <a href={site} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-teal-700"><Globe className="h-4 w-4" /> Website</a>
          )}
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
        <p className="mb-1 flex items-center gap-1 text-sm font-medium text-slate-800"><MapPin className="h-4 w-4" /> Address</p>
        <p className="text-sm text-slate-700">{addr || "Address not available"}</p>
        <div className="mt-2 overflow-hidden rounded-lg border border-slate-200">
          <iframe title="Hospital location" src={embed} className="h-56 w-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
        </div>
        {!hasPoint && <p className="mt-1 text-xs text-slate-400">Exact location is not in the government data. The map is searched by name and address.</p>}
        <div className="mt-2 flex gap-2">
          <a href={directions} target="_blank" rel="noopener noreferrer"
             className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-teal-600 py-2 text-sm font-medium text-white">
            <Navigation className="h-4 w-4" /> Directions
          </a>
          <a href={openMap} target="_blank" rel="noopener noreferrer"
             className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 py-2 text-sm text-slate-700">
            <MapPin className="h-4 w-4" /> Open in Maps
          </a>
        </div>
      </div>

      {doctorsFor(h).length > 0 && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-sm font-medium text-slate-800">Doctors</p>
          {doctorsFor(h).map((d) => (
            <div key={d.name + d.hospital} className="mb-2">
              <p className="text-sm text-slate-800">{d.name}</p>
              <p className="text-xs text-slate-500">{d.designation}</p>
            </div>
          ))}
          <p className="text-xs text-slate-400">From a 2017 government list. Please call the hospital to confirm.</p>
        </div>
      )}

      {doctorsFor(h).length === 0 && (
      <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
        <p className="mb-1 text-sm font-medium text-slate-800">Doctors</p>
        <p className="text-sm text-slate-500">We don't have doctor information for this hospital yet.</p>
      </div>
      )}

      {(h.specialties || h.facilities || h.systems) && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          {h.specialties && <p className="mb-1"><span className="font-medium">Specialties:</span> {h.specialties}</p>}
          {h.facilities && <p className="mb-1"><span className="font-medium">Facilities:</span> {h.facilities}</p>}
          {h.systems && <p><span className="font-medium">Systems of medicine:</span> {h.systems}</p>}
        </div>
      )}
      <p className="mt-4 text-xs text-slate-400">Details come from government open data and OpenStreetMap contributors. Please call to confirm before you travel.</p>
    </div>
  );
}

export default function DirectoryPage() {
  const { navigate, goBack } = useRouter();
  const [states, setStates] = useState<StateRow[]>([]);
  const [districts, setDistricts] = useState<DistRow[]>([]);
  const [state, setState] = useState("");
  const [district, setDistrict] = useState("");
  const [q, setQ] = useState("");
  const [onPlatform, setOnPlatform] = useState(false);
  const [hasBeds, setHasBeds] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sel, setSel] = useState<Item | null>(null);
  const [near, setNear] = useState<{ lat: number; lng: number; state: string } | null>(null);
  const [locMsg, setLocMsg] = useState("");
  const [nearKm, setNearKm] = useState(25);
  const [speciality, setSpeciality] = useState("");
  const [openNow, setOpenNow] = useState(false);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const seq = useRef(0);
  const [radiusKm, setRadiusKm] = useState(25);
  const pendingDistrict = useRef("");
  const limit = 20;

  useEffect(() => {
    fetch(BASE + "/directory/meta").then((r) => r.json())
      .then((d) => setStates(d.states || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setDistrict("");
    setDistricts([]);
    if (!state) return;
    fetch(BASE + "/directory/districts?state=" + encodeURIComponent(state) + "&type=hospital")
      .then((r) => r.json())
      .then((d) => {
        setDistricts(Array.isArray(d) ? d : []);
        if (pendingDistrict.current) { setDistrict(pendingDistrict.current); pendingDistrict.current = ""; }
      })
      .catch(() => {});
  }, [state]);

  useEffect(() => { setPage(1); }, [state, district, q, onPlatform, hasBeds, near, speciality, openNow, userPos]);

  useEffect(() => {
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        if (near) {
          const around = "(around:" + radiusKm * 1000 + "," + near.lat + "," + near.lng + ");";
          const query = '[out:json][timeout:25];(nwr["amenity"="hospital"]' + around + 'nwr["healthcare"="hospital"]' + around + ');out center;';
          const ro = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: query }) });
          if (!ro.ok) throw new Error("bad");
          const od = await ro.json();
          if (my !== seq.current) return;
          const rad = (x: number) => (x * Math.PI) / 180;
          const found: Item[] = (od.elements || []).flatMap((e: any) => {
            const t = e.tags || {};
            const lat = e.lat ?? e.center?.lat;
            const lng = e.lon ?? e.center?.lon;
            if (!t.name || lat == null || lng == null) return [];
            const h = Math.sin(rad(lat - near.lat) / 2) ** 2 + Math.cos(rad(near.lat)) * Math.cos(rad(lat)) * Math.sin(rad(lng - near.lng) / 2) ** 2;
            const phone = t.phone || t["contact:phone"] || "";
            return [{
              id: "osm-" + e.type + e.id, name: t["name:en"] || t.name, category: null, careType: null, systems: null,
              address: [t["addr:housenumber"], t["addr:street"], t["addr:suburb"], t["addr:city"]].filter(Boolean).join(", ") || null,
              state: null, district: null, pincode: t["addr:postcode"] || null,
              phones: phone ? phone.split(";").map((x: string) => x.trim()) : [],
              emergencyPhone: null, ambulancePhone: null, email: t.email || null, website: t.website || null,
              lat, lng, specialties: null, facilities: null, totalBeds: Number(t.beds) || null,
              onPlatform: false, hospitalId: null, liveBeds: null,
              distanceKm: Math.round(12742 * Math.asin(Math.sqrt(h)) * 10) / 10,
            }];
          }).sort((a: Item, b: Item) => (a.distanceKm || 0) - (b.distanceKm || 0)).slice(0, 50);
          setNearKm(radiusKm);
          setItems(found);
          setTotal(found.length);
          return;
        }
        const p = new URLSearchParams({ type: "hospital", limit: String(limit), page: String(page) });
        if (state) p.set("state", state);
        if (district) p.set("district", district);
        if (q.trim()) p.set("q", q.trim());
        if (onPlatform) p.set("onPlatform", "1");
        if (hasBeds) p.set("hasBeds", "1");
        if (speciality) p.set("speciality", speciality);
        if (openNow) p.set("openNow", "1");
        if (userPos) { p.set("lat", String(userPos.lat)); p.set("lng", String(userPos.lng)); }
        const r = await fetch(BASE + "/directory/search?" + p.toString());
        if (!r.ok) throw new Error("bad");
        const d = await r.json();
        if (my !== seq.current) return;
        setItems(d.items || []);
        setTotal(d.total || 0);
      } catch {
        if (my === seq.current) setError("Could not load hospitals. Please try again.");
      } finally {
        if (my === seq.current) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [state, district, q, onPlatform, hasBeds, page, near, radiusKm, speciality, openNow, userPos]);

  // Scroll to top when a hospital is opened or closed.
  useEffect(() => { window.scrollTo(0, 0); }, [sel]);

  if (sel) return <HospitalDetail h={sel} onBack={() => setSel(null)} />;

  const pages = Math.max(1, Math.ceil(total / limit));
  const sel_cls = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
  const pickRadius = (km: number) => {
    if (!km) { setNear(null); setLocMsg(""); return; }
    setRadiusKm(km);
    if (near) return;
    if (!navigator.geolocation) { setLocMsg("Location is not supported on this device."); return; }
    setLocMsg("Finding your location...");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        let st = "";
        try {
          const g = await fetch("https://nominatim.openstreetmap.org/reverse?format=json&zoom=5&lat=" + pos.coords.latitude + "&lon=" + pos.coords.longitude);
          st = (await g.json()).address?.state || "";
        } catch { /* ignore */ }
        setLocMsg("Only hospitals with a map point are shown here.");
        setNear({ lat: pos.coords.latitude, lng: pos.coords.longitude, state: st });
      },
      () => setLocMsg("Location is blocked. Please allow location access."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };
  const findNearMe = () => {
    if (!navigator.geolocation) { setLocMsg("Please choose your state and district below."); return; }
    setLocMsg("Finding your location...");
    const norm = (v: string) => (v || "").toLowerCase().replace(/district/g, "").replace(/[^a-z]/g, "").replace(/th/g, "t").replace(/ee/g, "i");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const g = await fetch("https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&lat=" + pos.coords.latitude + "&lon=" + pos.coords.longitude);
          const a = (await g.json()).address || {};
          const st = states.find((x) => norm(x.state) === norm(a.state));
          if (!st) throw new Error("state");
          const r = await fetch(BASE + "/directory/districts?state=" + encodeURIComponent(st.state) + "&type=hospital");
          const list: DistRow[] = await r.json();
          const names = [a.state_district, a.county, a.city, a.city_district].filter(Boolean).map((n: string) => norm(n));
          const d = list.find((x) => names.includes(norm(x.district)));
          setQ("");
          setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          if (state === st.state) setDistrict(d ? d.district : "");
          else { pendingDistrict.current = d ? d.district : ""; setState(st.state); }
          setLocMsg("Showing " + (d ? d.district + ", " : "") + st.state + ". Wrong place? Change it below.");
        } catch {
          setLocMsg("Could not find your area. Please choose your state and district below.");
        }
      },
      () => setLocMsg("Location is blocked. Please choose your state and district below."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 pb-24">
      <button type="button" onClick={goBack} className="mb-3 flex items-center gap-1 text-sm text-teal-700">
        <ChevronLeft className="h-4 w-4" /> Back
      </button>
      <h1 className="text-xl font-semibold text-slate-900">Hospital Directory</h1>
      <p className="mb-3 text-sm text-slate-500">Hospitals across India. Tap a hospital for beds, phone and directions.</p>

      <button type="button" onClick={near ? () => setNear(null) : findNearMe}
        className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg bg-teal-600 py-2 text-sm font-medium text-white">
        <Navigation className="h-4 w-4" /> {near ? "Show all hospitals" : "Hospitals near me"}
      </button>
      {locMsg && <p className="mb-2 text-xs text-slate-500">{locMsg}</p>}
      <select className={sel_cls + " mb-2"} value={near ? radiusKm : 0} onChange={(e) => pickRadius(Number(e.target.value))}>
        <option value={0}>Distance: any</option>
        {[10, 25, 50, 100].map((k) => <option key={k} value={k}>Within {k} km of me</option>)}
      </select>
      <div className="relative mb-2">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          value={q}
          onChange={(e) => { setNear(null); setQ(e.target.value); }}
          placeholder="Hospital name, area or pincode"
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
        />
      </div>

      <div className="mb-2 grid grid-cols-2 gap-2">
        <select className={sel_cls} value={state} onChange={(e) => { setNear(null); setState(e.target.value); }}>
          <option value="">All states</option>
          {states.map((s) => <option key={s.state} value={s.state}>{s.state} ({s.hospital})</option>)}
        </select>
        <select className={sel_cls} value={district} onChange={(e) => { setNear(null); setDistrict(e.target.value); }} disabled={!state}>
          <option value="">All districts</option>
          {districts.map((d) => <option key={d.district} value={d.district}>{d.district} ({d.count})</option>)}
        </select>
      </div>

      <div className="mb-3 flex flex-wrap gap-4 text-sm text-slate-700">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={onPlatform} onChange={(e) => { setNear(null); setOnPlatform(e.target.checked); }} /> Book online only
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={hasBeds} onChange={(e) => { setNear(null); setHasBeds(e.target.checked); }} /> Beds available
        </label>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2">
        <select className={sel_cls} value={speciality} onChange={(e) => { setNear(null); setSpeciality(e.target.value); }}>
          <option value="">All specialities</option>
          {SPECIALITIES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={openNow} onChange={(e) => { setNear(null); setOpenNow(e.target.checked); }} /> Open now (if hours known)
        </label>
      </div>

      <p className="mb-2 text-xs text-slate-500">{loading ? "Searching..." : total.toLocaleString("en-IN") + (near ? " hospitals within " + nearKm + " km of you" : " hospitals")}</p>
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}

      <div className="space-y-3">
        {items.map((h) => (
          <div
            key={h.id}
            role="button"
            tabIndex={0}
            onClick={() => setSel(h)}
            onKeyDown={(e) => { if (e.key === "Enter") setSel(h); }}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition-colors hover:border-teal-300"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{cleanName(h.name)}</p>
                {h.category && <p className="text-xs text-slate-500">{h.category}</p>}
                {h.speciality && <p className="text-xs text-slate-500">{h.speciality}</p>}
                {h.rating != null && <p className="text-xs text-amber-600">Rating {Number(h.rating).toFixed(1)}{h.ratingCount ? " (" + h.ratingCount + " reviews)" : ""}</p>}
              </div>
              {h.onPlatform && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" /> On Doctor Booked
                </span>
              )}
            </div>
            <p className="mt-1 flex items-start gap-1 text-xs text-slate-600">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
              {fullAddress(h)}
            </p>

            {h.liveBeds ? (
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-700">
                <BedDouble className="h-3 w-3" />
                {h.liveBeds.available} of {h.liveBeds.total} beds free
                {h.liveBeds.updatedAt ? " - updated " + ago(h.liveBeds.updatedAt) : ""}
              </p>
            ) : h.totalBeds ? (
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                <BedDouble className="h-3 w-3" /> {h.totalBeds} total beds (govt data)
              </p>
            ) : null}

            <div className="mt-2 flex gap-2">
              {h.onPlatform && h.hospitalId && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); navigate({ path: "/patient/hospital", id: h.hospitalId as string }); }}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white"
                >
                  Book online
                </button>
              )}
              {h.phones[0] && (
                <a href={telHref(h.phones[0])} onClick={(e) => e.stopPropagation()}
                   className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700">
                  <Phone className="h-3 w-3" /> Call
                </a>
              )}
              {h.distanceKm != null && <span className="self-center text-xs text-slate-600">{h.distanceKm} km away</span>}
              <span className="ml-auto self-center text-xs text-teal-700">Details &gt;</span>
            </div>
          </div>
        ))}
        {!loading && !items.length && !error && <p className="py-8 text-center text-sm text-slate-500">No hospitals found.</p>}
      </div>

      {loading && <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-teal-600" /></div>}

      {!near && total > limit && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Previous</button>
          <span className="text-slate-500">Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Next</button>
        </div>
      )}
      <p className="mt-4 text-xs text-slate-400">Details come from government open data and OpenStreetMap contributors. Please call to confirm before you travel.</p>
    </div>
  );
}
