import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Search, X, FileCheck2 } from "lucide-react";
import DateInput from "@/components/DateInput";
import { getToken } from "../../api";
import { useStore } from "../../context/StoreContext";
import HAPreauth from "./HAPreauth";
import HAClaims from "./HAClaims";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

type Insurer = { id: string; name: string; kind: "insurer" | "tpa"; coverage_type: string; submission_method: string; contact: string | null; doc_checklist: string[]; active: boolean };
type Adm = {
  id: string; patient_name: string; phone: string | null; age: number | null; gender: string | null; ward: string | null; bed_number: string | null;
  status: string; admitted_at: string; uhid: string | null; diagnosis: string | null; insured: boolean;
  policy_number: string | null; member_id: string | null; coverage_type: string | null; verification: string | null; insurer_name: string | null; tpa_name: string | null;
};

const VERIFY_LABEL: Record<string, string> = { pending: "Pending", verified: "Verified", rejected: "Not covered" };
const VERIFY_CLS: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  verified: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-red-50 text-red-700 border-red-200",
};
const COVER_LABEL: Record<string, string> = { cashless: "Cashless", reimbursement: "Reimbursement", both: "Cashless & reimbursement" };
const SUBMIT_LABEL: Record<string, string> = { portal: "Portal", email: "Email", other: "Other" };
const STANDARD_CHECKLIST = ["Pre-authorisation form", "Patient ID proof", "Insurance card copy", "Doctor's diagnosis and treatment note", "Investigation reports", "Final bill", "Discharge summary"];

const field = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30";
const label = "block text-xs font-medium text-gray-600 mb-1";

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
  return { call, hospitalId };
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 flex items-center justify-between border-b border-gray-100 bg-white px-5 py-3">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

