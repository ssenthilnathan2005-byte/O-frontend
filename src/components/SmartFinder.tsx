import { Fragment, useEffect, useState } from "react";
import { tokens, bookings as bookingsApi } from "@/api";
import { useStore } from "../context/StoreContext";
import { useRouter } from "../router/RouterContext";
import { resolveSessionTiming, makeSessionId } from "../data/seed";
import { matchSymptom, doctorMatches } from "../lib/symptomFinder";
import { fetchLiveWait } from "../lib/liveWait";
import BookingDialog from "./booking/BookingDialog";
import { parseCoords, haversineKm } from "../hooks/useNearMe";
import { alreadyAllowed, currentPoint, geocodeArea, savedPlace, savePlace, type Place, type Point } from "../lib/userLocation";

const NEARBY_KM = 20;
// How much each factor counts in the order. Change these three numbers to tune it.
const WEIGHT = { distance: 0.4, wait: 0.4, rating: 0.2 };

// minutes = what the patient sees (same as every other screen); rank also counts the time until the session opens.
type Wait = { waiting: number; minutes: number; rank: number; startsAt: string } | null;
type Doc = { id: string; name: string; specialty: string; experience: string; fee: number | null; wait: Wait };
type Row = { district: string; districtKm: number; id: string; name: string; km: number | null; rating: number | null; reviews: number; area: string; photo: string; doctors: Doc[]; wait: Wait };

const band = (w: Wait) => (!w ? 4 : w.rank <= 15 ? 0 : w.rank <= 30 ? 1 : w.rank <= 60 ? 2 : 3);
const waitText = (w: Wait) => (w ? `${w.waiting} waiting · about ${w.minutes} min${w.startsAt ? ` after ${w.startsAt} start` : ""}` : "Wait not available");

const photoSrc = (url?: string | null) => {
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("http")) return url;
  return `${String(import.meta.env.VITE_API_URL || "").replace(/\/api$/, "")}${url}`;
};
const years = (v: string) => (/^\d+(\.\d+)?$/.test(v) ? `${v} yrs experience` : v);

function WaitInfo({ wait }: { wait: Wait }) {
  if (!wait) return <span className="text-sm text-gray-500">Wait not available</span>;
  return (
    <span className={`text-sm font-semibold ${wait.minutes <= 15 ? "text-green-700" : "text-amber-700"}`}>
      {wait.waiting === 0 ? "No one waiting" : `About ${wait.minutes} min`}
      <span className="block text-xs font-normal text-gray-500">
        {[wait.waiting ? `${wait.waiting} waiting` : "", wait.startsAt ? `starts ${wait.startsAt}` : ""].filter(Boolean).join(", ")}
      </span>
    </span>
  );
}

