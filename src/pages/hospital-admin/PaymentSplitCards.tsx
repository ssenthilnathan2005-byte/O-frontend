import { useEffect, useState } from "react";
import { getToken } from "../../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
type Split = { cash: number; upi: number; insurance: number; other: number };
const rupee = (n: number) => `\u20B9${n.toLocaleString("en-IN")}`;
const istToday = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

// Money actually received, by payment mode, for the Billing page's selected period.
export default function PaymentSplitCards({ hospitalId, range }: { hospitalId?: string; range: [string, string] | null }) {
  const [s, setS] = useState<Split | null>(null);
  const [failed, setFailed] = useState(false);
  const from = range ? range[0] : "2020-01-01";
  const to = range ? range[1] : istToday();

  useEffect(() => {
    let off = false;
    const load = async () => {
      try {
        const qs = new URLSearchParams({ from, to });
        if (hospitalId) qs.set("hospitalId", hospitalId);
        const r = await fetch(`${BASE}/dashboard/payment-split?${qs.toString()}`, { headers: { Authorization: `Bearer ${getToken()}` } });
        if (!r.ok) { if (!off) setFailed(true); return; }
        const j = await r.json();
        if (!off) { setS({ cash: j.cash || 0, upi: j.upi || 0, insurance: j.insurance || 0, other: j.other || 0 }); setFailed(false); }
      } catch { if (!off) setFailed(true); }
    };
    load();
    const t = setInterval(load, 10000);
    return () => { off = true; clearInterval(t); };
  }, [hospitalId, from, to]);

  const total = s ? s.cash + s.upi + s.insurance + s.other : 0;
  const pct = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);
  const tiles: [string, number, string, string][] = s ? [
    ["Cash", s.cash, "bg-emerald-50 border-emerald-200", "text-emerald-700"],
    ["UPI", s.upi, "bg-indigo-50 border-indigo-200", "text-indigo-700"],
    ["Insurance", s.insurance, "bg-amber-50 border-amber-200", "text-amber-700"],
    ["Other (card / bank)", s.other, "bg-gray-50 border-gray-200", "text-gray-600"],
  ] : [];

  return (
    <div className="mb-4">
      <p className="text-xs font-medium text-muted-foreground mb-2">Received by payment mode</p>
      {failed && !s ? (
        <p className="text-xs text-red-600">Could not load the payment split.</p>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {(tiles.length ? tiles : [["Cash", 0, "bg-card", "text-muted-foreground"], ["UPI", 0, "bg-card", "text-muted-foreground"], ["Insurance", 0, "bg-card", "text-muted-foreground"], ["Other (card / bank)", 0, "bg-card", "text-muted-foreground"]] as [string, number, string, string][]).map(([label, v, bg, fg]) => (
            <div key={label} className={`rounded-xl border p-4 ${bg}`}>
              <p className={`text-xs font-bold uppercase tracking-wider ${fg}`}>{label}</p>
              <p className="text-xl font-bold mt-1">{s ? rupee(v) : "\u2014"}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{s ? `${pct(v)}% of received` : ""}</p>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground mt-1.5">Consultation fees, pharmacy counter sales and inward (IPD) payments, refunds deducted. Laboratory is not included (no payment mode stored).</p>
    </div>
  );
}
