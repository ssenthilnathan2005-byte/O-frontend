import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import { patients } from "@/api";
import { useStore } from "@/context/StoreContext";
import { useRouter } from "@/router/RouterContext";

export default function DeleteAccountCard() {
  const { logout } = useStore();
  const { navigate } = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleDelete() {
    if (confirmText.trim() !== "DELETE") {
      toast.error("Type DELETE to confirm");
      return;
    }
    setBusy(true);
    try {
      await patients.deleteMyAccount(password, confirmText.trim());
      toast.success("Your account has been deleted");
      await logout();
      navigate({ path: "/login", tab: "patient", patientMode: "login" });
    } catch (e: any) {
      toast.error(e?.message || "Could not delete the account");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-red-200 bg-white p-4">
      <div className="flex items-center gap-2 mb-1">
        <Trash2 className="w-4 h-4 text-red-700" />
        <p className="text-sm font-medium text-gray-900">Delete my account</p>
      </div>
      <p className="text-xs text-gray-500 mb-3">
        This removes your name, phone, email and health profile and cannot be undone. Prescriptions and hospital records are kept without your name.{" "}
        <a href="/delete-account" target="_blank" rel="noopener noreferrer" className="text-teal-700 hover:underline font-medium">See details</a>
      </p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="w-full rounded-lg border border-red-700 text-red-700 text-sm font-medium py-2 hover:bg-red-50">
          Delete my account...
        </button>
      ) : (
        <div className="space-y-2">
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Your password (leave empty if you use Google)"
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={confirmText}
            onChange={e => setConfirmText(e.target.value)}
            placeholder="Type DELETE to confirm"
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <button type="button" onClick={() => { setOpen(false); setPassword(""); setConfirmText(""); }} disabled={busy} className="flex-1 rounded-lg border text-gray-700 text-sm font-medium py-2 hover:bg-gray-50 disabled:opacity-50">
              Cancel
            </button>
            <button type="button" onClick={handleDelete} disabled={busy || confirmText.trim() !== "DELETE"} className="flex-1 rounded-lg bg-red-700 text-white text-sm font-medium py-2 hover:bg-red-800 disabled:opacity-50">
              {busy ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : "Delete forever"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}