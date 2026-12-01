import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";
import { getToken } from "../../api";
import PreauthFormButton from "./PreauthFormButton";
import { useStore } from "../../context/StoreContext";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft", submitted: "Submitted", query: "Query raised", approved: "Approved",
  partially_approved: "Partially approved", rejected: "Rejected", cancelled: "Cancelled",
};
const STATUS_CLS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700 border-gray-200", submitted: "bg-blue-50 text-blue-700 border-blue-200",
  query: "bg-amber-50 text-amber-700 border-amber-200", approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  partially_approved: "bg-teal-50 text-teal-700 border-teal-200", rejected: "bg-red-50 text-red-700 border-red-200",
  cancelled: "bg-gray-100 text-gray-500 border-gray-200",
};
const EVENT_LABEL: Record<string, string> = {
  created: "Request created", edited: "Details updated", submitted: "Submitted to insurer / TPA", query: "Query raised by insurer / TPA",
  query_reply: "Reply sent", approved: "Approved", partially_approved: "Partially approved", rejected: "Rejected",
  cancelled: "Cancelled", enhancement_requested: "Enhancement requested",
};
const GROUPS = [["open", "Open"], ["approved", "Approved"], ["closed", "Rejected / cancelled"], ["all", "All"]] as const;

const field = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 disabled:bg-gray-50 disabled:text-gray-500";
const label = "block text-xs font-medium text-gray-600 mb-1";
const rupee = (n: any) => "\u20B9" + Number(n || 0).toLocaleString("en-IN");
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

function useApi() {
  const { user } = useStore() as any;
  const hospitalId: string = user?.hospitalId || "";
  const call = useCallback(async (path: string, init?: RequestInit) => {
    const sep = path.includes("?") ? "&" : "?";
    const res = await fetch(BASE + "/insurance" + path + sep + "hospitalId=" + encodeURIComponent(hospitalId), {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() },
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "Something went wrong");
    return d;
  }, [hospitalId]);
  return { call };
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

// ---------- new request ----------
function NewRequest({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { call } = useApi();
  const [patients, setPatients] = useState<any[] | null>(null);
  const [inwardId, setInwardId] = useState("");
  const [ctx, setCtx] = useState<any>(null);
  const [f, setF] = useState({ diagnosis: "", proposedTreatment: "", expectedStayDays: "", estimatedAmount: "", doctorName: "", clinicalNotes: "" });
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    call("/admissions?status=admitted").then((r) => setPatients(r.filter((x: any) => x.insured))).catch((e) => { toast.error(e.message); setPatients([]); });
  }, [call]);

  async function pick(id: string) {
    setInwardId(id); setCtx(null);
    if (!id) return;
    try {
      const c = await call("/preauth/context/" + id);
      setCtx(c);
      setF((p) => ({ ...p, diagnosis: c.diagnosis || "", doctorName: c.doctor_name || "" }));
    } catch (e: any) { toast.error(e.message); }
  }
  async function create() {
    setSaving(true);
    try { const r = await call("/preauth", { method: "POST", body: JSON.stringify({ inwardId, ...f }) }); toast.success("Draft created"); onCreated(r.id); }
    catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }

  return (
    <Modal title="New pre-authorisation" onClose={onClose}>
      {patients === null ? <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-teal-600" /></div> : (
        <div className="space-y-3">
          <div><label className={label}>Admitted patient with insurance</label>
            <select className={field} value={inwardId} onChange={(e) => pick(e.target.value)}>
              <option value="">Select patient</option>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name}{p.uhid ? " · " + p.uhid : ""}{[p.ward, p.bed_number].filter(Boolean).length ? " · " + [p.ward, p.bed_number].filter(Boolean).join("/") : ""}</option>)}
            </select>
            {patients.length === 0 && <p className="mt-1 text-xs text-amber-700">No admitted patient has insurance details yet. Add them in the Patients tab first.</p>}
          </div>
          {ctx && (<>
            <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">{[ctx.insurer_name, ctx.tpa_name && "via " + ctx.tpa_name, ctx.policy_number && "Policy " + ctx.policy_number].filter(Boolean).join(" · ") || "Insurance on file"}</p>
            <div><label className={label}>Diagnosis</label><input className={field} maxLength={500} value={f.diagnosis} onChange={(e) => set("diagnosis", e.target.value)} /></div>
            <div><label className={label}>Proposed treatment / procedure</label><input className={field} maxLength={800} value={f.proposedTreatment} onChange={(e) => set("proposedTreatment", e.target.value)} /></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className={label}>Treating doctor</label><input className={field} maxLength={120} value={f.doctorName} onChange={(e) => set("doctorName", e.target.value)} /></div>
              <div><label className={label}>Expected stay (days)</label><input className={field} inputMode="numeric" value={f.expectedStayDays} onChange={(e) => set("expectedStayDays", e.target.value.replace(/\D/g, ""))} /></div>
              <div><label className={label}>Estimated amount (₹)</label><input className={field} inputMode="decimal" value={f.estimatedAmount} onChange={(e) => set("estimatedAmount", e.target.value.replace(/[^0-9.]/g, ""))} />
                {ctx.bill_so_far > 0 && <button type="button" className="mt-1 text-[11px] font-medium text-teal-700 hover:underline" onClick={() => set("estimatedAmount", String(ctx.bill_so_far))}>Use bill so far ({rupee(ctx.bill_so_far)})</button>}</div>
            </div>
            <div><label className={label}>Clinical notes / medical justification</label><textarea className={field} rows={3} maxLength={2000} value={f.clinicalNotes} onChange={(e) => set("clinicalNotes", e.target.value)} /></div>
            <div className="flex justify-end pt-1"><button type="button" disabled={saving} onClick={create} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">{saving ? "Creating…" : "Create draft"}</button></div>
          </>)}
        </div>
      )}
    </Modal>
  );
}

