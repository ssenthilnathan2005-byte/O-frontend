import HospitalRating from "@/components/HospitalRating";
import { Button } from "@/components/ui/button";
import { ArrowLeft, BedDouble, Calendar, ChevronRight, ExternalLink, FlaskConical, Globe, LogIn, Phone, User } from "lucide-react";
import { motion } from "motion/react";
import { type KeyboardEvent, type MouseEvent, useEffect, useState } from "react";
import BookingDialog from "../../components/booking/BookingDialog";
import { useStore } from "../../context/StoreContext";
import HospitalLabPage from "./HospitalLabPage";
import BedBookingDialog from "../../components/booking/BedBookingDialog";

function resolvePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  if (url.startsWith("http")) return url;
  const base = (import.meta.env.VITE_API_URL as string || "").replace(/\/api$/, "");
  return base ? `${base}${url}` : url;
}
import { getSessionLabelForDate, resolveSessionTiming } from "../../data/seed";
import { useRouter } from "../../router/RouterContext";
import type { Doctor, Hospital } from "../../api";
import * as apiClient from "../../api";
import { fetchLiveWait } from "../../lib/liveWait";
import { doctorMatches } from "../../lib/symptomFinder";
import type { LiveWait } from "../../lib/liveWait";
import type { SessionType } from "../../types";

// "Morning (9:00 AM - 10:00 AM)" -> { name: "Morning", time: "9:00 AM - 10:00 AM" }
function splitSessionLabel(label: string): { name: string; time: string } {
  const m = label.match(/^(.*?)\s*\((.*)\)\s*$/);
  return m ? { name: m[1], time: m[2] } : { name: label, time: "" };
}

function formatExperience(v?: string | null): string {
  const t = v ? String(v).trim() : "";
  if (!t) return "";
  return /^\d+(\.\d+)?$/.test(t) ? t + " yrs experience" : t;
}

interface Props {
  id: string;
  /** Set when the patient came from a symptom search: show only these doctors first. */
  specialty?: string;
}

