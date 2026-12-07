import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getToken } from "@/api";
import { downloadFile } from "@/lib/downloadFile";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
const istToday = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

type Props = {
  kind: "patients" | "revenue" | "attendance" | "lab";
  hospitalId?: string;
};

/** From / To date range + Download Excel. Calls GET /hospital-range-export/:kind. */
export default function RangeExcelButton({ kind, hospitalId }: Props) {
  const today = istToday();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);

  async function download() {
    if (!from || !to || from > to) {
      toast.error("Pick a valid From and To date.");
      return;
    }
    setBusy(true);
    try {
      const qs = new URLSearchParams({ from, to });
      if (hospitalId) qs.set("hospitalId", hospitalId);
      const res = await fetch(`${BASE}/hospital-range-export/${kind}?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) {
        let msg = "Could not download the Excel file.";
        try { msg = (await res.json()).error || msg; } catch { /* keep default */ }
        toast.error(msg);
        return;
      }
      await downloadFile(await res.blob(), `${kind}_${from}_to_${to}.xlsx`);
    } catch {
      toast.error("Could not download the Excel file.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 mt-3">
      <label className="text-xs text-muted-foreground">From</label>
      <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)}
        className="border border-border bg-card rounded-lg px-2 py-1.5 text-sm" />
      <label className="text-xs text-muted-foreground">To</label>
      <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)}
        className="border border-border bg-card rounded-lg px-2 py-1.5 text-sm" />
      <button type="button" onClick={download} disabled={busy}
        className="flex items-center gap-2 text-sm font-medium border border-border bg-card rounded-lg px-3 py-2 hover:bg-muted disabled:opacity-50">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
        Download Excel
      </button>
    </div>
  );
}
