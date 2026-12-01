import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { getToken } from "../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
type Adm = { id: string; patient_name: string; phone?: string | null; ward?: string | null; bed_number?: string | null; uhid?: string | null; policy_number?: string | null; verification?: string | null; insurer_name?: string | null; tpa_name?: string | null; insured?: boolean };
type Insurer = { id: string; name: string; kind: string };
type Ref = { id: string; inward_id: string; status: string };
const EMPTY = { insurerId: "", tpaId: "", policyNumber: "", memberId: "", policyHolder: "", coverageType: "cashless", policyValidTill: "", sumInsured: "", verification: "pending", notes: "" };
const BADGE: Record<string, string> = { pending: "bg-amber-50 text-amber-700", verified: "bg-green-50 text-green-700", rejected: "bg-red-50 text-red-700" };

export default function InsuranceVerification({ referrals = [], onChange }: { referrals?: Ref[]; onChange?: () => void }) {
  const [rows, setRows] = useState<Adm[]>([]);
  const [insurers, setInsurers] = useState<Insurer[]>([]);
  const [search, setSearch] = useState("");
  const [view, setView] = useState("active");
  const [open, setOpen] = useState<Adm | null>(null);
  const [f, setF] = useState<any>(EMPTY);
  const [busy, setBusy] = useState(false);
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
  const openRef = (id: string) => referrals.find((x) => x.inward_id === id && (x.status === "sent" || x.status === "picked"));
  const isDone = (r: Adm) => !!r.insured && (r.verification === "verified" || r.verification === "rejected") && !openRef(r.id);
  const shown = rows.filter((r) => (view === "done" ? isDone(r) : !isDone(r))).filter((r) => [r.patient_name, r.phone, r.uhid, r.policy_number].some((v) => (v || "").toLowerCase().includes(q))).sort((a, b) => Number(!!openRef(b.id)) - Number(!!openRef(a.id)));
  const lab = "block text-xs font-medium text-gray-600 mb-1";
  const sel = "w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm";

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold text-gray-900">Patients</h1><p className="text-sm text-gray-500">Admitted patients, front-desk referrals and insurance verification.</p></div>
      {open && (
        <div className="bg-white rounded-2xl border border-teal-200 p-4 space-y-3">
          <p className="font-semibold text-gray-900">{open.patient_name}{open.uhid ? "  " + open.uhid : ""}</p>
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
            <div><label className={lab}>Result</label>
              <select className={sel} value={f.verification} onChange={(e) => set("verification", e.target.value)}><option value="pending">Pending</option><option value="verified">Verified (genuine)</option><option value="rejected">Rejected</option></select></div>
            <div><label className={lab}>Note</label><Input value={f.notes} onChange={(e) => set("notes", e.target.value)} /></div>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={save} className="px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-medium disabled:opacity-50">{busy ? "Saving..." : "Save"}</button>
            <button type="button" onClick={() => setOpen(null)} className="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium">Cancel</button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3"><Input placeholder="Search patient, UHID, phone or policy..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />{[["active", "Active"], ["done", "Done"]].map(([k, l]) => (<button key={k} type="button" onClick={() => setView(k)} className={"px-3 py-1 rounded-full text-xs font-medium " + (view === k ? "bg-teal-600 text-white" : "bg-gray-100 text-gray-600")}>{l}</button>))}</div>
      {shown.length === 0 ? <div className="text-center py-16 text-gray-400">No admitted patients.</div> : (
        <div className="space-y-2">
          {shown.map((r) => {
            const v = r.insured ? (r.verification || "pending") : "";
            return (
              <div key={r.id} className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{r.patient_name}</p>
                  <p className="text-xs text-gray-500">{[r.uhid, r.ward && r.bed_number ? r.ward + " / " + r.bed_number : "", r.insurer_name, r.tpa_name, r.policy_number].filter(Boolean).join("  ") || "No insurance details yet"}</p>
                </div>
                <div className="flex items-center gap-2">
                  {openRef(r.id) ? <span className="px-2 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700">{openRef(r.id)!.status === "sent" ? "New" : "In progress"}</span> : null}{v ? <span className={"px-2 py-1 rounded-full text-xs font-medium " + (BADGE[v] || "bg-gray-100 text-gray-500")}>{v}</span> : <span className="px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-500">Not added</span>}
                  <button type="button" onClick={() => edit(r)} className="px-3 py-1.5 rounded-lg bg-teal-500 text-white text-xs font-medium">{r.insured ? "Edit" : "Add details"}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}