// Works from the page's own search box: it gets the typed words and the hospitals in the chosen city or "Near me" list.
export default function SmartFinder({ query, hospitals, nearPoint, nearDenied }: { query: string; hospitals: any[]; nearPoint: Point | null; nearDenied: boolean }) {
  const { doctors, hospitals: allHospitals, user, isSessionCancelled } = useStore();
  const [booking, setBooking] = useState<{ doctorId: string; hospitalId: string } | null>(null);
  const { navigate } = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ specialty: string; note: string; rows: Row[] } | null>(null);
  const match = matchSymptom(query);
  const [place, setPlace] = useState<Place | null>(savedPlace);
  const [locating, setLocating] = useState(false);
  const [manual, setManual] = useState(false);
  const [area, setArea] = useState("");
  const [locError, setLocError] = useState("");
  // 20 km view only while the location icon in the search bar is on.
  const nearOnly = !!nearPoint || nearDenied;

  const choose = (p: Place | null) => {
    savePlace(p);
    setResult(null);
    setLocError("");
    setManual(false);
    setPlace(p);
  };

  async function turnOn() {
    setLocating(true);
    setLocError("");
    try {
      choose({ point: await currentPoint(), label: "" });
    } catch {
      setManual(true);
      setLocError("We could not get your location. Type your district or area instead. To use location, allow it from the lock icon beside the web address (or in the app's permissions), then tap Turn on location again.");
    } finally {
      setLocating(false);
    }
  }

  async function submitArea(e: React.FormEvent) {
    e.preventDefault();
    const label = area.trim();
    if (label.length < 3) return;
    setLocating(true);
    choose({ point: await geocodeArea(label), label });
    setLocating(false);
  }

  // The page's own "Near me" button switches the finder to the 20 km view too.
  useEffect(() => {
    if (nearPoint) choose({ point: nearPoint, label: "" });
    else setManual(nearDenied);
  }, [nearPoint?.lat, nearPoint?.lng, nearDenied]); // eslint-disable-line react-hooks/exhaustive-deps

  // No need to ask again if the patient has already allowed location.
  useEffect(() => {
    if (!place) alreadyAllowed().then((ok) => { if (ok) turnOn(); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (nearOnly && !place) { setBusy(false); return; }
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
    // All hospitals by default; "Near me" keeps only those within 20 km.
    const withDoctors = hospitals
      .filter((h) => found.some((d) => d.hospitalId === h.id))
      .map((h) => {
        const c = parseCoords(h.address) || parseCoords(h.area);
        const km = place?.point && c ? haversineKm(place.point.lat, place.point.lng, c.lat, c.lng) : null;
        const named = !!place?.label && `${h.area} ${h.address || ""}`.toLowerCase().includes(place.label.toLowerCase());
        return { h, km, named };
      });
    // A typed district also includes hospitals saved under that name, even without map coordinates.
    const near = nearOnly ? withDoctors.filter((x) => (x.km != null && x.km <= NEARBY_KM) || x.named) : withDoctors;
    const nearIds = new Set(near.map((x) => x.h.id));
    found = found.filter((d) => nearIds.has(d.hospitalId));
    const withWait = await Promise.all(found.map(async (d) => ({ hid: d.hospitalId, id: d.id, name: d.name, specialty: d.specialty || "", experience: String(d.yearsOfExperience || "").trim(), fee: d.doctorFee ?? null, wait: await waitFor(d) })));
    // A district is as far away as its closest hospital. The typed district always comes first.
    const districtOf = (h: any) => String(h.area || "").trim() || "Other";
    const districtKm = new Map<string, number>();
    for (const x of withDoctors) {
      const k = districtOf(x.h).toLowerCase();
      districtKm.set(k, Math.min(districtKm.get(k) ?? 1e9, x.named ? -1 : x.km ?? 1e9));
    }
    const rows: Row[] = near.flatMap(({ h, km }) => {
      const list = withWait.filter((d) => d.hid === h.id).sort((a, b) => (a.wait?.rank ?? 1e9) - (b.wait?.rank ?? 1e9));
      if (!list.length) return [];
      return [{ district: districtOf(h), districtKm: districtKm.get(districtOf(h).toLowerCase())!, id: h.id, name: h.name, area: h.area || "", photo: photoSrc(h.photoUrl), km, rating: h.reviewRating ?? null, reviews: h.reviewCount ?? 0, doctors: list, wait: list[0].wait }];
    });
    const rated = rows.filter((r) => r.rating);
    const mean = rated.reduce((a, r) => a + r.rating!, 0) / (rated.length || 1);
    const score = (r: Row) => (r.reviews * (r.rating ?? 0) + 5 * mean) / (r.reviews + 5);
    // One score out of distance, waiting time and rating (0 to 1 each). Distance is left out until we know where the patient is.
    const total = (r: Row) =>
      (place?.point && r.km != null ? WEIGHT.distance / (1 + r.km / 10) : 0) +
      (r.wait ? WEIGHT.wait / (1 + r.wait.rank / 30) : 0) +
      (WEIGHT.rating * score(r)) / 5;
    // District by district, nearest first; inside a district, best score first.
    rows.sort((a, b) => a.districtKm - b.districtKm || a.district.localeCompare(b.district) || total(b) - total(a) || (a.km ?? 1e9) - (b.km ?? 1e9));
    if (isStale()) return;
    setResult({ specialty, note, rows });
    setBusy(false);
  }

  // Wait until the patient stops typing, and ignore answers for older words.
  const key = `${query.trim()}|${hospitals.map((h) => h.id).join()}|${doctors.length}|${place?.point?.lat},${place?.point?.lng},${place?.label}|${nearOnly}`;
  useEffect(() => {
    let stale = false;
    setResult(null);
    const timer = window.setTimeout(() => search(() => stale), 600);
    // Refresh like the token tracker does.
    const refresh = window.setInterval(() => search(() => stale), 15_000);
    return () => { stale = true; window.clearTimeout(timer); window.clearInterval(refresh); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const best = result?.rows[0];
  const bookingDoctor = booking && (doctors as any[]).find((d) => d.id === booking.doctorId);
  const bookingHospital = booking && allHospitals.find((h) => h.id === booking.hospitalId);
  // Same rule as the hospital page: sign in first, then book.
  const book = (doctorId: string, hospitalId: string) =>
    user ? setBooking({ doctorId, hospitalId }) : navigate({ path: "/login", tab: "patient", patientMode: "login" });
  return (
    <section className="mt-4 text-gray-900">
      {match.urgent && (
        <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
          {match.label}: if this is happening now, call <a className="underline" href="tel:108">108</a>.
          {match.selfHarm && <> You can also call Tele-MANAS <a className="underline" href="tel:14416">14416</a>.</>}
        </div>
      )}

      {(!place || manual) && (
        <div className="mt-3 rounded-lg border border-teal-600 bg-white p-4">
          <p className="text-sm font-semibold">{nearOnly ? "Where are you? We will show hospitals within 20 km." : "Turn on location to see hospitals in your district first."}</p>
          <button type="button" onClick={turnOn} disabled={locating} className="mt-3 h-10 rounded-md bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
            {locating ? "Finding you…" : "Turn on location"}
          </button>
          {!manual ? (
            <button type="button" onClick={() => setManual(true)} className="ml-4 text-sm font-semibold text-teal-700 hover:underline">Enter district or area</button>
          ) : (
            <form onSubmit={submitArea} className="mt-3 flex gap-2">
              <input value={area} onChange={(e) => setArea(e.target.value)} aria-label="District or main area" placeholder="District or main area" className="h-10 min-w-0 flex-1 rounded-md border border-gray-300 px-3 text-base" />
              <button type="submit" disabled={locating || area.trim().length < 3} className="h-10 rounded-md border border-teal-700 px-4 text-sm font-semibold text-teal-700 disabled:opacity-50">Search</button>
            </form>
          )}
          {locError && <p role="alert" className="mt-2 text-sm text-red-700">{locError}</p>}
        </div>
      )}

      {place && !manual && (
        <p className="mt-3 text-sm text-gray-600">
          {place.label ? `Near ${place.label}` : "Near your location"}
          <button type="button" onClick={() => { choose(null); setManual(true); }} className="ml-3 font-semibold text-teal-700 hover:underline">Change</button>
        </p>
      )}

      {busy && !result && <p className="mt-2 text-sm text-gray-500">Finding the best hospital…</p>}

      {result && (
        <div className="mt-4">
          <h2 className="text-xl font-bold">{result.specialty} doctors{match.known && <> for {match.label.toLowerCase()}</>}</h2>
          <p className="mt-1 text-sm text-gray-600">
            {match.corrected && "Spelling corrected. "}{result.note} {best ? (place?.point ? "Your nearest district first, ranked by distance, waiting time and rating." : "Ranked by waiting time and rating.") + " This is not a diagnosis." : nearOnly ? `No matching hospital within ${NEARBY_KM} km. Tap the location icon again to see all hospitals.` : "No matching hospital is listed now."}
          </p>

          <div className="mt-3 space-y-3">
            {result.rows.map((r, i) => (
              <Fragment key={r.id}>
              {r.district.toLowerCase() !== result.rows[i - 1]?.district.toLowerCase() && <h3 className="pt-2 text-base font-bold">{r.district}</h3>}
              <article className={`overflow-hidden rounded-lg border bg-white ${i === 0 ? "border-teal-600" : "border-gray-200"}`}>
                <header className="flex items-center gap-3 border-b border-gray-100 bg-gray-50 px-4 py-2.5">
                  {r.photo ? (
                    <img src={r.photo} alt="" className="h-9 w-9 shrink-0 rounded-md bg-white object-cover" />
                  ) : (
                    <div aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-teal-100 font-bold text-teal-800">{r.name.charAt(0)}</div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold">{i + 1}. {r.name}</h3>
                    <p className="text-xs text-gray-600">
                      {[r.area, r.km != null ? `${r.km.toFixed(1)} km away` : "", r.rating != null ? `★ ${r.rating} (${r.reviews})` : ""].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  {i === 0 && <span className="shrink-0 rounded bg-teal-700 px-2 py-0.5 text-xs font-semibold text-white">Suggested</span>}
                  <button type="button" className="shrink-0 text-xs font-semibold text-teal-700 hover:underline" onClick={() => navigate({ path: "/patient/hospital", id: r.id, specialty: result.specialty })}>View hospital</button>
                </header>
                <ul className="divide-y divide-gray-100">
                  {r.doctors.map((d) => (
                    <li key={d.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[1fr_10rem_4rem_6rem]">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{d.name}</p>
                        <p className="text-xs text-gray-600">{[d.specialty, years(d.experience)].filter(Boolean).join(", ")}</p>
                      </div>
                      <div className="text-right sm:text-left"><WaitInfo wait={d.wait} /></div>
                      <p className="text-sm font-bold sm:text-right">{d.fee != null ? `₹${d.fee}` : ""}</p>
                      <button type="button" aria-label={`Book ${d.name}`} className="h-9 w-24 justify-self-end rounded-md bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800" onClick={() => book(d.id, r.id)}>Book</button>
                    </li>
                  ))}
                </ul>
              </article>
              </Fragment>
            ))}
          </div>
        </div>
      )}

      {bookingDoctor && bookingHospital && (
        <BookingDialog doctor={bookingDoctor} hospital={bookingHospital} open onClose={() => setBooking(null)} />
      )}
    </section>
  );
}