// ---------- request detail ----------
function Detail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { call } = useApi();
  const [data, setData] = useState<{ request: any; events: any[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ diagnosis: "", proposedTreatment: "", expectedStayDays: "", estimatedAmount: "", doctorName: "", clinicalNotes: "" });
  const [act, setAct] = useState<"" | "query" | "reply" | "approve" | "reject" | "cancel" | "enhance">("");
  const [a, setA] = useState({ note: "", amount: "", ref: "" });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const load = useCallback(async () => {
    try {
      const d = await call("/preauth/" + id);
      setData(d);
      const r = d.request;
      setF({ diagnosis: r.diagnosis || "", proposedTreatment: r.proposed_treatment || "", expectedStayDays: r.expected_stay_days != null ? String(r.expected_stay_days) : "",
        estimatedAmount: String(Number(r.requested_amount || 0)), doctorName: r.doctor_name || "", clinicalNotes: r.clinical_notes || "" });
    } catch (e: any) { toast.error(e.message); closeRef.current(); }
  }, [call, id]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <Modal title="Pre-authorisation" onClose={onClose}><div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-teal-600" /></div></Modal>;
  const r = data.request;
  const editable = r.status === "draft" || r.status === "query";
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function run(fn: () => Promise<any>, ok: string, close = false) {
    setBusy(true);
    try { await fn(); toast.success(ok); setAct(""); setA({ note: "", amount: "", ref: "" }); onChanged(); if (close) onClose(); else await load(); }
    catch (e: any) { toast.error(e.message); }
    finally { setBusy(false); }
  }
  const save = () => run(() => call("/preauth/" + id, { method: "PATCH", body: JSON.stringify(f) }), "Saved");
  const doAction = (action: string, ok: string) => run(() => call("/preauth/" + id + "/action", { method: "POST", body: JSON.stringify({ action, note: a.note, amount: a.amount, ref: a.ref }) }), ok);
  const submit = async () => {
    setBusy(true);
    try {
      await call("/preauth/" + id, { method: "PATCH", body: JSON.stringify(f) });
      await call("/preauth/" + id + "/action", { method: "POST", body: JSON.stringify({ action: "submit" }) });
      toast.success("Submitted"); onChanged(); await load();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const enhance = () => run(() => call("/preauth/" + id + "/enhancement", { method: "POST", body: JSON.stringify({ amount: a.amount, reason: a.note }) }), "Enhancement draft created", true);

  const decided = r.status === "approved" || r.status === "partially_approved";
  const authorised = Number(r.approved_amount || 0) + Number(r.enhancement_approved || 0);
  const actBtn = (k: typeof act, text: string, cls = "border-gray-300 text-gray-700 hover:bg-gray-50") => (
    <button type="button" onClick={() => { setAct(k); setA({ note: "", amount: k === "approve" ? String(Number(r.requested_amount || 0)) : "", ref: "" }); }}
      className={"rounded-lg border px-3 py-1.5 text-xs font-semibold " + cls + (act === k ? " ring-2 ring-teal-500/30" : "")}>{text}</button>
  );

  return (
    <Modal title={(r.kind === "enhancement" ? "Enhancement · " : "Pre-authorisation · ") + r.patient_name} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge s={r.status} />
          <span className="text-xs text-gray-500">{[r.uhid, [r.ward, r.bed_number].filter(Boolean).join("/"), r.insurer_name, r.tpa_name && "via " + r.tpa_name, r.policy_number && "Policy " + r.policy_number].filter(Boolean).join(" · ")}</span>
        </div>

        {decided && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            Approved <b>{rupee(r.approved_amount)}</b> of {rupee(r.requested_amount)} requested{r.approval_ref ? " · Ref " + r.approval_ref : ""}
            {r.kind === "initial" && Number(r.enhancement_approved) > 0 && <> · with enhancements <b>{rupee(authorised)}</b> authorised</>}
            {r.decision_note && <p className="mt-1 text-xs">{r.decision_note}</p>}
          </div>
        )}
        {r.status === "rejected" && r.decision_note && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Rejected: {r.decision_note}</div>}

        <div className="space-y-3">
          <div><label className={label}>Diagnosis</label><input className={field} disabled={!editable} maxLength={500} value={f.diagnosis} onChange={(e) => set("diagnosis", e.target.value)} /></div>
          <div><label className={label}>{r.kind === "enhancement" ? "Treatment" : "Proposed treatment / procedure"}</label><input className={field} disabled={!editable} maxLength={800} value={f.proposedTreatment} onChange={(e) => set("proposedTreatment", e.target.value)} /></div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className={label}>Treating doctor</label><input className={field} disabled={!editable} maxLength={120} value={f.doctorName} onChange={(e) => set("doctorName", e.target.value)} /></div>
            <div><label className={label}>Expected stay (days)</label><input className={field} disabled={!editable} inputMode="numeric" value={f.expectedStayDays} onChange={(e) => set("expectedStayDays", e.target.value.replace(/\D/g, ""))} /></div>
            <div><label className={label}>{r.kind === "enhancement" ? "Additional amount (₹)" : "Estimated amount (₹)"}</label><input className={field} disabled={!editable} inputMode="decimal" value={f.estimatedAmount} onChange={(e) => set("estimatedAmount", e.target.value.replace(/[^0-9.]/g, ""))} /></div>
          </div>
          <div><label className={label}>{r.kind === "enhancement" ? "Reason for enhancement" : "Clinical notes / medical justification"}</label><textarea className={field} disabled={!editable} rows={3} maxLength={2000} value={f.clinicalNotes} onChange={(e) => set("clinicalNotes", e.target.value)} /></div>
        </div>

        <div className="space-y-3 border-t border-gray-100 pt-3">
          <div className="flex flex-wrap gap-2">
            <PreauthFormButton id={r.id} />
            {editable && <button type="button" disabled={busy} onClick={save} className="rounded-lg border border-teal-600 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50">Save changes</button>}
            {r.status === "draft" && <button type="button" disabled={busy} onClick={submit} className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60">Submit to insurer / TPA</button>}
            {r.status === "submitted" && actBtn("query", "Insurer raised a query")}
            {r.status === "query" && actBtn("reply", "Send reply & resubmit")}
            {(r.status === "submitted" || r.status === "query") && actBtn("approve", "Record approval", "border-emerald-600 text-emerald-700 hover:bg-emerald-50")}
            {(r.status === "submitted" || r.status === "query") && actBtn("reject", "Record rejection", "border-red-500 text-red-600 hover:bg-red-50")}
            {decided && r.kind === "initial" && actBtn("enhance", "Request enhancement")}
            {(r.status === "draft" || r.status === "submitted" || r.status === "query") && actBtn("cancel", "Cancel request", "border-gray-300 text-gray-500 hover:bg-gray-50")}
          </div>

          {act && (
            <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
              {(act === "approve" || act === "enhance") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label className={label}>{act === "enhance" ? "Additional amount needed (₹)" : "Approved amount (₹)"}</label><input className={field} inputMode="decimal" value={a.amount} onChange={(e) => setA({ ...a, amount: e.target.value.replace(/[^0-9.]/g, "") })} /></div>
                  {act === "approve" && <div><label className={label}>Authorisation reference</label><input className={field} maxLength={80} value={a.ref} onChange={(e) => setA({ ...a, ref: e.target.value })} /></div>}
                </div>
              )}
              <div><label className={label}>{act === "query" ? "What did the insurer / TPA ask for?" : act === "reply" ? "Your reply" : act === "reject" ? "Rejection reason" : act === "enhance" ? "Reason for enhancement" : "Note (optional)"}</label>
                <textarea className={field} rows={2} maxLength={act === "enhance" ? 2000 : 1000} value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} /></div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAct("")} className="rounded-lg px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100">Back</button>
                <button type="button" disabled={busy} onClick={() => act === "enhance" ? enhance() : doAction(act, act === "approve" ? "Approval recorded" : "Saved")}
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
                {ev.amount != null && ["created", "approved", "partially_approved", "enhancement_requested", "edited"].includes(ev.kind) && <> · {rupee(ev.amount)}</>}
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

export default function HAPreauth() {
  const { call } = useApi();
  const [group, setGroup] = useState<"open" | "approved" | "closed" | "all">("open");
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [openId, setOpenId] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try { setRows(await call("/preauth" + (group === "all" ? "" : "?group=" + group))); setErr(""); }
    catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }, [call, group]);
  useEffect(() => { setLoading(true); load(); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {GROUPS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setGroup(k)} className={"rounded-full border px-3 py-1 text-xs font-medium " + (group === k ? "border-teal-600 bg-teal-50 text-teal-700" : "border-gray-200 text-gray-600")}>{l}</button>
        ))}
        <button type="button" onClick={() => setCreating(true)} className="ml-auto flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700"><Plus className="h-4 w-4" /> New pre-authorisation</button>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      {loading ? <div className="py-16 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-teal-600" /></div> : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-500">No pre-authorisation requests here.</p>
      ) : (
        <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white">
          {rows.map((r) => (
            <button type="button" key={r.id} onClick={() => setOpenId(r.id)} className="flex w-full flex-wrap items-center gap-3 p-4 text-left hover:bg-gray-50">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm font-semibold text-gray-900">{r.patient_name}{r.kind === "enhancement" && <span className="ml-2 rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-medium text-purple-700">Enhancement</span>}</p>
                <p className="truncate text-xs text-gray-500">{[r.uhid, r.diagnosis].filter(Boolean).join(" · ") || "No diagnosis yet"}</p>
              </div>
              <div className="min-w-0 flex-1 basis-40 text-xs text-gray-600">
                <p className="font-medium text-gray-800">{[r.insurer_name, r.tpa_name && "via " + r.tpa_name].filter(Boolean).join(" ") || "Insurer not selected"}</p>
                <p>Requested {rupee(r.requested_amount)}{r.approved_amount != null && <> · Approved {rupee(r.approved_amount)}</>}</p>
              </div>
              <div className="text-right"><Badge s={r.status} /><p className="mt-1 text-[11px] text-gray-400">{when(r.updated_at)}</p></div>
            </button>
          ))}
        </div>
      )}
      {creating && <NewRequest onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setOpenId(id); load(); }} />}
      {openId && <Detail id={openId} onClose={() => setOpenId("")} onChanged={load} />}
    </div>
  );
}
