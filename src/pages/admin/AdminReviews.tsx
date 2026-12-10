import { ArrowLeft, RefreshCw, Search, Star } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { reviews } from "../../api";

type Hospital = {
  id: string; name: string; area: string; total: number; average: number;
  stars: Record<"1" | "2" | "3" | "4" | "5", number>;
};
type Summary = { overall: { totalReviews: number; average: number; hospitalsReviewed: number }; hospitals: Hospital[] };
type Review = { id: string; rating: number; comment: string; doctorName: string; patient: string; createdAt: string };

function Stars({ value, size = "h-4 w-4" }: { value: number; size?: string }) {
  const full = Math.round(value);
  return (
    <span className="inline-flex gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`${size} ${n <= full ? "fill-amber-400 text-amber-400" : "fill-transparent text-gray-300"}`} />
      ))}
    </span>
  );
}

function Bars({ h }: { h: Hospital }) {
  return (
    <div className="space-y-1.5">
      {([5, 4, 3, 2, 1] as const).map((n) => {
        const c = h.stars[String(n) as "1"] || 0;
        const pct = h.total ? Math.round((c / h.total) * 100) : 0;
        return (
          <div key={n} className="flex items-center gap-2 text-xs">
            <span className="flex w-8 shrink-0 items-center gap-0.5 font-medium text-gray-600">
              {n}<Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
            </div>
            <span className="w-14 shrink-0 text-right tabular-nums text-gray-600">{c} <span className="text-gray-400">({pct}%)</span></span>
          </div>
        );
      })}
    </div>
  );
}

function fmt(d: string) {
  const t = new Date(d);
  return isNaN(+t) ? "" : t.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export default function AdminReviews() {
  const [data, setData] = useState<Summary | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Hospital | null>(null);
  const [list, setList] = useState<Review[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr("");
    try { setData(await reviews.founderSummary()); }
    catch (e: any) { setErr(e?.message || "Could not load ratings"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function open(h: Hospital) {
    setSel(h); setList(null);
    try { setList((await reviews.founderHospital(h.id)).reviews); }
    catch { setList([]); }
  }

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.hospitals || []).filter((h) => !s || h.name.toLowerCase().includes(s) || h.area.toLowerCase().includes(s));
  }, [data, q]);

  if (sel) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
        <button type="button" onClick={() => setSel(null)} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> All hospitals
        </button>
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-gray-900">{sel.name}</h2>
              <p className="text-sm text-gray-500">{sel.area}</p>
            </div>
            <div className="text-right">
              <div className="text-3xl font-bold text-gray-900">{sel.total ? sel.average.toFixed(1) : "-"}</div>
              <Stars value={sel.average} />
              <div className="mt-0.5 text-xs text-gray-500">{sel.total} review{sel.total === 1 ? "" : "s"}</div>
            </div>
          </div>
          <div className="mt-4"><Bars h={sel} /></div>
        </div>
        <div className="space-y-3">
          {list === null && <p className="py-6 text-center text-sm text-gray-500">Loading reviews...</p>}
          {list && list.length === 0 && <p className="py-6 text-center text-sm text-gray-500">No reviews yet.</p>}
          {list?.map((r) => (
            <div key={r.id} className="rounded-xl border bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Stars value={r.rating} />
                <span className="text-xs text-gray-400">{fmt(r.createdAt)}</span>
              </div>
              {r.comment
                ? <p className="mt-2 text-sm text-gray-800">{r.comment}</p>
                : <p className="mt-2 text-sm italic text-gray-400">No written feedback</p>}
              <p className="mt-2 text-xs text-gray-500">{r.patient}{r.doctorName ? ` \u00B7 ${r.doctorName}` : ""}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Ratings</h1>
          <p className="text-sm text-gray-500">Patient reviews for every hospital</p>
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{err}</div>}

      {data && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs font-medium uppercase tracking-wide text-gray-500">Overall rating</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-3xl font-bold text-gray-900">{data.overall.totalReviews ? data.overall.average.toFixed(1) : "-"}</span>
              <Stars value={data.overall.average} />
            </div>
          </div>
          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs font-medium uppercase tracking-wide text-gray-500">Total reviews</div>
            <div className="mt-1 text-3xl font-bold text-gray-900">{data.overall.totalReviews}</div>
          </div>
          <div className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="text-xs font-medium uppercase tracking-wide text-gray-500">Hospitals reviewed</div>
            <div className="mt-1 text-3xl font-bold text-gray-900">{data.overall.hospitalsReviewed}<span className="text-lg font-medium text-gray-400"> / {data.hospitals.length}</span></div>
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search hospital or area"
          className="w-full rounded-lg border bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
        />
      </div>

      {loading && !data && <p className="py-10 text-center text-sm text-gray-500">Loading ratings...</p>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((h) => (
          <button
            key={h.id} type="button" onClick={() => open(h)}
            className="rounded-xl border bg-white p-4 text-left shadow-sm transition hover:border-teal-400 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-base font-semibold text-gray-900">{h.name}</div>
                <div className="truncate text-xs text-gray-500">{h.area}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-2xl font-bold leading-none text-gray-900">{h.total ? h.average.toFixed(1) : "-"}</div>
                <div className="mt-1 text-[11px] text-gray-500">{h.total} review{h.total === 1 ? "" : "s"}</div>
              </div>
            </div>
            <div className="mt-3"><Bars h={h} /></div>
          </button>
        ))}
      </div>
      {data && shown.length === 0 && <p className="py-6 text-center text-sm text-gray-500">No hospitals match.</p>}
    </div>
  );
}