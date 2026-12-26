import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Search, Phone, MapPin, BedDouble, Loader2, CheckCircle2 } from "lucide-react";
import { useRouter } from "../../router/RouterContext";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

interface Item {
  id: string;
  name: string;
  category: string | null;
  address: string | null;
  state: string | null;
  district: string | null;
  pincode: string | null;
  phones: string[];
  emergencyPhone: string | null;
  totalBeds: number | null;
  onPlatform: boolean;
  hospitalId: string | null;
  liveBeds: { available: number; total: number; updatedAt: string | null } | null;
}
interface StateRow { state: string; hospital: number; blood_bank: number }
interface DistRow { district: string; count: number }

function ago(iso: string | null): string {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  if (m < 1440) return Math.round(m / 60) + " h ago";
  return Math.round(m / 1440) + " d ago";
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
  const seq = useRef(0);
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
      .then((d) => setDistricts(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [state]);

  useEffect(() => { setPage(1); }, [state, district, q, onPlatform, hasBeds]);

  useEffect(() => {
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const p = new URLSearchParams({ type: "hospital", limit: String(limit), page: String(page) });
        if (state) p.set("state", state);
        if (district) p.set("district", district);
        if (q.trim()) p.set("q", q.trim());
        if (onPlatform) p.set("onPlatform", "1");
        if (hasBeds) p.set("hasBeds", "1");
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
  }, [state, district, q, onPlatform, hasBeds, page]);

  const pages = Math.max(1, Math.ceil(total / limit));
  const sel = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 pb-24">
      <button type="button" onClick={goBack} className="mb-3 flex items-center gap-1 text-sm text-teal-700">
        <ChevronLeft className="h-4 w-4" /> Back
      </button>
      <h1 className="text-xl font-semibold text-slate-900">Hospital Directory</h1>
      <p className="mb-3 text-sm text-slate-500">Hospitals across India. Book online where you see the green button.</p>

      <div className="relative mb-2">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Hospital name, area or pincode"
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
        />
      </div>

      <div className="mb-2 grid grid-cols-2 gap-2">
        <select className={sel} value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">All states</option>
          {states.map((s) => <option key={s.state} value={s.state}>{s.state} ({s.hospital})</option>)}
        </select>
        <select className={sel} value={district} onChange={(e) => setDistrict(e.target.value)} disabled={!state}>
          <option value="">All districts</option>
          {districts.map((d) => <option key={d.district} value={d.district}>{d.district} ({d.count})</option>)}
        </select>
      </div>

      <div className="mb-3 flex flex-wrap gap-4 text-sm text-slate-700">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={onPlatform} onChange={(e) => setOnPlatform(e.target.checked)} /> Book online only
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={hasBeds} onChange={(e) => setHasBeds(e.target.checked)} /> Beds available
        </label>
      </div>

      <p className="mb-2 text-xs text-slate-500">{loading ? "Searching..." : total.toLocaleString("en-IN") + " hospitals"}</p>
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}

      <div className="space-y-3">
        {items.map((h) => (
          <div key={h.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{h.name}</p>
                {h.category && <p className="text-xs text-slate-500">{h.category}</p>}
              </div>
              {h.onPlatform && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" /> On Doctor Booked
                </span>
              )}
            </div>
            <p className="mt-1 flex items-start gap-1 text-xs text-slate-600">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
              {[h.address, h.district, h.state, h.pincode].filter(Boolean).join(", ")}
            </p>

            {h.liveBeds ? (
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-700">
                <BedDouble className="h-3 w-3" />
                {h.liveBeds.available} of {h.liveBeds.total} beds free
                {h.liveBeds.updatedAt ? " · updated " + ago(h.liveBeds.updatedAt) : ""}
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
                  onClick={() => navigate({ path: "/patient/hospital", id: h.hospitalId as string })}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white"
                >
                  Book online
                </button>
              )}
              {h.phones[0] && (
                <a href={"tel:" + h.phones[0].replace(/[^\d+]/g, "")}
                   className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700">
                  <Phone className="h-3 w-3" /> Call
                </a>
              )}
            </div>
          </div>
        ))}
        {!loading && !items.length && !error && <p className="py-8 text-center text-sm text-slate-500">No hospitals found.</p>}
      </div>

      {loading && <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-teal-600" /></div>}

      {total > limit && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Previous</button>
          <span className="text-slate-500">Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Next</button>
        </div>
      )}
      <p className="mt-4 text-xs text-slate-400">Details come from government open data. Please call to confirm before you travel.</p>
    </div>
  );
}
