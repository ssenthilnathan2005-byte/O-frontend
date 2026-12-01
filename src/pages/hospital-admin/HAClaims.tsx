import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";
import { getToken } from "../../api";
import { useStore } from "../../context/StoreContext";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft", submitted: "Submitted", query: "Query raised", approved: "Approved, awaiting payment",
  settled: "Settled", rejected: "Rejected", cancelled: "Cancelled",
};
const STATUS_CLS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700 border-gray-200", submitted: "bg-blue-50 text-blue-700 border-blue-200",
  query: "bg-amber-50 text-amber-700 border-amber-200", approved: "bg-teal-50 text-teal-700 border-teal-200",
  settled: "bg-emerald-50 text-emerald-700 border-emerald-200", rejected: "bg-red-50 text-red-700 border-red-200",
  cancelled: "bg-gray-100 text-gray-500 border-gray-200",
};
const EVENT_LABEL: Record<string, string> = {
  created: "Claim created", edited: "Details updated", submitted: "Submitted to insurer / TPA", query: "Query raised by insurer / TPA",
  query_reply: "Reply sent", approved: "Approved by insurer / TPA", rejected: "Rejected", cancelled: "Cancelled",
  settled: "Settlement received", settlement_reversed: "Settlement reversed",
};
const GROUPS = [["open", "Open"], ["approved", "Awaiting payment"], ["settled", "Settled"], ["closed", "Rejected / cancelled"], ["all", "All"]] as const;
type Group = (typeof GROUPS)[number][0];

const field = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 disabled:bg-gray-50 disabled:text-gray-500";
const label = "block text-xs font-medium text-gray-600 mb-1";
const rupee = (n: any) => "\u20B9" + Number(n || 0).toLocaleString("en-IN");
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const todayStr = () => { const d = new Date(Date.now() + 5.5 * 3600 * 1000); return d.toISOString().slice(0, 10); };

