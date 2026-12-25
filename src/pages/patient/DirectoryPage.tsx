import { Input } from "@/components/ui/input";
import { ChevronLeft, Loader2, Navigation, Phone, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getDirectory, getDistricts, type DirectoryDistrict, type DirectoryItem } from "../../directoryApi";
import { useRouter } from "../../router/RouterContext";

function directionsUrl(h: DirectoryItem) {
  const place = [h.name, h.address, h.district, h.pincode].filter(Boolean).join(", ");
  return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(place);
}

const outline = "flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 text-teal-700 text-sm font-semibold py-2 hover:bg-teal-50";

export default function DirectoryPage() {
  const { navigate, goBack } = useRouter();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [district, setDistrict] = useState("");
  const [bookable, setBookable] = useState(false);
  const [districts, setDistricts] = useState<DirectoryDistrict[]>([]);
  const [items, setItems] = useState<DirectoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    getDistricts().then((r) => setDistricts(r.districts)).catch(() => {});
  }, [retry]);

  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const id = ++latest.current; // ignore answers from older searches
    setLoading(true);
    setError(false);
    if (page === 1) setItems([]);
    getDirectory({ q, district, bookable, page })
      .then((r) => {
        if (id !== latest.current) return;
        setTotal(r.total);
        setItems((old) => (page === 1 ? r.items : [...old, ...r.items]));
        setLoading(false);
      })
      .catch(() => {
        if (id !== latest.current) return;
        setError(true);
        setLoading(false);
      });
  }, [q, district, bookable, page, retry]);

  const chip = (on: boolean) => "px-4 py-1.5 rounded-full " + (on ? "bg-teal-700 text-white" : "text-gray-600");

  return (
    <div className="max-w-7xl mx-auto px-4 pt-4 pb-28 md:pb-8">
      <div className="rounded-2xl bg-gradient-to-br from-teal-800 via-teal-700 to-teal-600 px-4 pt-4 pb-5 text-white shadow-sm">
        <button type="button" onClick={goBack} className="flex items-center gap-1 text-sm font-medium text-teal-50 -ml-1 mb-3">
          <ChevronLeft className="w-4 h-4" /> Back
        </button>
        <h1 className="text-2xl font-extrabold leading-tight">Hospitals in Tamil Nadu</h1>
        <p className="text-sm text-teal-50 mt-1">Find a hospital by name, area or pincode</p>
        <div className="relative mt-4">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, area or pincode" aria-label="Search hospitals"
            className="h-11 pl-10 rounded-xl bg-white border-0 text-base text-gray-900 shadow-md placeholder:text-gray-400" />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select value={district} onChange={(e) => { setDistrict(e.target.value); setPage(1); }} aria-label="District"
          className="h-10 rounded-full border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700">
          <option value="">All districts</option>
          {districts.map((d) => <option key={d.district} value={d.district}>{d.district} ({d.total})</option>)}
        </select>
        <div className="inline-flex rounded-full border border-gray-200 bg-white p-1 text-sm font-medium">
          <button type="button" onClick={() => { setBookable(false); setPage(1); }} className={chip(!bookable)}>All</button>
          <button type="button" onClick={() => { setBookable(true); setPage(1); }} className={chip(bookable)}>Book online</button>
        </div>
      </div>

      {!error && !(loading && page === 1) && (
        <p className="mt-3 text-sm text-gray-500" aria-live="polite">
          <span className="font-semibold text-gray-800">{total}</span> hospital{total === 1 ? "" : "s"} found
        </p>
      )}

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map((h) => (
          <div key={h.id} className="flex flex-col bg-white rounded-2xl border border-gray-100 shadow-sm p-3">
            {h.bookable && <span className="self-start mb-1 rounded-full bg-teal-50 text-teal-700 text-xs font-semibold px-2 py-0.5">On Doctor Booked</span>}
            <p className="font-semibold text-gray-900 text-[15px] leading-snug">{h.name}</p>
            <p className="text-xs text-gray-500 mt-1">{[h.address, h.district, h.pincode].filter(Boolean).join(", ")}</p>
            <div className="flex gap-2 mt-auto pt-3">
              {h.bookable && h.hospitalId && (
                <button type="button" onClick={() => navigate({ path: "/patient/hospital", id: h.hospitalId as string })}
                  className="flex-1 rounded-xl bg-teal-700 text-white text-sm font-semibold py-2 hover:bg-teal-800">Book token</button>
              )}
              {h.phone && <a href={"tel:" + h.phone} className={outline}><Phone className="w-4 h-4" /> Call</a>}
              <a href={directionsUrl(h)} target="_blank" rel="noopener noreferrer" className={outline}><Navigation className="w-4 h-4" /> Directions</a>
            </div>
          </div>
        ))}
      </div>

      {loading && <div className="flex justify-center py-8" role="status" aria-label="Loading"><Loader2 className="w-6 h-6 animate-spin text-teal-600" /></div>}
      {error && (
        <div className="text-center py-10 text-gray-600">
          <p className="text-sm">Could not load hospitals. Check your internet and try again.</p>
          <button type="button" onClick={() => setRetry((n) => n + 1)} className="mt-3 rounded-xl bg-teal-700 text-white text-sm font-semibold px-5 py-2">Try again</button>
        </div>
      )}
      {!loading && !error && items.length === 0 && (
        <p className="py-10 text-center text-sm text-gray-500">
          {bookable ? "No hospitals here take online booking yet. Choose All to see every hospital." : "No hospitals found. Try another name, area or district."}
        </p>
      )}
      {!loading && !error && items.length < total && (
        <div className="flex justify-center mt-4">
          <button type="button" onClick={() => setPage((n) => n + 1)} className="rounded-xl border border-teal-200 bg-white text-teal-700 text-sm font-semibold px-6 py-2">Show more</button>
        </div>
      )}

      <p className="mt-8 text-xs text-gray-500 text-center">
        Source: data.gov.in. Details may be old, so check before you visit.{" "}
        <a className="underline text-teal-700" href="mailto:support@doctorbooked.in?subject=Wrong%20hospital%20information">Report wrong information</a>
      </p>
    </div>
  );
}
