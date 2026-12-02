import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { getToken } from "../api";
import { useDialog } from "./InsuranceDialog";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
type Claim = { id: string; status: string; patient_name: string; uhid?: string | null; insurer_name?: string | null; tpa_name?: string | null; policy_number?: string | null; claim_amount?: string | number | null; approved_amount?: string | number | null; settled_amount?: string | number | null; claim_ref?: string | null; notes?: string | null; decision_note?: string | null; docs_total?: number; docs_done?: number };
type Adm = { id: string; patient_name: string; uhid?: string | null; insured?: boolean };
type Ready = { id: string; inward_id: string; patient_name: string; uhid?: string | null; insurer_name?: string | null; tpa_name?: string | null; approved_amount?: string | number | null; admission_status?: string | null };
const GROUPS: [string, string][] = [["active", "Active"], ["done", "Done"]];
const MAP: Record<string, string[]> = { active: ["open", "approved"], done: ["settled", "closed"] };
const BADGE: Record<string, string> = {
  draft: "bg-gray-100 text-gray-600", submitted: "bg-blue-50 text-blue-700", query: "bg-amber-50 text-amber-700",
  approved: "bg-green-50 text-green-700", settled: "bg-teal-50 text-teal-700", rejected: "bg-red-50 text-red-700", cancelled: "bg-gray-100 text-gray-500",
};
const ACTS: Record<string, [string, string][]> = {
  draft: [["submit", "Submit"], ["cancel", "Cancel"]],
  submitted: [["query", "Query"], ["approve", "Approve"], ["settle", "Settle"], ["reject", "Reject"], ["cancel", "Cancel"]],
  query: [["reply", "Reply"], ["approve", "Approve"], ["settle", "Settle"], ["reject", "Reject"], ["cancel", "Cancel"]],
  approved: [["settle", "Settle"], ["cancel", "Cancel"]],
  settled: [["reverse", "Reverse settlement"]],
};
const money = (v: any) => (v == null || v === "" ? "-" : "" + Number(v).toLocaleString("en-IN"));
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export default function InsuranceClaims() {
  const [rows, setRows] = useState<Claim[]>([]);
  const [adms, setAdms] = useState<Adm[]>([]);
  const [group, setGroup] = useState("active");
  const [form, setForm] = useState<any>(null);
  const [editId, setEditId] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<Ready[]>([]);
  const { ask, confirmBox, dialog } = useDialog();
  const [docClaim, setDocClaim] = useState<Claim | null>(null);
  const [docs, setDocs] = useState<any[]>([]);
  const [newDoc, setNewDoc] = useState("");

  async function call(path: string, method = "GET", body?: any) {
    const res = await fetch(BASE + "/insurance" + path, {
      method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const err: any = new Error(data.error || "Request failed"); err.data = data; throw err; }
    return data;
  }
  async function load() {
    loadReady();
    try { const p = await Promise.all(MAP[group].map((g) => call("/claims?group=" + g))); const all: any[] = p.flatMap((d) => (Array.isArray(d) ? d : [])); setRows(all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i)); } catch {}
  }
  async function loadReady() {
    try {
      const [pre, all] = await Promise.all([call("/preauth?group=approved"), call("/claims")]);
      const taken = new Set<string>();
      if (Array.isArray(all)) all.forEach((x: any) => { if (x.status !== "cancelled" && x.status !== "rejected") taken.add(x.inward_id); });
      const seen = new Set<string>();
      const list: Ready[] = [];
      (Array.isArray(pre) ? pre : []).forEach((x: any) => {
        if (x.kind === "enhancement" || taken.has(x.inward_id) || seen.has(x.inward_id)) return;
        seen.add(x.inward_id);
        list.push(x);
      });
      list.sort((a, b) => Number(b.admission_status === "discharged") - Number(a.admission_status === "discharged"));
      setReady(list);
    } catch {}
  }
  useEffect(() => { load(); }, [group]);

  async function openNew() {
    setEditId(""); setForm({ inwardId: "", claimAmount: "", notes: "", claimRef: "" });
    try { const a = await call("/admissions"); if (Array.isArray(a)) setAdms(a.filter((x: Adm) => x.insured)); } catch {}
  }
  function openEdit(c: Claim) {
    setEditId(c.id);
    setForm({ inwardId: "", claimAmount: c.claim_amount != null ? String(Number(c.claim_amount)) : "", notes: c.notes || "", claimRef: c.claim_ref || "" });
  }
  async function save() {
    setBusy(true);
    try {
      if (editId) await call("/claims/" + editId, "PATCH", { claimAmount: form.claimAmount, claimRef: form.claimRef, notes: form.notes });
      else {
        if (!form.inwardId) throw new Error("Choose a patient");
        await call("/claims", "POST", { inwardId: form.inwardId, claimAmount: form.claimAmount === "" ? undefined : form.claimAmount, notes: form.notes });
      }
      toast.success("Saved");
      setForm(null); setEditId("");
      await load();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }
  async function act(c: Claim, action: string) {
    const body: any = { action };
    if (action === "approve") {
      const dv = await ask({ title: "Approve claim", message: c.patient_name + ". Claim " + money(c.claim_amount) + ".", okLabel: "Approve", fields: [{ key: "amount", label: "Approved amount", type: "number", required: true }, { key: "ref", label: "Approval reference (optional)" }, { key: "note", label: "Note (optional)" }]}); if (!dv) return; const amt = dv.amount; if (!amt) return;
      body.amount = amt; body.ref = dv.ref || ""; body.note = dv.note || "";
    } else if (action === "settle") {
      const sv = await ask({ title: "Settle claim", message: c.patient_name + ". Approved " + money(c.approved_amount) + ".", okLabel: "Record settlement", fields: [{ key: "amount", label: "Amount received from insurer / TPA", type: "number", required: true }, { key: "ref", label: "Payment reference (UTR / cheque number)", required: true }, { key: "paidOn", label: "Payment date", type: "date", value: today(), required: true }] }); if (!sv) return; const amt = sv.amount; if (!amt) return;
      const ref = sv.ref; if (!ref) return;
      body.amount = amt; body.ref = ref; body.paidOn = sv.paidOn || today();
    } else if (["query", "reply", "reject"].includes(action)) {
      const nv = await ask({ title: action === "query" ? "Record a query" : action === "reply" ? "Reply to the insurer / TPA" : "Reject", okLabel: action === "reject" ? "Reject" : "Save", danger: action === "reject", fields: [{ key: "note", label: action === "query" ? "What did the insurer / TPA ask for?" : action === "reply" ? "Your reply" : "Rejection reason", type: "textarea", required: true }] }); if (!nv) return; const n = nv.note;
      if (!n) return; body.note = n;
    } else if (action === "reverse") {
      const rv = await ask({ title: "Reverse settlement", message: c.patient_name, okLabel: "Reverse", danger: true, fields: [{ key: "reason", label: "Reason for reversing the settlement", type: "textarea", required: true }] }); if (!rv) return; const r = rv.reason; if (!r) return; body.reason = r;
    } else if (action === "cancel") {
      if (!(await confirmBox("Cancel this claim?", "Yes, cancel", "Cancel claim"))) return;
    }
    setBusy(true);
    try {
      try { await call("/claims/" + c.id + "/action", "POST", body); }
      catch (e: any) {
        if (e.data?.incompleteDocs && (await confirmBox(e.message, "Submit anyway", "Documents not complete"))) await call("/claims/" + c.id + "/action", "POST", { ...body, allowIncomplete: true });
        else if (e.data?.existingInsurancePayment != null && (await confirmBox(e.message, "Record anyway", "Payment already recorded"))) await call("/claims/" + c.id + "/action", "POST", { ...body, acknowledgeExisting: true });
        else throw e;
      }
      toast.success("Updated"); await load();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }

  const canEditDocs = !!docClaim && (docClaim.status === "draft" || docClaim.status === "query");
  async function loadDocs(c: Claim) {
    try { const d = await call("/claims/" + c.id); setDocs(Array.isArray(d.documents) ? d.documents : []); } catch (e: any) { toast.error(e.message || "Failed"); }
  }
  async function openDocs(c: Claim) { setDocClaim(c); setDocs([]); setNewDoc(""); await loadDocs(c); }
  function closeDocs() { setDocClaim(null); load(); }
  async function tick(d: any) {
    if (!docClaim) return;
    try { await call("/claims/" + docClaim.id + "/documents/" + d.id, "PUT", { done: !d.done }); await loadDocs(docClaim); } catch (e: any) { toast.error(e.message || "Failed"); }
  }
  async function addDoc() {
    if (!docClaim || !newDoc.trim()) return;
    try { await call("/claims/" + docClaim.id + "/documents", "POST", { label: newDoc.trim() }); setNewDoc(""); await loadDocs(docClaim); } catch (e: any) { toast.error(e.message || "Failed"); }
  }
  async function removeDoc(d: any) {
    if (!docClaim) return;
    try { await call("/claims/" + docClaim.id + "/documents/" + d.id, "DELETE"); await loadDocs(docClaim); } catch (e: any) { toast.error(e.message || "Failed"); }
  }
  async function startReady(x: Ready) {
    setBusy(true);
    try {
      await call("/claims", "POST", { inwardId: x.inward_id });
      toast.success("Claim started");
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
        <div><h1 className="text-xl font-bold text-gray-900">Claims</h1><p className="text-sm text-gray-500">Final claims and insurer settlements.</p></div>
        <button type="button" onClick={openNew} className="px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-medium">New claim</button>
      </div>
      {form && (
        <div className="bg-white rounded-2xl border border-teal-200 p-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            {!editId && (
              <div className="md:col-span-2"><label className={lab}>Patient (insurance details must be added first)</label>
                <select className={sel} value={form.inwardId} onChange={(e) => set("inwardId", e.target.value)}><option value="">Select</option>{adms.map((a) => <option key={a.id} value={a.id}>{a.patient_name}{a.uhid ? "  " + a.uhid : ""}</option>)}</select></div>
            )}
            <div><label className={lab}>Claim amount (blank = final bill total)</label><Input type="number" value={form.claimAmount} onChange={(e) => set("claimAmount", e.target.value)} /></div>
            {editId && <div><label className={lab}>Claim reference</label><Input value={form.claimRef} onChange={(e) => set("claimRef", e.target.value)} /></div>}
            <div className="md:col-span-2"><label className={lab}>Notes</label><Input value={form.notes} onChange={(e) => set("notes", e.target.value)} /></div>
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
      {docClaim && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={closeDocs}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 space-y-3 my-8" onClick={(e) => e.stopPropagation()}>
            <div><p className="text-lg font-semibold text-gray-900">{docClaim.patient_name}</p><p className="text-xs text-gray-500">Documents ready: {docs.filter((d) => d.done).length}/{docs.length}</p></div>
            {docs.length === 0 ? <p className="text-sm text-gray-400">No documents listed.</p> : (
              <div className="space-y-1">
                {docs.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-gray-100 px-3 py-2">
                    <label className="flex items-center gap-2 text-sm text-gray-800"><input type="checkbox" checked={!!d.done} disabled={!canEditDocs} onChange={() => tick(d)} />{d.label}</label>
                    {canEditDocs ? <button type="button" onClick={() => removeDoc(d)} className="text-xs text-red-600">Remove</button> : null}
                  </div>
                ))}
              </div>
            )}
            {canEditDocs ? (
              <div className="flex gap-2"><Input placeholder="Add a document..." value={newDoc} onChange={(e) => setNewDoc(e.target.value)} /><button type="button" onClick={addDoc} className="px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-medium">Add</button></div>
            ) : <p className="text-xs text-gray-500">Documents can only be changed while the claim is a draft or has a query open.</p>}
            <button type="button" onClick={closeDocs} className="px-5 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium">Close</button>
          </div>
        </div>
      )}
      {dialog}
      {group === "active" && ready.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-gray-800">Ready to claim ({ready.length})</p>
          {ready.map((x) => (
            <div key={x.inward_id} className="bg-white rounded-2xl border border-teal-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900">{x.patient_name}{x.uhid ? "  " + x.uhid : ""}</p>
                <p className="text-xs text-gray-500">{[x.insurer_name, x.tpa_name].filter(Boolean).join("  ")}</p>
                <p className="text-xs text-gray-600 mt-0.5">Pre-auth approved {money(x.approved_amount)}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={"px-2 py-1 rounded-full text-xs font-medium " + (x.admission_status === "discharged" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-600")}>{x.admission_status === "discharged" ? "Discharged: claim due" : "Admitted"}</span>
                <button type="button" disabled={busy} onClick={() => startReady(x)} className="px-3 py-1.5 rounded-lg bg-teal-500 text-white text-xs font-medium disabled:opacity-50">Start claim</button>
              </div>
            </div>
          ))}
          {rows.length > 0 && <p className="text-sm font-semibold text-gray-800 pt-2">In progress ({rows.length})</p>}
        </div>
      )}
      {rows.length === 0 ? (group === "active" && ready.length > 0 ? null : <div className="text-center py-16 text-gray-400">No claims here.</div>) : (
        <div className="space-y-2">
          {rows.map((c) => (
            <div key={c.id} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{c.patient_name}{c.uhid ? "  " + c.uhid : ""}</p>
                  <p className="text-xs text-gray-500">{[c.insurer_name, c.tpa_name, c.policy_number].filter(Boolean).join("  ")}</p>
                  <p className="text-xs text-gray-600 mt-1">Claim {money(c.claim_amount)}{c.approved_amount != null ? "  Approved " + money(c.approved_amount) : ""}{c.settled_amount != null ? "  Received " + money(c.settled_amount) : ""}{c.docs_total ? "  Docs " + (c.docs_done || 0) + "/" + c.docs_total : ""}</p>
                  {c.decision_note ? <p className="text-xs text-gray-500 mt-1">Note: {c.decision_note}</p> : null}
                </div>
                <span className={"px-2 py-1 rounded-full text-xs font-medium " + (BADGE[c.status] || "bg-gray-100 text-gray-500")}>{c.status}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => openDocs(c)} className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs font-medium">Documents{c.docs_total ? " (" + (c.docs_done || 0) + "/" + c.docs_total + ")" : ""}</button>
                {(c.status === "draft" || c.status === "query") && <button type="button" onClick={() => openEdit(c)} className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs font-medium">Edit</button>}
                {(ACTS[c.status] || []).map(([k, l]) => (
                  <button key={k} type="button" disabled={busy} onClick={() => act(c, k)}
                    className={"px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50 " + (k === "approve" || k === "submit" || k === "settle" ? "bg-teal-500 text-white" : k === "reject" || k === "cancel" || k === "reverse" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700")}>{l}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}