function useApi() {
  const { user } = useStore() as any;
  const hospitalId: string = user?.hospitalId || "";
  const isAdmin = user?.role === "hospital_admin" || user?.role === "admin";
  const call = useCallback(async (path: string, init?: RequestInit) => {
    const sep = path.includes("?") ? "&" : "?";
    const res = await fetch(BASE + "/insurance" + path + sep + "hospitalId=" + encodeURIComponent(hospitalId), {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() },
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { const e: any = new Error(d.error || "Something went wrong"); e.data = d; throw e; }
    return d;
  }, [hospitalId]);
  return { call, isAdmin };
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white px-5 py-3">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

const Badge = ({ s }: { s: string }) => <span className={"rounded-full border px-2.5 py-0.5 text-[11px] font-medium " + (STATUS_CLS[s] || "")}>{STATUS_LABEL[s] || s}</span>;
const Spinner = () => <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-teal-600" /></div>;

// ---------- summary cards ----------
function Summary({ s }: { s: any }) {
  const card = (t: string, v: string, sub: string) => (
    <div className="rounded-2xl border border-gray-100 bg-white p-3">
      <p className="text-[11px] text-gray-500">{t}</p>
      <p className="mt-0.5 text-lg font-bold text-gray-900">{v}</p>
      <p className="text-[11px] text-gray-400">{sub}</p>
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      {card("Open claims", String(s.openCount), "drafts and with insurer")}
      {card("With insurer / TPA", rupee(s.withInsurerAmount), s.withInsurerCount + " claim" + (s.withInsurerCount === 1 ? "" : "s") + " waiting")}
      {card("Approved, not yet paid", rupee(s.awaitingAmount), s.awaitingCount + " claim" + (s.awaitingCount === 1 ? "" : "s") + " (receivable)")}
      {card("Settled this month", rupee(s.settledMonthAmount), s.settledMonthCount + " claim" + (s.settledMonthCount === 1 ? "" : "s"))}
    </div>
  );
}

// ---------- new claim ----------
function NewClaim({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { call } = useApi();
  const [patients, setPatients] = useState<any[] | null>(null);
  const [inwardId, setInwardId] = useState("");
  const [ctx, setCtx] = useState<any>(null);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    call("/admissions").then((r) => setPatients(r.filter((x: any) => x.insured))).catch((e) => { toast.error(e.message); setPatients([]); });
  }, [call]);

  async function pick(id: string) {
    setInwardId(id); setCtx(null); setAmount("");
    if (!id) return;
    try {
      const c = await call("/claims/context/" + id);
      setCtx(c);
      setAmount(c.suggested_amount > 0 ? String(c.suggested_amount) : "");
    } catch (e: any) { toast.error(e.message); }
  }
  async function create() {
    setSaving(true);
    try { const r = await call("/claims", { method: "POST", body: JSON.stringify({ inwardId, claimAmount: amount }) }); toast.success("Claim draft created"); onCreated(r.id); }
    catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }

  return (
    <Modal title="New claim" onClose={onClose}>
      {patients === null ? <Spinner /> : (
        <div className="space-y-3">
          <div><label className={label}>Patient with insurance</label>
            <select className={field} value={inwardId} onChange={(e) => pick(e.target.value)}>
              <option value="">Select patient</option>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name}{p.uhid ? " · " + p.uhid : ""}{p.status === "discharged" ? " · Discharged" : " · Admitted"}</option>)}
            </select>
            {patients.length === 0 && <p className="mt-1 text-xs text-amber-700">No patient has insurance details yet. Add them in the Patients tab first.</p>}
          </div>
          {ctx && (<>
            <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">{[ctx.insurer_name, ctx.tpa_name && "via " + ctx.tpa_name, ctx.policy_number && "Policy " + ctx.policy_number, ctx.coverage_type === "reimbursement" ? "Reimbursement" : "Cashless"].filter(Boolean).join(" · ")}</p>
            {ctx.open_claim_id && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">This admission already has an open claim. <button type="button" className="font-semibold underline" onClick={() => onCreated(ctx.open_claim_id)}>Open it</button></p>}
            {ctx.admission_status !== "discharged" && <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">The patient is still admitted, so the bill may still change. You can submit the claim now or after discharge.</p>}
            {ctx.bill && (
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-gray-50 p-2"><p className="text-gray-500">Bill so far</p><p className="font-semibold text-gray-900">{rupee(ctx.bill.total)}</p></div>
                <div className="rounded-lg bg-gray-50 p-2"><p className="text-gray-500">Paid</p><p className="font-semibold text-gray-900">{rupee(ctx.bill.paid)}</p></div>
                <div className="rounded-lg bg-gray-50 p-2"><p className="text-gray-500">Pre-auth approved</p><p className="font-semibold text-gray-900">{ctx.preauth_approved > 0 ? rupee(ctx.preauth_approved) : "None"}</p></div>
              </div>
            )}
            <div><label className={label}>Claim amount (₹)</label>
              <input className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
              {ctx.suggested_amount > 0 && <p className="mt-1 text-[11px] text-gray-500">Suggested {rupee(ctx.suggested_amount)} ({ctx.suggested_basis}). You can change it before submitting.</p>}
            </div>
            <div>
              <p className={label}>Document checklist{ctx.checklist_is_default ? " (standard list: this insurer has none set)" : ""}</p>
              <p className="text-xs text-gray-600">{ctx.checklist.join(", ")}</p>
            </div>
            <div className="flex justify-end pt-1"><button type="button" disabled={saving || !!ctx.open_claim_id} onClick={create} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">{saving ? "Creating…" : "Create draft"}</button></div>
          </>)}
        </div>
      )}
    </Modal>
  );
}

// ---------- claim detail ----------
type Act = "" | "query" | "reply" | "approve" | "reject" | "settle" | "reverse" | "cancel";

