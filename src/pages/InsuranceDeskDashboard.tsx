import { useEffect, useState } from "react";
import { useTabRoute } from "../router/RouterContext";
import { CheckCircle, ClipboardCheck, FileText, Inbox, Phone, ShieldCheck, Wallet, XCircle } from "lucide-react";
import { toast } from "sonner";
import { getToken } from "../api";
import { useStore } from "../context/StoreContext";
import LabShell from "../components/layout/LabShell";
import useModules from "../hooks/useModules";
import InsuranceVerification from "../components/InsuranceVerification";
import InsurancePreauth from "../components/InsurancePreauth";
import InsuranceClaims from "../components/InsuranceClaims";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

type Referral = {
  id: string; inward_id: string; patient_name: string; phone?: string | null; note?: string | null;
  status: string; sent_by_name?: string | null; picked_by_name?: string | null; result_note?: string | null; created_at: string;
};

const TABS = [
  { key: "inbox", label: "Inbox", icon: Inbox, note: "" },
  { key: "verify", label: "Verification", icon: ClipboardCheck, note: "Policy details and genuine / rejected check." },
  { key: "preauth", label: "Pre-auth", icon: FileText, note: "Pre-authorisation requests and the cashless amount." },
  { key: "claims", label: "Claims", icon: Wallet, note: "Final claims and insurer settlements." },
];
const FILTERS: [string, string][] = [["open", "Open"], ["verified", "Verified"], ["rejected", "Rejected"], ["all", "All"]];
const BADGE: Record<string, { label: string; cls: string }> = {
  sent: { label: "New", cls: "bg-blue-50 text-blue-700" },
  picked: { label: "In progress", cls: "bg-amber-50 text-amber-700" },
  verified: { label: "Verified", cls: "bg-green-50 text-green-700" },
  rejected: { label: "Rejected", cls: "bg-red-50 text-red-700" },
};

export default function InsuranceDeskDashboard() {
  const store = useStore() as any;
  const { has: hasModule } = useModules();
  const user = store.user;
  const [tab, setTab] = useTabRoute("/insurance-desk", { allowed: TABS.map((t) => t.key) });
  const [rows, setRows] = useState<Referral[]>([]);
  const [filter, setFilter] = useState("open");
  const [busy, setBusy] = useState(false);

  async function call(path: string, method = "GET", body?: any) {
    const res = await fetch(`${BASE}/insurance-referrals${path}`, {
      method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }
  async function load() {
    try { const d = await call("/inbox"); if (Array.isArray(d)) setRows(d); } catch {}
  }
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);

  async function act(r: Referral, kind: "pickup" | "verified" | "rejected") {
    setBusy(true);
    try {
      if (kind === "pickup") await call(`/${r.id}/pickup`, "POST");
      else {
        const note = window.prompt(kind === "verified" ? "Note (optional)" : "Reason for rejection (optional)") || "";
        await call(`/${r.id}/verify`, "POST", { result: kind, note });
      }
      toast.success("Updated");
      await load();
    } catch (e: any) { toast.error(e.message || "Failed"); }
    finally { setBusy(false); }
  }
  function logout() {
    if (typeof store.logout === "function") store.logout();
    else { localStorage.clear(); sessionStorage.clear(); window.location.href = "/"; }
  }

  if (!hasModule("insurance")) return (<div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-gray-50 p-6 text-center"><p className="text-lg font-semibold text-gray-800">Insurance desk is not enabled for this hospital.</p><p className="text-sm text-gray-500">Ask your hospital admin to turn it on in Hospital Functioning.</p><button type="button" onClick={logout} className="px-4 py-2 rounded-lg bg-teal-500 text-white text-sm font-medium">Logout</button></div>);

  const openCount = rows.filter((r) => r.status === "sent" || r.status === "picked").length;
  const shown = rows.filter((r) => filter === "all" ? true : filter === "open" ? (r.status === "sent" || r.status === "picked") : r.status === filter);
  const navItems = TABS.map((t) => ({ key: t.key, label: t.label, icon: t.icon, ...(t.key === "inbox" ? { badge: openCount } : {}) }));
  const active = TABS.find((t) => t.key === tab) || TABS[0];

  return (
    <LabShell title={user?.hospitalName || "Hospital"} subtitle="Insurance Desk Console" logo={ShieldCheck} items={navItems} active={tab} onSelect={(k) => setTab(k)} onLogout={logout}>
      <div className="w-full space-y-4 p-4 md:p-6">
        {tab === "claims" ? <InsuranceClaims /> : tab === "verify" ? <InsuranceVerification /> : tab === "preauth" ? <InsurancePreauth /> : tab === "inbox" ? (<>
          <div><h1 className="text-xl font-bold text-gray-900">Insurance Inbox</h1><p className="text-sm text-gray-500">Patients sent by the front desk.</p></div>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)}
                className={`px-3 py-1 rounded-full text-xs font-medium ${filter === k ? "bg-teal-600 text-white" : "bg-gray-100 text-gray-600"}`}>{l}</button>
            ))}
          </div>
          {shown.length === 0 ? (
            <div className="text-center py-16 text-gray-400">No patients here.</div>
          ) : (
            <div className="space-y-2">
              {shown.map((r) => {
                const b = BADGE[r.status] || { label: r.status, cls: "bg-gray-100 text-gray-500" };
                const isOpen = r.status === "sent" || r.status === "picked";
                return (
                  <div key={r.id} className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900">{r.patient_name}</p>
                      <p className="text-xs text-gray-500 flex items-center gap-2">
                        {r.phone ? <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{r.phone}</span> : null}
                        <span>{new Date(r.created_at).toLocaleString()}</span>
                        {r.sent_by_name ? <span>from {r.sent_by_name}</span> : null}
                      </p>
                      {r.note ? <p className="text-xs text-gray-600 mt-1">{r.note}</p> : null}
                      {r.result_note ? <p className="text-xs text-gray-600 mt-1">Result: {r.result_note}</p> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${b.cls}`}>{b.label}</span>
                      {r.status === "sent" && <button disabled={busy} onClick={() => act(r, "pickup")} className="px-3 py-1.5 rounded-lg bg-teal-500 text-white text-xs font-medium disabled:opacity-50">Pick up</button>}
                      {isOpen && <button disabled={busy} onClick={() => act(r, "verified")} className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-medium flex items-center gap-1 disabled:opacity-50"><CheckCircle className="w-3 h-3" />Verified</button>}
                      {isOpen && <button disabled={busy} onClick={() => act(r, "rejected")} className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium flex items-center gap-1 disabled:opacity-50"><XCircle className="w-3 h-3" />Reject</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>) : (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
            <active.icon className="w-8 h-8 text-teal-500 mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-gray-900">{active.label}</h2>
            <p className="text-sm text-gray-500 mt-1">{active.note}</p>
          </div>
        )}
      </div>
    </LabShell>
  );
}