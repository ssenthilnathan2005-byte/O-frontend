import { ArrowDown as IcDown, ArrowUp as IcUp, History as IcHistory, Pencil as IcEdit, Trash2 as IcDelete } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DateInput from "@/components/DateInput";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getToken } from "@/api";
import { useStore } from "../../context/StoreContext";
import PharmImportButton from "./PharmImportButton";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
const inr = (n: number | null | undefined) =>
  n == null ? "-" : "\u20B9" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const fmtTime = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
const ymd = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
};

async function pm<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + "/pharmacy-module" + path, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken(), ...(init?.headers || {}) },
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Request failed");
  return body as T;
}

// Opens one WebSocket for the hospital and tells every pharmacy page to refresh.
export function usePharmacySocket(hospitalId: string) {
  useEffect(() => {
    if (!hospitalId) return;
    const wsBase = BASE.replace(/^http/, "ws").replace(/\/api\/?$/, "");
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dead = false;
    let backoff = 2000;
    const connect = () => {
      if (dead) return;
      try {
        ws = new WebSocket(wsBase + "/ws?session=" + encodeURIComponent("hospital_" + hospitalId));
        ws.onopen = () => { backoff = 2000; };
        ws.onmessage = (e) => {
          try { if (JSON.parse(e.data).type === "pharmacy_update") window.dispatchEvent(new CustomEvent("pharmacy-updated")); } catch {}
        };
        ws.onclose = () => { if (!dead) { timer = setTimeout(connect, backoff); backoff = Math.min(backoff * 2, 30000); } };
        ws.onerror = () => ws?.close();
      } catch { if (!dead) timer = setTimeout(connect, backoff); }
    };
    connect();
    return () => { dead = true; if (timer) clearTimeout(timer); try { ws?.close(); } catch {} };
  }, [hospitalId]);
}

function useHid() {
  const { user } = useStore();
  return (user as any)?.hospitalId || "";
}

