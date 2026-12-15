import { useEffect, useState } from "react";
import { HeartPulse, Check, Loader2, Trash2, Pill, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { careApi, CareItem, CareState } from "../../careApi";

const CONDITIONS = ["BP", "Sugar", "Cholesterol", "Thyroid", "Heart", "Other"];
const PERIOD: Record<string, string> = { daily: "today", weekly: "this week", monthly: "this month" };

export default function CareRemindersPage() {
  const [state, setState] = useState<CareState | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ medicine: "", frequency: "none", lastCheck: "", gap: "" });

  async function load() {
    try {
      setErr("");
      setState(await careApi.mine());
    } catch (e: any) {
      setErr(e?.message || "Could not load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function agree() {
    setBusy(true);
    try {
      await careApi.consent();
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setBusy(false);
    }
  }

  function openEdit(c: string) {
    const it = state?.items.find((x) => x.condition === c);
    setForm({
      medicine: it?.medicine || "",
      frequency: it?.frequency || "none",
      lastCheck: it?.lastCheck || "",
      gap: it?.checkGapDays ? String(it.checkGapDays) : "",
    });
    setEditing(c);
  }

  async function save() {
    if (!editing) return;
    if (form.lastCheck && form.lastCheck > today) {
      toast.error("Last check date cannot be in the future");
      return;
    }
    setBusy(true);
    try {
      await careApi.saveItem({
        condition: editing,
        medicine: form.medicine.trim(),
        frequency: form.frequency,
        lastCheck: form.lastCheck || null,
        checkGapDays: form.gap ? Number(form.gap) : null,
      });
      setEditing(null);
      await load();
      toast.success("Saved");
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function remove(it: CareItem) {
    if (!window.confirm("Remove " + it.condition + "?")) return;
    try {
      await careApi.deleteItem(it.id);
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Could not remove");
    }
  }

  async function answer(it: CareItem, taken: boolean) {
    try {
      await careApi.checkin(it.id, taken);
      await load();
    } catch (e: any) {
      toast.error(e?.message || "Could not save");
    }
  }

  async function deleteAll() {
    if (!window.confirm("Delete all your care reminders data? This cannot be undone.")) return;
    setBusy(true);
    try {
      await careApi.withdraw();
      setEditing(null);
      await load();
      toast.success("Your care data is deleted");
    } catch (e: any) {
      toast.error(e?.message || "Could not delete");
    } finally {
      setBusy(false);
    }
  }

  const items = state?.items || [];
  const addable = CONDITIONS.filter((c) => !items.some((i) => i.condition === c));
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  return (
    <div className="min-h-screen bg-gradient-to-br from-pink-100 via-rose-50 to-emerald-100 pb-24">
      <div className="text-white px-4 pt-8 pb-8 rounded-b-3xl shadow-md" style={{ background: "linear-gradient(120deg, #10b981 0%, #22d3a0 34%, #fb7eb8 62%, #f472b6 100%)" }}>
        <div className="flex items-center gap-3">
          <HeartPulse className="w-8 h-8" />
          <div>
            <h1 className="text-xl font-bold">Care reminders</h1>
            <p className="text-sm text-white/90">We only remind you. Follow your doctor's advice.</p>
          </div>
        </div>
      </div>

      <div className="px-4 -mt-4 space-y-4">
        {loading && (
          <div className="bg-white rounded-2xl border border-gray-200 p-6 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
          </div>
        )}

        {!loading && err && (
          <div className="bg-white rounded-2xl border border-red-200 p-4 text-sm text-red-600">
            {err}
            <button type="button" onClick={() => { setLoading(true); void load(); }} className="block mt-2 text-emerald-700 font-medium">
              Try again
            </button>
          </div>
        )}

        {!loading && !err && state && !state.consented && (
          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm space-y-3">
            <p className="font-semibold text-gray-900">Before we start</p>
            <p className="text-sm text-gray-700">
              We will use your answers only to remind you. Only you can see them. You can delete them any time.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void agree()}
              className="w-full bg-emerald-600 text-white rounded-xl py-3 text-sm font-semibold disabled:opacity-60"
            >
              {busy ? "Please wait..." : "I agree"}
            </button>
          </div>
        )}

        {!loading && !err && state && state.consented && (
          <>
            {items.map((it) => (
              <div key={it.id} className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-gray-900">{it.condition}</p>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => openEdit(it.condition)} className="text-sm text-emerald-700 font-medium">
                      Edit
                    </button>
                    <button type="button" onClick={() => void remove(it)} aria-label="Remove">
                      <Trash2 className="w-4 h-4 text-gray-400" />
                    </button>
                  </div>
                </div>

                {it.medicine && (
                  <p className="flex items-center gap-2 text-sm text-gray-700">
                    <Pill className="w-4 h-4 text-emerald-600" /> {it.medicine}
                    {it.frequency !== "none" ? " (" + it.frequency + ")" : ""}
                  </p>
                )}

                {it.frequency !== "none" && (
                  <div className="rounded-xl bg-emerald-50 p-3 space-y-2">
                    <p className="text-sm font-medium text-emerald-900">
                      Did you take your {it.condition} medicine {PERIOD[it.frequency]}?
                    </p>
                    {it.takenThisPeriod === null ? (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => void answer(it, true)} className="flex-1 bg-emerald-600 text-white rounded-lg py-2 text-sm font-semibold">
                          Yes
                        </button>
                        <button type="button" onClick={() => void answer(it, false)} className="flex-1 border border-emerald-600 text-emerald-700 rounded-lg py-2 text-sm font-semibold">
                          Not yet
                        </button>
                      </div>
                    ) : (
                      <p className="text-sm text-emerald-800 flex items-center gap-1">
                        {it.takenThisPeriod ? (
                          <>
                            <Check className="w-4 h-4" /> Done {PERIOD[it.frequency]}
                          </>
                        ) : (
                          <>
                            Not yet.{" "}
                            <button type="button" onClick={() => void answer(it, true)} className="underline font-medium">
                              I took it now
                            </button>
                          </>
                        )}
                      </p>
                    )}
                    {it.last4 && (
                      <p className="text-xs text-emerald-700">
                        Last 4 {it.frequency === "daily" ? "days" : it.frequency === "weekly" ? "weeks" : "months"}: taken {it.last4.taken} of {it.last4.total}
                      </p>
                    )}
                  </div>
                )}

                {it.lastCheck && (
                  <p className="flex items-center gap-2 text-sm text-gray-700">
                    <CalendarClock className="w-4 h-4 text-emerald-600" /> Last check: {it.lastCheck}
                  </p>
                )}
                {it.checkStatus && it.daysToCheck !== null && (
                  <p
                    className={
                      "text-sm font-medium " +
                      (it.checkStatus === "overdue" ? "text-red-600" : it.checkStatus === "due_soon" ? "text-amber-600" : "text-gray-600")
                    }
                  >
                    {it.checkStatus === "overdue"
                      ? "Check is overdue by " + Math.abs(it.daysToCheck) + " days"
                      : it.daysToCheck === 0
                      ? "Check is due today"
                      : "Next check in " + it.daysToCheck + " days"}
                  </p>
                )}
              </div>
            ))}

            {editing && (
              <div className="bg-white rounded-2xl border-2 border-emerald-500 p-4 shadow-sm space-y-3">
                <p className="font-semibold text-gray-900">{editing}</p>
                <div>
                  <label className="text-xs text-gray-600">Medicine you take (optional)</label>
                  <input
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mt-1"
                    value={form.medicine}
                    maxLength={100}
                    onChange={(e) => setForm({ ...form, medicine: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-600">How often do you take it?</label>
                  <select
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mt-1 bg-white"
                    value={form.frequency}
                    onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                  >
                    <option value="none">I do not take medicine</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-600">When was your last check or test?</label>
                  <input
                    type="date"
                    max={today}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mt-1"
                    value={form.lastCheck}
                    onChange={(e) => setForm({ ...form, lastCheck: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-600">Remind me to check every (days)</label>
                  <input
                    type="number"
                    min={1}
                    max={730}
                    placeholder="Ask your doctor, e.g. 90"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mt-1"
                    value={form.gap}
                    onChange={(e) => setForm({ ...form, gap: e.target.value })}
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void save()}
                    className="flex-1 bg-emerald-600 text-white rounded-lg py-2 text-sm font-semibold disabled:opacity-60"
                  >
                    {busy ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="flex-1 border border-gray-300 text-gray-700 rounded-lg py-2 text-sm font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {!editing && (
              <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
                <p className="font-semibold text-gray-900 mb-3">
                  {items.length ? "Add another" : "Do you have any of these? (optional)"}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {addable.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => openEdit(c)}
                      className="rounded-xl border border-gray-200 px-3 py-3 text-sm font-medium text-gray-700 text-left"
                    >
                      + {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="text-center pt-2">
              <button type="button" disabled={busy} onClick={() => void deleteAll()} className="text-sm text-red-600 font-medium">
                Delete all my care data
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
