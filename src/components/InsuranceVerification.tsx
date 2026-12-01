import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { getToken } from "../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
type Adm = { id: string; patient_name: string; phone?: string | null; ward?: string | null; bed_number?: string | null; uhid?: string | null; policy_number?: string | null; verification?: string | null; insurer_name?: string | null; tpa_name?: string | null; insured?: boolean };
type Insurer = { id: string; name: string; kind: string };
type Ref = { id: string; inward_id: string; status: string; note?: string | null };
const EMPTY = { insurerId: "", tpaId: "", policyNumber: "", memberId: "", policyHolder: "", coverageType: "cashless", policyValidTill: "", sumInsured: "", verification: "pending", notes: "" };
const RESULTS: [string, string][] = [["pending", "Pending"], ["verified", "Genuine"], ["rejected", "Rejected"]];

function stage(r: Adm) {
  if (!r.insured) return { label: "Details needed", cls: "bg-gray-100 text-gray-600", btn: "Add details", done: false };
  const v = r.verification || "pending";
  if (v === "verified") return { label: "Verified", cls: "bg-green-50 text-green-700", btn: "Edit", done: true };
  if (v === "rejected") return { label: "Rejected", cls: "bg-red-50 text-red-700", btn: "Edit", done: true };
  return { label: "Pending check", cls: "bg-amber-50 text-amber-700", btn: "Verify", done: false };
}

