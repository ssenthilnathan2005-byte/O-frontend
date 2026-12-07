import { useEffect, useState } from "react";
import { useTabRoute } from "../router/RouterContext";
import { FileText, ShieldCheck, UserCheck, Users, Wallet, BadgeCheck } from "lucide-react";
import { getToken } from "../api";
import { useStore } from "../context/StoreContext";
import LabShell from "../components/layout/LabShell";
import useModules from "../hooks/useModules";
import InsuranceVerification from "../components/InsuranceVerification";
import InsurancePreauth from "../components/InsurancePreauth";
import InsuranceClaims from "../components/InsuranceClaims";
import InsuranceHistory from "../components/InsuranceHistory";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

type Referral = { id: string; inward_id: string; status: string; note?: string | null; source?: string | null };

const TABS = [
  { key: "todo", label: "To do", icon: UserCheck },
  { key: "all", label: "All patients", icon: Users },
  { key: "preauth", label: "Pre-auth", icon: FileText },
  { key: "claims", label: "Claims", icon: Wallet },
  { key: "approved", label: "Approved", icon: BadgeCheck },
];

export default function InsuranceDeskDashboard() {
  const store = useStore() as any;
  const { has: hasModule } = useModules();
  const user = store.user;
  const [tab, setTab] = useTabRoute("/insurance-desk", { allowed: TABS.map((t) => t.key) });
  const [refs, setRefs] = useState<Referral[]>([]);

  async function load() {
    try {
      const res = await fetch(BASE + "/insurance-referrals/inbox?status=open", { headers: { Authorization: "Bearer " + getToken() } });
      const d = await res.json().catch(() => null);
      if (res.ok && Array.isArray(d)) setRefs(d);
    } catch {}
  }
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 15000);
    const vis = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, []);

  function logout() {
    if (typeof store.logout === "function") store.logout();
    else { localStorage.clear(); sessionStorage.clear(); window.location.href = "/"; }
  }

  if (!hasModule("insurance")) return (<div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-gray-50 p-6 text-center"><p className="text-lg font-semibold text-gray-800">Insurance desk is not enabled for this hospital.</p><p className="text-sm text-gray-500">Ask your hospital admin to turn it on in Hospital Functioning.</p><button type="button" onClick={logout} className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium">Logout</button></div>);

  const openCount = refs.filter((r) => r.status === "sent" || r.status === "picked").length;
  const navItems = TABS.map((t) => ({ key: t.key, label: t.label, icon: t.icon, ...(t.key === "todo" ? { badge: openCount } : {}) }));

  return (
    <LabShell title={user?.hospitalName || "Hospital"} subtitle="Insurance Desk Console" logo={ShieldCheck} items={navItems} active={tab} onSelect={(k) => setTab(k)} onLogout={logout}>
      <div className="w-full space-y-4 p-4 md:p-6">
        {tab === "approved" ? <InsuranceHistory /> : tab === "claims" ? <InsuranceClaims /> : tab === "preauth" ? <InsurancePreauth onClaims={() => setTab("claims")} /> : tab === "all" ? <InsuranceVerification mode="all" referrals={refs} onChange={load} /> : <InsuranceVerification mode="todo" referrals={refs} onChange={load} onVerified={() => setTab("preauth")} />}
      </div>
    </LabShell>
  );
}