import { useEffect, useState } from "react";
import { tokens, bookings as bookingsApi } from "@/api";
import { useStore } from "../context/StoreContext";
import { useRouter } from "../router/RouterContext";
import { resolveSessionTiming, makeSessionId } from "../data/seed";
import { matchSymptom, doctorMatches } from "../lib/symptomFinder";
import { fetchLiveWait } from "../lib/liveWait";

// minutes = what the patient sees (same as every other screen); rank also counts the time until the session opens.
type Wait = { waiting: number; minutes: number; rank: number; startsAt: string } | null;
type Doc = { id: string; name: string; specialty: string; experience: string; fee: number | null; wait: Wait };
type Row = { id: string; name: string; km: number | null; rating: number | null; reviews: number; area: string; photo: string; doctors: Doc[]; wait: Wait };

const band = (w: Wait) => (!w ? 4 : w.rank <= 15 ? 0 : w.rank <= 30 ? 1 : w.rank <= 60 ? 2 : 3);
const waitText = (w: Wait) => (w ? `${w.waiting} waiting · about ${w.minutes} min${w.startsAt ? ` after ${w.startsAt} start` : ""}` : "Wait not available");

const photoSrc = (url?: string | null) => {
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("http")) return url;
  return `${String(import.meta.env.VITE_API_URL || "").replace(/\/api$/, "")}${url}`;
};
const years = (v: string) => (/^\d+(\.\d+)?$/.test(v) ? `${v} yrs experience` : v);

function WaitPill({ wait }: { wait: Wait }) {
  const tone = !wait ? "bg-gray-100 text-gray-600" : wait.minutes <= 15 ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800";
  const text = !wait ? "Wait not available" : wait.waiting === 0 ? "No one waiting" : `${wait.waiting} waiting, about ${wait.minutes} min`;
  return (
    <span className={`inline-block rounded-md px-2 py-1 text-xs font-semibold ${tone}`}>
      {text}{wait?.startsAt ? `, starts ${wait.startsAt}` : ""}
    </span>
  );
}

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
    const withWait = await Promise.all(found.map(async (d) => ({ hid: d.hospitalId, id: d.id, name: d.name, specialty: d.specialty || "", experience: String(d.yearsOfExperience || "").trim(), fee: d.doctorFee ?? null, wait: await waitFor(d) })));
    const rows: Row[] = hospitals.flatMap((h) => {
      const list = withWait.filter((d) => d.hid === h.id).sort((a, b) => (a.wait?.rank ?? 1e9) - (b.wait?.rank ?? 1e9));
      if (!list.length) return [];
      return [{ id: h.id, name: h.name, area: h.area || "", photo: photoSrc(h.photoUrl), km: h.distanceKm ?? null, rating: h.reviewRating ?? null, reviews: h.reviewCount ?? 0, doctors: list, wait: list[0].wait }];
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
        <div className="mt-3 space-y-4">
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3">
            <p className="text-base leading-relaxed">
              {match.known && <>{match.corrected ? "Showing results for " : ""}<b>{match.label}</b>. </>}{result.note} For this, you can see a <b>{result.specialty}</b> doctor.{" "}
              {best ? <>We suggest <b>{best.name}</b>: {waitText(best.wait)}.</> : "No matching hospital is listed now."}
            </p>
            <p className="mt-1 text-xs text-gray-600">This is not a diagnosis.</p>
          </div>

          {result.rows.map((r, i) => (
            <article key={r.id} className="overflow-hidden rounded-lg border border-gray-200 bg-white">
              <div className="flex gap-4 p-4">
                {r.photo ? (
                  <img src={r.photo} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover sm:h-24 sm:w-24" />
                ) : (
                  <div aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-2xl font-bold text-teal-700 sm:h-24 sm:w-24">{r.name.charAt(0)}</div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-bold leading-snug text-teal-800">{r.name}</h3>
                  <p className="mt-0.5 text-sm text-gray-600">{[r.area, r.km != null ? `${r.km.toFixed(1)} km away` : ""].filter(Boolean).join(", ")}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    {r.rating != null ? (
                      <><span className="rounded bg-green-700 px-1.5 py-0.5 font-bold text-white">★ {r.rating}</span><span className="text-gray-600">{r.reviews} reviews</span></>
                    ) : <span className="text-gray-500">No reviews yet</span>}
                    {i === 0 && <span className="rounded bg-teal-100 px-1.5 py-0.5 font-semibold text-teal-800">Suggested</span>}
                  </div>
                </div>
              </div>
              <ul className="divide-y divide-gray-100 border-t border-gray-100">
                {r.doctors.map((d) => (
                  <li key={d.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{d.name}</p>
                      <p className="text-xs text-gray-600">{[d.specialty, years(d.experience)].filter(Boolean).join(", ")}</p>
                      <div className="mt-1.5"><WaitPill wait={d.wait} /></div>
                    </div>
                    {d.fee != null && <p className="shrink-0 text-right text-sm font-bold">₹{d.fee}<span className="block text-xs font-normal text-gray-500">fee</span></p>}
                  </li>
                ))}
              </ul>
              <div className="flex justify-end border-t border-gray-100 px-4 py-3">
                <button type="button" className="h-11 w-full rounded-md bg-teal-700 px-8 text-sm font-semibold text-white hover:bg-teal-800 sm:w-auto" onClick={() => navigate({ path: "/patient/hospital", id: r.id, specialty: result.specialty })}>Book token</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