export default function InsuranceVerification({ referrals = [], onChange }: { referrals?: Ref[]; onChange?: () => void }) {
  const [rows, setRows] = useState<Adm[]>([]);
  const [insurers, setInsurers] = useState<Insurer[]>([]);
  const [search, setSearch] = useState("");
  const [view, setView] = useState("todo");
  const [open, setOpen] = useState<Adm | null>(null);
  const [f, setF] = useState<any>(EMPTY);
  const [busy, setBusy] = useState(false);
  const closed = useRef<Set<string>>(new Set());
  const head = { "Content-Type": "application/json", Authorization: "Bearer " + getToken() };

  async function call(path: string, method = "GET", body?: any) {
    const res = await fetch(BASE + path, { method, headers: head, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }
  async function load() {
    try {
      const [a, i] = await Promise.all([call("/insurance/admissions?status=admitted"), call("/insurance/insurers")]);
      if (Array.isArray(a)) setRows(a);
      const list = Array.isArray(i) ? i : Array.isArray((i as any)?.insurers) ? (i as any).insurers : [];
      setInsurers(list);
    } catch {}
  }
  useEffect(() => { load(); }, []);

  const openRef = (id: string) => referrals.find((x) => x.inward_id === id && (x.status === "sent" || x.status === "picked"));

  useEffect(() => {
    rows.forEach((r) => {
      const rf = openRef(r.id);
      if (rf && r.insured && (r.verification === "verified" || r.verification === "rejected") && !closed.current.has(rf.id)) {
        closed.current.add(rf.id);
        call("/insurance-referrals/" + rf.id + "/verify", "POST", { result: r.verification, note: "" }).then(() => onChange && onChange()).catch(() => {});
      }
    });
  }, [rows, referrals]);

  async function edit(a: Adm) {
    setOpen(a); setF(EMPTY);
    const rf = referrals.find((x) => x.inward_id === a.id && x.status === "sent");
    if (rf) call("/insurance-referrals/" + rf.id + "/pickup", "POST").then(() => onChange && onChange()).catch(() => {});
    try {
      const d = await call("/insurance/inward/" + a.id);
      const x = d.insurance;
      if (x) {
        setF({
          insurerId: x.insurer_id || "", tpaId: x.tpa_id || "", policyNumber: x.policy_number || "", memberId: x.member_id || "",
          policyHolder: x.policy_holder || "", coverageType: x.coverage_type || "cashless",
          policyValidTill: x.policy_valid_till ? String(x.policy_valid_till).slice(0, 10) : "",
          sumInsured: x.sum_insured != null ? String(Number(x.sum_insured)) : "", verification: x.verification || "pending", notes: x.notes || "",
        });
        return;
      }
      const p = await call("/insurance/inward/" + a.id + "/patient-policy");
      if (p.found) {
        const m = insurers.find((s) => s.kind === "insurer" && s.name.toLowerCase() === String(p.insurerName || "").toLowerCase());
        setF({ ...EMPTY, insurerId: m ? m.id : "", policyNumber: p.policyNumber, memberId: p.memberId, policyHolder: p.policyHolder, policyValidTill: p.validTill, sumInsured: p.sumInsured });
      }
    } catch {}
  }

  async function save() {
    if (!open) return;
    setBusy(true);
    try {
      await call("/insurance/inward/" + open.id, "PUT", f);
      if (f.verification === "verified" || f.verification === "rejected") {
        try {
          const ref = await call("/insurance-referrals/by-inward/" + open.id);
          if (ref && (ref.status === "sent" || ref.status === "picked"))
            await call("/insurance-referrals/" + ref.id + "/verify", "POST", { result: f.verification, note: f.notes });
        } catch {}
      }
      toast.success("Saved");
      setOpen(null);
      await load(); if (onChange) onChange();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }

  const set = (k: string, v: string) => setF((p: any) => ({ ...p, [k]: v }));
  const q = search.toLowerCase();
  const match = (r: Adm) => [r.patient_name, r.phone, r.uhid, r.policy_number].some((v) => (v || "").toLowerCase().includes(q));
  const todoAll = rows.filter((r) => !stage(r).done);
  const doneAll = rows.filter((r) => stage(r).done);
  const shown = (view === "done" ? doneAll : todoAll).filter(match).sort((a, b) => Number(!!openRef(b.id)) - Number(!!openRef(a.id)));
  const lab = "block text-xs font-medium text-gray-600 mb-1";
  const sel = "w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm";
  const tabCls = (on: boolean) => "px-4 py-1.5 rounded-full text-sm font-medium " + (on ? "bg-teal-600 text-white" : "bg-gray-100 text-gray-600");

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold text-gray-900">Patients</h1><p className="text-sm text-gray-500">Check each admitted patient&apos;s insurance and mark it genuine or rejected.</p></div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setView("todo")} className={tabCls(view === "todo")}>To do ({todoAll.length})</button>
        <button type="button" onClick={() => setView("done")} className={tabCls(view === "done")}>Done ({doneAll.length})</button>
        <Input placeholder="Search patient, UHID, phone or policy..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs ml-auto" />
      </div>
      {shown.length === 0 ? <div className="text-center py-16 text-gray-400">{view === "done" ? "Nothing verified yet." : "Nothing to do."}</div> : (
        <div className="space-y-2">
          {shown.map((r) => {
            const s = stage(r);
            const rf = openRef(r.id);
            return (
              <div key={r.id} className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 flex items-center gap-2">{r.patient_name}{rf ? <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-700">From front desk</span> : null}</p>
                  <p className="text-xs text-gray-500">{[r.uhid, r.ward && r.bed_number ? r.ward + " / " + r.bed_number : ""].filter(Boolean).join(" / ")}</p>
                  <p className="text-xs text-gray-600 mt-0.5">{r.insured ? [r.insurer_name, r.tpa_name, r.policy_number].filter(Boolean).join(" / ") : "No insurance details yet"}</p>
                  {rf && rf.note ? <p className="text-xs text-gray-500 mt-0.5">Note: {rf.note}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className={"px-2 py-1 rounded-full text-xs font-medium " + s.cls}>{s.label}</span>
                  <button type="button" onClick={() => edit(r)} className={"px-3 py-1.5 rounded-lg text-xs font-medium " + (s.done ? "bg-gray-100 text-gray-700" : "bg-teal-500 text-white")}>{s.btn}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={() => setOpen(null)}>
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 space-y-4 my-8" onClick={(e) => e.stopPropagation()}>
            <div><p className="text-lg font-semibold text-gray-900">{open.patient_name}</p><p className="text-xs text-gray-500">{[open.uhid, open.ward && open.bed_number ? open.ward + " / " + open.bed_number : ""].filter(Boolean).join(" / ")}</p></div>
            <div>
              <p className="text-sm font-semibold text-gray-800 mb-2">Policy details</p>
              <div className="grid gap-3 md:grid-cols-2">
                <div><label className={lab}>Insurance company</label>
                  <select className={sel} value={f.insurerId} onChange={(e) => set("insurerId", e.target.value)}><option value="">Select</option>{insurers.filter((s) => s.kind === "insurer").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label className={lab}>TPA</label>
                  <select className={sel} value={f.tpaId} onChange={(e) => set("tpaId", e.target.value)}><option value="">None</option>{insurers.filter((s) => s.kind === "tpa").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                <div><label className={lab}>Policy number</label><Input value={f.policyNumber} onChange={(e) => set("policyNumber", e.target.value)} /></div>
                <div><label className={lab}>Member ID</label><Input value={f.memberId} onChange={(e) => set("memberId", e.target.value)} /></div>
                <div><label className={lab}>Policy holder</label><Input value={f.policyHolder} onChange={(e) => set("policyHolder", e.target.value)} /></div>
                <div><label className={lab}>Valid till</label><Input type="date" value={f.policyValidTill} onChange={(e) => set("policyValidTill", e.target.value)} /></div>
                <div><label className={lab}>Sum insured</label><Input type="number" value={f.sumInsured} onChange={(e) => set("sumInsured", e.target.value)} /></div>
                <div><label className={lab}>Coverage</label>
                  <select className={sel} value={f.coverageType} onChange={(e) => set("coverageType", e.target.value)}><option value="cashless">Cashless</option><option value="reimbursement">Reimbursement</option></select></div>
              </div>
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-800 mb-2">Verification result</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {RESULTS.map(([k, l]) => (
                  <button key={k} type="button" onClick={() => set("verification", k)}
                    className={"px-4 py-1.5 rounded-lg text-sm font-medium border " + (f.verification === k ? (k === "verified" ? "bg-green-600 text-white border-green-600" : k === "rejected" ? "bg-red-600 text-white border-red-600" : "bg-amber-500 text-white border-amber-500") : "bg-white text-gray-600 border-gray-200")}>{l}</button>
                ))}
              </div>
              <label className={lab}>Note (optional)</label><Input value={f.notes} onChange={(e) => set("notes", e.target.value)} />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" disabled={busy} onClick={save} className="px-5 py-2 rounded-lg bg-teal-500 text-white text-sm font-medium disabled:opacity-50">{busy ? "Saving..." : "Save"}</button>
              <button type="button" onClick={() => setOpen(null)} className="px-5 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}