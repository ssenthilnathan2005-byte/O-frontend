import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CalendarClock } from "lucide-react";
import { getToken } from "@/api";
import { toast } from "sonner";

const OPTIONS = [
  { days: 1, label: "1 Day" },
  { days: 2, label: "2 Days" },
  { days: 3, label: "3 Days" },
  { days: 0, label: "No Follow-Up" },
];

function returnDate(base: string | undefined, n: number) {
  const b = base && /^\d{4}-\d{2}-\d{2}/.test(base) ? base.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const [y, m, d] = b.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toLocaleDateString("en-GB", {
    weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  });
}

export default function AssignFollowUpDialog({
  open, bookingId, bookingDate, patientName, onDone,
}: {
  open: boolean; bookingId: string; bookingDate?: string; patientName?: string; onDone: () => void;
}) {
  const [days, setDays] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) { setDays(null); setCustom(""); setSaving(false); } }, [open]);
  const confirmRef = useRef<(d?: unknown) => Promise<void>>(async () => {});
  confirmRef.current = confirm;
  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new Event("nurse:fu-open"));
    const h = (e: any) => { void confirmRef.current(Number(e?.detail?.days)); };
    window.addEventListener("nurse:followup", h);
    return () => { window.removeEventListener("nurse:followup", h); window.dispatchEvent(new Event("nurse:fu-close")); };
  }, [open]);

  function onCustom(v: string) {
    const digits = v.replace(/[^0-9]/g, "").slice(0, 3);
    setCustom(digits);
    const n = parseInt(digits, 10);
    setDays(n >= 1 ? Math.min(n, 365) : null);
  }

  async function confirm(dv?: unknown) {
    const dd: number | null = typeof dv === "number" && dv >= 0 ? dv : days;
    if (dd === null || saving) return;
    if (dd === 0) { onDone(); return; }
    setSaving(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || "http://localhost:4000/api"}/doctor/follow-up/${bookingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ days: dd }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        toast.error((e as any).error ?? "Could not save follow-up");
        setSaving(false);
        return;
      }
      toast.success(`Follow-up set for ${returnDate(bookingDate, dd)}`);
    } catch {
      toast.error("Network error saving follow-up");
      setSaving(false);
      return;
    }
    setSaving(false);
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-teal-600" /> Assign Follow-Up
          </DialogTitle>
        </DialogHeader>
        {patientName && <p className="text-sm text-gray-600 -mt-1">{patientName}</p>}
        <div className="grid grid-cols-2 gap-2">
          {OPTIONS.map((o) => (
            <button
              key={o.days}
              type="button"
              onClick={() => { setDays(o.days); setCustom(""); }}
              className={`rounded-xl border px-3 py-3 text-sm font-medium transition ${
                days === o.days && custom === ""
                  ? o.days === 0 ? "bg-gray-700 text-white border-gray-700" : "bg-teal-700 text-white border-teal-700"
                  : "bg-white text-gray-800 border-gray-200 hover:border-teal-300"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="fu-custom" className="text-sm text-gray-600 shrink-0">Other days</label>
          <input
            id="fu-custom"
            type="text"
            inputMode="numeric"
            placeholder="e.g. 30"
            value={custom}
            onChange={(e) => onCustom(e.target.value)}
            className={`w-full rounded-xl border px-3 py-2 text-sm outline-none ${custom !== "" ? "border-teal-600 ring-1 ring-teal-600" : "border-gray-200"}`}
          />
        </div>
        {days !== null && days > 0 && (
          <p className="text-sm font-semibold text-teal-800">Return by {returnDate(bookingDate, days)}</p>
        )}
        <DialogFooter>
          <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white" onClick={confirm} disabled={days === null || saving}>
            {saving ? "Saving..." : "Confirm"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}