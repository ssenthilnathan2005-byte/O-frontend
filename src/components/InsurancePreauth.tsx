import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { getToken } from "../api";
import { useDialog } from "./InsuranceDialog";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
type Req = { id: string; inward_id?: string; kind?: string; status: string; patient_name: string; uhid?: string | null; insurer_name?: string | null; tpa_name?: string | null; policy_number?: string | null; diagnosis?: string | null; proposed_treatment?: string | null; expected_stay_days?: number | null; doctor_name?: string | null; clinical_notes?: string | null; requested_amount?: string | number | null; approved_amount?: string | number | null; decision_note?: string | null };
type Adm = { id: string; patient_name: string; uhid?: string | null; insured?: boolean };
const EMPTY = { inwardId: "", diagnosis: "", proposedTreatment: "", expectedStayDays: "", doctorName: "", clinicalNotes: "", estimatedAmount: "" };
const GROUPS: [string, string][] = [["active", "Active"], ["done", "Done"]];
const MAP: Record<string, string[]> = { active: ["open", "approved"], done: ["closed"] };
const BADGE: Record<string, string> = {
  draft: "bg-gray-100 text-gray-600", submitted: "bg-blue-50 text-blue-700", query: "bg-amber-50 text-amber-700",
  approved: "bg-green-50 text-green-700", partially_approved: "bg-green-50 text-green-700", rejected: "bg-red-50 text-red-700", cancelled: "bg-gray-100 text-gray-500",
};
const ACTS: Record<string, [string, string][]> = {
  draft: [["submit", "Submit"], ["cancel", "Cancel"]],
  submitted: [["query", "Query"], ["approve", "Approve"], ["reject", "Reject"], ["cancel", "Cancel"]],
  query: [["reply", "Reply"], ["approve", "Approve"], ["reject", "Reject"], ["cancel", "Cancel"]],
};
const money = (v: any) => (v == null || v === "" ? "-" : "" + Number(v).toLocaleString("en-IN"));

