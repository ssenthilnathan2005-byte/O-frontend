import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { getToken } from "../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
type Adm = { id: string; patient_name: string; phone?: string | null; ward?: string | null; bed_number?: string | null; uhid?: string | null; policy_number?: string | null; verification?: string | null; insurer_name?: string | null; tpa_name?: string | null; insured?: boolean };
type Insurer = { id: string; name: string; kind: string; active?: boolean };
type Ref = { id: string; inward_id: string; status: string; note?: string | null; source?: string | null };
const EMPTY = { insurerId: "", insurerName: "", tpaId: "", tpaName: "", policyNumber: "", memberId: "", policyHolder: "", coverageType: "cashless", policyValidTill: "", sumInsured: "", verification: "pending", notes: "" };
const RESULTS: [string, string][] = [["pending", "Pending"], ["verified", "Genuine"], ["rejected", "Rejected"]];

function stage(r: Adm) {
  if (!r.insured) return { label: "Details needed", cls: "bg-gray-100 text-gray-600", btn: "Add details", done: false };
  const v = r.verification || "pending";
  if (v === "verified") return { label: "Verified", cls: "bg-green-50 text-green-700", btn: "Edit", done: true };
  if (v === "rejected") return { label: "Rejected", cls: "bg-red-50 text-red-700", btn: "Edit", done: true };
  return { label: "Pending check", cls: "bg-amber-50 text-amber-700", btn: "Verify", done: false };
}