function Detail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { call, isAdmin } = useApi();
  const [data, setData] = useState<{ claim: any; documents: any[]; events: any[]; bill: any } | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ claimAmount: "", claimRef: "", notes: "" });
  const [act, setAct] = useState<Act>("");
  const [a, setA] = useState({ note: "", amount: "", ref: "", paidOn: todayStr() });
  const [newDoc, setNewDoc] = useState("");
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const load = useCallback(async () => {
    try {
      const d = await call("/claims/" + id);
      setData(d);
      const c = d.claim;
      setF({ claimAmount: String(Number(c.claim_amount || 0)), claimRef: c.claim_ref || "", notes: c.notes || "" });
    } catch (e: any) { toast.error(e.message); closeRef.current(); }
  }, [call, id]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <Modal title="Claim" onClose={onClose}><Spinner /></Modal>;
  const c = data.claim, bill = data.bill;
  const editable = c.status === "draft" || c.status === "query";
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  const resetAct = () => { setAct(""); setA({ note: "", amount: "", ref: "", paidOn: todayStr() }); };

  async function run(fn: () => Promise<any>, ok: string) {
    setBusy(true);
    try { const r = await fn(); toast.success(ok); resetAct(); onChanged(); await load(); return r; }
    catch (e: any) { toast.error(e.message); }
    finally { setBusy(false); }
  }
  const save = () => run(() => call("/claims/" + id, { method: "PATCH", body: JSON.stringify(f) }), "Saved");
  const doAction = (action: string, ok: string, extra?: Record<string, unknown>) =>
    run(() => call("/claims/" + id + "/action", { method: "POST", body: JSON.stringify({ action, note: a.note, amount: a.amount, ref: a.ref, paidOn: a.paidOn, ...extra }) }), ok);

  async function submit() {
    setBusy(true);
    try {
      await call("/claims/" + id, { method: "PATCH", body: JSON.stringify(f) });
      const send = (allowIncomplete: boolean) => call("/claims/" + id + "/action", { method: "POST", body: JSON.stringify({ action: "submit", allowIncomplete }) });
      try { await send(false); }
      catch (e: any) {
        if (e.data && e.data.incompleteDocs && window.confirm(e.message + " Submit anyway?")) await send(true);
        else throw e;
      }
      toast.success("Submitted"); onChanged(); await load();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }
  async function settle() {
    setBusy(true);
    try {
      const send = (ack: boolean) => call("/claims/" + id + "/action", { method: "POST", body: JSON.stringify({ action: "settle", note: a.note, amount: a.amount, ref: a.ref, paidOn: a.paidOn, acknowledgeExisting: ack }) });
      try { await send(false); }
      catch (e: any) {
        if (e.data && e.data.existingInsurancePayment && window.confirm(e.message + " Record this settlement anyway?")) await send(true);
        else throw e;
      }
      toast.success("Settlement recorded"); resetAct(); onChanged(); await load();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  }
  async function toggleDoc(d: any) {
    try { await call("/claims/" + id + "/documents/" + d.id, { method: "PUT", body: JSON.stringify({ done: !d.done }) }); await load(); onChanged(); }
    catch (e: any) { toast.error(e.message); }
  }
  async function addDoc() {
    if (!newDoc.trim()) return;
    try { await call("/claims/" + id + "/documents", { method: "POST", body: JSON.stringify({ label: newDoc }) }); setNewDoc(""); await load(); onChanged(); }
    catch (e: any) { toast.error(e.message); }
  }
  async function removeDoc(d: any) {
    try { await call("/claims/" + id + "/documents/" + d.id, { method: "DELETE" }); await load(); onChanged(); }
    catch (e: any) { toast.error(e.message); }
  }

  const insurerPays = c.settled_amount != null ? Number(c.settled_amount) : c.approved_amount != null ? Number(c.approved_amount) : Number(c.claim_amount || 0);
  const patientPays = bill ? Math.max(bill.total - insurerPays, 0) : null;
  const live = ["submitted", "query", "approved"].includes(c.status);
  const reimb = c.coverage_type === "reimbursement";
  const actBtn = (k: Act, text: string, cls = "border-gray-300 text-gray-700 hover:bg-gray-50") => (
    <button type="button" onClick={() => {
      setAct(k);
      setA({ note: "", amount: k === "approve" ? String(Number(c.claim_amount || 0)) : k === "settle" ? String(Number(c.approved_amount != null ? c.approved_amount : c.claim_amount || 0)) : "", ref: "", paidOn: todayStr() });
    }} className={"rounded-lg border px-3 py-1.5 text-xs font-semibold " + cls + (act === k ? " ring-2 ring-teal-500/30" : "")}>{text}</button>
  );
  const confirmText = act === "approve" ? "Approval recorded" : act === "settle" ? "Settlement recorded" : act === "reverse" ? "Settlement reversed" : "Saved";

  return (
    <Modal title={"Claim · " + c.patient_name} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge s={c.status} />
          <span className="text-xs text-gray-500">{[c.uhid, [c.ward, c.bed_number].filter(Boolean).join("/"), c.insurer_name, c.tpa_name && "via " + c.tpa_name, c.policy_number && "Policy " + c.policy_number, reimb ? "Reimbursement" : "Cashless"].filter(Boolean).join(" · ")}</span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg bg-gray-50 p-2"><p className="text-gray-500">Final bill</p><p className="font-semibold text-gray-900">{bill ? rupee(bill.total) : "—"}</p></div>
          <div className="rounded-lg bg-gray-50 p-2"><p className="text-gray-500">Claimed</p><p className="font-semibold text-gray-900">{rupee(c.claim_amount)}</p></div>
          <div className="rounded-lg bg-gray-50 p-2"><p className="text-gray-500">Approved</p><p className="font-semibold text-gray-900">{c.approved_amount != null ? rupee(c.approved_amount) : "—"}</p></div>
          <div className="rounded-lg bg-gray-50 p-2"><p className="text-gray-500">Received</p><p className="font-semibold text-gray-900">{c.settled_amount != null ? rupee(c.settled_amount) : "—"}</p></div>
        </div>
        {bill && c.status !== "rejected" && c.status !== "cancelled" && (
          <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">
            Insurance {c.status === "settled" ? "paid" : "pays"} <b>{rupee(insurerPays)}</b> · Patient pays <b>{rupee(patientPays)}</b> (co-pay and non-covered items)
            {!reimb && <> · Remaining balance on the bill <b>{rupee(bill.balance)}</b></>}
            {bill.balance < -0.009 && <span className="block mt-0.5 text-amber-800">The bill is overpaid by {rupee(-bill.balance)}. Refund the patient from the billing screen.</span>}
          </p>
        )}
        {reimb && live && <p className="text-[11px] text-gray-500">Reimbursement claim: the insurer pays the patient, so a settlement is recorded here but not added to the hospital bill.</p>}
        {c.payment_missing && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">The payment posted for this settlement was removed from the bill. The hospital admin can reverse this settlement and record it again.</p>}
        {c.status === "approved" && c.approval_ref && <p className="text-xs text-gray-500">Approval ref {c.approval_ref}{c.decision_note ? " · " + c.decision_note : ""}</p>}
        {c.status === "settled" && <p className="text-xs text-gray-500">{[c.settlement_ref && "Ref " + c.settlement_ref, c.settled_on && "Paid " + String(c.settled_on).slice(0, 10), !c.payment_id && "Not added to the hospital bill"].filter(Boolean).join(" · ")}</p>}
        {c.status === "rejected" && c.decision_note && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Rejected: {c.decision_note}</div>}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label className={label}>Claim amount (₹)</label><input className={field} disabled={!editable} inputMode="decimal" value={f.claimAmount} onChange={(e) => set("claimAmount", e.target.value.replace(/[^0-9.]/g, ""))} /></div>
          <div><label className={label}>Insurer / TPA claim number</label><input className={field} disabled={!editable} maxLength={80} value={f.claimRef} onChange={(e) => set("claimRef", e.target.value)} /></div>
        </div>
        <div><label className={label}>Notes</label><textarea className={field} disabled={!editable} rows={2} maxLength={2000} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></div>

        <div className="border-t border-gray-100 pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Documents ({data.documents.filter((d) => d.done).length}/{data.documents.length} ready)</p>
          <ul className="space-y-1.5">
            {data.documents.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-sm text-gray-800">
                <input type="checkbox" className="h-4 w-4 accent-teal-600" checked={!!d.done} disabled={!editable} onChange={() => toggleDoc(d)} />
                <span className={d.done ? "text-gray-500 line-through" : ""}>{d.label}</span>
                {editable && <button type="button" onClick={() => removeDoc(d)} className="ml-auto rounded p-0.5 text-gray-400 hover:text-red-600" aria-label={"Remove " + d.label}><X className="h-3.5 w-3.5" /></button>}
              </li>
            ))}
          </ul>
          {editable && (
            <div className="mt-2 flex gap-2">
              <input className={field} placeholder="Add a document" maxLength={160} value={newDoc} onChange={(e) => setNewDoc(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addDoc(); }} />
              <button type="button" onClick={addDoc} className="rounded-lg border border-gray-300 px-3 text-xs font-semibold text-gray-700 hover:bg-gray-50">Add</button>
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-gray-100 pt-3">
          <div className="flex flex-wrap gap-2">
            {editable && <button type="button" disabled={busy} onClick={save} className="rounded-lg border border-teal-600 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50">Save changes</button>}
            {c.status === "draft" && <button type="button" disabled={busy} onClick={submit} className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60">Submit to insurer / TPA</button>}
            {c.status === "submitted" && actBtn("query", "Insurer raised a query")}
            {c.status === "query" && actBtn("reply", "Send reply & resubmit")}
            {(c.status === "submitted" || c.status === "query") && actBtn("approve", "Record approval", "border-emerald-600 text-emerald-700 hover:bg-emerald-50")}
            {(c.status === "submitted" || c.status === "query") && actBtn("reject", "Record rejection", "border-red-500 text-red-600 hover:bg-red-50")}
            {live && actBtn("settle", "Record settlement", "border-emerald-600 text-emerald-700 hover:bg-emerald-50")}
            {c.status === "settled" && isAdmin && actBtn("reverse", "Reverse settlement", "border-red-500 text-red-600 hover:bg-red-50")}
            {(c.status === "draft" || live) && actBtn("cancel", "Cancel claim", "border-gray-300 text-gray-500 hover:bg-gray-50")}
          </div>
          {c.status === "draft" && c.admission_status !== "discharged" && <p className="text-[11px] text-gray-500">The patient is still admitted, so the final bill may still change before you submit.</p>}

          {act && (
            <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
              {(act === "approve" || act === "settle") && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div><label className={label}>{act === "approve" ? "Approved amount (₹)" : "Amount received (₹)"}</label><input className={field} inputMode="decimal" value={a.amount} onChange={(e) => setA({ ...a, amount: e.target.value.replace(/[^0-9.]/g, "") })} /></div>
                  <div><label className={label}>{act === "approve" ? "Approval reference (optional)" : "Payment reference (UTR / cheque no.)"}</label><input className={field} maxLength={80} value={a.ref} onChange={(e) => setA({ ...a, ref: e.target.value })} /></div>
                  {act === "settle" && <div><label className={label}>Date received</label><input type="date" className={field} max={todayStr()} value={a.paidOn} onChange={(e) => setA({ ...a, paidOn: e.target.value })} /></div>}
                </div>
              )}
              {act === "settle" && !reimb && <p className="text-[11px] text-gray-500">This adds an insurance payment of the amount above to the patient&apos;s bill. Any difference (co-pay, deductions) stays as the patient&apos;s remaining balance.</p>}
              {act === "cancel" ? <p className="text-xs text-gray-600">Cancel this claim? You can create a new one for this admission afterwards.</p> : (
                <div><label className={label}>{act === "query" ? "What did the insurer / TPA ask for?" : act === "reply" ? "Your reply" : act === "reject" ? "Rejection reason" : act === "reverse" ? "Reason for reversing (required)" : "Note (optional)"}</label>
                  <textarea className={field} rows={2} maxLength={1000} value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} /></div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={resetAct} className="rounded-lg px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100">Back</button>
                <button type="button" disabled={busy} onClick={() => (act === "settle" ? settle() : doAction(act, confirmText, act === "reverse" ? { reason: a.note } : undefined))}
                  className="rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60">Confirm</button>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-gray-100 pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Timeline</p>
          <ol className="space-y-2">
            {data.events.map((ev) => (
              <li key={ev.id} className="text-xs text-gray-600">
                <span className="font-medium text-gray-800">{EVENT_LABEL[ev.kind] || ev.kind}</span>
                {ev.amount != null && ["created", "edited", "submitted", "approved", "settled", "settlement_reversed"].includes(ev.kind) && <> · {rupee(ev.amount)}</>}
                <span className="text-gray-400"> · {when(ev.created_at)}{ev.by_user ? " · " + ev.by_user : ""}</span>
                {ev.note && <p className="mt-0.5 text-gray-500">{ev.note}</p>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Modal>
  );
}

export default function HAClaims() {
  const { call } = useApi();
  const [group, setGroup] = useState<Group>("open");
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [openId, setOpenId] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([call("/claims" + (group === "all" ? "" : "?group=" + group)), call("/claims/summary")]);
      setRows(list); setSummary(sum); setErr("");
    } catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }, [call, group]);
  useEffect(() => { setLoading(true); load(); }, [load]);

  return (
    <div className="space-y-3">
      {summary && <Summary s={summary} />}
      <div className="flex flex-wrap items-center gap-2">
        {GROUPS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setGroup(k)} className={"rounded-full border px-3 py-1 text-xs font-medium " + (group === k ? "border-teal-600 bg-teal-50 text-teal-700" : "border-gray-200 text-gray-600")}>{l}</button>
        ))}
        <button type="button" onClick={() => setCreating(true)} className="ml-auto flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700"><Plus className="h-4 w-4" /> New claim</button>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      {loading ? <div className="py-16 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-teal-600" /></div> : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-500">No claims here.</p>
      ) : (
        <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white">
          {rows.map((r) => (
            <button type="button" key={r.id} onClick={() => setOpenId(r.id)} className="flex w-full flex-wrap items-center gap-3 p-4 text-left hover:bg-gray-50">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm font-semibold text-gray-900">{r.patient_name}{r.admission_status !== "discharged" && <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">Admitted</span>}</p>
                <p className="truncate text-xs text-gray-500">{[r.uhid, r.docs_total > 0 && r.docs_done + "/" + r.docs_total + " documents"].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="min-w-0 flex-1 basis-40 text-xs text-gray-600">
                <p className="font-medium text-gray-800">{[r.insurer_name, r.tpa_name && "via " + r.tpa_name].filter(Boolean).join(" ") || "Insurer not selected"}</p>
                <p>Claimed {rupee(r.claim_amount)}{r.approved_amount != null && <> · Approved {rupee(r.approved_amount)}</>}{r.settled_amount != null && <> · Received {rupee(r.settled_amount)}</>}</p>
              </div>
              <div className="text-right"><Badge s={r.status} /><p className="mt-1 text-[11px] text-gray-400">{when(r.updated_at)}</p></div>
            </button>
          ))}
        </div>
      )}
      {creating && <NewClaim onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setOpenId(id); load(); }} />}
      {openId && <Detail id={openId} onClose={() => setOpenId("")} onChanged={load} />}
    </div>
  );
}
