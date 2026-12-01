import { useTabRoute } from "../router/RouterContext";
import { ClipboardCheck, FileText, Inbox, LogOut, ShieldCheck, Wallet } from "lucide-react";
import { useStore } from "../context/StoreContext";

// Shell only. Each tab is filled in by the next steps.
const TABS = [
  { key: "inbox", label: "Inbox", icon: Inbox, note: "Patients sent by the front desk will appear here." },
  { key: "verify", label: "Verification", icon: ClipboardCheck, note: "Policy details and genuine / rejected check." },
  { key: "preauth", label: "Pre-auth", icon: FileText, note: "Pre-authorisation requests and the cashless amount." },
  { key: "claims", label: "Claims", icon: Wallet, note: "Final claims and insurer settlements." },
];

export default function InsuranceDeskDashboard() {
  const store = useStore() as any;
  const user = store.user;
  const [tab, setTab] = useTabRoute("/insurance-desk", { allowed: TABS.map((t) => t.key) });
  const active = TABS.find((t) => t.key === tab) || TABS[0];

  function logout() {
    if (typeof store.logout === "function") store.logout();
    else { localStorage.clear(); sessionStorage.clear(); window.location.href = "/"; }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-sm font-bold text-gray-900">{user?.hospitalName || "Hospital"}</p>
            <p className="text-xs text-gray-500">Insurance Desk Console{user?.name ? " · " + user.name : ""}</p>
          </div>
        </div>
        <button type="button" onClick={logout}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-teal-600">
          <LogOut className="w-4 h-4" /> Logout
        </button>
      </header>

      <nav className="bg-white border-b border-gray-100 px-2 flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)}
            className={"flex items-center gap-1.5 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 " +
              (tab === t.key ? "border-teal-500 text-teal-600" : "border-transparent text-gray-500 hover:text-gray-800")}>
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </nav>

      <main className="p-4 max-w-4xl mx-auto">
        <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center">
          <active.icon className="w-8 h-8 text-teal-500 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-gray-900">{active.label}</h2>
          <p className="text-sm text-gray-500 mt-1">{active.note}</p>
        </div>
      </main>
    </div>
  );
}
