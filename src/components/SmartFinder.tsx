import { useState } from "react";
import { tokens, bookings as bookingsApi } from "@/api";
import { useStore } from "../context/StoreContext";
import { useRouter } from "../router/RouterContext";
import { useNearMe } from "../hooks/useNearMe";
import { resolveSessionTiming, makeSessionId } from "../data/seed";
import { matchSymptom, doctorMatches } from "../lib/symptomFinder";

type Wait = { waiting: number; minutes: number } | null;
type Row = { id: string; name: string; km: number | null; rating: number | null; reviews: number; doctors: { name: string; wait: Wait }[]; wait: Wait };

const band = (w: Wait) => (!w ? 4 : w.minutes <= 15 ? 0 : w.minutes <= 30 ? 1 : w.minutes <= 60 ? 2 : 3);
const waitText = (w: Wait) => (w ? `${w.waiting} waiting · about ${w.minutes} min` : "Wait not available");

export default function SmartFinder() {
  const { hospitals, doctors, isSessionCancelled } = useStore();
  const { navigate } = useRouter();
  const { state: near, locate, sorted } = useNearMe(hospitals);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ specialty: string; note: string; rows: Row[] } | null>(null);
  const [urgent, setUrgent] = useState<null | { selfHarm: boolean }>(null);

  // Patients waiting in the doctor's current or next session today (same count as the booking screen).
  async function waitFor(d: any): Promise<Wait> {
    const now = new Date();
    const date = now.toLocaleDateString("en-CA");
    for (const s of d.sessions || []) {
      const t = resolveSessionTiming(date, s, d.scheduleConfig, d.sessionTimings);
      if (!t || isSessionCancelled(d.id, date, s)) continue;
      const at = (hm: string) => new Date(`${date}T${hm.padStart(5, "0")}:00`).getTime();
      if (at(t.end) <= now.getTime()) continue;
      try {
        const sid = makeSessionId(d.id, date, s);
        const st: any = await tokens.getState(sid);
        if (st?.isClosed) continue;
        const waiting = st
          ? Object.values(st.tokenStatuses || {}).filter((x) => x === "red" || x === "yellow" || x === "orange").length +
            Object.values(st.prioritySlots || {}).filter((p: any) => p?.patientName && p.status !== "completed").length
          : (await bookingsApi.forSession(sid)).length;
        const untilStart = Math.max(0, Math.round((at(t.start) - now.getTime()) / 60000));
        return { waiting, minutes: untilStart + waiting * Math.max(1, Number(d.avgMinutesPerPatient) || 5) };
      } catch {
        return null;
      }
    }
    return null;
  }

  async function search() {
    if (!text.trim()) return;
    const m = matchSymptom(text);
    setResult(null);
    if (m.kind === "emergency") return setUrgent({ selfHarm: m.selfHarm });
    setUrgent(null);
    setBusy(true);
    let specialty = m.specialty;
    let note = m.sure ? "" : "I was not sure from your words, so start with a general doctor.";
    const active = (doctors as any[]).filter((d) => d.isAvailable !== false && !/leave|unavailable|left/i.test(d.statusOverride || ""));
    let found = active.filter((d) => doctorMatches(d.specialty, specialty));
    if (!found.length && specialty !== "General Medicine") {
      note = `No ${specialty} doctor is listed now, so these are general doctors.`;
      specialty = "General Medicine";
      found = active.filter((d) => doctorMatches(d.specialty, specialty));
    }
    const withWait = await Promise.all(found.map(async (d) => ({ hid: d.hospitalId, name: d.name, wait: await waitFor(d) })));
    const rows: Row[] = ((sorted ?? hospitals) as any[]).flatMap((h) => {
      const list = withWait.filter((d) => d.hid === h.id).sort((a, b) => (a.wait?.minutes ?? 1e9) - (b.wait?.minutes ?? 1e9));
      if (!list.length) return [];
      return [{ id: h.id, name: h.name, km: h.distanceKm ?? null, rating: h.reviewRating ?? null, reviews: h.reviewCount ?? 0, doctors: list, wait: list[0].wait }];
    });
    const rated = rows.filter((r) => r.rating);
    const mean = rated.reduce((a, r) => a + r.rating!, 0) / (rated.length || 1);
    const score = (r: Row) => (r.reviews * (r.rating ?? 0) + 5 * mean) / (r.reviews + 5);
    rows.sort((a, b) => band(a.wait) - band(b.wait) || score(b) - score(a) || (a.km ?? 1e9) - (b.km ?? 1e9));
    setResult({ specialty, note, rows });
    setBusy(false);
  }

  const best = result?.rows[0];
  return (
    <section className="mt-4 rounded-2xl border border-teal-200 bg-white p-4 text-gray-900">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <input className="h-11 min-w-0 flex-1 rounded-xl border border-gray-300 px-3" aria-label="Your problem" placeholder="What is the problem? e.g. muttu vali" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="h-11 rounded-xl bg-teal-700 px-4 font-semibold text-white disabled:opacity-60" disabled={busy}>{busy ? "…" : "Ask"}</button>
      </form>
      {near.status !== "done" && <button type="button" onClick={locate} className="mt-2 text-sm font-medium text-teal-700">Use my location</button>}

      {urgent && (
        <div role="alert" className="mt-3 rounded-xl bg-red-50 p-4 font-semibold text-red-800">
          This may be urgent. Call <a className="underline" href="tel:108">108</a> or go to the nearest emergency department now.
          {urgent.selfHarm && <div className="mt-2">You can also call Tele-MANAS on <a className="underline" href="tel:14416">14416</a>. Please tell someone near you.</div>}
        </div>
      )}

      {result && (
        <div className="mt-3 space-y-3">
          <div className="text-sm font-bold text-teal-800">✦ Suggestion</div>
          <p className="leading-relaxed">
            {result.note} For this, you can see a <b>{result.specialty}</b> doctor.{" "}
            {best ? <>I suggest <mark className="font-bold">{best.name}</mark>{best.km != null && <>, {best.km.toFixed(1)} km away</>}. <mark className="font-bold">{waitText(best.wait)}</mark>.{best.rating != null && <> Rating {best.rating} ({best.reviews} reviews).</>}</> : "No matching hospital is listed now."}
          </p>
          <p className="text-xs text-gray-600">This is not a diagnosis. If it is severe, call 108.</p>
          {result.rows.map((r, i) => (
            <div key={r.id} className={"rounded-xl p-3 " + (i === 0 ? "border-2 border-teal-700" : "border border-gray-200")}>
              <div className="font-bold">{i + 1}. {r.name}</div>
              <div className="text-sm text-gray-600">{r.km != null ? `${r.km.toFixed(1)} km · ` : ""}{r.rating != null ? `★ ${r.rating} (${r.reviews})` : "No reviews yet"}</div>
              {r.doctors.map((d) => <div key={d.name} className="mt-1 text-sm">{d.name}: <b>{waitText(d.wait)}</b></div>)}
              <button type="button" className="mt-2 h-11 w-full rounded-xl bg-teal-700 font-semibold text-white" onClick={() => navigate({ path: "/patient/hospital", id: r.id })}>Book token</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