// Loads now, every 10s, and whenever a pharmacy update arrives.
function useLive(load: () => void | Promise<void>, deps: unknown[]) {
  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    const h = () => { load(); };
    window.addEventListener("pharmacy-updated", h);
    return () => { clearInterval(t); window.removeEventListener("pharmacy-updated", h); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

type Preset = "today" | "7d" | "month" | "custom";
function useRange() {
  const [preset, setPreset] = useState<Preset>("today");
  const [cf, setCf] = useState(ymd(new Date()));
  const [ct, setCt] = useState(ymd(new Date()));
  const range = useMemo(() => {
    const now = new Date();
    if (preset === "today") return { from: ymd(now), to: ymd(now) };
    if (preset === "7d") { const s = new Date(now); s.setDate(s.getDate() - 6); return { from: ymd(s), to: ymd(now) }; }
    if (preset === "month") return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
    return cf <= ct ? { from: cf, to: ct } : { from: ct, to: cf };
  }, [preset, cf, ct]);
  const labels: [Preset, string][] = [["today", "Today"], ["7d", "Last 7 days"], ["month", "This month"], ["custom", "Custom"]];
  const ui = (
    <div className="flex flex-wrap items-center gap-2">
      {labels.map(([k, l]) => (
        <button key={k} type="button" onClick={() => setPreset(k)}
          className={"px-3 py-1.5 rounded-full text-sm border " + (preset === k ? "bg-teal-600 text-white border-teal-600" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>{l}</button>
      ))}
      {preset === "custom" && (
        <>
          <DateInput value={cf} max={ct || undefined} onChange={e => setCf(e.target.value)} className="border border-gray-200 rounded-md text-sm px-2 py-1.5 bg-white" />
          <span className="text-gray-400 text-sm">to</span>
          <DateInput value={ct} min={cf || undefined} onChange={e => setCt(e.target.value)} className="border border-gray-200 rounded-md text-sm px-2 py-1.5 bg-white" />
        </>
      )}
    </div>
  );
  return { range, ui };
}

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="p-4 md:p-6 space-y-4 min-h-screen bg-gray-50">
      <div>
        <h1 className="text-xl font-bold text-gray-900">{title}</h1>
        <p className="text-sm text-gray-500">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
function Stat({ label, value, sub, color, onClick, hint }: { label: string; value: string; sub?: string; color?: string; onClick?: () => void; hint?: string }) {
  const click = onClick ? { role: "button" as const, tabIndex: 0, onClick, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } } } : {};
  return (
    <div {...click} className={"bg-white rounded-xl border border-gray-100 p-4" + (onClick ? " cursor-pointer hover:border-teal-300 hover:shadow-sm transition focus:outline-none focus:ring-2 focus:ring-teal-200" : "")}>
      <p className="text-xs text-gray-500">{label}</p>
      <p className={"text-2xl font-bold mt-1 " + (color || "text-gray-900")}>{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
      {hint && <p className="text-xs text-teal-700 mt-1">{hint}</p>}
    </div>
  );
}
const TH = "text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-3 py-2.5 whitespace-nowrap";
const TD = "px-3 py-2.5 text-sm text-gray-800 align-top";

// ── 1. Revenue Pharmacy ──────────────────────────────────────────────────────
type Rev = {
  grossRevenue: number; costOfGoods: number; netMargin: number; netMarginPct: number | null; tabletsSold: number; prescriptions: number;
  gstCollected?: number; revenueExGst?: number; otherCosts?: number; marginKind?: "net" | "gross"; gstRegistered?: boolean; gstMissingLines?: number;
  byPayment: { cash: number; upi: number; insurance: number }; daily: { date: string; revenue: number }[];
};
type HsnInfo = { status: "ok" | "ambiguous" | "unknown" | "invalid" | "missing"; hsn: string; rate: number | null; hint: number | null; source: string | null; effectiveFrom: string | null; note: string | null; message: string };
type GstHist = { oldRate: number | null; newRate: number | null; source: string; reason: string | null; role: string | null; changedBy?: string | null; at: string };

// GST % and HSN code fields that work together: the HSN code identifies the GST rate and fills it in.
// Unclear or invalid HSN codes are never guessed: a warning asks for manual verification. A change away from the standard rate needs a reason (audited on the server).
function GstByHsn({ hsn, gst, reason, original, itemId, onChange }: {
  hsn: string; gst: string; reason: string; original: string; itemId?: string;
  onChange: (p: { hsn?: string; gst?: string; reason?: string }) => void;
}) {
  const [info, setInfo] = useState<HsnInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [hist, setHist] = useState<GstHist[] | null>(null);
  const autoRef = useRef("");
  const digits = hsn.replace(/[\s.\-]/g, "");
  useEffect(() => {
    if (!digits) {
      setInfo(null); setFailed(false);
      if (autoRef.current && gst === autoRef.current) { autoRef.current = ""; onChange({ gst: "" }); }
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      try { const r = await pm<HsnInfo>("/gst/lookup?hsn=" + encodeURIComponent(digits)); if (alive) { setInfo(r); setFailed(false); } }
      catch { if (alive) { setInfo(null); setFailed(true); } }
    }, 350);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digits]);
  useEffect(() => {
    if (!info) return;
    if (info.status === "ok" && info.rate !== null) {
      const v = String(info.rate);
      if (gst.trim() === "" || gst === autoRef.current) { autoRef.current = v; if (gst !== v) onChange({ gst: v }); }
    } else if (autoRef.current && gst === autoRef.current) { autoRef.current = ""; onChange({ gst: "" }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info]);
  const ok = !!info && info.status === "ok" && info.rate !== null;
  const nice = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
  const g = gst.trim();
  const differs = ok && g !== "" && Number(g) !== info!.rate;
  const needsReason = differs && g !== original.trim();
  return (
    <>
      <Fld label="HSN code (4-8 digits)" type="text" value={hsn} onChange={v => onChange({ hsn: v })} />
      <Fld label="GST %" type="number" value={gst} onChange={v => onChange({ gst: v })} />
      <div className="col-span-2 space-y-1.5 -mt-1">
        {!digits && <p className="text-xs text-gray-400">Enter the HSN code and the GST % is filled in automatically.</p>}
        {ok && !differs && <p className="text-xs text-emerald-700">Standard GST for HSN {info!.hsn} is {info!.rate}% (from {nice(info!.effectiveFrom)}). {info!.source}</p>}
        {ok && differs && (
          <p className="text-xs text-amber-700">Standard GST for HSN {info!.hsn} is {info!.rate}%, but {g}% is entered.{" "}
            <button type="button" className="underline" onClick={() => { autoRef.current = String(info!.rate); onChange({ gst: String(info!.rate), reason: "" }); }}>Use {info!.rate}%</button></p>
        )}
        {ok && info!.note && <p className="text-[11px] text-gray-500">{info!.note}</p>}
        {!!info && !ok && info.status !== "missing" && (
          <p className="text-xs text-amber-700">{info.message} {info.hint != null ? "(General rate then: " + info.hint + "%.)" : ""}</p>
        )}
        {failed && <p className="text-xs text-gray-500">Could not check the HSN rule right now. Enter the GST % manually.</p>}
        {needsReason && <Fld label="Reason for changing GST (required, kept in the audit log)" placeholder="e.g. notified life-saving drug, Nil rated" value={reason} onChange={v => onChange({ reason: v })} />}
        {itemId && (
          <div>
            <button type="button" className="text-xs text-teal-700 underline" onClick={async () => {
              if (hist) { setHist(null); return; }
              try { setHist(await pm<GstHist[]>("/inventory/" + encodeURIComponent(itemId) + "/gst-history")); } catch { setHist([]); }
            }}>{hist ? "Hide GST history" : "GST history"}</button>
            {hist && (hist.length === 0
              ? <p className="text-xs text-gray-500 mt-1">No GST changes recorded yet.</p>
              : <ul className="text-xs text-gray-600 space-y-0.5 mt-1">{hist.map((h, i) => (
                  <li key={i}>{new Date(h.at).toLocaleDateString("en-IN")} by {h.changedBy || h.role || "staff"}: {h.oldRate == null ? "not set" : h.oldRate + "%"} to {h.newRate}% ({h.source}){h.reason ? " - " + h.reason : ""}</li>
                ))}</ul>)}
          </div>
        )}
      </div>
    </>
  );
}

type GstRow = { id: string; name: string; brandName: string | null; hsn: string | null; status: HsnInfo["status"]; suggestedRate: number | null; message: string; note: string | null; currentRate?: number; setManually?: boolean; lastReason?: string | null };
type GstReview = { counts: { total: number; withRate: number; missing: number; missingFixable: number; missingManual: number; different: number }; missing: GstRow[]; different: GstRow[] };
function GstReviewModal({ onClose, onEdit }: { onClose: () => void; onEdit: (id: string) => void }) {
  const [d, setD] = useState<GstReview | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"missing" | "different">("missing");
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try {
      const r = await pm<GstReview>("/gst/review");
      setD(r); setErr("");
      const s: Record<string, boolean> = {};
      r.missing.forEach(x => { if (x.status === "ok") s[x.id] = true; }); // "differs" rows are never pre-ticked: the saved rate may be deliberate
      setSel(s);
    } catch (e: any) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const list = d ? (tab === "missing" ? d.missing : d.different) : [];
  const fixable = list.filter(x => x.status === "ok");
  const chosen = fixable.filter(x => sel[x.id]).map(x => x.id);
  async function apply() {
    if (!chosen.length) return;
    setBusy(true); setMsg(""); setErr("");
    try {
      const r = await pm<{ updated: number; skipped: { id: string; name?: string; reason: string }[] }>("/gst/bulk-apply", { method: "POST", body: JSON.stringify({ ids: chosen, kind: tab }) });
      setMsg(r.updated + " medicine" + (r.updated === 1 ? "" : "s") + " updated" + (r.skipped.length ? ", " + r.skipped.length + " skipped" : "") + ". Every change is saved in the GST audit log.");
      window.dispatchEvent(new Event("pharmacy-updated"));
      await load();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }
  const statusText = (x: GstRow) => x.status === "ok" ? "Rule: " + x.suggestedRate + "%" : x.status === "missing" ? "No HSN code - add it in Edit" : x.message;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-3 md:p-6 overflow-y-auto" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-4xl my-4 md:my-8" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 p-4 md:p-5 border-b border-gray-100">
          <div>
            <p className="font-semibold text-gray-900">GST check</p>
            <p className="text-xs text-gray-500">GST % is identified from each medicine's HSN code using the current GST rules. Unclear HSN codes are never guessed.</p>
          </div>
          <button type="button" onClick={onClose} className="px-2.5 py-1 text-sm rounded-md border border-gray-200 hover:bg-gray-50">Close</button>
        </div>
        <div className="p-4 md:p-5 space-y-3">
          {err && <p className="text-sm text-red-600">{err}</p>}
          {msg && <p className="text-sm text-emerald-700">{msg}</p>}
          {!d && !err && <p className="text-sm text-gray-500">Loading...</p>}
          {d && (
            <>
              <p className="text-sm text-gray-600">{d.counts.total} medicines: {d.counts.withRate} with GST %, {d.counts.missing} missing ({d.counts.missingFixable} can be filled from the HSN rule, {d.counts.missingManual} need manual entry), {d.counts.different} differ from the HSN rule.</p>
              <div className="flex gap-2">
                {([["missing", "Missing GST (" + d.counts.missing + ")"], ["different", "Differs from rule (" + d.counts.different + ")"]] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setTab(k)} className={"px-3 py-1.5 rounded-full text-sm border " + (tab === k ? "bg-teal-600 text-white border-teal-600" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>{l}</button>
                ))}
              </div>
              {tab === "different" && <p className="text-xs text-gray-500">These have a saved GST % that is not the current rule for their HSN. Some may be correct on purpose (for example a notified life-saving drug at 0%), so nothing is ticked for you. Tick only the ones that are wrong.</p>}
              <div className="overflow-x-auto rounded-lg border border-gray-100">
                <table className="w-full">
                  <thead className="bg-gray-50"><tr>
                    <th className={TH}><input type="checkbox" aria-label="Select all" checked={fixable.length > 0 && chosen.length === fixable.length}
                      onChange={e => { const s = { ...sel }; fixable.forEach(x => { s[x.id] = e.target.checked; }); setSel(s); }} /></th>
                    {["Medicine", "HSN", tab === "different" ? "Saved GST" : "Current", "GST rule", ""].map((h, i) => <th key={h + i} className={TH}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {list.map(x => (
                      <tr key={x.id} className="border-t border-gray-100">
                        <td className={TD}>{x.status === "ok" ? <input type="checkbox" checked={!!sel[x.id]} onChange={e => setSel(s => ({ ...s, [x.id]: e.target.checked }))} /> : null}</td>
                        <td className={TD + " font-medium min-w-[160px]"}>{x.name}{x.brandName ? <span className="block text-xs font-normal text-gray-400">{x.brandName}</span> : null}</td>
                        <td className={TD}>{x.hsn || <span className="text-gray-400">-</span>}</td>
                        <td className={TD}>{tab === "different" ? (x.currentRate ?? "-") + "%" : <span className="text-red-600 text-xs">missing</span>}</td>
                        <td className={TD + " text-xs " + (x.status === "ok" ? "text-emerald-700" : "text-amber-700") + " min-w-[220px]"}>
                          {statusText(x)}
                          {x.setManually && <span className="block text-gray-500">Set by hand{x.lastReason ? ": " + x.lastReason : ""}</span>}
                        </td>
                        <td className={TD}><button type="button" className="text-xs text-teal-700 underline whitespace-nowrap" onClick={() => onEdit(x.id)}>Edit</button></td>
                      </tr>
                    ))}
                    {list.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-sm text-gray-400">{tab === "missing" ? "No medicines are missing a GST %" : "Every saved GST % matches its HSN rule"}</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-gray-500">Use Edit on any row to set its HSN code or GST % by hand.</p>
                <button type="button" disabled={busy || chosen.length === 0} onClick={apply} className="px-3 py-2 rounded-md bg-teal-600 text-white text-sm disabled:opacity-50">{busy ? "Applying..." : "Apply rule to " + chosen.length + " selected"}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type MarginMed = { name: string; tablets: number; prescriptions: number; billed: number; gst: number; revenue: number; cost: number; otherCost: number; margin: number; marginPct: number | null; markupPct: number | null; kind: "net" | "gross"; gstMissing: boolean; soldPerTablet: number | null; costPerTablet: number | null; issue: "no_cost_price" | "no_revenue" | "below_cost" | null };
type MarginRx = { id: string; day: string; payment: string; medicines: number; billed: number; revenue: number; cost: number; otherCost: number; margin: number };
type MarginDetails = {
  from: string; to: string; gstRegistered: boolean;
  summary: { grossRevenue: number; gstCollected: number; revenueExGst: number; costOfGoods: number; otherCosts: number; netMargin: number; netMarginPct: number | null; markupPct: number | null; marginKind: "net" | "gross"; prescriptions: number; lossMedicines: number; missingCostPrice: number; otherCostMissingMedicines: number; gstMissingMedicines: number };
  medicines: MarginMed[]; prescriptions: MarginRx[];
};
const ISSUE_TEXT: Record<NonNullable<MarginMed["issue"]>, string> = {
  below_cost: "Sold below purchase cost",
  no_cost_price: "No purchase price saved (cost counted as \u20B90)",
  no_revenue: "No amount billed",
};
function MarginDetailsModal({ from, to, onClose }: { from: string; to: string; onClose: () => void }) {
  const [d, setD] = useState<MarginDetails | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"med" | "rx">("med");
  const [allCols, setAllCols] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setD(await pm<MarginDetails>("/revenue/margin-details?from=" + from + "&to=" + to)); setErr(""); }
    catch (e: any) { setErr(e.message); }
  }, [from, to]);
  useEffect(() => {
    load();
    const h = () => { load(); };
    window.addEventListener("pharmacy-updated", h);
    return () => window.removeEventListener("pharmacy-updated", h);
  }, [load]);
  const sm = d?.summary;
  async function zeroOther() {
    if (!sm) return;
    if (!window.confirm("Set 'other direct cost' to \u20B90 for the " + sm.otherCostMissingMedicines + " medicine(s) that have none entered?\n\nMedicines that already have an amount are not changed. You can still enter real amounts later in Inventory, Edit.")) return;
    setBusy(true);
    try { await pm("/inventory/other-cost-default", { method: "POST", body: JSON.stringify({}) }); window.dispatchEvent(new Event("pharmacy-updated")); await load(); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  }
  const neg = !!sm && sm.netMargin < 0;
  const word = sm && sm.marginKind === "gross" ? "Gross margin" : "Net margin";
  const pct = (v: number | null) => (v === null ? "N/A" : (Math.round(v * 10) / 10) + "%");
  const note = "text-xs min-w-[170px] ";
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-3 md:p-6 overflow-y-auto" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-6xl my-4 md:my-8" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 p-4 md:p-5 border-b border-gray-100">
          <div>
            <p className="font-semibold text-gray-900">{word} details</p>
            <p className="text-xs text-gray-500">{from === to ? from : from + " to " + to}</p>
          </div>
          <button type="button" onClick={onClose} className="px-2.5 py-1 text-sm rounded-md border border-gray-200 hover:bg-gray-50">Close</button>
        </div>
        <div className="p-4 md:p-5 space-y-4">
          {err && <p className="text-sm text-red-600">{err}</p>}
          {!d && !err && <p className="text-sm text-gray-500">Loading...</p>}
          {d && sm && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
                {[
                  ["Billed" + (d.gstRegistered ? " (incl. GST)" : ""), inr(sm.grossRevenue), "text-gray-900"],
                  ["GST collected", d.gstRegistered ? inr(sm.gstCollected) : "-", "text-gray-900"],
                  ["Revenue" + (d.gstRegistered ? " excl. GST" : ""), inr(sm.revenueExGst), "text-teal-700"],
                  ["Purchase cost", inr(sm.costOfGoods), "text-gray-900"],
                  ["Other direct costs", inr(sm.otherCosts), "text-gray-900"],
                  [word, inr(sm.netMargin), neg ? "text-red-600" : "text-emerald-700"],
                  [word + " %", pct(sm.netMarginPct), neg ? "text-red-600" : "text-emerald-700"],
                ].map(([l, v, c]) => (
                  <div key={l} className="rounded-lg border border-gray-100 p-3"><p className="text-xs text-gray-500">{l}</p><p className={"text-base font-bold " + c}>{v}</p></div>
                ))}
              </div>
              <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2.5 text-xs text-gray-600 space-y-0.5">
                <p><b>Profit</b> = revenue{d.gstRegistered ? " excluding GST" : ""} − purchase cost{d.gstRegistered ? " excluding GST" : ""} − other direct costs. <b>{word} %</b> = profit ÷ revenue × 100 (markup % = profit ÷ cost, shown per medicine).</p>
                {d.gstRegistered
                  ? <p>GST collected from customers belongs to the government, so it is taken out of revenue. GST paid to suppliers is recoverable, so it is taken out of purchase prices that include GST. Neither is counted twice.</p>
                  : <p>This pharmacy is not set up as GST-registered, so GST is not taken out of revenue and GST paid on purchases is counted as cost. If it is registered, set the GST type on the GST Invoice page.</p>}
                <p>Purchase discounts saved in Inventory are already deducted from cost. Selling discounts are already in the billed amount.</p>
              </div>
              {(neg || sm.lossMedicines > 0) && (
                <div className="rounded-lg border border-red-200 bg-red-50 text-red-800 px-3 py-2.5 text-sm space-y-1">
                  {neg && <p>The margin is negative: the cost of the medicines sold ({inr(sm.costOfGoods + sm.otherCosts)}) is more than the revenue ({inr(sm.revenueExGst)}).</p>}
                  {sm.lossMedicines > 0 && <p>{sm.lossMedicines} medicine{sm.lossMedicines === 1 ? " was" : "s were"} sold below cost. They are listed first below. Check the selling price entered at billing, or the purchase price saved in Inventory.</p>}
                </div>
              )}
              {(sm.missingCostPrice > 0 || sm.marginKind === "gross" || sm.gstMissingMedicines > 0) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2.5 text-sm space-y-1.5">
                  <p className="text-xs font-medium uppercase tracking-wide text-amber-700">To make this more accurate</p>
                  {sm.missingCostPrice > 0 && <p>{sm.missingCostPrice} medicine{sm.missingCostPrice === 1 ? " has" : "s have"} no purchase price saved, so its cost is counted as {"\u20B9"}0 and the real margin is lower than shown.</p>}
                  {sm.gstMissingMedicines > 0 && <p>GST % is missing for {sm.gstMissingMedicines} medicine{sm.gstMissingMedicines === 1 ? "" : "s"}, so their GST could not be taken out of revenue. Use <b>GST check</b> in Inventory to fill it in.</p>}
                  {sm.marginKind === "gross" && (
                    <div className="space-y-1">
                      <p>This is a <b>gross margin</b>: other direct costs (packing, handling and similar) are not entered for {sm.otherCostMissingMedicines} medicine{sm.otherCostMissingMedicines === 1 ? "" : "s"}. If you do not track such costs, you can set them to {"\u20B9"}0 in one step and this becomes a net margin.</p>
                      <button type="button" disabled={busy} onClick={zeroOther} className="px-3 py-1.5 rounded-md border border-amber-300 bg-white text-amber-900 text-sm hover:bg-amber-100 disabled:opacity-50">{busy ? "Saving..." : "I have no other direct costs: set to \u20B90"}</button>
                    </div>
                  )}
                </div>
              )}
              <div className="flex gap-2">
                {([["med", "By medicine"], ["rx", "By prescription"]] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setTab(k)} className={"px-3 py-1.5 rounded-full text-sm border " + (tab === k ? "bg-teal-600 text-white border-teal-600" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>{l}</button>
                ))}
                {tab === "med" && <button type="button" onClick={() => setAllCols(v => !v)} className="ml-auto text-xs text-teal-700 underline">{allCols ? "Show fewer columns" : "Show all columns (GST, other cost, markup)"}</button>}
              </div>
              {tab === "med" ? (
                <div className="overflow-x-auto rounded-lg border border-gray-100">
                  <table className="w-full">
                    <thead className="bg-gray-50"><tr>
                      {["Medicine", "Tablets sold", d.gstRegistered ? "Billed (incl. GST)" : "Billed", ...(d.gstRegistered && allCols ? ["GST"] : []), d.gstRegistered ? "Revenue excl. GST" : "Revenue", "Purchase cost", ...(allCols ? ["Other cost"] : []), "Margin", "Margin %", ...(allCols ? ["Markup %"] : []), "Note"].map(h => <th key={h} className={TH}>{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {d.medicines.map((m, i) => (
                        <tr key={i} className={"border-t border-gray-100 " + (m.margin < 0 ? "bg-red-50/60" : "")}>
                          <td className={TD + " font-medium min-w-[160px]"}>{m.name}</td>
                          <td className={TD}>{m.tablets}</td>
                          <td className={TD}>{inr(m.billed)}</td>
                          {d.gstRegistered && allCols && <td className={TD}>{m.gstMissing ? <span className="text-amber-700" title="GST % missing">?</span> : inr(m.gst)}</td>}
                          <td className={TD}>{inr(m.revenue)}</td>
                          <td className={TD}>{inr(m.cost)}</td>
                          {allCols && <td className={TD}>{m.kind === "net" ? inr(m.otherCost) : <span className="text-gray-400" title="Not entered">-</span>}</td>}
                          <td className={TD + " font-semibold " + (m.margin < 0 ? "text-red-600" : "text-emerald-700")}>{inr(m.margin)}{m.kind === "gross" && <span className="block text-[10px] font-normal text-gray-400">gross</span>}</td>
                          <td className={TD}>{pct(m.marginPct)}</td>
                          {allCols && <td className={TD}>{pct(m.markupPct)}</td>}
                          <td className={TD + " " + note + (m.issue === "below_cost" ? "text-red-600" : "text-amber-700")}>
                            {m.issue ? ISSUE_TEXT[m.issue] : ""}
                            {m.issue === "below_cost" && m.soldPerTablet !== null && m.costPerTablet !== null ? " (" + rs(m.soldPerTablet) + " per tablet, cost " + rs(m.costPerTablet) + ")" : ""}
                          </td>
                        </tr>
                      ))}
                      {d.medicines.length === 0 && <tr><td colSpan={12} className="px-3 py-8 text-center text-sm text-gray-400">No medicines were handed over in this period</td></tr>}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-gray-100">
                  <table className="w-full">
                    <thead className="bg-gray-50"><tr>
                      {["Date", "Prescription", "Medicines", "Payment", d.gstRegistered ? "Billed (incl. GST)" : "Billed", d.gstRegistered ? "Revenue excl. GST" : "Revenue", "Purchase cost", "Other cost", "Margin"].map(h => <th key={h} className={TH}>{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {d.prescriptions.map(r => (
                        <tr key={r.id} className={"border-t border-gray-100 " + (r.margin < 0 ? "bg-red-50/60" : "")}>
                          <td className={TD + " whitespace-nowrap"}>{r.day}</td>
                          <td className={TD + " text-xs text-gray-500"}>{String(r.id).slice(-8)}</td>
                          <td className={TD}>{r.medicines}</td>
                          <td className={TD + " capitalize"}>{r.payment}</td>
                          <td className={TD}>{inr(r.billed)}</td>
                          <td className={TD}>{inr(r.revenue)}</td>
                          <td className={TD}>{inr(r.cost)}</td>
                          <td className={TD}>{inr(r.otherCost)}</td>
                          <td className={TD + " font-semibold " + (r.margin < 0 ? "text-red-600" : "text-emerald-700")}>{inr(r.margin)}</td>
                        </tr>
                      ))}
                      {d.prescriptions.length === 0 && <tr><td colSpan={9} className="px-3 py-8 text-center text-sm text-gray-400">No prescriptions in this period</td></tr>}
                    </tbody>
                  </table>
                  {sm.prescriptions > d.prescriptions.length && <p className="text-xs text-gray-500 px-3 py-2">Showing the latest {d.prescriptions.length} of {sm.prescriptions} prescriptions.</p>}
                </div>
              )}
              <p className="text-xs text-gray-500">Prescriptions billed to an admitted patient's IP bill are counted in the IP bill, not here.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function PharmRevenue() {
  const hid = useHid();
  const { range, ui } = useRange();
  const [d, setD] = useState<Rev | null>(null);
  const [err, setErr] = useState("");
  const [showMargin, setShowMargin] = useState(false);
  useLive(async () => {
    try { setD(await pm<Rev>("/revenue?from=" + range.from + "&to=" + range.to)); setErr(""); }
    catch (e: any) { setErr(e.message); }
  }, [hid, range.from, range.to]);
  return (
    <Shell title="Pharmacy Revenue" subtitle="Earnings, margin and payment modes. Updates live when medicines are handed over.">
      {ui}
      {err && <p className="text-sm text-red-600">{err}</p>}
      {d && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Gross revenue" value={inr(d.grossRevenue)} sub={d.prescriptions + " prescriptions" + (d.gstRegistered && d.revenueExGst != null ? " \u00B7 " + inr(d.revenueExGst) + " excl. GST" : "")} color="text-teal-700" />
            <Stat label="Cost of goods" value={inr(d.costOfGoods)} sub={d.costOfGoods === 0 ? "Add purchase prices in Inventory" : (d.gstRegistered ? "excl. recoverable GST" : undefined)} />
            <Stat label={d.marginKind === "gross" ? "Gross margin" : "Net margin"} value={inr(d.netMargin)} sub={(d.netMarginPct == null ? "N/A" : (Math.round(d.netMarginPct * 10) / 10) + "%") + (d.gstRegistered ? " of revenue excl. GST" : " of revenue")} color={d.netMargin < 0 ? "text-red-600" : "text-emerald-700"} onClick={() => setShowMargin(true)} hint="Click to see details" />
            <Stat label="Tablets sold" value={String(d.tabletsSold)} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <div className="flex items-baseline justify-between mb-3">
              <p className="text-sm font-semibold text-gray-800">Revenue per day</p>
              <p className="text-xs text-gray-500">{d.daily.length} day{d.daily.length === 1 ? "" : "s"}</p>
            </div>
            {d.daily.length > 1 ? (
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer>
                  <BarChart data={d.daily.map(x => ({ date: x.date.slice(8) + "/" + x.date.slice(5, 7), revenue: x.revenue }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#6b7280" }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "#6b7280" }} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => "\u20b9" + (v >= 1000 ? Math.round(v / 100) / 10 + "k" : v)} />
                    <Tooltip formatter={(v: any) => inr(Number(v))} cursor={{ fill: "#f0fdfa" }} />
                    <Bar dataKey="revenue" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-gray-500 py-8 text-center">The daily trend appears when the selected range covers more than one day. Pick a longer range above.</p>
            )}
          </div>
        </>
      )}
      {showMargin && <MarginDetailsModal from={range.from} to={range.to} onClose={() => setShowMargin(false)} />}
    </Shell>
  );
}

// ── 2. Inventory ─────────────────────────────────────────────────────────────
type InvStatus = "ok" | "low_stock" | "out_of_stock" | "expiring_soon" | "expired";
type Inv = {
  id: string; name: string; brandName?: string | null; quantity: number; packSize: number; packUnit?: string | null; tabletsAvailable: number; reorderLevel: number;
  purchasePrice: number | null; sellingPrice: number | null; supplier: string | null; batchNo: string | null; batches?: { batchNo: string | null; expiryDate: string | null; tablets: number; supplier: string | null }[]; medCategory: string | null;
  expiryDate: string | null; location: string | null; status: InvStatus;
  stripsPerBox?: number | null; tabletsPerBox?: number | null; schedule?: string; gstPercent?: number | null; hsnCode?: string | null;
  otherDirectCost?: number | null; purchaseDiscountPct?: number | null; purchaseIncludesGst?: boolean;
  margin?: { amount: number; pct: number | null; markupPct: number | null; kind: "net" | "gross"; gstMissing: boolean; revenue: number; cost: number; otherCost: number } | null;
  breakdown?: { boxes: number; strips: number; tablets: number };
};
const MED_CATEGORIES = ["Tablet", "Capsule", "Syrup/Tonic", "Injection", "Oil", "Ointment/Cream", "Drops", "Powder", "Others"];
const ADD_CUSTOM = "__add_custom__";
function CategoryPicker({ value, onChange, options, allowBlank = false }: { value: string; onChange: (v: string) => void; options: string[]; allowBlank?: boolean }) {
  const [custom, setCustom] = useState(false);
  const opts = value && !custom && !options.includes(value) ? [...options, value] : options;
  return (
    <label className="block text-sm text-gray-600">Category
      <select value={custom ? ADD_CUSTOM : value}
        onChange={e => {
          if (e.target.value === ADD_CUSTOM) { setCustom(true); onChange(""); }
          else { setCustom(false); onChange(e.target.value); }
        }}
        className="mt-1 w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm bg-white">
        {allowBlank && <option value="">Select category</option>}
        {opts.map(c => <option key={c} value={c}>{c}</option>)}
        <option value={ADD_CUSTOM}>+ Add custom category...</option>
      </select>
      {custom && (
        <input value={value} onChange={e => onChange(e.target.value)} maxLength={40} placeholder="Type new category name"
          className="mt-2 w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm" />
      )}
    </label>
  );
}
const STATUS_UI: Record<InvStatus, [string, string]> = {
  ok: ["In stock", "bg-emerald-50 text-emerald-700"],
  low_stock: ["Low stock", "bg-amber-50 text-amber-700"],
  out_of_stock: ["Out of stock", "bg-red-50 text-red-700"],
  expiring_soon: ["Expiring soon", "bg-orange-50 text-orange-700"],
  expired: ["Expired", "bg-red-100 text-red-800"],
};
const nOrNaN = (s: string) => (String(s ?? "").trim() === "" ? NaN : Number(s));
const rs = (n: number) => "\u20B9" + n.toFixed(2);
const fmtQty = (n: number) => String(Math.round((Number(n) || 0) * 100) / 100);
const unitWord = (r: Inv, n: number) => { if (r.packUnit) return n === 1 ? r.packUnit : r.packUnit + "s"; const L = packLabels(r.medCategory); return n === 1 ? L.s : L.ss; };
function availText(r: Inv): string {
  if (r.stripsPerBox && r.breakdown) return stockText(r);
  const c = String(r.medCategory || "Tablet");
  if ((c === "Tablet" || c === "Capsule") && r.packSize > 1) return r.tabletsAvailable + " " + packLabels(r.medCategory).u;
  return "";
}
const SCHEDULE_OPTS: [string, string][] = [["none", "Normal (no schedule)"], ["H", "Schedule H"], ["H1", "Schedule H1"], ["X", "Schedule X"]];
function stockText(r: Inv): string {
  if (!r.stripsPerBox || !r.breakdown) return "packing not set";
  const L = packLabels(r.medCategory); return r.breakdown.boxes + " box, " + r.breakdown.strips + " " + L.s + ", " + r.breakdown.tablets + " " + L.us;
}
function Fld({ label, value, onChange, type = "text", placeholder }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string }) {
  return (
    <label className="block text-sm text-gray-600">{label}
      {type === "date"
        ? <div className="mt-1"><DateInput className="w-full" value={value} onChange={e => onChange(e.target.value)} /></div>
        : <input type={type} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)}
            className="mt-1 w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm" />}
    </label>
  );
}
function ScheduleSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm text-gray-600">Schedule
      <select value={value} onChange={e => onChange(e.target.value)} className="mt-1 w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm bg-white">
        {SCHEDULE_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
function packLabels(cat?: string | null) {
  const c = String(cat || "Tablet");
  const mk = (s: string, ss: string, u: string, us: string, perStrip: string, perBox: string) => ({ s, ss, u, us, perStrip, perBox });
  if (c === "Syrup/Tonic" || c === "Oil" || c === "Drops") return mk("bottle", "bottles", "ml", "ml", "Volume per bottle (ml)", "Bottles per box");
  if (c === "Injection") return mk("vial", "vials", "ml", "ml", "Volume per vial (ml)", "Vials per box");
  if (c === "Ointment/Cream") return mk("tube", "tubes", "grams", "g", "Grams per tube", "Tubes per box");
  if (c === "Powder") return mk("sachet", "sachets", "grams", "g", "Grams per sachet", "Sachets per box");
  if (c === "Capsule") return mk("strip", "strips", "capsules", "cap", "Capsules per strip", "Strips per box");
  if (c === "Others") return mk("pack", "packs", "units", "unit", "Units per pack", "Packs per box");
  return mk("strip", "strips", "tablets", "tab", "Tablets per strip", "Strips per box");
}

function PackPreview({ cat, tps, spb, mrp, pbox, boxes = "", strips = "", tablets = "" }: { cat?: string; tps: string; spb: string; mrp: string; pbox: string; boxes?: string; strips?: string; tablets?: string }) {
  const t = nOrNaN(tps), s = nOrNaN(spb), m = nOrNaN(mrp), p = nOrNaN(pbox);
  const L = packLabels(cat);
  if (!(t >= 1) || !(s >= 1)) return <p className="text-xs text-gray-400">Enter {L.perStrip.toLowerCase()} and {L.perBox.toLowerCase()} to see the calculation.</p>;
  const perBox = t * s;
  const mrpTab = m >= 0 ? m / t : NaN;
  const costTab = p >= 0 ? p / s / t : NaN;
  const margin = mrpTab > 0 && costTab >= 0 ? ((mrpTab - costTab) / mrpTab) * 100 : NaN;
  const recv = (Number(boxes) || 0) * perBox + (Number(strips) || 0) * t + (Number(tablets) || 0);
  return (
    <div className="rounded-lg bg-teal-50 border border-teal-100 px-3 py-2 text-xs text-teal-900 space-y-0.5">
      <p>1 box = {s} {L.ss} x {t} {L.u} = <b>{perBox}</b> {L.u}</p>
      {Number.isFinite(mrpTab) && <p>MRP per {L.us}: <b>{rs(mrpTab)}</b></p>}
      {Number.isFinite(costTab) && <p>Cost per {L.us}: <b>{rs(costTab)}</b>{Number.isFinite(margin) && <> | margin <b>{margin.toFixed(0)}%</b></>}</p>}
      {Number.isFinite(costTab) && Number.isFinite(mrpTab) && costTab > mrpTab && <p className="text-red-600">Purchase price is higher than MRP. Please check the box price.</p>}
      {recv > 0 && <p>Stock being added: <b>{recv}</b> tablets</p>}
    </div>
  );
}
export function PharmInventory({ readOnly = false, iconActions = false }: { readOnly?: boolean; iconActions?: boolean }) {
  const hid = useHid();
  const [rows, setRows] = useState<Inv[]>([]);
  const [cats, setCats] = useState<string[]>(MED_CATEGORIES);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [flt, setFlt] = useState("all");
  const [brandFlt, setBrandFlt] = useState("all");
  const [gstOpen, setGstOpen] = useState(false);
  const [edit, setEdit] = useState<Inv | null>(null);
  const [f, setF] = useState({ batchNo: "", expiryDate: "", supplier: "", location: "", sellingPrice: "", packSize: "1", medCategory: "", brandName: "" });
  const [saving, setSaving] = useState(false);
  const [stock, setStock] = useState<Inv | null>(null);
  const [sMode, setSMode] = useState<"add" | "set">("add");
  const [sQty, setSQty] = useState("");
  const [sReason, setSReason] = useState("");
  const [sErr, setSErr] = useState("");
  const BLANK = { name: "", brandName: "", medCategory: "Tablet", hsnCode: "", tabletsPerStrip: "", stripsPerBox: "", mrpStrip: "", purchaseBox: "", schedule: "none", gstPercent: "", purchaseDiscountPct: "", otherDirectCost: "", purchaseIncludesGst: true, gstReason: "", reorderLevel: "", location: "", supplier: "", boxes: "", strips: "", tablets: "", batchNo: "", expiryDate: "", invoiceNo: "" };
  const [adding, setAdding] = useState(false);
  const [nf, setNf] = useState(BLANK);
  const [nErr, setNErr] = useState("");
  const [eErr, setEErr] = useState("");
  const [pf, setPf] = useState({ tabletsPerStrip: "", stripsPerBox: "", mrpStrip: "", purchaseBox: "", schedule: "none", gstPercent: "", purchaseDiscountPct: "", otherDirectCost: "", purchaseIncludesGst: true, gstReason: "", hsnCode: "", reorderLevel: "" });
  const [rc, setRc] = useState<Inv | null>(null);
  const [rf, setRf] = useState({ boxes: "", strips: "", tablets: "", batchNo: "", expiryDate: "", supplier: "", invoiceNo: "", mrpStrip: "", purchaseBox: "" });
  const [rErr, setRErr] = useState("");
  const [rm, setRm] = useState<Inv | null>(null);
  const [rmReason, setRmReason] = useState("");
  const [rmErr, setRmErr] = useState("");
  const [so, setSo] = useState<Inv | null>(null);
  const [soQty, setSoQty] = useState("");
  const [soReason, setSoReason] = useState("");
  const [soErr, setSoErr] = useState("");
  const [hist, setHist] = useState<Inv | null>(null);
  const [histRows, setHistRows] = useState<Array<{ id: string; type: string; quantity: number; reason: string | null; created_at: string }>>([]);
  const [histLoading, setHistLoading] = useState(false);
  async function openHistory(r: Inv) {
    setHist(r); setHistLoading(true);
    try { setHistRows(await pm<any[]>("/inventory/" + r.id + "/history")); } catch (_) { setHistRows([]); }
    setHistLoading(false);
  }
  async function saveStockOut() {
    if (!so) return;
    const n = Number(soQty);
    if (!(n > 0) || n > so.tabletsAvailable) { setSoErr("Enter a number between 1 and " + so.tabletsAvailable); return; }
    if (!soReason.trim()) { setSoErr("Reason is required"); return; }
    setSaving(true); setSoErr("");
    try {
      await pm("/inventory/" + so.id + "/stock", { method: "POST", body: JSON.stringify({ mode: "set", tablets: so.tabletsAvailable - n, reason: soReason.trim() }) });
      setSo(null);
      setRows(await pm<Inv[]>("/inventory"));
    } catch (e: any) { setSoErr(e.message); }
    setSaving(false);
  }
  useLive(async () => {
    try { setRows(await pm<Inv[]>("/inventory")); setErr(""); } catch (e: any) { setErr(e.message); }
    try { setCats(await pm<string[]>("/inventory-categories")); } catch (_) { /* keep current list */ }
  }, [hid]);
  const alerts = rows.filter(r => r.status !== "ok");
  const catOptions = Array.from(new Set([...cats, ...rows.map(r => r.medCategory).filter((c): c is string => !!c)]));
  const brandOptions = Array.from(new Set(rows.map(r => (r.brandName || "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
  const shown = rows.filter(r => {
    const term = q.trim().toLowerCase();
    const okSearch = !term || r.name.toLowerCase().includes(term) || (r.brandName || "").toLowerCase().includes(term);
    const okBrand = brandFlt === "all" || (brandFlt === "__none__" ? !(r.brandName || "").trim() : (r.brandName || "").trim() === brandFlt);
    return (flt === "all" || r.status === flt) && okSearch && okBrand;
  });
  function openEdit(r: Inv) {
    setEdit(r); setEErr("");
    setF({ batchNo: r.batchNo || "", expiryDate: r.expiryDate || "", supplier: r.supplier || "", location: r.location || "", sellingPrice: r.sellingPrice == null ? "" : String(r.sellingPrice), packSize: String(r.packSize || 1), medCategory: r.medCategory || "", brandName: r.brandName || "" });
    setPf({
      tabletsPerStrip: String(r.packSize || 1),
      stripsPerBox: r.stripsPerBox ? String(r.stripsPerBox) : "",
      mrpStrip: r.sellingPrice == null ? "" : String(r.sellingPrice),
      purchaseBox: r.purchasePrice != null && r.stripsPerBox ? String(Math.round(r.purchasePrice * r.stripsPerBox * 100) / 100) : "",
      schedule: r.schedule || "none",
      gstPercent: r.gstPercent == null ? "" : String(r.gstPercent),
      purchaseDiscountPct: r.purchaseDiscountPct == null ? "" : String(r.purchaseDiscountPct),
      otherDirectCost: r.otherDirectCost == null ? "" : String(r.otherDirectCost),
      purchaseIncludesGst: r.purchaseIncludesGst !== false,
      gstReason: "",
      hsnCode: r.hsnCode || "",
      reorderLevel: String(r.reorderLevel ?? ""),
    });
  }
  function openReceive(r: Inv) {
    setRc(r); setRErr("");
    setRf({ boxes: "", strips: "", tablets: "", batchNo: "", expiryDate: "", supplier: r.supplier || "", invoiceNo: "",
      mrpStrip: r.sellingPrice == null ? "" : String(r.sellingPrice),
      purchaseBox: r.purchasePrice != null && r.stripsPerBox ? String(Math.round(r.purchasePrice * r.stripsPerBox * 100) / 100) : "" });
  }  async function saveStock() {
    if (!stock) return;
    const n = Number(sQty);
    if (sQty.trim() === "" || !(n >= 0) || (sMode === "add" && !(n > 0))) { setSErr("Enter a valid number of tablets"); return; }
    setSaving(true); setSErr("");
    try {
      await pm("/inventory/" + stock.id + "/stock", { method: "POST", body: JSON.stringify({ mode: sMode, tablets: n, reason: sReason }) });
      setStock(null);
      setRows(await pm<Inv[]>("/inventory"));
    } catch (e: any) { setSErr(e.message); }
    setSaving(false);
  }
  async function saveNew() {
    const name = nf.name.trim();
    const tps = nOrNaN(nf.tabletsPerStrip), spb = nOrNaN(nf.stripsPerBox), mrp = nOrNaN(nf.mrpStrip), pbox = nOrNaN(nf.purchaseBox), gst = nOrNaN(nf.gstPercent);
    const opening = (Number(nf.boxes) || 0) * (spb || 0) * (tps || 0) + (Number(nf.strips) || 0) * (tps || 0) + (Number(nf.tablets) || 0);
    if (!name) { setNErr("Medicine name is required"); return; }
    if (nf.brandName.trim().length > 100) { setNErr("Brand name must be 100 characters or less"); return; }
    if (!Number.isInteger(tps) || tps < 1) { setNErr(packLabels(nf.medCategory).perStrip + " must be a whole number of 1 or more"); return; }
    if (!Number.isInteger(spb) || spb < 1) { setNErr(packLabels(nf.medCategory).perBox + " must be a whole number of 1 or more"); return; }
    if (!(mrp >= 0)) { setNErr("MRP per " + packLabels(nf.medCategory).s + " is required"); return; }
    if (nf.purchaseBox.trim() !== "" && !(pbox >= 0)) { setNErr("Invalid purchase price per box"); return; }
    if (nf.gstPercent.trim() !== "" && !(gst >= 0 && gst <= 40)) { setNErr("GST percent must be between 0 and 40"); return; }
    if (nf.purchaseDiscountPct.trim() !== "" && !(Number(nf.purchaseDiscountPct) >= 0 && Number(nf.purchaseDiscountPct) <= 100)) { setNErr("Purchase discount must be between 0 and 100"); return; }
    if (nf.otherDirectCost.trim() !== "" && !(Number(nf.otherDirectCost) >= 0)) { setNErr("Other direct cost must be 0 or more"); return; }
    if (nf.hsnCode.trim() !== "" && !/^[0-9]{4,8}$/.test(nf.hsnCode.replace(/[\s.]/g, ""))) { setNErr("HSN code must be 4 to 8 digits"); return; }
    if (opening > 0 && (!nf.batchNo.trim() || !nf.expiryDate)) { setNErr("Batch number and expiry date are required when adding opening stock"); return; }
    if (nf.gstPercent.trim() !== "" && nf.hsnCode.trim() !== "" && !nf.gstReason.trim()) {
      try {
        const rl = await pm<HsnInfo>("/gst/lookup?hsn=" + encodeURIComponent(nf.hsnCode.replace(/[\s.]/g, "")));
        if (rl.status === "ok" && rl.rate !== null && gst !== rl.rate) {
          setNErr("GST " + gst + "% differs from the standard " + rl.rate + "% for this HSN. Enter the reason under the GST field, or use " + rl.rate + "%.");
          return;
        }
      } catch { /* the server checks again */ }
    }
    setSaving(true); setNErr("");
    let newId = "";
    try {
      const created = await pm<{ ok: boolean; id: string }>("/inventory", { method: "POST", body: JSON.stringify({
        name, brandName: nf.brandName.trim() || undefined, packSize: tps, medCategory: nf.medCategory || undefined, openingTablets: 0,
        reorderLevel: nf.reorderLevel === "" ? undefined : Number(nf.reorderLevel),
        purchasePrice: nf.purchaseBox.trim() === "" ? undefined : pbox / spb, sellingPrice: mrp,
        supplier: nf.supplier || undefined, location: nf.location || undefined,
      }) });
      newId = created.id;
      await pm("/inventory/" + newId + "/packing", { method: "POST", body: JSON.stringify({
        tabletsPerStrip: tps, stripsPerBox: spb, mrpStrip: mrp,
        purchaseBox: nf.purchaseBox.trim() === "" ? undefined : pbox, schedule: nf.schedule,
        gstPercent: nf.gstPercent.trim() === "" ? undefined : gst,
        hsnCode: nf.hsnCode.replace(/[\s.]/g, "") || undefined,
        purchaseDiscountPct: nf.purchaseDiscountPct.trim(), otherDirectCost: nf.otherDirectCost.trim(), purchaseIncludesGst: nf.purchaseIncludesGst, gstReason: nf.gstReason.trim(),
      }) });
      if (opening > 0) {
        await pm("/inventory/" + newId + "/receive", { method: "POST", body: JSON.stringify({
          boxes: Number(nf.boxes) || 0, strips: Number(nf.strips) || 0, tablets: Number(nf.tablets) || 0,
          batchNo: nf.batchNo.trim(), expiryDate: nf.expiryDate,
          supplier: nf.supplier || undefined, invoiceNo: nf.invoiceNo || undefined,
        }) });
      }
      setAdding(false);
    } catch (e: any) {
      setNErr(newId ? "The medicine was created, but a later step failed: " + e.message + ". Close this window, then use Edit or Receive stock on it." : e.message);
    }
    try { setRows(await pm<Inv[]>("/inventory")); } catch (_) { /* keep current list */ }
    setSaving(false);
  }
  async function removeMed() {
    if (!rm) return;
    setSaving(true); setRmErr("");
    try {
      await pm("/inventory/" + rm.id, { method: "DELETE", body: JSON.stringify({ reason: rmReason.trim() }) });
      setRm(null);
      setRows(await pm<Inv[]>("/inventory"));
    } catch (e: any) { setRmErr(e.message); }
    setSaving(false);
  }
  async function saveReceive() {
    if (!rc) return;
    const b = Number(rf.boxes) || 0, s = Number(rf.strips) || 0, t = Number(rf.tablets) || 0;
    if (b + s + t <= 0) { setRErr("Enter the boxes, strips or tablets received"); return; }
    if (!rf.batchNo.trim()) { setRErr("Batch number is required"); return; }
    if (!rf.expiryDate) { setRErr("Expiry date is required"); return; }
    setSaving(true); setRErr("");
    try {
      await pm("/inventory/" + rc.id + "/receive", { method: "POST", body: JSON.stringify({
        boxes: b, strips: s, tablets: t, batchNo: rf.batchNo.trim(), expiryDate: rf.expiryDate,
        supplier: rf.supplier || undefined, invoiceNo: rf.invoiceNo || undefined,
        mrpStrip: rf.mrpStrip.trim() === "" ? undefined : Number(rf.mrpStrip),
        purchaseBox: rf.purchaseBox.trim() === "" ? undefined : Number(rf.purchaseBox),
      }) });
      setRc(null);
      setRows(await pm<Inv[]>("/inventory"));
    } catch (e: any) { setRErr(e.message); }
    setSaving(false);
  }
  async function save() {
    if (!edit) return;
    const tps = nOrNaN(pf.tabletsPerStrip), spb = nOrNaN(pf.stripsPerBox), mrp = nOrNaN(pf.mrpStrip), pbox = nOrNaN(pf.purchaseBox), gst = nOrNaN(pf.gstPercent);
    if (f.brandName.trim().length > 100) { setEErr("Brand name must be 100 characters or less"); return; }
    if (!Number.isInteger(tps) || tps < 1) { setEErr(packLabels(f.medCategory).perStrip + " must be a whole number of 1 or more"); return; }
    if (!Number.isInteger(spb) || spb < 1) { setEErr(packLabels(f.medCategory).perBox + " must be a whole number of 1 or more"); return; }
    if (!(mrp >= 0)) { setEErr("MRP per " + packLabels(f.medCategory).s + " is required"); return; }
    if (pf.purchaseBox.trim() !== "" && !(pbox >= 0)) { setEErr("Invalid purchase price per box"); return; }
    if (pf.gstPercent.trim() !== "" && !(gst >= 0 && gst <= 40)) { setEErr("GST percent must be between 0 and 40"); return; }
    if (pf.purchaseDiscountPct.trim() !== "" && !(Number(pf.purchaseDiscountPct) >= 0 && Number(pf.purchaseDiscountPct) <= 100)) { setEErr("Purchase discount must be between 0 and 100"); return; }
    if (pf.otherDirectCost.trim() !== "" && !(Number(pf.otherDirectCost) >= 0)) { setEErr("Other direct cost must be 0 or more"); return; }
    if (pf.hsnCode.trim() !== "" && !/^[0-9]{4,8}$/.test(pf.hsnCode.replace(/[\s.]/g, ""))) { setEErr("HSN code must be 4 to 8 digits"); return; }
    if (pf.reorderLevel.trim() !== "" && !(Number(pf.reorderLevel) >= 0)) { setEErr("Reorder level must be 0 or more"); return; }
    setSaving(true); setEErr("");
    try {
      await pm("/inventory/" + edit.id + "/meta", {
        method: "PATCH",
        body: JSON.stringify({
          batchNo: f.batchNo || undefined, expiryDate: f.expiryDate || undefined,
          supplier: f.supplier || undefined, location: f.location.trim(), medCategory: f.medCategory || undefined,
          brandName: f.brandName.trim(),
        }),
      });
      await pm("/inventory/" + edit.id + "/packing", { method: "POST", body: JSON.stringify({
        tabletsPerStrip: tps, stripsPerBox: spb, mrpStrip: mrp,
        purchaseBox: pf.purchaseBox.trim() === "" ? undefined : pbox, schedule: pf.schedule,
        gstPercent: pf.gstPercent.trim() === "" ? undefined : gst,
        hsnCode: pf.hsnCode.replace(/[\s.]/g, ""),
        purchaseDiscountPct: pf.purchaseDiscountPct.trim(), otherDirectCost: pf.otherDirectCost.trim(), purchaseIncludesGst: pf.purchaseIncludesGst, gstReason: pf.gstReason.trim(),
        reorderLevel: pf.reorderLevel.trim() === "" ? undefined : Number(pf.reorderLevel),
      }) });
      setEdit(null);
      setRows(await pm<Inv[]>("/inventory"));
    } catch (e: any) { setEErr(e.message); }
    setSaving(false);
  }  return (
    <Shell title="Pharmacy Inventory" subtitle="Batches, stock, expiry, suppliers and reorder alerts. Stock reduces automatically when medicines are dispensed.">
      {alerts.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {alerts.length} item(s) need attention: {alerts.filter(a => a.status === "low_stock" || a.status === "out_of_stock").length} low/out of stock,{" "}
          {alerts.filter(a => a.status === "expiring_soon" || a.status === "expired").length} expiring/expired.
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!readOnly && (
          <button type="button" onClick={() => { setNf(BLANK); setNErr(""); setAdding(true); }} className="px-3 py-2 rounded-md bg-teal-600 text-white text-sm">+ Add medicine</button>
        )}
        {!readOnly && <PharmImportButton />}
        {!readOnly && (() => {
          const miss = rows.filter(r => r.gstPercent == null).length;
          return (
            <button type="button" onClick={() => setGstOpen(true)} className={"px-3 py-2 rounded-md border text-sm " + (miss > 0 ? "border-amber-300 bg-amber-50 text-amber-800" : "border-gray-200 bg-white text-gray-700")}>
              GST check{miss > 0 ? " (" + miss + " missing)" : ""}
            </button>
          );
        })()}
        {gstOpen && <GstReviewModal onClose={() => setGstOpen(false)} onEdit={id => { setGstOpen(false); const r = rows.find(z => z.id === id); if (r) openEdit(r); }} />}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search medicine or brand"
          className="border border-gray-200 rounded-md text-sm px-3 py-2 bg-white w-64" />
        <select value={brandFlt} onChange={e => setBrandFlt(e.target.value)} className="border border-gray-200 rounded-md text-sm px-2 py-2 bg-white max-w-[12rem]" aria-label="Filter by brand">
          <option value="all">All brands</option>
          {brandOptions.map(b => <option key={b} value={b}>{b}</option>)}
          <option value="__none__">No brand</option>
        </select>
        <select value={flt} onChange={e => setFlt(e.target.value)} className="border border-gray-200 rounded-md text-sm px-2 py-2 bg-white">
          <option value="all">All</option>
          {(Object.keys(STATUS_UI) as InvStatus[]).map(k => <option key={k} value={k}>{STATUS_UI[k][0]}</option>)}
        </select>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="overflow-x-auto bg-white rounded-xl border border-gray-100">
        <table className="w-full">
          <thead className="bg-gray-50"><tr>
            {["Medicine", "Brand name", "Category", "Available", "Batches / expiry", "Supplier", "Location", "Reorder level (packs)", "MRP / pack", "Margin / pack", "Status", ""].map(h => <th key={h} title={h === "Margin / pack" ? "Margin on one pack sold at MRP, GST excluded" : undefined} className={TH + (h === "" ? " sticky right-0 z-10 bg-gray-50" : "")}>{h}</th>)}
          </tr></thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.id} className="border-t border-gray-100">
                <td className={TD + " font-medium"}>{r.name}{r.schedule && r.schedule !== "none" && <span className="ml-2 px-1.5 py-0.5 rounded bg-red-50 text-red-700 text-xs">{r.schedule}</span>}<span className="block text-[11px] font-normal text-gray-500">{r.hsnCode ? "HSN " + r.hsnCode : <span className="text-red-600">HSN missing</span>}{r.gstPercent != null ? ", GST " + r.gstPercent + "%" : <span className="text-red-600">, GST % missing</span>}</span></td>
                <td className={TD + " min-w-[7rem]"}>{r.brandName ? r.brandName : <span className="text-gray-400">-</span>}</td>
                <td className={TD}>{r.medCategory || "-"}</td>
                <td className={TD}>{fmtQty(r.quantity)} {unitWord(r, r.quantity)}{availText(r) && <span className="text-xs text-gray-400"> ({availText(r)})</span>}</td>
                <td className={TD}>{r.batches && r.batches.length > 0 ? (<div className="space-y-0.5">{r.batches.map((b, i) => (<div key={i} className="text-xs whitespace-nowrap">{b.batchNo ? "Batch " + b.batchNo : "No batch recorded"} - {b.expiryDate || "no expiry"} - {fmtQty(b.tablets / (r.packSize || 1))} {unitWord(r, b.tablets / (r.packSize || 1))}</div>))}</div>) : (r.expiryDate || "-")}</td>
                <td className={TD + " max-w-[9rem]"}><span className="line-clamp-2" title={r.supplier || ""}>{r.supplier || "-"}</span></td>
                <td className={TD}>{r.location || "-"}</td>
                <td className={TD}>{r.reorderLevel}{r.packSize > 1 && <span className="text-xs text-gray-400"> ({Math.round(r.reorderLevel * r.packSize)} {packLabels(r.medCategory).us})</span>}</td>
                <td className={TD}>{inr(r.sellingPrice)}{r.sellingPrice != null && r.packSize > 1 && <span className="text-xs text-gray-400"> ({rs(r.sellingPrice / r.packSize)}/{packLabels(r.medCategory).us})</span>}</td>
                <td className={TD + " min-w-[120px]"}>
                  {!r.margin ? <span className="text-xs text-gray-400" title="Save a purchase price to see the margin">-</span> : (
                    <>
                      <span className={"font-medium " + (r.margin.amount < 0 ? "text-red-600" : "text-emerald-700")}>{inr(r.margin.amount)}</span>
                      <span className="text-xs text-gray-500"> ({r.margin.pct == null ? "N/A" : (Math.round(r.margin.pct * 10) / 10) + "%"})</span>
                      <span className="block text-[11px] text-gray-400" title={r.margin.kind === "gross" ? "Other direct cost not entered, so this is a gross margin" : "After other direct costs"}>{r.margin.kind === "gross" ? "gross margin" : "net margin"}{r.margin.gstMissing ? " \u00B7 GST % missing" : ""}</span>
                    </>
                  )}
                </td>
                <td className={TD}><span className={"px-2 py-0.5 rounded-full text-xs font-medium " + STATUS_UI[r.status][1]}>{STATUS_UI[r.status][0]}</span></td>
                <td className={TD + " whitespace-nowrap sticky right-0 z-10 bg-white shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.15)]"}>{!readOnly && (iconActions ? (
                  <div className="flex flex-wrap items-center gap-1.5 w-[11rem]">
                    <button type="button" title="Stock In" onClick={() => openReceive(r)} className="px-2.5 py-1 rounded-md border text-xs font-medium text-center whitespace-nowrap transition-colors border-green-200 bg-green-50 text-green-700 hover:bg-green-100">Stock In</button>
                    <button type="button" title="Stock Out" onClick={() => { setSo(r); setSoQty(""); setSoReason(""); setSoErr(""); }} className="px-2.5 py-1 rounded-md border text-xs font-medium text-center whitespace-nowrap transition-colors border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100">Stock Out</button>
                    <button type="button" title="History" onClick={() => openHistory(r)} className="px-2.5 py-1 rounded-md border text-xs font-medium text-center whitespace-nowrap transition-colors border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100">History</button>
                    <button type="button" title="Edit" onClick={() => openEdit(r)} className="px-2.5 py-1 rounded-md border text-xs font-medium text-center whitespace-nowrap transition-colors border-gray-200 bg-white text-gray-700 hover:bg-gray-50">Edit</button>
                    <button type="button" title="Delete" onClick={() => { setRm(r); setRmReason(""); setRmErr(""); }} className="px-2.5 py-1 rounded-md border text-xs font-medium text-center whitespace-nowrap transition-colors border-red-200 bg-white text-red-600 hover:bg-red-50">Remove</button>
                  </div>
                ) : (

                  <>
                    <button type="button" onClick={() => openReceive(r)} className="text-teal-700 text-sm hover:underline mr-3">Receive stock</button>
                    <button type="button" onClick={() => { setStock(r); setSMode("add"); setSQty(""); setSReason(""); setSErr(""); }} className="text-teal-700 text-sm hover:underline mr-3">Correct count</button>
                    <button type="button" onClick={() => openEdit(r)} className="text-teal-700 text-sm hover:underline mr-3">Edit</button>
                    <button type="button" onClick={() => { setRm(r); setRmReason(""); setRmErr(""); }} className="text-red-600 text-sm hover:underline">Remove</button>
                  </>
                ))}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={12} className="px-3 py-8 text-center text-sm text-gray-400">No medicines found</td></tr>}
          </tbody>
        </table>
      </div>
      {stock && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setStock(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-md space-y-3" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-gray-900">{stock.name}</p>
            <p className="text-sm text-gray-500">Currently {stock.tabletsAvailable} {packLabels(stock.medCategory).u} in stock</p>
            <div className="flex gap-2">
              {(["add", "set"] as const).map(m => (
                <button key={m} type="button" onClick={() => setSMode(m)}
                  className={"flex-1 px-3 py-1.5 rounded-md text-sm border " + (sMode === m ? "bg-teal-600 text-white border-teal-600" : "bg-white text-gray-700 border-gray-200")}>
                  {m === "add" ? "Add received stock" : "Set correct count"}
                </button>
              ))}
            </div>
            <label className="block text-sm text-gray-600">{sMode === "add" ? "Tablets received" : "Correct total tablets"}
              <input type="number" min={0} value={sQty} onChange={e => setSQty(e.target.value)}
                className="mt-1 w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm" />
            </label>
            {sQty.trim() !== "" && Number(sQty) >= 0 && (
              <p className="text-xs text-gray-500">New total: {sMode === "add" ? stock.tabletsAvailable + Number(sQty) : Number(sQty)} tablets</p>
            )}
            <label className="block text-sm text-gray-600">Reason {sMode === "set" ? "(required if reducing)" : "(optional, e.g. supplier invoice)"}
              <input type="text" value={sReason} onChange={e => setSReason(e.target.value)}
                className="mt-1 w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm" />
            </label>
            {sErr && <p className="text-sm text-red-600">{sErr}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setStock(null)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Cancel</button>
              <button type="button" disabled={saving} onClick={saveStock} className="px-3 py-1.5 text-sm rounded-md bg-teal-600 text-white">{saving ? "Saving..." : "Save stock"}</button>
            </div>
          </div>
        </div>
      )}
      {adding && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onClick={() => setAdding(false)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-lg space-y-3 my-8" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-gray-900">Add new medicine</p>
            <Fld label="Medicine name *" value={nf.name} onChange={v => setNf(p => ({ ...p, name: v }))} />
            <Fld label="Brand name (optional)" placeholder="e.g. Dolo" value={nf.brandName} onChange={v => setNf(p => ({ ...p, brandName: v }))} />
            <CategoryPicker value={nf.medCategory} onChange={v => setNf(p => ({ ...p, medCategory: v }))} options={catOptions} />
            <p className="text-xs font-semibold text-gray-500 uppercase pt-1">Packing</p>
            <div className="grid grid-cols-2 gap-3">
              <Fld label={packLabels(nf.medCategory).perStrip + " *"} type="number" value={nf.tabletsPerStrip} onChange={v => setNf(p => ({ ...p, tabletsPerStrip: v }))} />
              <Fld label={packLabels(nf.medCategory).perBox + " *"} type="number" value={nf.stripsPerBox} onChange={v => setNf(p => ({ ...p, stripsPerBox: v }))} />
            </div>
            <p className="text-xs font-semibold text-gray-500 uppercase pt-1">Price and rules</p>
            <div className="grid grid-cols-2 gap-3">
              <Fld label={"MRP per " + packLabels(nf.medCategory).s + " (\u20B9) *"} type="number" value={nf.mrpStrip} onChange={v => setNf(p => ({ ...p, mrpStrip: v }))} />
              <Fld label={"Purchase price per box (\u20B9)"} type="number" value={nf.purchaseBox} onChange={v => setNf(p => ({ ...p, purchaseBox: v }))} />
              <ScheduleSelect value={nf.schedule} onChange={v => setNf(p => ({ ...p, schedule: v }))} />
              <GstByHsn hsn={nf.hsnCode} gst={nf.gstPercent} reason={nf.gstReason} original=""
                onChange={c => setNf(p => ({ ...p, ...(c.hsn !== undefined ? { hsnCode: c.hsn } : {}), ...(c.gst !== undefined ? { gstPercent: c.gst } : {}), ...(c.reason !== undefined ? { gstReason: c.reason } : {}) }))} />
              <details className="col-span-2 rounded-lg border border-gray-200 px-3 py-2">
                <summary className="cursor-pointer select-none text-sm font-medium text-gray-700">Margin settings (optional)</summary>
                <p className="text-xs text-gray-400 mt-1">Only used to work out your margin. You can leave all of this empty.</p>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Fld label="Purchase discount %" type="number" value={nf.purchaseDiscountPct} onChange={v => setNf(p => ({ ...p, purchaseDiscountPct: v }))} />
                  <Fld label={"Other cost per " + packLabels(nf.medCategory).s + " (\u20B9)"} placeholder="packing, handling" type="number" value={nf.otherDirectCost} onChange={v => setNf(p => ({ ...p, otherDirectCost: v }))} />
                  <label className="col-span-2 flex items-start gap-2 text-sm text-gray-600">
                    <input type="checkbox" className="mt-0.5" checked={nf.purchaseIncludesGst} onChange={e => setNf(p => ({ ...p, purchaseIncludesGst: e.target.checked }))} />
                    <span>Purchase price includes GST <span className="block text-xs text-gray-400">Tick when the invoice rate already has GST in it (most do).</span></span>
                  </label>
                </div>
              </details>
            </div>
            <PackPreview cat={nf.medCategory} tps={nf.tabletsPerStrip} spb={nf.stripsPerBox} mrp={nf.mrpStrip} pbox={nf.purchaseBox} boxes={nf.boxes} strips={nf.strips} tablets={nf.tablets} />
            <p className="text-xs font-semibold text-gray-500 uppercase pt-1">Opening stock (optional, can be added later with Receive stock)</p>
            <div className="grid grid-cols-3 gap-3">
              <Fld label="Boxes" type="number" value={nf.boxes} onChange={v => setNf(p => ({ ...p, boxes: v }))} />
              <Fld label={"Loose " + packLabels(nf.medCategory).ss} type="number" value={nf.strips} onChange={v => setNf(p => ({ ...p, strips: v }))} />
              <Fld label={"Loose " + packLabels(nf.medCategory).u} type="number" value={nf.tablets} onChange={v => setNf(p => ({ ...p, tablets: v }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Fld label="Batch number" value={nf.batchNo} onChange={v => setNf(p => ({ ...p, batchNo: v }))} />
              <Fld label="Expiry date" type="date" value={nf.expiryDate} onChange={v => setNf(p => ({ ...p, expiryDate: v }))} />
              <Fld label="Supplier" value={nf.supplier} onChange={v => setNf(p => ({ ...p, supplier: v }))} />
              <Fld label="Supplier invoice no." value={nf.invoiceNo} onChange={v => setNf(p => ({ ...p, invoiceNo: v }))} />
              <Fld label={"Reorder level (" + packLabels(nf.medCategory).ss + ")"} type="number" value={nf.reorderLevel} onChange={v => setNf(p => ({ ...p, reorderLevel: v }))} />
              <Fld label="Location (shelf / rack)" value={nf.location} onChange={v => setNf(p => ({ ...p, location: v }))} />
            </div>
            {nErr && <p className="text-sm text-red-600">{nErr}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setAdding(false)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Cancel</button>
              <button type="button" disabled={saving} onClick={saveNew} className="px-3 py-1.5 text-sm rounded-md bg-teal-600 text-white">{saving ? "Saving..." : "Add medicine"}</button>
            </div>
          </div>
        </div>
      )}
      {edit && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onClick={() => setEdit(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-lg space-y-3 my-8" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-gray-900">{edit.name}</p>
            <Fld label="Brand name (optional)" placeholder="e.g. Dolo" value={f.brandName} onChange={v => setF(prev => ({ ...prev, brandName: v }))} />
            <CategoryPicker value={f.medCategory} onChange={v => setF(prev => ({ ...prev, medCategory: v }))} options={catOptions} allowBlank />
            <p className="text-xs font-semibold text-gray-500 uppercase pt-1">Packing and price</p>
            <div className="grid grid-cols-2 gap-3">
              <Fld label={packLabels(f.medCategory).perStrip + " *"} type="number" value={pf.tabletsPerStrip} onChange={v => setPf(p => ({ ...p, tabletsPerStrip: v }))} />
              <Fld label={packLabels(f.medCategory).perBox + " *"} type="number" value={pf.stripsPerBox} onChange={v => setPf(p => ({ ...p, stripsPerBox: v }))} />
              <Fld label={"MRP per " + packLabels(f.medCategory).s + " (\u20B9) *"} type="number" value={pf.mrpStrip} onChange={v => setPf(p => ({ ...p, mrpStrip: v }))} />
              <Fld label={"Purchase price per box (\u20B9)"} type="number" value={pf.purchaseBox} onChange={v => setPf(p => ({ ...p, purchaseBox: v }))} />
              <ScheduleSelect value={pf.schedule} onChange={v => setPf(p => ({ ...p, schedule: v }))} />
              <GstByHsn hsn={pf.hsnCode} gst={pf.gstPercent} reason={pf.gstReason} original={edit.gstPercent == null ? "" : String(edit.gstPercent)} itemId={edit.id}
                onChange={c => setPf(p => ({ ...p, ...(c.hsn !== undefined ? { hsnCode: c.hsn } : {}), ...(c.gst !== undefined ? { gstPercent: c.gst } : {}), ...(c.reason !== undefined ? { gstReason: c.reason } : {}) }))} />
              <details className="col-span-2 rounded-lg border border-gray-200 px-3 py-2">
                <summary className="cursor-pointer select-none text-sm font-medium text-gray-700">Margin settings (optional)</summary>
                <p className="text-xs text-gray-400 mt-1">Only used to work out your margin. You can leave all of this empty.</p>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Fld label="Purchase discount %" type="number" value={pf.purchaseDiscountPct} onChange={v => setPf(p => ({ ...p, purchaseDiscountPct: v }))} />
                  <Fld label={"Other cost per " + packLabels(f.medCategory).s + " (\u20B9)"} placeholder="packing, handling" type="number" value={pf.otherDirectCost} onChange={v => setPf(p => ({ ...p, otherDirectCost: v }))} />
                  <label className="col-span-2 flex items-start gap-2 text-sm text-gray-600">
                    <input type="checkbox" className="mt-0.5" checked={pf.purchaseIncludesGst} onChange={e => setPf(p => ({ ...p, purchaseIncludesGst: e.target.checked }))} />
                    <span>Purchase price includes GST <span className="block text-xs text-gray-400">Tick when the invoice rate already has GST in it (most do).</span></span>
                  </label>
                </div>
              </details>
              <Fld label={"Reorder level (" + packLabels(f.medCategory).ss + ")"} type="number" value={pf.reorderLevel} onChange={v => setPf(p => ({ ...p, reorderLevel: v }))} />
            </div>
            <PackPreview cat={f.medCategory} tps={pf.tabletsPerStrip} spb={pf.stripsPerBox} mrp={pf.mrpStrip} pbox={pf.purchaseBox} />
            {Number(pf.reorderLevel) > 0 && Number(pf.tabletsPerStrip) >= 1 && <p className="text-xs text-gray-500">Low stock alert at {Number(pf.reorderLevel)} {packLabels(f.medCategory).ss} or fewer = {Number(pf.reorderLevel) * Number(pf.tabletsPerStrip)} {packLabels(f.medCategory).u}.</p>}
            <p className="text-xs text-amber-700">Changing the pack size keeps the total quantity the same. If the count itself is wrong, fix it with Correct count.</p>
            <div className="grid grid-cols-2 gap-3">
              
              
              <Fld label="Supplier" value={f.supplier} onChange={v => setF(prev => ({ ...prev, supplier: v }))} />
              <Fld label="Location (shelf / rack)" value={f.location} onChange={v => setF(prev => ({ ...prev, location: v }))} />
            </div>
            {eErr && <p className="text-sm text-red-600">{eErr}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEdit(null)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Cancel</button>
              <button type="button" disabled={saving} onClick={save} className="px-3 py-1.5 text-sm rounded-md bg-teal-600 text-white">{saving ? "Saving..." : "Save"}</button>
            </div>
          </div>
        </div>
      )}
      {rm && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setRm(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-md space-y-3" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-gray-900">Remove {rm.name}?</p>
            <p className="text-sm text-gray-600">It will disappear from Inventory and from the dispensing list. Old bills and reports keep their data.</p>
            {rm.tabletsAvailable > 0 && (
              <p className="text-sm text-amber-700">{rm.tabletsAvailable} tablets are still in stock. They will be written off in the stock log.</p>
            )}
            <Fld label="Reason (optional)" value={rmReason} onChange={setRmReason} />
            {rmErr && <p className="text-sm text-red-600">{rmErr}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setRm(null)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Cancel</button>
              <button type="button" disabled={saving} onClick={removeMed} className="px-3 py-1.5 text-sm rounded-md bg-red-600 text-white">{saving ? "Removing..." : "Remove"}</button>
            </div>
          </div>
        </div>
      )}
      {so && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setSo(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-md space-y-3" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-gray-900">Stock out: {so.name}</p>
            <p className="text-sm text-gray-500">Currently {so.tabletsAvailable} {packLabels(so.medCategory).u} in stock</p>
            <Fld label={"Quantity to remove (" + packLabels(so.medCategory).u + ")"} type="number" value={soQty} onChange={setSoQty} />
            <Fld label="Reason *" value={soReason} onChange={setSoReason} />
            {soErr && <p className="text-sm text-red-600">{soErr}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setSo(null)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Cancel</button>
              <button type="button" disabled={saving} onClick={saveStockOut} className="px-3 py-1.5 text-sm rounded-md bg-orange-500 text-white">{saving ? "Saving..." : "Remove stock"}</button>
            </div>
          </div>
        </div>
      )}
      {hist && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setHist(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-lg space-y-3" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-gray-900">Stock History: {hist.name}</p>
            {histLoading ? <p className="text-sm text-gray-400">Loading...</p> : histRows.length === 0 ? <p className="text-sm text-gray-400">No transactions yet</p> : (
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full"><thead className="bg-gray-50"><tr>{["Date", "Type", "Qty", "Reason"].map(x => <th key={x} className={TH}>{x}</th>)}</tr></thead>
                  <tbody>{histRows.map(t => (
                    <tr key={t.id} className="border-t border-gray-100">
                      <td className={TD}>{fmtTime(t.created_at)}</td>
                      <td className={TD}><span className={t.type === "in" ? "text-green-600" : "text-orange-500"}>{t.type === "in" ? "In" : "Out"}</span></td>
                      <td className={TD}>{fmtQty(t.quantity)}</td>
                      <td className={TD}>{t.reason || "-"}</td>
                    </tr>))}</tbody></table>
              </div>
            )}
            <div className="flex justify-end"><button type="button" onClick={() => setHist(null)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Close</button></div>
          </div>
        </div>
      )}
      {rc && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onClick={() => setRc(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-lg space-y-3 my-8" onClick={e => e.stopPropagation()}>
            <p className="font-semibold text-gray-900">Receive stock: {rc.name}</p>
            {!rc.stripsPerBox ? (
              <>
                <p className="text-sm text-amber-700">Set the packing first. Close this window, click Edit, and fill in the pack size and packs per box.</p>
                <div className="flex justify-end"><button type="button" onClick={() => setRc(null)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Close</button></div>
              </>
            ) : (
              <>
                <p className="text-sm text-gray-500">Currently {rc.tabletsAvailable} {packLabels(rc.medCategory).u} ({stockText(rc)})</p>
                <div className="grid grid-cols-3 gap-3">
                  <Fld label="Boxes" type="number" value={rf.boxes} onChange={v => setRf(p => ({ ...p, boxes: v }))} />
                  <Fld label={"Loose " + packLabels(rc.medCategory).ss} type="number" value={rf.strips} onChange={v => setRf(p => ({ ...p, strips: v }))} />
                  <Fld label={"Loose " + packLabels(rc.medCategory).u} type="number" value={rf.tablets} onChange={v => setRf(p => ({ ...p, tablets: v }))} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Fld label="Batch number *" value={rf.batchNo} onChange={v => setRf(p => ({ ...p, batchNo: v }))} />
                  <Fld label="Expiry date *" type="date" value={rf.expiryDate} onChange={v => setRf(p => ({ ...p, expiryDate: v }))} />
                  <Fld label="Supplier" value={rf.supplier} onChange={v => setRf(p => ({ ...p, supplier: v }))} />
                  <Fld label="Supplier invoice no." value={rf.invoiceNo} onChange={v => setRf(p => ({ ...p, invoiceNo: v }))} />
                  <Fld label={"MRP per " + packLabels(rc.medCategory).s + " (\u20B9)"} type="number" value={rf.mrpStrip} onChange={v => setRf(p => ({ ...p, mrpStrip: v }))} />
                  <Fld label={"Purchase price per box (\u20B9)"} type="number" value={rf.purchaseBox} onChange={v => setRf(p => ({ ...p, purchaseBox: v }))} />
                </div>
                <PackPreview cat={rc.medCategory ?? undefined} tps={String(rc.packSize)} spb={String(rc.stripsPerBox)} mrp={rf.mrpStrip} pbox={rf.purchaseBox} boxes={rf.boxes} strips={rf.strips} tablets={rf.tablets} />
                {rErr && <p className="text-sm text-red-600">{rErr}</p>}
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setRc(null)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Cancel</button>
                  <button type="button" disabled={saving} onClick={saveReceive} className="px-3 py-1.5 text-sm rounded-md bg-teal-600 text-white">{saving ? "Saving..." : "Receive stock"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}    </Shell>
  );
}

// ── 3. Medicine Buying by Patient ────────────────────────────────────────────
type Log = {
  prescriptionId: string; patientId: string; patientName: string; doctorName: string;
  medicines: { name: string; tablets: number | null; dosage: string | null }[];
  billAmount: number | null; paymentMode: string | null; billStatus: "Billed" | "Pending"; timestamp: string;
};
type Invoice = {
  gstType?: string; supplyType?: "intra" | "inter"; buyerGstin?: string; buyerStateCode?: string | null; buyerGstinInvalid?: boolean; prescriptionId?: string;
  subtotal?: number | null; discountPct?: number; discountAmount?: number; cgstPct?: number; sgstPct?: number; cgstAmount?: number; sgstAmount?: number; invoiceNo?: string; billNo?: number | null; hospitalName: string; patientId: string; patientName: string; doctorName: string; issuedAt: string | null;
  paymentMode: string | null; lines: { name: string; tablets: number; unitPrice: number; amount: number; note?: string }[]; total: number | null; status: string;
};
import { printInvoice, invoiceSummary } from "@/lib/printInvoice";
const pbPack = (name: string): number => {
  if (!/bottle|vial|syrup|tonic|suspension|elixir|drops|liquid/i.test(name || "")) return 1;
  const m = /(\d+(?:\.\d+)?)\s*ml\b/i.exec(name || "");
  return m ? (Number(m[1]) || 1) : 1;
};
const pbQty = (name: string, n: number): string => { const pk = pbPack(name); return pk > 1 ? String(Math.round((n / pk) * 100) / 100) + " bottle(s)" : String(n); };
const pbRate = (name: string, price: number): string => { const pk = pbPack(name); return pk > 1 ? inr(price * pk) + " / bottle" : inr(price); };
export function PharmPatients() {
  const hid = useHid();
  const { range, ui } = useRange();
  const [rows, setRows] = useState<Log[]>([]);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [inv, setInv] = useState<Invoice | null>(null);
  const [buyerG, setBuyerG] = useState("");
  useLive(async () => {
    try { setRows(await pm<Log[]>("/dispensing-log?from=" + range.from + "&to=" + range.to + "&q=" + encodeURIComponent(q.trim()))); setErr(""); }
    catch (e: any) { setErr(e.message); }
  }, [hid, range.from, range.to, q]);
  async function openInvoice(id: string, buyer = "") {
    try {
      const invData = await pm<Invoice>("/invoice/" + encodeURIComponent(id) + (buyer.trim() ? "?buyerGstin=" + encodeURIComponent(buyer.trim()) : ""));
      try {
        const res = await fetch(BASE + "/pharmacy/prescriptions?hospitalId=" + encodeURIComponent(String(hid)), { headers: { Authorization: "Bearer " + getToken() } });
        const list = await res.json();
        const rx: any = Array.isArray(list) ? list.find((x: any) => String(x.id) === String(id)) : null;
        if (rx && Array.isArray(rx.items) && Array.isArray(invData.lines)) {
          const noteOf = (it: any) => [it.dosage, String(it.instructions || "").trim(), it.duration].filter(Boolean).join(" \u00b7 ");
          const sameLen = invData.lines.length === rx.items.length;
          invData.lines = invData.lines.map((l, i) => {
            let it: any = sameLen ? rx.items[i] : undefined;
            if (!it) {
              const ln = String(l.name || "").toLowerCase();
              it = rx.items.find((x: any) => { const b = String(x.name || "").toLowerCase().replace(/\s*\(.*$/, "").trim(); return b.length > 2 && ln.includes(b); });
            }
            return it ? { ...l, note: noteOf(it) } : l;
          });
        }
      } catch {}
      setInv(invData);
    } catch (e: any) { setErr(e.message); }
  }
  return (
    <Shell title="Patient Purchases" subtitle="Patient-wise dispensing log with bill status. Open an invoice for the itemized pharmacy bill.">
      {ui}
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search patient name"
        className="border border-gray-200 rounded-md text-sm px-3 py-2 bg-white w-64" />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="overflow-x-auto bg-white rounded-xl border border-gray-100">
        <table className="w-full">
          <thead className="bg-gray-50"><tr>
            {["Patient", "Patient ID", "Prescribing doctor", "Medicines & dosage", "Bill", "Payment", "Date & time", ""].map(h => <th key={h} className={TH}>{h}</th>)}
          </tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.prescriptionId} className="border-t border-gray-100">
                <td className={TD + " font-medium"}>{r.patientName}</td>
                <td className={TD + " text-xs text-gray-500"}>{r.patientId}</td>
                <td className={TD}>{r.doctorName}</td>
                <td className={TD}>
                  {r.medicines.map((m, i) => (
                    <div key={i}>{m.name}{m.tablets != null ? " x " + pbQty(m.name, m.tablets) : ""}{m.dosage ? <span className="text-xs text-gray-400"> ({m.dosage})</span> : null}</div>
                  ))}
                </td>
                <td className={TD}>
                  <span className={"px-2 py-0.5 rounded-full text-xs font-medium " + (r.billStatus === "Billed" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{r.billStatus}</span>
                  <div className="text-xs text-gray-500 mt-1">{inr(r.billAmount)}</div>
                </td>
                <td className={TD + " capitalize"}>{r.paymentMode || "-"}</td>
                <td className={TD + " whitespace-nowrap"}>{fmtTime(r.timestamp)}</td>
                <td className={TD}><button type="button" onClick={() => { setBuyerG(""); openInvoice(r.prescriptionId); }} className="text-teal-700 text-sm hover:underline">Invoice</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-sm text-gray-400">No dispensing records in this period</td></tr>}
          </tbody>
        </table>
      </div>
      {inv && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setInv(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-lg space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <div><p className="font-bold text-gray-900">Pharmacy invoice</p><p className="text-base font-bold text-teal-700">Bill No: {inv.billNo != null ? inv.billNo : "-"}</p><p className="text-xs text-gray-500">{inv.hospitalName}</p></div>
              <span className={"px-2 py-0.5 rounded-full text-xs font-medium " + (inv.status === "Billed" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{inv.status}</span>
            </div>
            <p className="text-sm text-gray-700">{inv.patientName} | Dr. {inv.doctorName}</p>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500"><th className="py-1">Medicine</th><th>Qty</th><th>Rate</th><th className="text-right">Amount</th></tr></thead>
              <tbody>{inv.lines.map((l, i) => (
                <tr key={i} className="border-t border-gray-100"><td className="py-1.5">{l.name}{l.note ? <div className="text-xs text-gray-500">{l.note}</div> : null}</td><td>{pbQty(l.name, l.tablets)}</td><td>{pbRate(l.name, l.unitPrice)}</td><td className="text-right">{inr(l.amount)}</td></tr>
              ))}</tbody>
            </table>
            {invoiceSummary(inv).length > 0 && (<div className="space-y-1 border-t border-gray-200 pt-2 text-sm text-gray-700">{invoiceSummary(inv).map(r => (<div key={r.label} className="flex justify-between"><span>{r.label}</span><span>{r.amount}</span></div>))}</div>)}
            <div className="flex justify-between border-t border-gray-200 pt-2 font-semibold"><span>Total ({inv.paymentMode || "cash"})</span><span>{inr(inv.total)}</span></div>
            {inv.gstType === "registered" && (
              <div className="border-t border-gray-100 pt-2 space-y-1">
                <p className="text-xs text-gray-500">Buyer GSTIN (optional): only for a business customer in another state. Leave empty for a normal sale.</p>
                <div className="flex gap-2">
                  <input value={buyerG} onChange={e => setBuyerG(e.target.value.toUpperCase())} maxLength={15} placeholder="e.g. 32ABCDE1234F1Z5" className="flex-1 border border-gray-200 rounded-md px-2 py-1.5 text-sm" />
                  <button type="button" onClick={() => inv.prescriptionId && openInvoice(inv.prescriptionId, buyerG)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200 hover:bg-gray-50">Apply</button>
                </div>
                {inv.buyerGstinInvalid && <p className="text-xs text-red-600">That GSTIN is not valid, so it was ignored. CGST + SGST are used.</p>}
                {inv.supplyType === "inter" && <p className="text-xs text-teal-700">Inter-state sale: the printed tax invoice shows IGST instead of CGST + SGST.</p>}
              </div>
            )}
            <p className="text-xs text-gray-400">{fmtTime(inv.issuedAt)}</p>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => { if (!printInvoice(inv)) alert("Allow pop-ups to print the invoice"); }} className="px-3 py-1.5 text-sm rounded-md bg-teal-600 text-white">Print</button><button type="button" onClick={() => setInv(null)} className="px-3 py-1.5 text-sm rounded-md border border-gray-200">Close</button></div>
          </div>
        </div>
      )}
    </Shell>
  );
}

// ── 4. Medicine Sold ─────────────────────────────────────────────────────────
type Sold = {
  name: string; unitPrice: number; unitsToday: number; unitsWeek: number; unitsMonth: number;
  revenueToday: number; revenueWeek: number; revenueMonth: number;
};
export function PharmSold() {
  const hid = useHid();
  const [rows, setRows] = useState<Sold[]>([]);
  const [per, setPer] = useState<"Today" | "Week" | "Month">("Today");
  const [err, setErr] = useState("");
  useLive(async () => {
    try { setRows(await pm<Sold[]>("/medicines-sold")); setErr(""); } catch (e: any) { setErr(e.message); }
  }, [hid]);
  const units = (r: Sold) => (per === "Today" ? r.unitsToday : per === "Week" ? r.unitsWeek : r.unitsMonth);
  const rev = (r: Sold) => (per === "Today" ? r.revenueToday : per === "Week" ? r.revenueWeek : r.revenueMonth);
  const shown = rows.filter(r => units(r) > 0);
  const packMl = (r: Sold): number => {
    const n = r.name || "";
    if (!/bottle|vial|syrup|tonic|suspension|elixir|drops|liquid/i.test(n)) return 1;
    const m = /(\d+(?:\.\d+)?)\s*ml\b/i.exec(n);
    return m ? (Number(m[1]) || 1) : 1;
  };
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const qtyLabel = (r: Sold) => packMl(r) > 1 ? r2(units(r) / packMl(r)) + " bottle(s)" : String(units(r));
  const priceLabel = (r: Sold) => packMl(r) > 1 ? inr(r2(r.unitPrice * packMl(r))) + " / bottle" : inr(r.unitPrice);
  const totTabs = shown.filter(r => packMl(r) === 1).reduce((s, r) => s + units(r), 0);
  const totBottles = r2(shown.filter(r => packMl(r) > 1).reduce((s, r) => s + units(r) / packMl(r), 0));
  const totLabel = String(totTabs) + (totBottles > 0 ? (totTabs > 0 ? " + " : "") + totBottles + " bottle(s)" : "");
  const totU = shown.reduce((s, r) => s + units(r), 0);
  const totR = shown.reduce((s, r) => s + rev(r), 0);
  return (
    <Shell title="Sales History" subtitle="Real-time sales register: units sold, unit price and line revenue per medicine.">
      <div className="flex gap-2">
        {(["Today", "Week", "Month"] as const).map(k => (
          <button key={k} type="button" onClick={() => setPer(k)}
            className={"px-3 py-1.5 rounded-full text-sm border " + (per === k ? "bg-teal-600 text-white border-teal-600" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>{k === "Week" ? "Last 7 days" : k === "Month" ? "This month" : "Today"}</button>
        ))}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="overflow-x-auto bg-white rounded-xl border border-gray-100">
        <table className="w-full">
          <thead className="bg-gray-50"><tr>
            {["Medicine", "Units sold", "Unit price", "Total line revenue"].map(h => <th key={h} className={TH}>{h}</th>)}
          </tr></thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.name} className="border-t border-gray-100">
                <td className={TD + " font-medium"}>{r.name}</td>
                <td className={TD}>{qtyLabel(r)}</td>
                <td className={TD}>{priceLabel(r)}</td>
                <td className={TD}>{inr(rev(r))}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-sm text-gray-400">Nothing sold in this period yet</td></tr>}
          </tbody>
          {shown.length > 0 && (
            <tfoot><tr className="border-t border-gray-200 bg-gray-50 font-semibold">
              <td className={TD}>Total</td><td className={TD}>{totLabel}</td><td className={TD}></td><td className={TD}>{inr(totR)}</td>
            </tr></tfoot>
          )}
        </table>
      </div>
    </Shell>
  );
}

// ---- 5. Stock Update ----
type PendLine = { rxId: string; patient: string; index: number; name: string; tablets: number };
type PendMed = { name: string; soldTablets: number; deductedTablets: number; pendingTablets: number; pendingLines: number };
type PendData = { date: string; medicines: PendMed[]; pending: PendLine[] };

// ---- bottle helpers (Stock Update) ----
const SU_LIQ = /bottle|vial|syrup|tonic|suspension|elixir|drops|liquid/i;
const suRound = (n: number) => Math.round(n * 100) / 100;
function suPack(name: string, inv: Inv[], itemId?: string): number {
  const item = itemId ? inv.find(i => String(i.id) === itemId) : matchInv(name, inv);
  const names = [item?.name || "", name || ""];
  const mc = (item as any)?.medCategory;
  if (mc === "Tablet" || mc === "Capsule") return 1;
  if (mc) { const ps = Number((item as any).packSize); return ps > 1 ? ps : 1; }
  if (!names.some(n => SU_LIQ.test(n))) return 1;
  for (const n of names) {
    const m = /(\d+(?:\.\d+)?)\s*ml\b/i.exec(n);
    if (m && Number(m[1]) > 1) return Number(m[1]);
  }
  return 1;
}
function suUnit(name: string, inv: Inv[], itemId?: string): string {
  const item: any = itemId ? inv.find(i => String(i.id) === itemId) : matchInv(name, inv);
  const byCat: Record<string, string> = { "Ointment/Cream": "tube", Injection: "vial", Powder: "sachet", Others: "pack" };
  return (item && (item.packUnit || byCat[item.medCategory])) || "bottle";
}
function suShow(name: string, units: number, inv: Inv[]): string {
  const pk = suPack(name, inv);
  return pk > 1 ? suRound(units / pk) + " " + suUnit(name, inv) + "(s)" : String(units);
}
function suMix(rows: { name: string; v: number }[], inv: Inv[]): string {
  let tabs = 0, bt = 0; const us = new Set<string>();
  for (const r of rows) { const pk = suPack(r.name, inv); if (pk > 1) { bt += r.v / pk; us.add(suUnit(r.name, inv)); } else tabs += r.v; }
  bt = suRound(bt);
  if (bt <= 0) return String(tabs);
  return (tabs > 0 ? tabs + " + " : "") + bt + " " + (us.size === 1 ? Array.from(us)[0] : "pack") + "(s)";
}
function matchInv(name: string, inv: Inv[]): Inv | undefined {
  const n = name.toLowerCase().replace(/\s+/g, " ").trim();
  const base = n.replace(/\s*\d+(\.\d+)?\s*(mg|ml|g|mcg)\b.*$/, "").trim();
  return inv.find(i => i.name.toLowerCase().trim() === n)
    || inv.find(i => {
      const m = i.name.toLowerCase().trim();
      return base.length > 2 && (m.includes(base) || base.includes(m));
    });
}

export function PharmStockUpdate() {
  const hid = useHid();
  const [d, setD] = useState<PendData | null>(null);
  const [inv, setInv] = useState<Inv[]>([]);
  const [err, setErr] = useState("");
  const [pick, setPick] = useState<Record<string, string>>({});
  const [qty, setQty] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  useLive(async () => {
    try {
      const [a, b] = await Promise.all([pm<PendData>("/stock-pending"), pm<Inv[]>("/inventory")]);
      setD(a); setInv(b); setErr("");
    } catch (e: any) { setErr(e.message); }
  }, [hid]);

  const keyOf = (l: PendLine) => l.rxId + ":" + l.index;
  const itemOf = (l: PendLine) => pick[keyOf(l)] ?? matchInv(l.name, inv)?.id ?? "";
  const packOfLine = (l: PendLine) => suPack(l.name, inv, itemOf(l));
  const qtyOf = (l: PendLine) => qty[keyOf(l)] ?? String(packOfLine(l) > 1 ? suRound(l.tablets / packOfLine(l)) : l.tablets);

  async function deduct(l: PendLine): Promise<string | null> {
    const itemId = itemOf(l);
    const n = Number(qtyOf(l));
    const sendQty = packOfLine(l) > 1 ? Math.round(n * packOfLine(l)) : n;
    if (!itemId) return "Select a stock item for " + l.name;
    if (!(n > 0)) return "Enter a valid quantity for " + l.name;
    if (packOfLine(l) > 1 && !Number.isInteger(n)) return l.name + ": enter whole " + suUnit(l.name, inv, itemOf(l)) + "s only";
    try {
      await pm("/stock-deduct", {
        method: "POST",
        body: JSON.stringify({ rxId: l.rxId, index: l.index, inventoryItemId: itemId, tablets: sendQty }),
      });
      return null;
    } catch (e: any) { return l.name + ": " + e.message; }
  }
  async function deductOne(l: PendLine) {
    setBusy(keyOf(l)); setMsg("");
    const e = await deduct(l);
    setBusy("");
    setMsg(e ? e : l.name + " deducted from stock");
    window.dispatchEvent(new CustomEvent("pharmacy-updated"));
  }
  async function deductAll() {
    if (!d) return;
    setBusy("all"); setMsg("");
    let ok = 0; const bad: string[] = [];
    for (const l of d.pending) {
      const e = await deduct(l);
      if (e) bad.push(e); else ok++;
    }
    setBusy("");
    setMsg("Deducted " + ok + " line(s)." + (bad.length ? " Skipped " + bad.length + ": " + bad.slice(0, 3).join("; ") : ""));
    window.dispatchEvent(new CustomEvent("pharmacy-updated"));
  }

  const sum = (f: (m: PendMed) => number) => (d ? d.medicines.reduce((s, m) => s + f(m), 0) : 0);
  return (
    <Shell title="Stock Update" subtitle="Medicines sold today that are not yet deducted from your stock. Check the stock item and quantity, then deduct.">
      {err && <p className="text-sm text-red-600">{err}</p>}
      {msg && <p className="text-sm rounded-lg border border-teal-200 bg-teal-50 text-teal-800 px-3 py-2">{msg}</p>}
      {d && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Sold" value={suMix(d.medicines.map(m => ({ name: m.name, v: m.soldTablets })), inv)} />
            <Stat label="Already deducted" value={suMix(d.medicines.map(m => ({ name: m.name, v: m.deductedTablets })), inv)} color="text-teal-700" />
            <Stat label="Pending" value={suMix(d.medicines.map(m => ({ name: m.name, v: m.pendingTablets })), inv)} color={sum(m => m.pendingTablets) > 0 ? "text-amber-600" : "text-gray-900"} />
          </div>

          <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto">
            <p className="text-sm font-semibold text-gray-800 px-4 pt-4">Medicines sold on {d.date}</p>
            {d.medicines.length === 0 ? (
              <p className="text-sm text-gray-500 px-4 py-6">No medicines have been given today.</p>
            ) : (
              <table className="w-full mt-2">
                <thead className="bg-gray-50"><tr>
                  <th className={TH}>Medicine</th><th className={TH}>Sold</th><th className={TH}>Deducted</th><th className={TH}>Pending</th>
                </tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {d.medicines.map(m => (
                    <tr key={m.name}>
                      <td className={TD}>{m.name}</td>
                      <td className={TD}>{suShow(m.name, m.soldTablets, inv)}</td>
                      <td className={TD}>{suShow(m.name, m.deductedTablets, inv)}</td>
                      <td className={TD + (m.pendingTablets > 0 ? " text-amber-700 font-semibold" : "")}>{suShow(m.name, m.pendingTablets, inv)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {d.pending.length === 0 ? (
            <p className="text-sm rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 px-4 py-3">
              All sold medicines are already deducted from stock.
            </p>
          ) : (
            <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto">
              <div className="flex items-center justify-between gap-2 px-4 pt-4">
                <p className="text-sm font-semibold text-gray-800">Waiting to be deducted ({d.pending.length})</p>
                <button type="button" disabled={busy !== ""} onClick={deductAll}
                  className="px-3 py-1.5 rounded-lg text-sm font-medium bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
                  {busy === "all" ? "Deducting..." : "Deduct all"}
                </button>
              </div>
              <table className="w-full mt-2">
                <thead className="bg-gray-50"><tr>
                  <th className={TH}>Medicine</th><th className={TH}>Patient</th><th className={TH}>Qty</th>
                  <th className={TH}>Stock item</th><th className={TH}></th>
                </tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {d.pending.map(l => {
                    const k = keyOf(l);
                    return (
                      <tr key={k}>
                        <td className={TD}>{l.name}</td>
                        <td className={TD}>{l.patient}</td>
                        <td className={TD}>
                          <input type="number" min={0} step={packOfLine(l) > 1 ? "0.01" : "1"} value={qtyOf(l)} onChange={e => setQty(prev => ({ ...prev, [k]: e.target.value }))}
                            className="w-20 border border-gray-200 rounded-md text-sm px-2 py-1 bg-white" />
                          {packOfLine(l) > 1 && <span className="ml-1 text-xs text-gray-500">bottle(s)</span>}
                        </td>
                        <td className={TD}>
                          <select value={itemOf(l)} onChange={e => setPick(prev => ({ ...prev, [k]: e.target.value }))}
                            className="w-full min-w-[12rem] border border-gray-200 rounded-md text-sm px-2 py-1 bg-white">
                            <option value="">Select stock item...</option>
                            {inv.map(i => <option key={i.id} value={i.id}>{i.name} ({i.tabletsAvailable} in stock)</option>)}
                          </select>
                        </td>
                        <td className={TD}>
                          <button type="button" disabled={busy !== ""} onClick={() => deductOne(l)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100 disabled:opacity-50">
                            {busy === k ? "..." : "Deduct"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Shell>
  );
}
