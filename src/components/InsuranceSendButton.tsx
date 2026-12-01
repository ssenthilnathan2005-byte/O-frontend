import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getToken } from "../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
type Ref = { status: string; result_note?: string | null } | null;

export default function InsuranceSendButton({ inwardId }: { inwardId: string }) {
  const [ref, setRef] = useState<Ref>(null);
  const [busy, setBusy] = useState(false);
  const head = { "Content-Type": "application/json", Authorization: "Bearer " + getToken() };

  async function load() {
    try {
      const r = await fetch(BASE + "/insurance-referrals/by-inward/" + inwardId, { headers: head });
      if (r.ok) setRef(await r.json());
    } catch {}
  }
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [inwardId]);

  async function send() {
    setBusy(true);
    try {
      const r = await fetch(BASE + "/insurance-referrals", { method: "POST", headers: head, body: JSON.stringify({ inwardId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Failed");
      toast.success("Sent to Insurance Desk");
      await load();
    } catch (e: any) { toast.error(e?.message || "Failed"); await load(); }
    finally { setBusy(false); }
  }

  const s = ref?.status;
  if (s === "sent") return <span className="text-xs rounded-md px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-100">Sent to Insurance Desk</span>;
  if (s === "picked") return <span className="text-xs rounded-md px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-100">Insurance: in progress</span>;
  if (s === "verified") return <span title={ref?.result_note || ""} className="text-xs rounded-md px-2 py-0.5 bg-green-50 text-green-700 border border-green-100">Insurance verified</span>;
  if (s === "rejected") return <span title={ref?.result_note || ""} className="text-xs rounded-md px-2 py-0.5 bg-red-50 text-red-700 border border-red-100">Insurance rejected{ref?.result_note ? ": " + ref.result_note : ""}</span>;
  return <button type="button" disabled={busy} onClick={send} className="flex items-center gap-1 text-xs text-blue-700 border border-blue-200 rounded-md px-2 py-0.5 hover:bg-blue-50 disabled:opacity-50">{busy ? "Sending..." : "Send to Insurance Desk"}</button>;
}