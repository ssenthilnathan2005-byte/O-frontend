import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Loader2, Save, Trash2 } from "lucide-react";
import { patientInsurance } from "../api";

const EMPTY = { insurerName: "", policyNumber: "", memberId: "", policyHolder: "", validTill: "", sumInsured: "" };

// The patient saves health-insurance details once. The hospital's insurance desk can ask for these at admission.
export default function MyInsuranceSection() {
  const [f, setF] = useState({ ...EMPTY });
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    patientInsurance.mine()
      .then((r) => { if (alive && r) { setF({ ...EMPTY, ...r }); setSaved(true); } })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const set = (k: keyof typeof EMPTY, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function save() {
    setBusy(true);
    try { await patientInsurance.save(f); setSaved(true); toast.success("Insurance details saved"); }
    catch (e: any) { toast.error(e.message || "Could not save"); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!window.confirm("Remove your saved insurance details?")) return;
    setBusy(true);
    try { await patientInsurance.remove(); setF({ ...EMPTY }); setSaved(false); toast.success("Removed"); }
    catch (e: any) { toast.error(e.message || "Could not remove"); }
    finally { setBusy(false); }
  }

  const input = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500";
  return (
    <div className="rounded-2xl bg-white border border-gray-200 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-teal-600" />
        <h2 className="font-semibold text-gray-900">My Insurance</h2>
      </div>
      <p className="text-xs text-gray-500">Save your health insurance details once. The hospital's insurance desk can ask for them when you are admitted.</p>
      {loading ? (
        <div className="flex justify-center py-3"><Loader2 className="w-4 h-4 animate-spin text-teal-600" /></div>
      ) : (
        <div className="space-y-2">
          <input className={input} placeholder="Insurance company" value={f.insurerName} onChange={(e) => set("insurerName", e.target.value)} />
          <input className={input} placeholder="Policy number" value={f.policyNumber} onChange={(e) => set("policyNumber", e.target.value)} />
          <input className={input} placeholder="Member / insurance ID" value={f.memberId} onChange={(e) => set("memberId", e.target.value)} />
          <input className={input} placeholder="Policy holder name" value={f.policyHolder} onChange={(e) => set("policyHolder", e.target.value)} />
          <input className={input} inputMode="decimal" placeholder="Sum insured in rupees (optional)" value={f.sumInsured} onChange={(e) => set("sumInsured", e.target.value.replace(/[^0-9.]/g, ""))} />
          <label className="block text-xs text-gray-500">Valid till
            <input type="date" className={input + " mt-1"} value={f.validTill} onChange={(e) => set("validTill", e.target.value)} />
          </label>
          <div className="flex gap-2 pt-1">
            <button type="button" disabled={busy} onClick={save}
              className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}{saved ? "Update" : "Save"}
            </button>
            {saved && (
              <button type="button" disabled={busy} onClick={remove}
                className="flex items-center justify-center rounded-lg border border-red-200 px-3 py-2 text-red-600 disabled:opacity-60" aria-label="Remove insurance details">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}