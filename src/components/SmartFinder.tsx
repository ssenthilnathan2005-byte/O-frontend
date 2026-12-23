import { useEffect, useState } from "react";
import { tokens, bookings as bookingsApi } from "@/api";
import { useStore } from "../context/StoreContext";
import { useRouter } from "../router/RouterContext";
import { resolveSessionTiming, makeSessionId } from "../data/seed";
import { matchSymptom, doctorMatches } from "../lib/symptomFinder";
import { fetchLiveWait } from "../lib/liveWait";

// minutes = what the patient sees (same as every other screen); rank also counts the time until the session opens.
type Wait = { waiting: number; minutes: number; rank: number; startsAt: string } | null;
type Row = { id: string; name: string; km: number | null; rating: number | null; reviews: number; doctors: { name: string; wait: Wait }[]; wait: Wait };

const band = (w: Wait) => (!w ? 4 : w.rank <= 15 ? 0 : w.rank <= 30 ? 1 : w.rank <= 60 ? 2 : 3);
const waitText = (w: Wait) => (w ? `${w.waiting} waiting · about ${w.minutes} min${w.startsAt ? ` after ${w.startsAt} start` : ""}` : "Wait not available");

// Works from the page's own search box: it gets the typed words and the hospitals in the chosen city or "Near me" list.
export default function SmartFinder({ query, hospitals }: { query: string; hospitals: any[] }) {
  const { doctors, isSessionCancelled } = useStore();
  const { navigate } = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ specialty: string; note: string; rows: Row[] } | null>(null);
  const match = matchSymptom(query);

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
        const untilStart = Math.max(0, Math.round((at(t.start) - now.getTime()) / 60000));
        const make = (waiting: number, minutes: number): Wait => ({ waiting, minutes, rank: untilStart + minutes, startsAt: untilStart ? t.start : "" });
        // Same server estimate (average consultation time) as the token tracker and the booking screen.
        const live = await fetchLiveWait(d.id, date, s);
        if (live?.closed) continue;
        if (typeof live?.waitMinutes === "number") return make(live.patientsAhead, live.waitMinutes);
        // Fallback only if the server cannot answer: the doctor's set minutes per patient.
        const sid = makeSessionId(d.id, date, s);
        const st: any = await tokens.getState(sid);
        if (st?.isClosed) continue;
        const waiting = st
          ? Object.values(st.tokenStatuses || {}).filter((x) => x === "red" || x === "yellow" || x === "orange").length +
            Object.values(st.prioritySlots || {}).filter((p: any) => p?.patientName && p.status !== "completed").length
          : (await bookingsApi.forSession(sid)).length;
        return make(waiting, waiting * Math.max(1, Number(d.avgMinutesPerPatient) || 5));
      } catch {
        return null;
      }
    }
    return null;
  }

  async function search(isStale: () => boolean) {
    const m = matchSymptom(query);
    setBusy(true);
    let specialty = m.specialty;
    let note = m.known ? "" : "I could not identify the symptom, so start with a general doctor.";
    const active = (doctors as any[]).filter((d) => d.isAvailable !== false && !/leave|unavailable|left/i.test(d.statusOverride || ""));
    let found = active.filter((d) => doctorMatches(d.specialty, specialty));
    if (!found.length && specialty !== "General Medicine") {
      note = `No ${specialty} doctor is listed now, so these are general doctors.`;
      specialty = "General Medicine";
      found = active.filter((d) => doctorMatches(d.specialty, specialty));
    }
    if (!found.length) found = active;
    const withWait = await Promise.all(found.map(async (d) => ({ hid: d.hospitalId, name: d.name, wait: await waitFor(d) })));
    const rows: Row[] = hospitals.flatMap((h) => {
      const list = withWait.filter((d) => d.hid === h.id).sort((a, b) => (a.wait?.rank ?? 1e9) - (b.wait?.rank ?? 1e9));
      if (!list.length) return [];
      return [{ id: h.id, name: h.name, km: h.distanceKm ?? null, rating: h.reviewRating ?? null, reviews: h.reviewCount ?? 0, doctors: list, wait: list[0].wait }];
    });
    const rated = rows.filter((r) => r.rating);
    const mean = rated.reduce((a, r) => a + r.rating!, 0) / (rated.length || 1);
    const score = (r: Row) => (r.reviews * (r.rating ?? 0) + 5 * mean) / (r.reviews + 5);
    rows.sort((a, b) => (m.urgent ? (a.km ?? 1e9) - (b.km ?? 1e9) : 0) || band(a.wait) - band(b.wait) || score(b) - score(a) || (a.km ?? 1e9) - (b.km ?? 1e9));
    if (isStale()) return;
    setResult({ specialty, note, rows });
    setBusy(false);
  }

  // Wait until the patient stops typing, and ignore answers for older words.
  const key = `${query.trim()}|${hospitals.map((h) => h.id).join()}|${doctors.length}`;
  useEffect(() => {
    let stale = false;
    setResult(null);
    const timer = window.setTimeout(() => search(() => stale), 600);
    // Refresh like the token tracker does.
    const refresh = window.setInterval(() => search(() => stale), 15_000);
    return () => { stale = true; window.clearTimeout(timer); window.clearInterval(refresh); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const best = result?.rows[0];
  return (
    <section className="mt-4 text-gray-900">
      {match.urgent && (
        <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
          {match.label}: if this is happening now, call <a className="underline" href="tel:108">108</a>.
          {match.selfHarm && <> You can also call Tele-MANAS <a className="underline" href="tel:14416">14416</a>.</>}
        </div>
      )}

      {busy && !result && <p className="mt-2 text-sm text-gray-500">Finding the best hospital…</p>}

      {result && (
        <div className="mt-3 space-y-3">
          <div className="text-sm font-bold text-teal-800">✦ Suggestion</div>
          <p className="leading-relaxed">
            {match.known && <>{match.corrected ? "Showing results for " : ""}<b>{match.label}</b>. </>}{result.note} For this, you can see a <b>{result.specialty}</b> doctor.{" "}
            {best ? <>I suggest <mark className="font-bold">{best.name}</mark>{best.km != null && <>, {best.km.toFixed(1)} km away</>}. <mark className="font-bold">{waitText(best.wait)}</mark>.{best.rating != null && <> Rating {best.rating} ({best.reviews} reviews).</>}</> : "No matching hospital is listed now."}
          </p>
          <p className="text-xs text-gray-600">This is not a diagnosis.</p>
          {result.rows.map((r, i) => (
            <div key={r.id} className={"rounded-xl p-3 " + (i === 0 ? "border-2 border-teal-700" : "border border-gray-200")}>
              <div className="font-bold">{i + 1}. {r.name}</div>
              <div className="text-sm text-gray-600">{r.km != null ? `${r.km.toFixed(1)} km · ` : ""}{r.rating != null ? `★ ${r.rating} (${r.reviews})` : "No reviews yet"}</div>
              {r.doctors.map((d) => <div key={d.name} className="mt-1 text-sm">{d.name}: <b>{waitText(d.wait)}</b></div>)}
              <button type="button" className="mt-2 h-11 w-full rounded-xl bg-teal-700 font-semibold text-white" onClick={() => navigate({ path: "/patient/hospital", id: r.id, specialty: result.specialty })}>Book token</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
