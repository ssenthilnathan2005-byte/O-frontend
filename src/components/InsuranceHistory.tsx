import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { getToken } from "../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
const money = (v: any) => "Rs " + (Number(v) || 0).toLocaleString("en-IN");
const when = (v: any) => (v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "-");
const label = (s: any) => String(s || "").replace(/_/g, " ");
const BADGE: Record<string, string> = {
  draft: "bg-gray-100 text-gray-600", submitted: "bg-blue-50 text-blue-700", query: "bg-amber-50 text-amber-700",
  approved: "bg-green-50 text-green-700", partially_approved: "bg-green-50 text-green-700", settled: "bg-teal-50 text-teal-700",
  rejected: "bg-red-50 text-red-700", cancelled: "bg-gray-100 text-gray-500",
};

async function call(path: string) {
  const res = await fetch(BASE + "/insurance" + path, { headers: { Authorization: "Bearer " + getToken() } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any).error || "Request failed");
  return data;
}

function Stat({ title, value, tone }: { title: string; value: any; tone?: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
      <p className="text-[11px] text-gray-500">{title}</p>
      <p className={"text-sm font-semibold " + (tone || "text-gray-900")}>{money(value)}</p>
    </div>
  );
}

export default function InsuranceHistory() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState("");
  const [detail, setDetail] = useState<any>(null);
  const [err, setErr] = useState("");

  async function load() {
    try { const d = await call("/history"); if (Array.isArray(d)) setRows(d); } catch {}
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  async function show(id: string) {
    setOpenId(id); setDetail(null); setErr("");
    try { setDetail(await call("/history/" + id)); } catch (e: any) { setErr(e.message || "Failed to load"); }
  }

  const q = search.toLowerCase();
  const shown = rows.filter((r) => [r.patient_name, r.uhid, r.policy_number, r.insurer_name].some((v) => (v || "").toLowerCase().includes(q)));
  const s = detail?.summary;

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold text-gray-900">Approved</h1><p className="text-sm text-gray-500">Patients who have availed insurance. Click a patient to see the full history.</p></div>
      <Input placeholder="Search patient, DBID, insurer or policy..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />
      {loading ? <div className="text-center py-16 text-gray-500">Loading...</div> : shown.length === 0 ? <div className="text-center py-16 text-gray-500">No approved patients yet.</div> : (
        <div className="space-y-2">
          {shown.map((r) => (
            <div key={r.inward_id} onClick={() => show(r.inward_id)} className="cursor-pointer bg-white rounded-2xl border border-gray-100 p-4 hover:border-teal-300 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{r.patient_name}</p>
                  <p className="text-xs text-gray-500">{[r.uhid, r.ward && r.bed_number ? r.ward + " / " + r.bed_number : "", label(r.admission_status)].filter(Boolean).join(" / ")}</p>
                  <p className="text-xs text-gray-600 mt-0.5">{[r.insurer_name, r.tpa_name, r.policy_number].filter(Boolean).join(" / ")}</p>
                </div>
                {r.claim_status ? <span className={"px-2 py-1 rounded-full text-xs font-medium " + (BADGE[r.claim_status] || "bg-gray-100 text-gray-500")}>Claim {label(r.claim_status)}</span> : <span className="px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-500">No claim yet</span>}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Stat title="Pre-auth approved" value={r.preauth_approved} />
                <Stat title="Claimed" value={r.claimed} />
                <Stat title="Received" value={r.received} tone="text-teal-700" />
              </div>
            </div>
          ))}
        </div>
      )}
      {openId && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={() => setOpenId("")}>
          <div className="w-full max-w-3xl rounded-2xl bg-white p-5 space-y-5 my-8" onClick={(e) => e.stopPropagation()}>
            {err ? <p className="text-sm text-red-600">{err}</p> : !detail ? <p className="text-sm text-gray-500">Loading...</p> : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-semibold text-gray-900">{detail.admission.patient_name}</p>
                    <p className="text-xs text-gray-500">{[detail.admission.uhid, detail.admission.ward && detail.admission.bed_number ? detail.admission.ward + " / " + detail.admission.bed_number : "", label(detail.admission.admission_status)].filter(Boolean).join(" / ")}</p>
                    <p className="text-xs text-gray-500">Admitted {when(detail.admission.admitted_at)}{detail.admission.discharged_at ? " / Discharged " + when(detail.admission.discharged_at) : ""}</p>
                    {detail.admission.diagnosis ? <p className="text-xs text-gray-600 mt-0.5">Diagnosis: {detail.admission.diagnosis}</p> : null}
                  </div>
                  <button type="button" onClick={() => setOpenId("")} className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs font-medium">Close</button>
                </div>

                <div>
                  <p className="text-sm font-semibold text-gray-800 mb-2">Money</p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    <Stat title="Pre-auth asked" value={s.preauth_asked} />
                    <Stat title="Pre-auth approved" value={s.preauth_approved} />
                    <Stat title="Claimed" value={s.claimed} />
                    <Stat title="Claim approved" value={s.claim_approved} />
                    <Stat title="Received from insurer" value={s.received} tone="text-teal-700" />
                    <Stat title="Still to receive" value={s.pending} tone="text-amber-700" />
                    <Stat title="Paid by patient" value={s.patient_paid} />
                    <Stat title="Total bill" value={s.bill_total} />
                  </div>
                </div>

                {detail.policy ? (
                  <div>
                    <p className="text-sm font-semibold text-gray-800 mb-2">Policy</p>
                    <div className="grid gap-x-4 gap-y-1 md:grid-cols-2 text-xs text-gray-700">
                      <p>Insurer: {detail.policy.insurer_name || "-"}</p>
                      <p>TPA: {detail.policy.tpa_name || "-"}</p>
                      <p>Policy no: {detail.policy.policy_number || "-"}</p>
                      <p>Member ID: {detail.policy.member_id || "-"}</p>
                      <p>Policy holder: {detail.policy.policy_holder || "-"}</p>
                      <p>Coverage: {label(detail.policy.coverage_type) || "-"}</p>
                      <p>Valid till: {detail.policy.policy_valid_till ? String(detail.policy.policy_valid_till).slice(0, 10) : "-"}</p>
                      <p>Sum insured: {detail.policy.sum_insured != null ? money(detail.policy.sum_insured) : "-"}</p>
                      <p>Verification: {label(detail.policy.verification) || "-"}</p>
                    </div>
                  </div>
                ) : null}

                <div>
                  <p className="text-sm font-semibold text-gray-800 mb-2">Pre-authorisations ({detail.preauths.length})</p>
                  <div className="space-y-2">
                    {detail.preauths.map((p: any) => (
                      <div key={p.id} className="rounded-xl border border-gray-100 p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-medium text-gray-900">{label(p.kind)}{p.proposed_treatment ? " / " + p.proposed_treatment : ""}</p>
                          <span className={"px-2 py-0.5 rounded-full font-medium " + (BADGE[p.status] || "bg-gray-100 text-gray-500")}>{label(p.status)}</span>
                        </div>
                        <p className="text-gray-600">Asked {money(p.requested_amount)} / Approved {p.approved_amount != null ? money(p.approved_amount) : "-"}{p.approval_ref ? " / Ref " + p.approval_ref : ""}</p>
                        {p.decision_note ? <p className="text-gray-500">Note: {p.decision_note}</p> : null}
                      </div>
                    ))}
                    {detail.preauths.length === 0 ? <p className="text-xs text-gray-500">None</p> : null}
                  </div>
                </div>

                <div>
                  <p className="text-sm font-semibold text-gray-800 mb-2">Claims ({detail.claims.length})</p>
                  <div className="space-y-2">
                    {detail.claims.map((c: any) => {
                      const docs = detail.documents.filter((d: any) => d.claim_id === c.id);
                      return (
                        <div key={c.id} className="rounded-xl border border-gray-100 p-3 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-medium text-gray-900">Claim{c.claim_ref ? " " + c.claim_ref : ""}</p>
                            <span className={"px-2 py-0.5 rounded-full font-medium " + (BADGE[c.status] || "bg-gray-100 text-gray-500")}>{label(c.status)}</span>
                          </div>
                          <p className="text-gray-600">Claimed {money(c.claim_amount)} / Approved {c.approved_amount != null ? money(c.approved_amount) : "-"} / Received {c.settled_amount != null ? money(c.settled_amount) : "-"}</p>
                          {c.settled_on ? <p className="text-gray-500">Settled on {String(c.settled_on).slice(0, 10)}{c.settlement_ref ? " / Ref " + c.settlement_ref : ""}</p> : null}
                          {c.decision_note ? <p className="text-gray-500">Note: {c.decision_note}</p> : null}
                          <div>
                            <p className="font-medium text-gray-700 mb-1">Documents ({docs.filter((d: any) => d.done).length}/{docs.length} submitted)</p>
                            <div className="space-y-0.5">
                              {docs.map((d: any, i: number) => (
                                <p key={i} className={d.done ? "text-green-700" : "text-gray-500"}>{d.done ? "[x] " : "[ ] "}{d.label}{d.done && d.done_at ? " (" + when(d.done_at) + ")" : ""}</p>
                              ))}
                              {docs.length === 0 ? <p className="text-gray-500">No documents listed</p> : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {detail.claims.length === 0 ? <p className="text-xs text-gray-500">None</p> : null}
                  </div>
                </div>

                <div>
                  <p className="text-sm font-semibold text-gray-800 mb-2">Timeline</p>
                  <div className="space-y-1.5 border-l-2 border-gray-100 pl-3">
                    {detail.timeline.map((e: any, i: number) => (
                      <div key={i} className="text-xs">
                        <p className="text-gray-900"><span className="font-medium capitalize">{label(e.kind)}</span> <span className="text-gray-500">({e.source})</span>{e.amount != null ? " / " + money(e.amount) : ""}</p>
                        <p className="text-gray-500">{when(e.at)}{e.by ? " / " + e.by : ""}{e.note ? " / " + e.note : ""}</p>
                      </div>
                    ))}
                    {detail.timeline.length === 0 ? <p className="text-xs text-gray-500">No activity yet</p> : null}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}