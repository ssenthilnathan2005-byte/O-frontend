import { Copy, KeyRound, MessageCircle, Phone, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { accessRequests, patients as patientsApi } from "../../api";

type Req = {
  id: string; name: string; uhid: string; contact: string; message?: string | null;
  status: "new" | "contacted" | "closed"; notes?: string | null; createdAt: string;
  patient: { id: string; name: string; email?: string | null; phone?: string | null } | null;
};

const BADGE: Record<string, string> = {
  new: "bg-teal-100 text-teal-800",
  contacted: "bg-amber-100 text-amber-800",
  closed: "bg-gray-200 text-gray-700",
};

function waLink(phone: string) {
  let d = phone.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  return "https://wa.me/" + d;
}

function RequestCard({ r, onChange, onReset }: { r: Req; onChange: () => void; onReset: (r: Req) => void }) {
  const [notes, setNotes] = useState(r.notes || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(b: { status?: string; notes?: string }) {
    setBusy(true);
    setErr("");
    try {
      await accessRequests.update(r.id, b);
      onChange();
    } catch (x: any) {
      setErr(x?.message || "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-base font-semibold text-gray-900">{r.name}</div>
          <div className="text-sm text-gray-600">
            {r.uhid ? "UHID " + r.uhid : "No UHID given"}
          </div>
        </div>
        <div className="text-right">
          <span className={"rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize " + BADGE[r.status]}>{r.status}</span>
          <div className="mt-1 text-xs text-gray-500">{new Date(r.createdAt).toLocaleString()}</div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        <a href={"tel:" + r.contact} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800">
          <Phone className="h-4 w-4" /> {r.contact}
        </a>
        <a href={waLink(r.contact)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50">
          <MessageCircle className="h-4 w-4" /> WhatsApp
        </a>
      </div>

      {r.patient ? (
        <div className="mt-3 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
          <div className="font-medium">Matches account: {r.patient.name} ({r.uhid})</div>
          <div className="mt-0.5">
            Registered email: {r.patient.email || "none"} | Registered phone: {r.patient.phone || "none"}
          </div>
          <div className="mt-1 text-xs text-green-800">
            The number above was typed by the requester. Verify them (call the registered number, or ask details only the patient knows) before you generate a code.
          </div>
        </div>
      ) : r.uhid ? (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          No patient account has UHID {r.uhid}. It may be a typo, so ask them to confirm.
        </div>
      ) : (
        <div className="mt-3 rounded-lg border bg-gray-50 p-3 text-sm text-gray-600">
          No UHID given. Ask for their name and phone, then find them on the Patients page.
        </div>
      )}

      {r.message && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{r.message}</p>}

      <textarea
        value={notes}
        onChange={(x) => setNotes(x.target.value)}
        rows={2}
        maxLength={1500}
        placeholder="Private notes (only admins can see this)"
        className="mt-3 w-full rounded-lg border border-gray-200 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        {r.patient && r.status !== "closed" && (
          <button disabled={busy} onClick={() => onReset(r)} className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1 font-medium text-white hover:bg-teal-800">
            <KeyRound className="h-3.5 w-3.5" /> Generate code
          </button>
        )}
        {notes !== (r.notes || "") && (
          <button disabled={busy} onClick={() => save({ notes })} className="rounded-lg border px-3 py-1 hover:bg-gray-50">Save note</button>
        )}
        {(["new", "contacted", "closed"] as const).filter((s) => s !== r.status).map((s) => (
          <button key={s} disabled={busy} onClick={() => save({ status: s })} className="rounded-lg border px-3 py-1 capitalize hover:bg-gray-50">
            Mark {s}
          </button>
        ))}
        {err && <span className="text-red-600">{err}</span>}
      </div>
    </div>
  );
}

export default function AdminAccessRequests() {
  const [filter, setFilter] = useState<"all" | "new" | "contacted" | "closed">("new");
  const [list, setList] = useState<Req[]>([]);
  const [counts, setCounts] = useState({ new: 0, contacted: 0, closed: 0 });
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<Req | null>(null);
  const [genBusy, setGenBusy] = useState(false);
  const [result, setResult] = useState<{ code: string; expiresAt: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await accessRequests.list(filter === "all" ? undefined : filter);
      setList(r.requests || []);
      setCounts(r.counts || { new: 0, contacted: 0, closed: 0 });
      setErr("");
    } catch (x: any) {
      setErr(x?.message || "Could not load requests");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    setLoading(true);
    load();
    const id = window.setInterval(load, 60000);
    return () => window.clearInterval(id);
  }, [load]);

  async function generate() {
    if (!target || !target.patient) return;
    setGenBusy(true);
    try {
      const r = await patientsApi.createRecoveryCode(target.patient.id);
      setResult({ code: r.code, expiresAt: r.expiresAt });
      try { await accessRequests.update(target.id, { status: "contacted" }); } catch { /* best effort */ }
    } catch (e: any) {
      toast.error(e.message || "Could not generate a code");
    } finally {
      setGenBusy(false);
    }
  }

  async function copyCode() {
    if (!result) return;
    try { await navigator.clipboard.writeText(result.code); toast.success("Code copied"); }
    catch { toast.error("Could not copy. Read the code out instead."); }
  }

  function closeDialog() {
    setTarget(null);
    setResult(null);
    load();
  }

  const tabs: { key: typeof filter; label: string; n: number }[] = [
    { key: "new", label: "New", n: counts.new },
    { key: "contacted", label: "Contacted", n: counts.contacted },
    { key: "closed", label: "Closed", n: counts.closed },
    { key: "all", label: "All", n: counts.new + counts.contacted + counts.closed },
  ];

  return (
    <div className="p-4 md:p-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <KeyRound className="h-6 w-6" /> Access Requests
          </h1>
          <p className="mt-1 text-muted-foreground">Patients who asked for help getting back into their account</p>
        </div>
        <button onClick={load} className="flex items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-sm hover:bg-gray-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setFilter(t.key)}
            className={"rounded-full border px-3 py-1 text-sm " + (filter === t.key ? "border-teal-700 bg-teal-700 text-white" : "bg-white text-gray-700 hover:bg-gray-50")}
          >
            {t.label} {t.n ? "(" + t.n + ")" : ""}
          </button>
        ))}
      </div>

      {err && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}
      {loading ? (
        <div className="text-sm text-gray-500">Loading...</div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border bg-white p-6 text-center text-sm text-gray-500">No requests here yet.</div>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {list.map((r) => <RequestCard key={r.id} r={r} onChange={load} onReset={(x) => { setResult(null); setTarget(x); }} />)}
        </div>
      )}

      <Dialog open={!!target} onOpenChange={(o) => { if (!o) closeDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset patient access</DialogTitle>
          </DialogHeader>
          {target && target.patient && (
            <div className="space-y-4 text-sm">
              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <div className="font-medium">{target.patient.name}</div>
                <div className="text-muted-foreground">
                  UHID {target.uhid || "-"} | {target.patient.email || "no email"} | {target.patient.phone || "no phone"}
                </div>
              </div>
              {!result ? (
                <>
                  <p className="text-muted-foreground">
                    Check that you are really speaking to this patient (full name, UHID, a recent booking, or a call to the registered number) before you generate a code. A new code cancels any earlier one.
                  </p>
                  <Button className="w-full" onClick={generate} disabled={genBusy}>
                    {genBusy ? "Generating..." : "Generate one-time code"}
                  </Button>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-center">
                    <div className="font-mono text-3xl font-bold tracking-[0.3em] text-teal-700">{result.code}</div>
                    <div className="mt-1 text-xs text-teal-700">
                      Valid until {new Date(result.expiresAt).toLocaleTimeString()} | works once | 5 tries
                    </div>
                  </div>
                  <Button variant="outline" className="w-full" onClick={copyCode}>
                    <Copy className="w-4 h-4 mr-2" /> Copy code
                  </Button>
                  <p className="text-muted-foreground">
                    Tell the patient: open the login page, tap <strong>Forgot password?</strong>, then
                    <strong> Have a code from support?</strong>. Enter UHID{" "}
                    <span className="font-mono font-semibold">{target.uhid || "-"}</span>, this code and a new password. This code is not shown again.
                  </p>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
