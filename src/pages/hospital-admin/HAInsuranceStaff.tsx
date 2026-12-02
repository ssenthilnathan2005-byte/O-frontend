import { useEffect, useState } from "react";
import { Copy, FileCheck2, KeyRound, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { getToken } from "../../api";
import { useStore } from "../../context/StoreContext";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
type Staff = { id: string; name: string; phone: string | null; code: string };

export default function HAInsuranceStaff() {
  const { user } = useStore();
  const hospitalId = user?.role === "hospital_admin" ? user.hospitalId : "";
  const [list, setList] = useState<Staff[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  async function call(path: string, method = "GET", body?: any) {
    const res = await fetch(`${BASE}/insurance-desk-staff${path}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }
  async function load() {
    try { const d = await call("/staff"); if (Array.isArray(d)) setList(d); }
    catch (e: any) { toast.error(e.message || "Could not load insurance desk logins"); }
    finally { setLoading(false); }
  }
  useEffect(() => { if (hospitalId) load(); }, [hospitalId]);

  async function add() {
    if (!name.trim()) return toast.error("Name is required");
    if (!(/^[6-9]\d{9}$/.test(phone.trim()) && !/^(\d)\1{9}$/.test(phone.trim()))) return toast.error("Enter a valid 10 digit phone number");
    if (password.length < 6) return toast.error("Password must be at least 6 characters");
    setSaving(true);
    try {
      const d = await call("/staff", "POST", { name: name.trim(), phone: phone.trim(), password });
      toast.success(`Insurance desk login created. Code: ${d.code}`);
      setName(""); setPhone(""); setPassword("");
      await load();
    } catch (e: any) { toast.error(e.message || "Failed to create login"); }
    finally { setSaving(false); }
  }
  async function remove(id: string) {
    if (!confirm("Remove this insurance desk login?")) return;
    try { await call(`/staff/${id}`, "DELETE"); toast.success("Removed"); await load(); }
    catch (e: any) { toast.error(e.message || "Failed"); }
  }
  async function reset(id: string) {
    const pw = prompt("New temporary password (min 6 characters):");
    if (!pw) return;
    if (pw.length < 6) return toast.error("Password must be at least 6 characters");
    try {
      await call(`/staff/${id}/password`, "PATCH", { password: pw });
      toast.success("Password reset. They must set a new one at next login.");
    } catch (e: any) { toast.error(e.message || "Failed"); }
  }
  function copy(text: string) { navigator.clipboard.writeText(text); toast.success("Copied"); }

  if (!hospitalId) return null;
  const loginUrl = `${window.location.origin}/insurance-desk/login`;

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-3xl">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center">
          <FileCheck2 className="w-5 h-5 text-teal-600" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Insurance Desk</h1>
          <p className="text-xs text-gray-500">Staff who verify insurance, handle pre-authorisation and claims</p>
        </div>
      </div>

      <div className="bg-white border rounded-xl p-4 space-y-3">
        <p className="text-xs text-gray-500">
          Insurance desk staff sign in at <span className="font-mono">{loginUrl}</span>
          <button onClick={() => copy(loginUrl)} className="ml-1 text-teal-600 underline">copy</button>
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="text-xs font-medium text-gray-600 mb-1 block">Name</label>
            <Input name="ins-desk-name" autoComplete="off" placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 mb-1 block">Phone (10 digits)</label>
            <Input name="ins-desk-phone" type="tel" inputMode="numeric" autoComplete="off" placeholder="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").replace(/^[^6-9]+/, "").slice(0, 10))} />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 mb-1 block">Password (min 6 characters)</label>
            <Input name="ins-desk-password" type="password" autoComplete="new-password" placeholder="Login password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        </div>
        <button onClick={add} disabled={saving}
          className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
          <UserPlus className="w-4 h-4" /> {saving ? "Creating..." : "Create login"}
        </button>
        <p className="text-xs text-gray-400">The staff member sets their own password the first time they sign in. You can see and change it later in Password Management. Each login also appears in HR / Staff and Attendance.</p>
      </div>

      <div className="bg-white border rounded-xl">
        <div className="px-4 py-3 border-b">
          <p className="font-medium text-sm">Insurance desk logins ({list.length})</p>
        </div>
        {loading ? (
          <p className="px-4 py-6 text-sm text-gray-400">Loading...</p>
        ) : list.length === 0 ? (
          <p className="px-4 py-6 text-sm text-gray-400">No insurance desk logins yet.</p>
        ) : (
          <div className="divide-y">
            {list.map((s) => (
              <div key={s.id} className="flex items-center justify-between px-4 py-2.5 gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{s.name}</p>
                  <p className="text-xs text-gray-400">{s.phone || "no phone"}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button onClick={() => copy(s.code)} className="flex items-center gap-1 font-mono text-xs bg-gray-100 px-2 py-1 rounded">
                    {s.code} <Copy className="w-3 h-3" />
                  </button>
                  <button onClick={() => reset(s.id)} title="Reset password" className="p-1.5 rounded hover:bg-gray-100"><KeyRound className="w-3.5 h-3.5 text-gray-500" /></button>
                  <button onClick={() => remove(s.id)} title="Remove" className="p-1.5 rounded hover:bg-red-50"><Trash2 className="w-3.5 h-3.5 text-red-400" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
