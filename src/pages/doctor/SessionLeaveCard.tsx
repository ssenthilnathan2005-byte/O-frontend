// Session Leave card for the Doctor Login > Token Control Panel (Regulator tab).
// The doctor picks a date + session and marks leave. Patients, front office, admin and
// hospital admin then see that session as unavailable (server blocks new bookings too).
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarOff, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { leaves as leavesApi, type DoctorLeave } from "@/api";
import { useStore } from "../../context/StoreContext";
import { getSessionLabelForDate, hasSessionEndedForDate, makeSessionId } from "../../data/seed";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const ALL_SESSIONS = ["morning", "afternoon", "evening"] as const;
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromIso = (s: string) => new Date(`${s}T00:00:00`);
const niceDate = (s: string) =>
  fromIso(s).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Props = { doctor: any; onChanged?: () => void };

export default function SessionLeaveCard({ doctor, onChanged }: Props) {
  const { bookings } = useStore();
  const [month, setMonth] = useState<Date>(new Date());
  const [date, setDate] = useState<Date | undefined>(new Date());
  const [session, setSession] = useState<string>("");
  const [reason, setReason] = useState("");
  const [leaves, setLeaves] = useState<DoctorLeave[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await leavesApi.mine();
      setLeaves(r.leaves || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load leaves");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const dateStr = date ? iso(date) : "";
  const today = iso(new Date());
  const leaveKey = (d: string, s: string) => `${d}|${s}`;
  const leaveSet = useMemo(() => new Set(leaves.map((l) => leaveKey(l.date, l.session))), [leaves]);

  // Sessions this doctor really has on the chosen date
  const sessionsForDate = useMemo(() => {
    if (!doctor || !dateStr) return [] as string[];
    const mine = ((doctor.sessions ?? []) as string[]).filter((s) => (ALL_SESSIONS as readonly string[]).includes(s));
    const cfg = doctor.scheduleConfig;
    const dow = fromIso(dateStr).getDay();
    const bucket = cfg?.[dow === 0 || dow === 6 ? "weekend" : "weekday"];
    return ALL_SESSIONS.filter((s) => {
      if (!mine.includes(s)) return false;
      const raw = bucket?.[s];
      const cnt = raw && typeof raw === "object" ? raw.count : raw;
      if (cnt !== undefined && cnt !== null && cnt !== "" && Number(cnt) === 0) return false;
      if (dateStr === today && hasSessionEndedForDate(dateStr, s as any, cfg, doctor.sessionTimings)) return false;
      return true;
    });
  }, [doctor, dateStr, today]);

  useEffect(() => {
    if (!sessionsForDate.includes(session as any)) setSession(sessionsForDate[0] ?? "");
  }, [sessionsForDate, session]);

  const bookedCount = (d: string, s: string) =>
    doctor ? bookings.filter((b) => b.sessionId === makeSessionId(doctor.id, d, s) && b.status === "confirmed").length : 0;

  const alreadyOnLeave = !!session && leaveSet.has(leaveKey(dateStr, session));
  const leaveDays = useMemo(() => Array.from(new Set(leaves.map((l) => l.date))).map(fromIso), [leaves]);

  async function markLeave() {
    if (!dateStr || !session) return;
    const n = bookedCount(dateStr, session);
    if (n > 0 && !window.confirm(`${n} patient(s) already booked this session. Marking leave will cancel their tokens and refund them. Continue?`)) return;
    setBusy(true);
    try {
      await leavesApi.mark({ date: dateStr, session, reason: reason.trim() || undefined, confirm: n > 0 });
      toast.success(`Leave marked for ${cap(session)} on ${niceDate(dateStr)}`);
      setReason("");
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not mark leave");
    } finally {
      setBusy(false);
    }
  }

  async function takeBack(l: DoctorLeave) {
    if (!window.confirm(`Take back your leave for ${cap(l.session)} on ${niceDate(l.date)}? Patients can book it again, but cancelled tokens are not restored.`)) return;
    setBusy(true);
    try {
      await leavesApi.remove(l.id);
      toast.success("Leave removed");
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove leave");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border border-gray-100 shadow-sm">
      <CardContent className="p-6 sm:p-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="shrink-0 w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center">
              <CalendarOff className="w-5 h-5 text-red-500" />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-gray-900">Session Leave</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Pick a date and session. Patients will not be able to book it.
              </p>
            </div>
          </div>
          <span className={`shrink-0 text-xs font-medium px-3 py-1.5 rounded-full ${leaves.length ? "bg-red-50 text-red-600" : "bg-gray-100 text-gray-500"}`}>
            {leaves.length} {leaves.length === 1 ? "leave" : "leaves"}
          </span>
        </div>

        {/* Calendar + form */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-6 lg:gap-8">
          <div className="flex justify-center lg:justify-start">
            <div className="rounded-xl border border-gray-100 bg-gray-50/50 p-4">
              <Calendar
                mode="single"
                selected={date}
                onSelect={(d) => d && setDate(d)}
                month={month}
                onMonthChange={setMonth}
                disabled={{ before: fromIso(today) }}
                modifiers={{ leave: leaveDays }}
                modifiersClassNames={{ leave: "ring-2 ring-red-300 rounded-md" }}
                className="p-0 [--cell-size:2.5rem]"
              />
              <p className="mt-4 text-xs text-gray-400 flex items-center gap-2">
                <span className="inline-block w-3.5 h-3.5 rounded ring-2 ring-red-300" />
                Date already has a leave
              </p>
            </div>
          </div>

          <div className="space-y-6 min-w-0">
            <div>
              <p className="text-sm font-medium text-gray-700 mb-3">
                Session on {dateStr ? niceDate(dateStr) : "-"}
              </p>
              {sessionsForDate.length === 0 ? (
                <p className="text-sm text-gray-400 rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center">
                  You have no session left on this date.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {sessionsForDate.map((s) => {
                    const on = leaveSet.has(leaveKey(dateStr, s));
                    const sel = session === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSession(s)}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-colors ${
                          sel
                            ? "border-red-400 bg-red-50 text-red-700 ring-1 ring-red-200"
                            : "border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-gray-700"
                        }`}
                      >
                        <span className="text-sm font-medium">
                          {getSessionLabelForDate(dateStr, s as any, doctor?.scheduleConfig, doctor?.sessionTimings)}
                        </span>
                        <span className={`shrink-0 text-xs ${on ? "text-red-600 font-medium" : "opacity-70"}`}>
                          {on ? "On leave" : `${bookedCount(dateStr, s)} booked`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="leave-reason" className="block text-sm font-medium text-gray-700 mb-3">
                Reason <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              <Input
                id="leave-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={120}
                placeholder="e.g. Conference, personal work"
                className="h-11"
              />
            </div>

            <Button
              className="w-full h-11 bg-red-500 hover:bg-red-600 text-white gap-2"
              disabled={busy || !session || alreadyOnLeave}
              onClick={markLeave}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarOff className="w-4 h-4" />}
              {alreadyOnLeave ? "Already on leave" : "Mark as Leave"}
            </Button>
          </div>
        </div>

        {/* Upcoming leaves */}
        <div className="mt-8 border-t border-gray-100 pt-6">
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Upcoming leaves</p>
          </div>
          {loading ? (
            <p className="text-sm text-gray-400">Loading...</p>
          ) : leaves.length === 0 ? (
            <p className="text-sm text-gray-400 rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center">
              No leave marked.
            </p>
          ) : (
            <ul className="space-y-3">
              {leaves.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 bg-red-50/60 rounded-xl px-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-gray-800">
                      {niceDate(l.date)} &middot; {cap(l.session)}
                    </span>
                    {l.reason ? <span className="block text-xs text-gray-500 mt-0.5 truncate">{l.reason}</span> : null}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => takeBack(l)}
                    className="shrink-0 text-xs font-medium text-gray-600 hover:text-red-600 bg-white border border-gray-200 hover:border-red-200 rounded-lg px-3 py-1.5 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> Take back
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