// ---------- patient insurance form ----------
function PatientForm({ adm, insurers, onClose, onSaved }: { adm: Adm; insurers: Insurer[]; onClose: () => void; onSaved: () => void }) {
  const { call } = useApi();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [existing, setExisting] = useState(false);
  const [pre, setPre] = useState<{ insurer: string; matched: boolean } | null>(null);
  // Existing record with no sum insured yet: offer the one the patient saved. Only fills a blank, never overwrites.
  useEffect(() => {
    if (loading || !existing) return;
    let off = false;
    (async () => {
      try {
        const p = await call("/inward/" + adm.id + "/patient-policy");
        if (!off && p && p.found && p.sumInsured) setF((prev) => (prev.sumInsured ? prev : { ...prev, sumInsured: String(p.sumInsured) }));
      } catch (_e) { /* optional */ }
    })();
    return () => { off = true; };
  }, [loading, existing, adm.id, call]);
  const [f, setF] = useState({ insurerId: "", tpaId: "", policyNumber: "", memberId: "", policyHolder: "", coverageType: "cashless", policyValidTill: "", sumInsured: "", verification: "pending", notes: "" });
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const d = await call("/inward/" + adm.id);
        const i = d.insurance;
        if (!off && !i) {
          // New insurance entry: offer what the patient saved in their own login. Optional, never blocks the form.
          try {
            const p = await call("/inward/" + adm.id + "/patient-policy");
            if (!off && p && p.found) {
              const nm = String(p.insurerName || "").trim().toLowerCase();
              const pool = insurers.filter((x) => x.kind === "insurer" && x.active);
              const exact = nm ? pool.find((x) => x.name.trim().toLowerCase() === nm) : undefined;
              const part = nm ? pool.filter((x) => x.name.toLowerCase().includes(nm) || nm.includes(x.name.toLowerCase())) : [];
              const hit = exact || (part.length === 1 ? part[0] : undefined);
              setF((prev) => ({
                ...prev,
                insurerId: hit ? hit.id : prev.insurerId,
                policyNumber: p.policyNumber || "", memberId: p.memberId || "",
                policyHolder: p.policyHolder || "", policyValidTill: p.validTill || "", sumInsured: p.sumInsured || "",
              }));
              setPre({ insurer: String(p.insurerName || ""), matched: !!hit });
            }
          } catch (_e) { /* no saved details, or not available */ }
        }
        if (!off && i) {
          setExisting(true);
          setF({
            insurerId: i.insurer_id || "", tpaId: i.tpa_id || "", policyNumber: i.policy_number || "", memberId: i.member_id || "",
            policyHolder: i.policy_holder || "", coverageType: i.coverage_type || "cashless",
            policyValidTill: i.policy_valid_till ? String(i.policy_valid_till).slice(0, 10) : "",
            sumInsured: i.sum_insured != null ? String(Number(i.sum_insured)) : "", verification: i.verification || "pending", notes: i.notes || "",
          });
        }
      } catch (e: any) { toast.error(e.message); }
      finally { if (!off) setLoading(false); }
    })();
    return () => { off = true; };
  }, [adm.id, call]);

  async function save() {
    setSaving(true);
    try {
      await call("/inward/" + adm.id, { method: "PUT", body: JSON.stringify(f) });
      toast.success("Insurance saved");
      onSaved();
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }
  async function remove() {
    if (!window.confirm("Remove the insurance details from this admission?")) return;
    setSaving(true);
    try { await call("/inward/" + adm.id, { method: "DELETE" }); toast.success("Insurance removed"); onSaved(); }
    catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }

  const companies = insurers.filter((i) => i.kind === "insurer" && (i.active || i.id === f.insurerId));
  const tpas = insurers.filter((i) => i.kind === "tpa" && (i.active || i.id === f.tpaId));

  return (
    <Modal title={"Insurance · " + adm.patient_name} onClose={onClose}>
      {loading ? <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-teal-600" /></div> : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={label}>Insurance company</label>
              <select className={field} value={f.insurerId} onChange={(e) => set("insurerId", e.target.value)}>
                <option value="">Select</option>{companies.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select></div>
            <div><label className={label}>TPA (if any)</label>
              <select className={field} value={f.tpaId} onChange={(e) => set("tpaId", e.target.value)}>
                <option value="">None</option>{tpas.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select></div>
          </div>
          {companies.length === 0 && <p className="text-xs text-amber-700">No insurance companies yet. Add them in the Insurers tab first.</p>}
          {pre && (
            <p className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
              {"Pre-filled from the patient's own saved details. Please verify against the insurance card before saving."}
              {pre.insurer && !pre.matched ? " The patient entered the insurer as \"" + pre.insurer + "\", which is not in your Insurers list. Pick it above or add it in the Insurers tab." : ""}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={label}>Policy number</label><input className={field} value={f.policyNumber} onChange={(e) => set("policyNumber", e.target.value)} maxLength={80} /></div>
            <div><label className={label}>Member / insurance ID</label><input className={field} value={f.memberId} onChange={(e) => set("memberId", e.target.value)} maxLength={80} /></div>
            <div><label className={label}>Policyholder name</label><input className={field} value={f.policyHolder} onChange={(e) => set("policyHolder", e.target.value)} maxLength={120} placeholder="If not the patient" /></div>
            <div><label className={label}>Claim type</label>
              <select className={field} value={f.coverageType} onChange={(e) => set("coverageType", e.target.value)}>
                <option value="cashless">Cashless</option><option value="reimbursement">Reimbursement</option>
              </select></div>
            <div><label className={label}>Policy valid till</label><DateInput value={f.policyValidTill} onChange={(e: any) => set("policyValidTill", e.target.value)} className={field} /></div>
            <div><label className={label}>Sum insured (₹)</label><input className={field} inputMode="decimal" value={f.sumInsured} onChange={(e) => set("sumInsured", e.target.value.replace(/[^0-9.]/g, ""))} /></div>
          </div>
          <div><label className={label}>Verification</label>
            <div className="flex flex-wrap gap-2">
              {(["pending", "verified", "rejected"] as const).map((v) => (
                <button key={v} type="button" onClick={() => set("verification", v)}
                  className={"rounded-full border px-3 py-1.5 text-xs font-medium " + (f.verification === v ? VERIFY_CLS[v] : "border-gray-200 bg-white text-gray-600")}>{VERIFY_LABEL[v]}</button>
              ))}
            </div></div>
          <div><label className={label}>Notes</label><textarea className={field} rows={2} maxLength={1000} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></div>
          <div className="flex items-center justify-between pt-2">
            {existing ? <button type="button" disabled={saving} onClick={remove} className="text-sm font-medium text-red-600 hover:underline">Remove insurance</button> : <span />}
            <button type="button" disabled={saving} onClick={save} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">{saving ? "Saving…" : "Save"}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------- insurer / TPA form ----------
function InsurerForm({ item, onClose, onSaved }: { item: Insurer | null; onClose: () => void; onSaved: () => void }) {
  const { call } = useApi();
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    name: item?.name || "", kind: item?.kind || "insurer", coverageType: item?.coverage_type || "both", submissionMethod: item?.submission_method || "portal",
    contact: item?.contact || "", checklist: (item?.doc_checklist || []).join("\n"), active: item ? item.active : true,
  });
  async function save() {
    setSaving(true);
    try {
      const body = JSON.stringify({ name: f.name, kind: f.kind, coverageType: f.coverageType, submissionMethod: f.submissionMethod, contact: f.contact, active: f.active, docChecklist: f.checklist.split("\n") });
      await call(item ? "/insurers/" + item.id : "/insurers", { method: item ? "PATCH" : "POST", body });
      toast.success("Saved");
      onSaved();
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }
  return (
    <Modal title={item ? "Edit " + item.name : "Add insurer / TPA"} onClose={onClose}>
      <div className="space-y-3">
        <div><label className={label}>Name</label><input className={field} value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Star Health, Medi Assist" /></div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div><label className={label}>Type</label>
            <select className={field} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as "insurer" | "tpa" })}>
              <option value="insurer">Insurance company</option><option value="tpa">TPA</option></select></div>
          <div><label className={label}>Claims</label>
            <select className={field} value={f.coverageType} onChange={(e) => setF({ ...f, coverageType: e.target.value })}>
              <option value="both">Cashless & reimbursement</option><option value="cashless">Cashless</option><option value="reimbursement">Reimbursement</option></select></div>
          <div><label className={label}>Submit via</label>
            <select className={field} value={f.submissionMethod} onChange={(e) => setF({ ...f, submissionMethod: e.target.value })}>
              <option value="portal">Portal</option><option value="email">Email</option><option value="other">Other</option></select></div>
        </div>
        <div><label className={label}>Portal link / email / phone</label><textarea className={field} rows={2} maxLength={400} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /></div>
        <div>
          <div className="flex items-center justify-between"><label className={label}>Required documents (one per line)</label>
            <button type="button" className="text-xs font-medium text-teal-700 hover:underline" onClick={() => setF({ ...f, checklist: STANDARD_CHECKLIST.join("\n") })}>Use standard list</button></div>
          <textarea className={field} rows={5} value={f.checklist} onChange={(e) => setF({ ...f, checklist: e.target.value })} />
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (shown when adding patient insurance)</label>
        <div className="flex justify-end pt-1">
          <button type="button" disabled={saving} onClick={save} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">{saving ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Modal>
  );
}

export default function HAInsurance() {
  const { call } = useApi();
  const [tab, setTab] = useState<"patients" | "preauth" | "claims" | "insurers">("patients");
  const [status, setStatus] = useState<"admitted" | "discharged" | "all">("admitted");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Adm[]>([]);
  const [insurers, setInsurers] = useState<Insurer[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [editAdm, setEditAdm] = useState<Adm | null>(null);
  const [editIns, setEditIns] = useState<Insurer | null | "new">(null);

  const load = useCallback(async () => {
    try {
      const [a, i] = await Promise.all([call("/admissions" + (status === "all" ? "" : "?status=" + status)), call("/insurers")]);
      setRows(a); setInsurers(i); setErr("");
    } catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }, [call, status]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => !s || [r.patient_name, r.uhid, r.phone, r.ward, r.bed_number, r.policy_number, r.insurer_name].some((x) => String(x || "").toLowerCase().includes(s)));
  }, [rows, q]);
  const insuredCount = rows.filter((r) => r.insured).length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 md:p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600"><FileCheck2 className="h-5 w-5" /></div>
        <div><h1 className="text-xl font-bold text-gray-900">Insurance & TPA</h1><p className="text-sm text-gray-500">Insurance details for admitted patients, and the insurers and TPAs your hospital works with.</p></div>
      </div>

      <div className="flex gap-2">
        {([["patients", "Patients"], ["preauth", "Pre-authorisation"], ["claims", "Claims & settlement"], ["insurers", "Insurers & TPAs"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={"rounded-full px-4 py-1.5 text-sm font-medium " + (tab === k ? "bg-teal-600 text-white" : "bg-gray-100 text-gray-600")}>{l}</button>
        ))}
      </div>

      {err && <p className="text-sm text-red-600">{err}</p>}
      {tab === "preauth" ? <HAPreauth /> : tab === "claims" ? <HAClaims /> : loading ? <div className="py-16 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-teal-600" /></div> : tab === "patients" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["admitted", "discharged", "all"] as const).map((s) => (
              <button key={s} type="button" onClick={() => setStatus(s)} className={"rounded-full border px-3 py-1 text-xs font-medium capitalize " + (status === s ? "border-teal-600 bg-teal-50 text-teal-700" : "border-gray-200 text-gray-600")}>{s}</button>
            ))}
            <div className="relative ml-auto w-full sm:w-64"><Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input className={field + " pl-9"} placeholder="Search name, UHID, policy, bed…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
          <p className="text-xs text-gray-500">{rows.length} patients · {insuredCount} with insurance</p>
          {shown.length === 0 ? <p className="py-10 text-center text-sm text-gray-500">No patients found.</p> : (
            <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white">
              {shown.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-3 p-4">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-sm font-semibold text-gray-900">{r.patient_name}</p>
                    <p className="text-xs text-gray-500">{[r.uhid, [r.ward, r.bed_number].filter(Boolean).join(" / "), r.status].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="min-w-0 flex-1 basis-56 text-xs text-gray-600">
                    {r.insured ? (<>
                      <p className="font-medium text-gray-800">{[r.insurer_name, r.tpa_name && "via " + r.tpa_name].filter(Boolean).join(" ") || "Insurer not selected"}</p>
                      <p>{[r.policy_number && "Policy " + r.policy_number, r.member_id && "ID " + r.member_id, r.coverage_type && COVER_LABEL[r.coverage_type]].filter(Boolean).join(" · ")}</p>
                    </>) : <p className="text-gray-400">No insurance recorded</p>}
                  </div>
                  {r.insured && r.verification && <span className={"rounded-full border px-2.5 py-0.5 text-[11px] font-medium " + (VERIFY_CLS[r.verification] || "")}>{VERIFY_LABEL[r.verification] || r.verification}</span>}
                  <button type="button" onClick={() => setEditAdm(r)} className="rounded-lg border border-teal-600 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50">{r.insured ? "Edit insurance" : "Add insurance"}</button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end"><button type="button" onClick={() => setEditIns("new")} className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700"><Plus className="h-4 w-4" /> Add insurer / TPA</button></div>
          {insurers.length === 0 ? <p className="py-10 text-center text-sm text-gray-500">No insurers or TPAs yet. Add the ones your hospital works with.</p> : (
            <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white">
              {insurers.map((i) => (
                <div key={i.id} className={"flex flex-wrap items-center gap-3 p-4 " + (i.active ? "" : "opacity-60")}>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-sm font-semibold text-gray-900">{i.name}</p>
                    <p className="text-xs text-gray-500">{i.kind === "tpa" ? "TPA" : "Insurance company"} · {COVER_LABEL[i.coverage_type] || i.coverage_type} · via {SUBMIT_LABEL[i.submission_method] || i.submission_method}</p>
                  </div>
                  <p className="text-xs text-gray-500">{i.doc_checklist.length} required documents</p>
                  {!i.active && <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] text-gray-600">Inactive</span>}
                  <button type="button" onClick={() => setEditIns(i)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">Edit</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {editAdm && <PatientForm adm={editAdm} insurers={insurers} onClose={() => setEditAdm(null)} onSaved={() => { setEditAdm(null); load(); }} />}
      {editIns && <InsurerForm item={editIns === "new" ? null : editIns} onClose={() => setEditIns(null)} onSaved={() => { setEditIns(null); load(); }} />}
    </div>
  );
}