export default function InsurancePreauth({ onClaims }: { onClaims?: () => void }) {
  const [rows, setRows] = useState<Req[]>([]);
  const [adms, setAdms] = useState<Adm[]>([]);
  const [group, setGroup] = useState("active");
  const [form, setForm] = useState<any>(null);
  const [editId, setEditId] = useState("");
  const [busy, setBusy] = useState(false);
  const [claimed, setClaimed] = useState<Record<string, string>>({});
  const { ask, confirmBox, dialog } = useDialog();

  async function call(path: string, method = "GET", body?: any) {
    const res = await fetch(BASE + "/insurance" + path, {
      method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }
  async function load() {
    try { const p = await Promise.all(MAP[group].map((g) => call("/preauth?group=" + g))); const all: any[] = p.flatMap((d) => (Array.isArray(d) ? d : [])); setRows(all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i)); } catch {}
  }
  async function loadClaims() {
    try {
      const c = await call("/claims");
      const m: Record<string, string> = {};
      if (Array.isArray(c)) c.forEach((x: any) => { if (x.status !== "cancelled" && x.status !== "rejected") m[x.inward_id] = x.status; });
      setClaimed(m);
    } catch {}
  }
  useEffect(() => { load(); loadClaims(); }, [group]);

  async function openNew() {
    setEditId(""); setForm({ ...EMPTY });
    try { const a = await call("/admissions?status=admitted"); if (Array.isArray(a)) setAdms(a.filter((x: Adm) => x.insured)); } catch {}
  }
  function openEdit(r: Req) {
    setEditId(r.id);
    setForm({ inwardId: "", diagnosis: r.diagnosis || "", proposedTreatment: r.proposed_treatment || "", expectedStayDays: r.expected_stay_days != null ? String(r.expected_stay_days) : "", doctorName: r.doctor_name || "", clinicalNotes: r.clinical_notes || "", estimatedAmount: r.requested_amount != null ? String(Number(r.requested_amount)) : "" });
  }
  async function save() {
    setBusy(true);
    try {
      if (editId) await call("/preauth/" + editId, "PATCH", form);
      else {
        if (!form.inwardId) throw new Error("Choose a patient");
        await call("/preauth", "POST", form);
      }
      toast.success("Saved");
      setForm(null); setEditId("");
      await load();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }
  async function act(r: Req, action: string) {
    const body: any = { action };
    if (action === "approve") {
      const dv = await ask({ title: "Approve pre-authorisation", message: r.patient_name + ". Asked " + money(r.requested_amount) + ".", okLabel: "Approve", fields: [{ key: "amount", label: "Approved amount", type: "number", required: true }, { key: "ref", label: "Approval reference (optional)" }, { key: "note", label: "Note (optional)" }]}); if (!dv) return; const amt = dv.amount;
      if (!amt) return;
      body.amount = amt;
      body.ref = dv.ref || "";
      body.note = dv.note || "";
    } else if (["query", "reply", "reject"].includes(action)) {
      const nv = await ask({ title: action === "query" ? "Record a query" : action === "reply" ? "Reply to the insurer / TPA" : "Reject", okLabel: action === "reject" ? "Reject" : "Save", danger: action === "reject", fields: [{ key: "note", label: action === "query" ? "What did the insurer / TPA ask for?" : action === "reply" ? "Your reply" : "Rejection reason", type: "textarea", required: true }] }); if (!nv) return; const n = nv.note;
      if (!n) return;
      body.note = n;
    } else if (action === "cancel") {
      if (!(await confirmBox("Cancel this request?", "Yes, cancel", "Cancel request"))) return;
    }
    setBusy(true);
    try { await call("/preauth/" + r.id + "/action", "POST", body); toast.success("Updated"); await load(); }
    catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }

  async function startClaim(r: Req) {
    if (!r.inward_id) return;
    setBusy(true);
    try {
      await call("/claims", "POST", { inwardId: r.inward_id });
      toast.success("Claim started");
      await loadClaims();
      if (onClaims) onClaims();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }
  async function askMore(r: Req) {
    const ev = await ask({ title: "Ask for more", message: r.patient_name + ". Extra amount beyond what was approved.", okLabel: "Create request", fields: [{ key: "amount", label: "Additional amount needed", type: "number", required: true }, { key: "reason", label: "Reason (longer stay, complication, added procedure...)", type: "textarea", required: true }] }); if (!ev) return; const amt = ev.amount;
    if (!amt) return;
    const why = ev.reason;
    if (!why) return;
    setBusy(true);
    try {
      await call("/preauth/" + r.id + "/enhancement", "POST", { amount: amt, reason: why });
      toast.success("Extra amount request created. Submit it from the Active list.");
      await load();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }
  const set = (k: string, v: string) => setForm((p: any) => ({ ...p, [k]: v }));
  const lab = "block text-xs font-medium text-gray-600 mb-1";
  const sel = "w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm";

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div><h1 className="text-xl font-bold text-gray-900">Pre-authorisation</h1><p className="text-sm text-gray-500">Cashless requests and the approved amount.</p></div>
        <button type="button" onClick={openNew} className="px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-medium">New request</button>
      </div>
      {form && (
        <div className="bg-white rounded-2xl border border-teal-200 p-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            {!editId && (
              <div className="md:col-span-2"><label className={lab}>Patient (insurance details must be added first)</label>
                <select className={sel} value={form.inwardId} onChange={(e) => set("inwardId", e.target.value)}><option value="">Select</option>{adms.map((a) => <option key={a.id} value={a.id}>{a.patient_name}{a.uhid ? "  " + a.uhid : ""}</option>)}</select></div>
            )}
            <div><label className={lab}>Diagnosis</label><Input value={form.diagnosis} onChange={(e) => set("diagnosis", e.target.value)} /></div>
            <div><label className={lab}>Proposed treatment</label><Input value={form.proposedTreatment} onChange={(e) => set("proposedTreatment", e.target.value)} /></div>
            <div><label className={lab}>Expected stay (days)</label><Input type="number" value={form.expectedStayDays} onChange={(e) => set("expectedStayDays", e.target.value)} /></div>
            <div><label className={lab}>Doctor</label><Input value={form.doctorName} onChange={(e) => set("doctorName", e.target.value)} /></div>
            <div><label className={lab}>Estimated amount</label><Input type="number" value={form.estimatedAmount} onChange={(e) => set("estimatedAmount", e.target.value)} /></div>
            <div><label className={lab}>Clinical notes</label><Input value={form.clinicalNotes} onChange={(e) => set("clinicalNotes", e.target.value)} /></div>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={save} className="px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-medium disabled:opacity-50">{busy ? "Saving..." : "Save"}</button>
            <button type="button" onClick={() => { setForm(null); setEditId(""); }} className="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium">Close</button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {GROUPS.map(([k, l]) => (
          <button key={l} onClick={() => setGroup(k)} className={`px-3 py-1 rounded-full text-xs font-medium ${group === k ? "bg-teal-600 text-white" : "bg-gray-100 text-gray-600"}`}>{l}</button>
        ))}
      </div>
      {dialog}
      {rows.length === 0 ? <div className="text-center py-16 text-gray-400">No requests here.</div> : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{r.patient_name}{r.uhid ? "  " + r.uhid : ""}{r.kind === "enhancement" ? "  (extra amount)" : ""}</p>
                  <p className="text-xs text-gray-500">{[r.insurer_name, r.tpa_name, r.policy_number].filter(Boolean).join("  ")}</p>
                  <p className="text-xs text-gray-600 mt-1">{[r.diagnosis, r.proposed_treatment].filter(Boolean).join("  ")}</p>
                  <p className="text-xs text-gray-600 mt-1">Asked {money(r.requested_amount)}{r.approved_amount != null ? "  Approved " + money(r.approved_amount) : ""}</p>
                  {r.status === "partially_approved" && r.kind !== "enhancement" && !claimed[r.inward_id || ""] ? <p className="text-xs text-amber-700 mt-1">Approved less than asked. Ask for more, or start the claim with what was approved.</p> : null}
                  {r.decision_note ? <p className="text-xs text-gray-500 mt-1">Note: {r.decision_note}</p> : null}
                </div>
                <span className={"px-2 py-1 rounded-full text-xs font-medium " + (BADGE[r.status] || "bg-gray-100 text-gray-500")}>{r.status.replace("_", " ")}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(r.status === "approved" || r.status === "partially_approved") && r.kind !== "enhancement" && (claimed[r.inward_id || ""]
                  ? <span className="px-3 py-1.5 rounded-lg bg-teal-50 text-teal-700 text-xs font-medium">Claim: {claimed[r.inward_id || ""]}</span>
                  : <button type="button" disabled={busy} onClick={() => startClaim(r)} className="px-3 py-1.5 rounded-lg bg-teal-500 text-white text-xs font-medium disabled:opacity-50">Start claim</button>)}
                {(r.status === "approved" || r.status === "partially_approved") && r.kind !== "enhancement" && claimed[r.inward_id || ""] !== "settled" && <button type="button" disabled={busy} onClick={() => askMore(r)} className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-medium disabled:opacity-50">Ask for more</button>}
                {(r.status === "draft" || r.status === "query") && <button type="button" onClick={() => openEdit(r)} className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs font-medium">Edit</button>}
                {(ACTS[r.status] || []).map(([k, l]) => (
                  <button key={k} type="button" disabled={busy} onClick={() => act(r, k)}
                    className={"px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50 " + (k === "approve" || k === "submit" ? "bg-teal-500 text-white" : k === "reject" || k === "cancel" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700")}>{l}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}