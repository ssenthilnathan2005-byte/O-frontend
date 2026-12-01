import { useState } from "react";
import { toast } from "sonner";
import { FileDown, Loader2 } from "lucide-react";
import { getToken } from "../../api";
import { useStore } from "../../context/StoreContext";
import { downloadPreauthPdf, type PreauthFormData } from "../../lib/preauthForm";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

// Downloads the standard pre-authorisation form as a PDF, filled from what the desk has already entered.
export default function PreauthFormButton({ id }: { id: string }) {
  const { user } = useStore() as any;
  const hospitalId: string = user?.hospitalId || "";
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      const res = await fetch(BASE + "/insurance/preauth/" + encodeURIComponent(id) + "/form-data?hospitalId=" + encodeURIComponent(hospitalId), {
        headers: { Authorization: "Bearer " + getToken() },
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((d as any).error || "Could not load the form data");
      await downloadPreauthPdf(d as PreauthFormData);
      toast.success("Form downloaded");
    } catch (e: any) {
      toast.error(e.message || "Could not create the form");
    } finally { setBusy(false); }
  }

  return (
    <button type="button" disabled={busy} onClick={run}
      className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
      Download form (PDF)
    </button>
  );
}
