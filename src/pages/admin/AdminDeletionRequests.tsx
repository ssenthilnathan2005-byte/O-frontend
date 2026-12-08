import { Inbox, Phone, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { deletionRequests } from "../../api";

type Req = {
  id: string; uhid?: string | null; name?: string | null; phone?: string | null; email?: string | null;
  status: "new" | "done" | "rejected"; notes?: string | null; createdAt: string;
};

const BADGE: Record<string, string> = {
  new: "bg-teal-100 text-teal-800",
  done: "bg-gray-200 text-gray-700",
  rejected: "bg-amber-100 text-amber-800",
};

function RequestCard({ r, onChange }: { r: Req; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [confirming, setConfirming] = useState(false);

  async function act(action: "approve" | "reject") {
    setBusy(true);
    setErr("");
    try {
      await deletionRequests.act(r.id, { action });
      setConfirming(false);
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
          <div className="text-base font-semibold text-gray-900">{r.name || "Unknown"}</div>
          <div className="text-sm text-gray-600">DBID: {r.uhid || "-"}</div>
          {r.email && <div className="text-sm text-gray-600">{r.email}</div>}
        </div>
        <div className="text-right">
          <span className={"rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize " + BADGE[r.status]}>{r.status}</span>
          <div className="mt-1 text-xs text-gray-500">{new Date(r.createdAt).toLocaleString()}</div>
        </div>
      </div>
      {r.phone && (
        <a href={"tel:" + r.phone} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white">
          <Phone className="h-4 w-4" /> {r.phone}
        </a>
      )}
      {r.status === "new" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {!confirming ? (
            <button disabled={busy} onClick={() => setConfirming(true)} className="rounded-lg bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-800">
              Delete account
            </button>
          ) : (
            <>
              <span className="text-red-700">This cannot be undone.</span>
              <button disabled={busy} onClick={() => act("approve")} className="rounded-lg bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-800">
                {busy ? "Deleting..." : "Yes, delete now"}
              </button>
              <button disabled={busy} onClick={() => setConfirming(false)} className="rounded-lg border px-3 py-1.5 hover:bg-gray-50">Cancel</button>
            </>
          )}
          {!confirming && (
            <button disabled={busy} onClick={() => act("reject")} className="rounded-lg border px-3 py-1.5 hover:bg-gray-50">Reject</button>
          )}
        </div>
      )}
      {err && <div className="mt-2 text-sm text-red-600">{err}</div>}
    </div>
  );
}

export default function AdminDeletionRequests() {
  const [filter, setFilter] = useState<"new" | "done" | "rejected" | "all">("new");
  const [list, setList] = useState<Req[]>([]);
  const [counts, setCounts] = useState({ new: 0, done: 0, rejected: 0 });
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await deletionRequests.list(filter === "all" ? undefined : filter);
      setList(r.requests || []);
      setCounts(r.counts || { new: 0, done: 0, rejected: 0 });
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

  const tabs: { key: typeof filter; label: string; n: number }[] = [
    { key: "new", label: "New", n: counts.new },
    { key: "done", label: "Deleted", n: counts.done },
    { key: "rejected", label: "Rejected", n: counts.rejected },
    { key: "all", label: "All", n: counts.new + counts.done + counts.rejected },
  ];

  return (
    <div className="p-4 md:p-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Inbox className="h-6 w-6" /> Deletion Requests
          </h1>
          <p className="mt-1 text-muted-foreground">Patients who asked to delete their account</p>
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
            className={"rounded-full border px-3 py-1 text-sm " + (filter === t.key ? "border-teal-700 bg-teal-700 text-white" : "bg-white text-gray-700")}
          >
            {t.label} {t.n ? "(" + t.n + ")" : ""}
          </button>
        ))}
      </div>
      {err && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}
      {loading ? (
        <div className="text-sm text-gray-500">Loading...</div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border bg-white p-6 text-center text-sm text-gray-500">No requests here.</div>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {list.map((r) => <RequestCard key={r.id} r={r} onChange={load} />)}
        </div>
      )}
    </div>
  );
}
