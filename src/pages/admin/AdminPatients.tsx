import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Users, Trash2, Building2, KeyRound, Copy } from "lucide-react";
import { toast } from "sonner";
import { patients as patientsApi } from "../../api";
import { useStore } from "../../context/StoreContext";
import { useMemo, useState } from "react";

const API = (import.meta.env.VITE_API_URL ?? "").replace(/\/api$/, "");

const NO_BOOKINGS = "__none__";

interface Row {
  patient: { id: string; name: string; email?: string; uhid?: string; createdAt: string };
  bookingsHere: number;
  doctors: string[];
}

interface Group {
  key: string;
  name: string;
  rows: Row[];
  totalBookings: number;
}

export default function AdminPatients() {
  const { patients, bookings } = useStore();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [recoverFor, setRecoverFor] = useState<Row["patient"] | null>(null);
  const [recoverBusy, setRecoverBusy] = useState(false);
  const [recoverResult, setRecoverResult] = useState<{ code: string; expiresAt: string } | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const { groups, noBookingRows } = useMemo(() => {
    const patientById = new Map(patients.map((p) => [p.id, p]));
    // hospitalName -> patientId -> { count, doctors }
    const byHospital = new Map<string, Map<string, { count: number; doctors: Set<string> }>>();
    const patientsWithBookings = new Set<string>();

    for (const b of bookings) {
      if (!patientById.has(b.patientId)) continue;
      const hName = (b.hospitalName || "Unknown hospital").trim();
      patientsWithBookings.add(b.patientId);
      if (!byHospital.has(hName)) byHospital.set(hName, new Map());
      const pm = byHospital.get(hName)!;
      if (!pm.has(b.patientId)) pm.set(b.patientId, { count: 0, doctors: new Set() });
      const entry = pm.get(b.patientId)!;
      entry.count += 1;
      if (b.doctorName) entry.doctors.add(b.doctorName);
    }

    const groups: Group[] = Array.from(byHospital.entries()).map(([name, pm]) => {
      const rows: Row[] = Array.from(pm.entries()).map(([pid, v]) => ({
        patient: patientById.get(pid)!,
        bookingsHere: v.count,
        doctors: Array.from(v.doctors),
      }));
      rows.sort((a, b) => b.bookingsHere - a.bookingsHere);
      return {
        key: name,
        name,
        rows,
        totalBookings: rows.reduce((s, r) => s + r.bookingsHere, 0),
      };
    });
    groups.sort((a, b) => b.rows.length - a.rows.length);

    const noBookingRows: Row[] = patients
      .filter((p) => !patientsWithBookings.has(p.id))
      .map((p) => ({ patient: p, bookingsHere: 0, doctors: [] }));

    return { groups, noBookingRows };
  }, [patients, bookings]);

  async function deletePatient(id: string) {
    setDeletingId(id);
    try {
      const token = localStorage.getItem("db_jwt") ?? "";
      const r = await fetch(`${API}/api/patients/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) { alert("Failed to delete patient. Please try again."); setDeletingId(null); return; }
      setConfirmId(null);
      window.location.reload();
    } catch {
      alert("Something went wrong. Please try again.");
    }
    setDeletingId(null);
  }

  function toggleOne(id: string) {
    setBulkConfirm(false);
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleMany(rows: Row[], on: boolean) {
    setBulkConfirm(false);
    setChecked((prev) => {
      const next = new Set(prev);
      rows.forEach((r) => (on ? next.add(r.patient.id) : next.delete(r.patient.id)));
      return next;
    });
  }

  async function bulkDelete() {
    setBulkDeleting(true);
    const token = localStorage.getItem("db_jwt") ?? "";
    let failed = 0;
    for (const id of Array.from(checked)) {
      try {
        const r = await fetch(`${API}/api/patients/${id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!r.ok) failed += 1;
      } catch {
        failed += 1;
      }
    }
    setBulkDeleting(false);
    if (failed > 0) alert(`${failed} patient(s) could not be deleted.`);
    window.location.reload();
  }

  function openRecovery(p: Row["patient"]) {
    setRecoverResult(null);
    setRecoverFor(p);
  }

  function closeRecovery() {
    setRecoverFor(null);
    setRecoverResult(null);
  }

  async function generateRecovery() {
    if (!recoverFor) return;
    setRecoverBusy(true);
    try {
      const r = await patientsApi.createRecoveryCode(recoverFor.id);
      setRecoverResult({ code: r.code, expiresAt: r.expiresAt });
    } catch (e: any) {
      toast.error(e.message || "Could not generate a code");
    } finally {
      setRecoverBusy(false);
    }
  }

  async function copyRecoveryCode() {
    if (!recoverResult) return;
    try { await navigator.clipboard.writeText(recoverResult.code); toast.success("Code copied"); }
    catch { toast.error("Could not copy. Read the code out instead."); }
  }

  function renderActions(id: string) {
    return confirmId === id ? (
      <div className="flex items-center justify-center gap-2">
        <button
          onClick={() => deletePatient(id)}
          disabled={deletingId === id}
          className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-60"
        >
          {deletingId === id ? "Deleting..." : "Confirm"}
        </button>
        <button
          onClick={() => setConfirmId(null)}
          className="px-3 py-1 rounded-lg border border-border text-xs font-medium hover:bg-muted"
        >
          Cancel
        </button>
      </div>
    ) : (
      <button
        onClick={() => setConfirmId(id)}
        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50 transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" /> Delete
      </button>
    );
  }

  function renderTable(allRows: Row[]) {
    const q = search.trim().toLowerCase();
    const rows = q
      ? allRows.filter((r) =>
          `${r.patient.name} ${r.patient.email ?? ""} ${r.patient.uhid ?? ""}`.toLowerCase().includes(q))
      : allRows;
    return (
      <div className="rounded-xl border border-border overflow-hidden bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  className="w-4 h-4 cursor-pointer accent-red-600"
                  checked={rows.length > 0 && rows.every((r) => checked.has(r.patient.id))}
                  onChange={(e) => toggleMany(rows, e.target.checked)}
                  aria-label="Select all in this table"
                />
              </TableHead>
              <TableHead>#</TableHead>
              <TableHead>UHID</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead className="text-center">Bookings Here</TableHead>
              <TableHead>Doctors</TableHead>
              <TableHead className="text-center">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, idx) => (
              <TableRow key={r.patient.id} className={checked.has(r.patient.id) ? "bg-red-50/60" : ""}>
                <TableCell>
                  <input
                    type="checkbox"
                    className="w-4 h-4 cursor-pointer accent-red-600"
                    checked={checked.has(r.patient.id)}
                    onChange={() => toggleOne(r.patient.id)}
                    aria-label={`Select ${r.patient.name}`}
                  />
                </TableCell>
                <TableCell className="text-muted-foreground">{idx + 1}</TableCell>
                <TableCell>
                  <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded">{r.patient.uhid || ""}</span>
                </TableCell>
                <TableCell className="font-medium">{r.patient.name}</TableCell>
                <TableCell className="text-muted-foreground">{r.patient.email ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {new Date(r.patient.createdAt).toLocaleDateString()}
                </TableCell>
                <TableCell className="text-center font-medium">{r.bookingsHere}</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {r.doctors.length ? r.doctors.join(", ") : "—"}
                </TableCell>
                <TableCell className="text-center">
                  <div className="inline-flex items-center gap-2">
                    <button
                      onClick={() => openRecovery(r.patient)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-border text-xs font-medium hover:bg-muted transition-colors"
                      title="Help this patient get back into their account"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Reset access
                    </button>
                    {renderActions(r.patient.id)}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  const cardBase =
    "text-left rounded-xl border p-4 transition-colors cursor-pointer bg-card hover:bg-muted/40";
  const cardActive = "border-primary ring-1 ring-primary";
  const cardIdle = "border-border";

  const visibleGroups =
    selected === "all" ? groups : groups.filter((g) => g.key === selected);
  const showNoBookings = selected === "all" || selected === NO_BOOKINGS;

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Patient Management</h1>
        <p className="text-muted-foreground mt-1">
          {patients.length} registered patients across {groups.length} hospitals
        </p>
      </div>

      {patients.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
          <Users className="w-12 h-12 mb-4 opacity-30" />
          <p className="text-lg font-medium">No patients registered yet</p>
          <p className="text-sm mt-1">Patients will appear here after they log in</p>
        </div>
      ) : (
        <>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, UHID or email"
            className="mb-4 w-full max-w-sm rounded-lg border border-border bg-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />

          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 mb-8">
            <button
              onClick={() => setSelected("all")}
              className={`${cardBase} ${selected === "all" ? cardActive : cardIdle}`}
            >
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Users className="w-4 h-4" /> All hospitals
              </div>
              <div className="text-2xl font-bold mt-2">{patients.length}</div>
              <div className="text-xs text-muted-foreground">registered patients</div>
            </button>

            {groups.map((g) => (
              <button
                key={g.key}
                onClick={() => setSelected(g.key)}
                className={`${cardBase} ${selected === g.key ? cardActive : cardIdle}`}
              >
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">{g.name}</span>
                </div>
                <div className="text-2xl font-bold mt-2">{g.rows.length}</div>
                <div className="text-xs text-muted-foreground">
                  patients · {g.totalBookings} bookings
                </div>
              </button>
            ))}

            {noBookingRows.length > 0 && (
              <button
                onClick={() => setSelected(NO_BOOKINGS)}
                className={`${cardBase} ${selected === NO_BOOKINGS ? cardActive : cardIdle}`}
              >
                <div className="text-sm text-muted-foreground">No bookings yet</div>
                <div className="text-2xl font-bold mt-2">{noBookingRows.length}</div>
                <div className="text-xs text-muted-foreground">not linked to a hospital</div>
              </button>
            )}
          </div>

          {/* Bulk selection bar */}
          {checked.size > 0 && (
            <div className="sticky top-0 z-20 mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 shadow-sm">
              <span className="text-sm font-medium text-red-700">{checked.size} selected</span>
              <div className="flex items-center gap-2">
                {bulkConfirm ? (
                  <>
                    <span className="text-xs text-red-700">Delete {checked.size} patient(s) permanently?</span>
                    <button
                      onClick={bulkDelete}
                      disabled={bulkDeleting}
                      className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-60"
                    >
                      {bulkDeleting ? "Deleting..." : "Confirm"}
                    </button>
                    <button
                      onClick={() => setBulkConfirm(false)}
                      disabled={bulkDeleting}
                      className="px-3 py-1 rounded-lg border border-border bg-white text-xs font-medium hover:bg-muted"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => { setChecked(new Set()); setBulkConfirm(false); }}
                      className="px-3 py-1 rounded-lg border border-border bg-white text-xs font-medium hover:bg-muted"
                    >
                      Clear
                    </button>
                    <button
                      onClick={() => setBulkConfirm(true)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete selected ({checked.size})
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Hospital sections */}
          <div className="space-y-8">
            {visibleGroups.map((g) => (
              <section key={g.key}>
                <div className="flex items-center gap-3 mb-3">
                  <Building2 className="w-5 h-5 text-muted-foreground" />
                  <h2 className="text-lg font-semibold">{g.name}</h2>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                    {g.rows.length} patients
                  </span>
                </div>
                {renderTable(g.rows)}
              </section>
            ))}

            {showNoBookings && noBookingRows.length > 0 && (
              <section>
                <div className="flex items-center gap-3 mb-3">
                  <Users className="w-5 h-5 text-muted-foreground" />
                  <h2 className="text-lg font-semibold">No bookings yet</h2>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                    {noBookingRows.length} patients
                  </span>
                </div>
                {renderTable(noBookingRows)}
              </section>
            )}
          </div>
        </>
      )}

      <Dialog open={!!recoverFor} onOpenChange={(o) => { if (!o) closeRecovery(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset patient access</DialogTitle>
          </DialogHeader>
          {recoverFor && (
            <div className="space-y-4 text-sm">
              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <div className="font-medium">{recoverFor.name}</div>
                <div className="text-muted-foreground">
                  UHID {recoverFor.uhid || "-"} | {recoverFor.email || "no email"}
                </div>
              </div>
              {!recoverResult ? (
                <>
                  <p className="text-muted-foreground">
                    Check that you are really speaking to this patient (full name, UHID, a recent booking) before
                    you generate a code. A new code cancels any earlier one.
                  </p>
                  <Button className="w-full" onClick={generateRecovery} disabled={recoverBusy}>
                    {recoverBusy ? "Generating..." : "Generate one-time code"}
                  </Button>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-center">
                    <div className="font-mono text-3xl font-bold tracking-[0.3em] text-teal-700">
                      {recoverResult.code}
                    </div>
                    <div className="mt-1 text-xs text-teal-700">
                      Valid until {new Date(recoverResult.expiresAt).toLocaleTimeString()} | works once | 5 tries
                    </div>
                  </div>
                  <Button variant="outline" className="w-full" onClick={copyRecoveryCode}>
                    <Copy className="w-4 h-4 mr-2" /> Copy code
                  </Button>
                  <p className="text-muted-foreground">
                    Tell the patient: open the login page, tap <strong>Forgot password?</strong>, then
                    <strong> Have a code from support?</strong>. Enter UHID{" "}
                    <span className="font-mono font-semibold">{recoverFor.uhid || "-"}</span>, this code and a new
                    password. This code is not shown again.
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