export default function HospitalDoctorsPage({ id, specialty }: Props) {
  const [showAll, setShowAll] = useState(false);
  const [nameQuery, setNameQuery] = useState("");
  const { goBack, navigate } = useRouter();
  const { hospitals, doctors, user, tokenStates, isSessionCancelled } = useStore();
  const [bookingDoctor, setBookingDoctor] = useState<Doctor | null>(null);
  const [bedOpen, setBedOpen] = useState(false);
  const [loginGateDoctor, setLoginGateDoctor] = useState<Doctor | null>(null);
  const [showLab, setShowLab] = useState(false);
  const [lab, setLab] = useState<{ enabled: boolean; tests: unknown[] } | null>(null);
  useEffect(() => {
    const base = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
    fetch(`${base}/hospital-lab/public/${id}`)
      .then((r) => r.json())
      .then((d) => setLab({ enabled: !!d.enabled, tests: d.tests || [] }))
      .catch(() => setLab(null));
  }, [id]);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [id]);

  const storeHospital = hospitals.find((h) => h.id === id);
  const [fetchedHospital, setFetchedHospital] = useState<Hospital | null>(null);
  const [lookup, setLookup] = useState<"checking" | "failed">("checking");
  const hospital = storeHospital ?? fetchedHospital;

  useEffect(() => {
    if (storeHospital) return;
    let stop = false;
    let tries = 0;
    setLookup("checking");
    const run = () => {
      apiClient.hospitals.get(id)
        .then((h) => {
          if (stop) return;
          if (h) setFetchedHospital(h);
          else setLookup("failed");
        })
        .catch(() => {
          if (stop) return;
          tries += 1;
          if (tries < 4) setTimeout(run, 3000);
          else setLookup("failed");
        });
    };
    run();
    return () => { stop = true; };
  }, [id, !!storeHospital]); // eslint-disable-line
  const hospitalDoctors = doctors.filter((d) => d.hospitalId === id && d.isAvailable !== false);

  // A typed name searches every doctor here; otherwise a symptom search narrows the list.
  const specialtyDoctors = specialty ? hospitalDoctors.filter((d) => doctorMatches(d.specialty, specialty)) : [];
  const filtered = specialtyDoctors.length > 0 && !showAll;
  const plainName = (v: string) => v.toLowerCase().replace(/^\s*dr\b\.?/, "").replace(/[^\p{L}\p{M}\p{N}]/gu, "");
  const typedName = plainName(nameQuery);
  const shownDoctors = typedName
    ? hospitalDoctors.filter((d) => plainName(d.name).includes(typedName))
    : filtered ? specialtyDoctors : hospitalDoctors;

  // -- Live queue for today's sessions (drives the wait estimate on each card) --
  // Polls every 20s while the page is visible; skips sessions whose booking has closed.
  const [liveQueues, setLiveQueues] = useState<Record<string, apiClient.SessionTokenState | null>>({});
  // Server wait estimate (average consultation time), the same one the token tracker and the finder show.
  const [liveWaits, setLiveWaits] = useState<Record<string, LiveWait | null>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());
  const queueKey = hospitalDoctors.map((d) => `${d.id}:${(d.sessions || []).join(",")}`).join("|");
  useEffect(() => {
    if (!queueKey) return;
    let stop = false;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      setNowTick(now);
      const today = new Date(now).toLocaleDateString("en-CA");
      for (const d of hospitalDoctors) {
        for (const s of (d.sessions || []) as SessionType[]) {
          const t = resolveSessionTiming(today, s, (d as any).scheduleConfig, (d as any).sessionTimings);
          if (t) {
            const [eh, em] = t.end.split(":").map(Number);
            const end = new Date(now); end.setHours(eh, (em || 0) - 10, 0, 0);
            if (now >= end.getTime()) continue;
          }
          const sid = `${d.id}_${today}_${s}`;
          apiClient.tokens.getState(sid)
            .then((st) => { if (!stop) setLiveQueues((p) => ({ ...p, [sid]: st ?? null })); })
            .catch(() => {});
          fetchLiveWait(d.id, today, s).then((w) => { if (!stop) setLiveWaits((p) => ({ ...p, [sid]: w })); });
        }
      }
    };
    load();
    const timer = window.setInterval(load, 20_000);
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { stop = true; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVis); };
  }, [queueKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function fmtWait(m: number) {
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} hr ${r} min` : `${h} hr`;
  }

  // Per-session line: booked count + estimated wait if you book now.
  // Waiting = red/yellow (in queue) + orange (with doctor) + filled priority slots.
  // Before the session starts, the wait is counted from the start time.
  // Once it starts (or the doctor starts early), each patient seen reduces the wait.
  type QueueTone = "green" | "amber" | "orange" | "gray" | "red";
  function sessionQueueInfo(doctor: Doctor, sess: SessionType, today: string): { tone: QueueTone; badge: string; note: string; live: boolean } | null {
    const t = resolveSessionTiming(today, sess, (doctor as any).scheduleConfig, (doctor as any).sessionTimings);
    if (!t) return null;
    const sid = `${doctor.id}_${today}_${sess}`;
    const state = tokenStates[sid] ?? liveQueues[sid] ?? null;
    const [y, mo, d] = today.split("-").map(Number);
    const [sh, sm] = t.start.split(":").map(Number);
    const [eh, em] = t.end.split(":").map(Number);
    const startMs = new Date(y, mo - 1, d, sh, sm || 0, 0, 0).getTime();
    const closeMs = new Date(y, mo - 1, d, eh, (em || 0) - 10, 0, 0).getTime();
    const statuses = Object.values(state?.tokenStatuses || {});
    const booked = statuses.length;
    const seen = statuses.filter((s) => s === "green").length;
    const waiting = statuses.filter((s) => s === "red" || s === "yellow" || s === "orange").length
      + Object.values(state?.prioritySlots || {}).filter((p) => !!p && !!p.patientName && p.status !== "completed").length;
    const cfg = (doctor as any).scheduleConfig;
    const dow = new Date(y, mo - 1, d).getDay();
    const entry = cfg?.[dow === 0 || dow === 6 ? "weekend" : "weekday"]?.[sess];
    const cnt = typeof entry === "object" ? entry?.count : entry;
    const capacity = cnt !== undefined && cnt !== null && Number.isFinite(Number(cnt)) ? Number(cnt) : doctor.tokensPerSession;
    const avg = Math.max(1, Math.round(Number((doctor as any).avgMinutesPerPatient) || 5));
    const liveMin = liveWaits[sid]?.waitMinutes;
    const wait = typeof liveMin === "number" ? (waiting > 0 ? Math.max(1, liveMin) : liveMin) : waiting * avg;
    const started = nowTick >= startMs || seen > 0 || (state?.currentToken ?? null) !== null;

    // Short badge + one small note. Badge colour: up to 15 min green, up to 45 min amber, more orange.
    const waitTone: QueueTone = wait <= 15 ? "green" : wait <= 45 ? "amber" : "orange";
    if (isSessionCancelled(doctor.id, today, sess)) return { tone: "red", badge: "Cancelled", note: "", live: false };
    if (state?.isClosed || nowTick >= closeMs) return { tone: "gray", badge: "Closed", note: "", live: false };
    if (capacity && booked >= capacity) return { tone: "red", badge: "Full", note: `${booked} booked`, live: false };
    if (!started) {
      return waiting === 0
        ? { tone: "green", badge: "No wait", note: "Be the first", live: false }
        : { tone: waitTone, badge: `~${fmtWait(wait)}`, note: `${booked} booked`, live: false };
    }
    return waiting === 0
      ? { tone: "green", badge: "No wait", note: "Live now", live: true }
      : { tone: waitTone, badge: `~${fmtWait(wait)}`, note: `Live \u00b7 ${waiting} waiting`, live: true };
  }

  if (!hospital)
    return lookup === "checking" ? (
      <div className="p-8 text-center text-gray-500">Loading hospital...</div>
    ) : (
      <div className="p-8 text-center">
        <p>Hospital not found or server busy.</p>
        <button className="mt-3 underline" onClick={() => window.location.reload()}>Retry</button>
      </div>
    );
  if (showLab) return <HospitalLabPage id={id} onBack={() => setShowLab(false)} />;

  function handleDoctorClick(doctor: Doctor) {
    if (!user) {
      setLoginGateDoctor(doctor);
    } else {
      setBookingDoctor(doctor);
    }
  }

  // Get current token status for a doctor (today's sessions)
  const DOCTOR_STATUS_OPTIONS = {
    running_late: { label: "Running late", color: "yellow", detail: "The doctor is delayed. Please wait a little longer." },
    seeing_patients: { label: "Seeing patients", color: "green", detail: "Your turn will come shortly." },
    short_break: { label: "Short break", color: "yellow", detail: "The doctor will be back shortly." },
    available_soon: { label: "Available soon", color: "green", detail: "Please be ready, the doctor is almost here." },
    attending_emergency: { label: "Attending an emergency", color: "red", detail: "There may be a delay. Please wait." },
  } as const;

  function getDoctorStatus(doctor: Doctor) {
    if (doctor.statusOverride && doctor.statusOverride !== "not_yet_arrived") {
      return DOCTOR_STATUS_OPTIONS[doctor.statusOverride as keyof typeof DOCTOR_STATUS_OPTIONS] ?? {
        label: "Doctor status updated",
        color: "green",
        detail: "See the latest update from the doctor.",
      };
    }

    const today = new Date().toISOString().split("T")[0];
    for (const session of doctor.sessions as SessionType[]) {
      const sid = `${doctor.id}_${today}_${session}`;
      const state = tokenStates[sid];
      if (state) {
        if (state.isClosed) return { label: "Session Ended", color: "red", detail: "This session has ended for today." };
        if (state.currentToken !== null && state.currentToken > 0) return { label: `Now serving token #${state.currentToken}`, color: "green", detail: "Doctor is actively seeing patients." };
      }
    }
    return { label: "Doctor not yet arrived", color: "yellow", detail: "Please wait. The doctor has not reached the clinic yet." };
  }

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-4 pt-2 pb-6">

      {/* ── Browse banner (shown when not logged in) ── */}
      {!user && (
        <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 mb-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-sm font-semibold text-gray-800">Browse doctors and availability</p>
            <p className="text-xs text-gray-500 mt-0.5">Login will be required only when you are ready to pay.</p>
          </div>
          <Button
            size="sm"
            className="bg-teal-700 hover:bg-teal-800 text-white rounded-full gap-1.5 shrink-0 ml-3"
            onClick={() => navigate({ path: "/login", tab: "patient", patientMode: "login" })}
          >
            <LogIn className="w-3.5 h-3.5" /> Login
          </Button>
        </div>
      )}

      {/* Back button */}
      <button
        type="button"
        className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-4"
        onClick={goBack}
      >
        <ArrowLeft className="w-4 h-4" /> Back to Hospitals
      </button>

      {/* Hospital header */}
      {resolvePhotoUrl(hospital.photoUrl) ? (
        <div
          className="h-28 sm:h-36 rounded-2xl relative overflow-hidden flex items-end p-4 sm:p-6 mb-6"
          style={{
            backgroundImage: `url(${resolvePhotoUrl(hospital.photoUrl)})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
          <div className="relative">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl sm:text-2xl font-bold text-white">{hospital.name}</h1><HospitalRating hospital={hospital} onDark /></div>
            <p className="text-white/80 text-sm flex items-center gap-3 mt-0.5">
              <span>{hospital.area}</span>
              <span>· {hospitalDoctors.length} Doctors</span>
            </p>
          </div>
        </div>
      ) : (
        <div
          className={`h-28 sm:h-36 rounded-2xl bg-gradient-to-br ${(hospital as any).gradient || "from-teal-400 to-teal-600"} flex items-end p-4 sm:p-6 mb-6`}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl sm:text-2xl font-bold text-white">{hospital.name}</h1><HospitalRating hospital={hospital} onDark /></div>
            <p className="text-white/80 text-sm">
              {hospital.area} · {hospitalDoctors.length} Doctors
            </p>
          </div>
        </div>
      )}

      {(hospital.website || (lab?.enabled && lab.tests.length > 0)) && (
        <div className="flex flex-row gap-2 sm:gap-3 mb-4">
      {hospital.website && (
        <a
          href={hospital.website}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex-1 min-w-0 rounded-xl px-3 sm:px-4 py-3 flex items-center justify-between bg-gradient-to-r from-teal-600 to-teal-500 shadow-md hover:shadow-lg hover:from-teal-700 hover:to-teal-600 transition-all text-white"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex w-9 h-9 rounded-lg bg-white/20 items-center justify-center shrink-0">
              <Globe className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">Official website</p>
              <p className="text-xs text-white mt-0.5 truncate opacity-90">{hospital.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</p>
            </div>
          </div>
          <span className="text-xs font-semibold text-white shrink-0 flex items-center gap-1">
            <span className="hidden sm:inline">Visit site</span><ExternalLink className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </a>
      )}
      {lab?.enabled && lab.tests.length > 0 && (
        <button
          type="button"
          onClick={() => { setShowLab(true); window.scrollTo(0, 0); }}
          className="flex-1 min-w-0 bg-white border border-gray-200 rounded-xl px-3 sm:px-4 py-3 flex items-center justify-between shadow-sm hover:border-teal-400 transition-colors text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex w-9 h-9 rounded-lg bg-teal-50 items-center justify-center shrink-0">
              <FlaskConical className="w-4 h-4 text-teal-600" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-800 truncate">Lab facility</p>
              <p className="text-xs text-gray-500 mt-0.5 truncate">{lab.tests.length} tests available to book</p>
            </div>
          </div>
          <span className="text-xs font-semibold text-teal-600 shrink-0 flex items-center gap-0.5">
            <span className="hidden sm:inline">View lab</span><ChevronRight className="w-4 h-4" />
          </span>
        </button>
      )}
        </div>
      )}

      {/* IPD bed booking */}
      <button
        type="button"
        onClick={() => { if (!user) navigate({ path: "/login", tab: "patient", patientMode: "login" }); else setBedOpen(true); }}
        className="w-full mb-5 flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 px-4 py-3 text-left transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center shrink-0"><BedDouble className="w-4 h-4 text-teal-600" /></div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-800">Book a bed (inpatient)</p>
            <p className="text-xs text-gray-500 mt-0.5">See free beds and reserve one before you arrive</p>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-teal-600 shrink-0" />
      </button>

      {/* Doctors header */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-lg font-bold text-gray-900">{filtered && !typedName ? `${specialty} doctors` : "Doctors"}</h2>
          <span className="bg-teal-100 text-teal-700 whitespace-nowrap shrink-0 text-xs font-semibold px-2.5 py-0.5 rounded-full">
            {shownDoctors.length} available
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-green-600 whitespace-nowrap">
          <span className="w-2 h-2 shrink-0 bg-green-500 rounded-full animate-pulse" />
          Availability updates live
        </div>
      </div>

      <input
        type="search"
        value={nameQuery}
        onChange={(e) => setNameQuery(e.target.value)}
        placeholder="Search doctor by name"
        aria-label="Search doctor by name"
        className="w-full h-11 mb-3 rounded-xl border border-gray-300 bg-white px-4 text-sm text-gray-900 focus:outline-none focus:border-teal-600"
      />
      {specialtyDoctors.length > 0 && !typedName && specialtyDoctors.length < hospitalDoctors.length && (
        <button type="button" className="mb-3 text-sm font-semibold text-teal-700 underline" onClick={() => setShowAll(!showAll)}>
          {showAll ? `Show only ${specialty} doctors` : `Show all ${hospitalDoctors.length} doctors`}
        </button>
      )}
      {typedName && shownDoctors.length === 0 && <p className="mb-3 text-sm text-gray-600">No doctor with that name in this hospital.</p>}

      <div className="space-y-4">
        {shownDoctors.map((doctor, idx) => {
          const status = getDoctorStatus(doctor);
          const statusColors = {
            yellow: { bg: "bg-amber-50", border: "border-amber-200", dot: "bg-amber-400", label: "text-amber-700", detail: "text-amber-600" },
            green:  { bg: "bg-green-50",  border: "border-green-200",  dot: "bg-green-500",  label: "text-green-700",  detail: "text-green-600" },
            red:    { bg: "bg-red-50",    border: "border-red-200",    dot: "bg-red-500",    label: "text-red-700",    detail: "text-red-600" },
          };
          const sc = statusColors[status.color as keyof typeof statusColors];

          return (
            <motion.div
              key={doctor.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.07 }}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => handleDoctorClick(doctor)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleDoctorClick(doctor);
                  }
                }}
                className="bg-white rounded-xl border-2 border-gray-300 p-5 cursor-pointer hover:border-teal-600 hover:shadow-sm transition-all"
              >
                {(() => {
                  const fee = (doctor as any).doctorFee;
                  const exp = formatExperience(doctor.yearsOfExperience);
                  const edu = doctor.education ? String(doctor.education).trim() : "";
                  const langs = Array.isArray(doctor.languages) ? doctor.languages.filter(Boolean) : [];
                  const bio = doctor.bio ? String(doctor.bio).trim() : "";
                  const photo = resolvePhotoUrl(doctor.photo);
                  const today = new Date().toLocaleDateString("en-CA");
                  const qualification = [edu, exp].filter(Boolean).join(" · ");
                  return (
                    <>
                      <div className="flex items-start gap-4">
                        <div className="w-14 h-14 rounded-lg bg-gray-100 flex items-center justify-center shrink-0 overflow-hidden">
                          {photo ? (
                            <img src={photo} alt={doctor.name} className="w-14 h-14 object-cover" />
                          ) : (
                            <User className="w-6 h-6 text-gray-500" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-gray-900 text-base leading-tight">{doctor.name}</p>
                          <p className="text-sm text-teal-700 mt-0.5">{doctor.specialty}</p>
                          {qualification && <p className="text-xs text-gray-500 mt-1">{qualification}</p>}
                          {langs.length > 0 && <p className="text-xs text-gray-500 mt-0.5">Languages: {langs.join(", ")}</p>}
                        </div>
                        {fee != null && (
                          <div className="text-right shrink-0">
                            <p className="text-[11px] text-gray-500">Consultation fee</p>
                            <p className="text-base font-bold text-gray-900 mt-0.5">₹{fee}</p>
                          </div>
                        )}
                      </div>

                      {bio && <p className="text-xs text-gray-600 mt-3 leading-relaxed line-clamp-2">{bio}</p>}

                      <div className="mt-4 border-t border-gray-100 pt-3">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500 mb-1">Sessions today</p>
                        {doctor.sessions.length > 0 ? (
                          <div className="divide-y divide-gray-100">
                            {doctor.sessions.map((sess) => {
                              const { name, time } = splitSessionLabel(
                                getSessionLabelForDate(today, sess as SessionType, (doctor as any).scheduleConfig, doctor.sessionTimings),
                              );
                              const q = sessionQueueInfo(doctor, sess as SessionType, today);
                              const WAIT_BADGE: Record<string, string> = {
                                green: "bg-green-100 text-green-700",
                                amber: "bg-amber-100 text-amber-800",
                                orange: "bg-orange-100 text-orange-700",
                                red: "bg-red-100 text-red-700",
                                gray: "bg-gray-100 text-gray-500",
                              };
                              return (
                                <div key={sess} className="flex items-center justify-between gap-3 py-2" data-ocid="doctor.session_wait">
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-gray-800">{name}</p>
                                    <p className="text-xs text-gray-500">
                                      {time}
                                      {q?.note ? (
                                        <span className={q.live ? "text-green-700 font-medium" : ""}>
                                          {" \u00b7 "}
                                          {q.live && <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse mr-1 align-middle" />}
                                          {q.note}
                                        </span>
                                      ) : null}
                                    </p>
                                  </div>
                                  {q && (
                                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${WAIT_BADGE[q.tone]}`}>
                                      {q.badge}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-gray-500 py-1">No sessions today</p>
                        )}
                      </div>
                    </>
                  );
                })()}

                {/* Current status */}
                <div className="mt-3 flex items-start gap-2.5 border-t border-gray-100 pt-3">
                  <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${sc.dot}`} />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">Current status</p>
                    <p className="text-sm font-medium text-gray-900 mt-0.5">{status.label}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{status.detail}</p>
                  </div>
                </div>

                <div className="mt-4 w-full flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium py-2.5 transition-colors">
                  View schedule &amp; book <ChevronRight className="w-4 h-4" />
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* ── Login Gate Dialog ── */}
      {loginGateDoctor && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900">Book Appointment</h3>
              <button type="button" onClick={() => setLoginGateDoctor(null)} className="text-gray-500 hover:text-gray-600 text-xl leading-none">×</button>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800 mb-5">
              Login is required before payment. Your hospital and doctor selection will stay available, then you can finish the booking.
            </div>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1 rounded-full" onClick={() => setLoginGateDoctor(null)}>Cancel</Button>
              <Button
                className="flex-1 bg-teal-500 hover:bg-teal-600 rounded-full"
                onClick={() => {
                  setLoginGateDoctor(null);
                  navigate({ path: "/login", tab: "patient", patientMode: "login" });
                }}
              >
                Login to Continue
              </Button>
            </div>
          </div>
        </div>
      )}

      {bedOpen && (
        <BedBookingDialog hospitalId={id} hospitalName={(hospital as any)?.name} open={bedOpen} onClose={() => setBedOpen(false)} />
      )}

      {/* ── Booking Dialog ── */}
      {bookingDoctor && (
        <BookingDialog
          doctor={bookingDoctor}
          hospital={hospital}
          open={!!bookingDoctor}
          onClose={() => setBookingDoctor(null)}
        />
      )}
    </div>
  );
}