export default function InsuranceVerification({ mode = "todo", referrals = [], onChange, onVerified }: { mode?: "todo" | "all"; referrals?: Ref[]; onChange?: () => void; onVerified?: () => void }) {
  const [rows, setRows] = useState<Adm[]>([]);
  const [insurers, setInsurers] = useState<Insurer[]>([]);
  const [search, setSearch] = useState("");
  const [view, setView] = useState("todo");
  const [open, setOpen] = useState<Adm | null>(null);
  const [f, setF] = useState<any>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [taking, setTaking] = useState("");
  const [loadState, setLoadState] = useState("loading");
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
      setLoadState("ok");
      const list = Array.isArray(i) ? i : Array.isArray((i as any)?.insurers) ? (i as any).insurers : [];
      setInsurers(list);
    } catch { setLoadState("error"); }
  }
  useEffect(() => {
    load();
    if (!sessionStorage.getItem("ins_seeded")) {
      call("/insurance/insurers/seed", "POST", {}).then(() => { sessionStorage.setItem("ins_seeded", "1"); return load(); }).catch(() => {});
    }
  }, []);

  const nameOf = (id?: string | null) => insurers.find((s) => s.id === id)?.name || "";
  const openRef = (id: string) => referrals.find((x) => x.inward_id === id && (x.status === "sent" || x.status === "picked"));
  const fresh = (id: string) => (openRef(id)?.status === "sent" ? 1 : 0);

  async function take(r: Adm) {
    setTaking(r.id);
    try {
      await call("/insurance-referrals", "POST", { inwardId: r.id, note: "Taken by insurance desk", source: "desk" });
      toast.success("Added to To do");
      if (onChange) onChange();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setTaking(""); }
  }

  async function edit(a: Adm) {
    setOpen(a); setF(EMPTY);
    const rf = referrals.find((x) => x.inward_id === a.id && x.status === "sent");
    if (rf) call("/insurance-referrals/" + rf.id + "/pickup", "POST").then(() => onChange && onChange()).catch(() => {});
    try {
      const d = await call("/insurance/inward/" + a.id);
      const x = d.insurance;
      if (x) {
        setF({
          insurerId: x.insurer_id || "", insurerName: nameOf(x.insurer_id), tpaId: x.tpa_id || "", tpaName: nameOf(x.tpa_id), policyNumber: x.policy_number || "", memberId: x.member_id || "",
          policyHolder: x.policy_holder || "", coverageType: x.coverage_type || "cashless",
          policyValidTill: x.policy_valid_till ? String(x.policy_valid_till).slice(0, 10) : "",
          sumInsured: x.sum_insured != null ? String(Number(x.sum_insured)) : "", verification: x.verification || "pending", notes: x.notes || "",
        });
        return;
      }
      const p = await call("/insurance/inward/" + a.id + "/patient-policy");
      if (p.found) {
        const m = insurers.find((s) => s.kind === "insurer" && s.name.toLowerCase() === String(p.insurerName || "").toLowerCase());
        setF({ ...EMPTY, insurerId: m ? m.id : "", insurerName: m ? m.name : String(p.insurerName || ""), policyNumber: p.policyNumber, memberId: p.memberId, policyHolder: p.policyHolder, policyValidTill: p.validTill, sumInsured: p.sumInsured });
      }
    } catch {}
  }

  async function resolveId(name: string, kind: string): Promise<string> {
    const n = name.trim();
    if (!n) return "";
    const same = (s: Insurer) => s.kind === kind && s.name.toLowerCase() === n.toLowerCase();
    const hit = insurers.find(same);
    if (hit) return hit.id;
    try {
      const r = await call("/insurance/insurers", "POST", { name: n, kind });
      return r.id;
    } catch (e) {
      const list = await call("/insurance/insurers");
      const again = (Array.isArray(list) ? list : []).find(same);
      if (again) return again.id;
      throw e;
    }
  }

  async function save() {
    if (!open) return;
    setBusy(true);
    try {
      const insurerId = await resolveId(f.insurerName, "insurer");
      const tpaId = await resolveId(f.tpaName, "tpa");
      const payload = { ...f, insurerId, tpaId };
      delete payload.insurerName;
      delete payload.tpaName;
      await call("/insurance/inward/" + open.id, "PUT", payload);
      if (f.verification === "verified" || f.verification === "rejected") {
        try {
          const ref = await call("/insurance-referrals/by-inward/" + open.id);
          if (ref && (ref.status === "sent" || ref.status === "picked"))
            await call("/insurance-referrals/" + ref.id + "/verify", "POST", { result: f.verification, note: f.notes });
        } catch {}
      }
      const verified = f.verification === "verified";
      toast.success(verified ? "Verified. Now raise the pre-auth." : "Saved");
      setOpen(null);
      await load(); if (onChange) onChange();
      if (verified && onVerified) onVerified();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }

  const set = (k: string, v: string) => setF((p: any) => ({ ...p, [k]: v }));
  const q = search.toLowerCase();
  const match = (r: Adm) => [r.patient_name, r.phone, r.uhid, r.policy_number].some((v) => (v || "").toLowerCase().includes(q));
  const todoAll = rows.filter((r) => !!openRef(r.id));
  const doneAll = rows.filter((r) => !openRef(r.id) && stage(r).done);
  const base = mode === "all" ? rows : view === "done" ? doneAll : todoAll;
  const shown = base.filter(match).sort((a, b) => (mode === "todo" ? fresh(b.id) - fresh(a.id) : 0));
  const lab = "block text-xs font-medium text-gray-600 mb-1";
  const sel = "w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm";
  const tabCls = (on: boolean) => "px-4 py-1.5 rounded-full text-sm font-medium " + (on ? "bg-teal-700 text-white" : "bg-gray-100 text-gray-600");
  const empty = mode === "all" ? "No admitted patients." : view === "done" ? "Nothing verified yet." : "Nothing to do. Patients sent from the front desk will show here.";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-900">{mode === "all" ? "All patients" : "To do"}</h1>
        <p className="text-sm text-gray-500">{mode === "all" ? "Every admitted patient. Take one to move it to To do." : "Patients sent by the front desk or taken from All patients. Verify the policy, then raise the pre-auth."}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {mode === "todo" ? (
          <>
            <button type="button" onClick={() => setView("todo")} className={tabCls(view === "todo")}>To do ({todoAll.length})</button>
            <button type="button" onClick={() => setView("done")} className={tabCls(view === "done")}>Verified ({doneAll.length})</button>
          </>
        ) : null}
        <Input placeholder="Search patient, UHID, phone or policy..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs ml-auto" />
      </div>
      {loadState === "loading" && rows.length === 0 ? <div className="text-center py-16 text-gray-500">Loading...</div> : loadState === "error" && rows.length === 0 ? <div className="text-center py-16 text-gray-500">Could not load patients. <button type="button" onClick={() => { setLoadState("loading"); load(); }} className="underline text-teal-600">Retry</button></div> : shown.length === 0 ? <div className="text-center py-16 text-gray-500">{empty}</div> : (
        <div className="space-y-2">
          {shown.map((r) => {
            const s = stage(r);
            const rf = openRef(r.id);
            return (
              <div key={r.id} className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 flex items-center gap-2">{r.patient_name}{rf && rf.source !== "desk" ? <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-700">From front desk</span> : null}</p>
                  <p className="text-xs text-gray-500">{[r.uhid, r.ward && r.bed_number ? r.ward + " / " + r.bed_number : ""].filter(Boolean).join(" / ")}</p>
                  <p className="text-xs text-gray-600 mt-0.5">{r.insured ? [r.insurer_name, r.tpa_name, r.policy_number].filter(Boolean).join(" / ") : "No insurance details yet"}</p>
                  {rf && rf.note && rf.source !== "desk" ? <p className="text-xs text-gray-500 mt-0.5">Note: {rf.note}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className={"px-2 py-1 rounded-full text-xs font-medium " + s.cls}>{s.label}</span>
                  {mode === "all" ? (
                    rf ? <span className="px-2 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700">In To do</span>
                      : <button type="button" disabled={taking === r.id} onClick={() => take(r)} className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium disabled:opacity-50">{taking === r.id ? "Adding..." : "Take"}</button>
                  ) : (
                    <button type="button" onClick={() => edit(r)} className={"px-3 py-1.5 rounded-lg text-xs font-medium " + (s.done ? "bg-gray-100 text-gray-700" : "bg-teal-700 text-white")}>{s.btn}</button>
                  )}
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
                <div><label className={lab}>Insurance company (type to search, or add a new one)</label>
                  <Input list="ins-insurers" placeholder="Type or pick from the list" value={f.insurerName} onChange={(e) => set("insurerName", e.target.value)} /><datalist id="ins-insurers">{insurers.filter((s) => s.kind === "insurer" && s.active !== false).map((s) => <option key={s.id} value={s.name} />)}</datalist></div>
                <div><label className={lab}>TPA (type to search, or add a new one)</label>
                  <Input list="ins-tpas" placeholder="Optional. Type or pick from the list" value={f.tpaName} onChange={(e) => set("tpaName", e.target.value)} /><datalist id="ins-tpas">{insurers.filter((s) => s.kind === "tpa" && s.active !== false).map((s) => <option key={s.id} value={s.name} />)}</datalist></div>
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
              <button type="button" disabled={busy} onClick={save} className="px-5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium disabled:opacity-50">{busy ? "Saving..." : "Save"}</button>
              <button type="button" onClick={() => setOpen(null)} className="px-5 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}