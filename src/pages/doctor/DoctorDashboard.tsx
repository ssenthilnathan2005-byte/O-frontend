import ThemeToggle from "@/components/ThemeToggle";
import DoctorLoginPassword from "./DoctorLoginPassword";
import FollowUpMark from "../../components/FollowUpMark";
import { ClipboardList, Bell, Stethoscope } from "lucide-react";
import PrescriptionPresetsManager from "@/components/PrescriptionPresetsManager";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import FollowUpsPanel from "../../components/FollowUpsPanel";
import { Textarea } from "@/components/ui/textarea";
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Phone,
  Save,
  SkipForward,
  Upload,
  User,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useTabRoute } from "../../router/RouterContext";
import { Download } from "lucide-react";
import { CalendarOff } from "lucide-react";
import PrescriptionDialog from "@/components/PrescriptionDialog";
import NurseTab from "@/components/NurseTab";
import { Mic as NurseMic, UsersRound as StaffIcon } from "lucide-react";
import { LogOut as LogoutIcon } from "lucide-react";
import StaffManagementPanel, { fetchStaffAccess } from "./StaffManagementPanel";
import BreakManagementCard, { resumeBreakNow, startBreakNow, extendBreakNow } from "./BreakManagementCard";
import SessionLeaveCard from "./SessionLeaveCard";
import { leaves as nurseLeavesApi } from "@/api";
import PatientHistoryModal from "@/components/PatientHistoryModal";
import { toast } from "sonner";
import { useStore } from "../../context/StoreContext";
import { getToken as foGetToken } from "@/api";
import { Vitals, vitalsText } from "@/lib/vitals";
import VitalsPanel from "@/components/VitalsPanel";
import DoctorIntakeVitals from "@/components/DoctorIntakeVitals";
import VitalsRecordedBy from "@/components/VitalsRecordedBy";
import MonthlyArchiveBanner from "../../components/MonthlyArchiveBanner";
import { useExtraNav, ExtraPanel } from "../../components/StaffExtras";
import useModules from "@/hooks/useModules";
import {
  SESSION_TIMES,
  formatTime12h,
  getAvailableDates,
  getSessionLabel,
  isSessionAccessibleForRegulator,
  makeSessionId,
} from "../../data/seed";
import {
  getBookingPatientName,
  getBookingPhone,
  isLiveBookingStatus,
  normalizeBookingStatus,
} from "../../lib/bookingStatus";
import type {
  PrioritySlotState,
  SessionTiming,
  SessionType,
  TokenStatus,
} from "../../types";

const TOKEN_CLASSES: Record<string, string> = {
  white: "token-white cursor-pointer hover:opacity-80",
  red: "token-red cursor-pointer hover:opacity-80",
  orange: "token-orange cursor-pointer hover:opacity-80",
  yellow: "token-yellow cursor-pointer",
  green: "token-green",
  unvisited:
    "bg-purple-100 border-2 border-purple-300 text-purple-700 cursor-pointer hover:opacity-80",
};

const PRIORITY_STATUS_CLASSES: Record<string, string> = {
  waiting:
    "bg-blue-50 text-blue-700 border-blue-200 cursor-pointer hover:bg-blue-100",
  ongoing: "bg-orange-50 text-orange-700 border-orange-200 cursor-pointer",
  completed: "bg-green-50 text-green-700 border-green-200 cursor-pointer",
};

const DEFAULT_TIMINGS: Record<SessionType, SessionTiming> = {
  morning: { start: "09:00", end: "12:00" },
  afternoon: { start: "14:00", end: "17:00" },
  evening: { start: "18:00", end: "21:00" },
};

// ---- simple session time helpers (dropdown-based timing UI) ----
const sessMins = (t: string) => {
  const [h, m] = (t || "0:0").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const sessFmt = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const sess12 = (t: string) => {
  const mins = sessMins(t);
  const h = Math.floor(mins / 60);
  return `${h % 12 || 12}:${String(mins % 60).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};
function sessTimeOptions(from: number, to: number, current?: string): string[] {
  const list: string[] = [];
  for (let m = from; m <= to; m += 15) list.push(sessFmt(m));
  if (current && !list.includes(current)) list.push(current);
  return list.sort();
}
const SESSION_PRESETS: Record<string, { label: string; start: string; end: string }[]> = {
  morning: [
    { label: "9 AM - 1 PM", start: "09:00", end: "13:00" },
    { label: "8 AM - 12 PM", start: "08:00", end: "12:00" },
  ],
  afternoon: [
    { label: "2 PM - 5 PM", start: "14:00", end: "17:00" },
    { label: "1 PM - 4 PM", start: "13:00", end: "16:00" },
  ],
  evening: [
    { label: "6 PM - 9 PM", start: "18:00", end: "21:00" },
    { label: "5 PM - 8 PM", start: "17:00", end: "20:00" },
  ],
};

const DOCTOR_STATUS_OPTIONS = [
  { value: "not_yet_arrived", label: "Not yet arrived", preview: "Doctor not yet arrived", detail: "Please wait. The doctor has not reached the clinic yet." },
  { value: "running_late",    label: "Running late",    preview: "Doctor is running late",  detail: "The doctor is delayed. Please wait a little longer." },
  { value: "seeing_patients", label: "Seeing patients", preview: "Doctor is seeing patients", detail: "Your turn will come shortly." },
  { value: "short_break",     label: "Short break",     preview: "Doctor is on a short break", detail: "The doctor will be back shortly." },
  { value: "available_soon",  label: "Available soon",  preview: "Doctor will be available soon", detail: "Please be ready, the doctor is almost here." },
  { value: "attending_emergency", label: "Attending an emergency", preview: "Doctor is attending an emergency", detail: "There may be a delay. Please wait." },
];

function normalizeTimeValue(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;

  const normalized = raw.replace(".", ":").replace(/\s+/g, " ").toUpperCase();
  const match = normalized.match(/^(\d{1,2}):(\d{2})(?:\s*([AP]M))?$/);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3];

  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === "AM") {
      if (hours === 12) hours = 0;
    } else {
      if (hours !== 12) hours += 12;
    }
  }

  if (hours < 0 || hours > 23) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function toMinutes(time24: string): number {
  const [h, m] = time24.split(":").map(Number);
  return h * 60 + m;
}

function isStartBeforeEnd(start: string, end: string): boolean {
  return toMinutes(start) < toMinutes(end);
}

function sanitizeSessionTimings(
  input?: Partial<Record<SessionType, SessionTiming>>,
): Partial<Record<SessionType, SessionTiming>> {
  const result: Partial<Record<SessionType, SessionTiming>> = {};

  (Object.keys(DEFAULT_TIMINGS) as SessionType[]).forEach((session) => {
    const fallback = DEFAULT_TIMINGS[session];
    const raw = input?.[session];

    const start = normalizeTimeValue(raw?.start ?? "") ?? fallback.start;
    const end = normalizeTimeValue(raw?.end ?? "") ?? fallback.end;

    result[session] = isStartBeforeEnd(start, end)
      ? { start, end }
      : { ...fallback };
  });

  return result;
}

const API = (import.meta.env.VITE_API_URL ?? "").replace(/\/api$/, "");

function DoctorExportBanner({ token }: { token: string }) {
  const [exports, setExports] = useState<any[]>([]);
  const [downloading, setDownloading] = useState<number | null>(null);
  const fetchExports = useCallback(async () => {
    try {
      const r = await fetch(`${API}/api/doctor/exports`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return;
      const data = await r.json();
      setExports(data.slice(0, 1));
    } catch {}
  }, [token]);
  useEffect(() => { fetchExports(); }, [fetchExports]);
  if (exports.length === 0) return null;
  async function download(id: number) {
    setDownloading(id);
    try {
      const r = await fetch(`${API}/api/doctor/exports/${id}/download`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return;
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `my_patients_${id}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setExports((prev) => prev.filter((e) => e.id !== id));
    } catch {}
    setDownloading(null);
  }
  return (
    <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="font-semibold text-amber-800">Your patient records export is ready</p>
          <p className="text-sm text-amber-700 mt-0.5">An export of your past patient records has been generated by the admin. Download and save it for your records — this is for your reference only and your data remains safe in the system.</p>
          <div className="mt-3 flex flex-col gap-2">
            {exports.map((e) => (
              <div key={e.id} className="flex items-center justify-between bg-white rounded-lg border border-amber-200 px-3 py-2">
                <span className="text-sm text-gray-700">{new Date(e.created_at).toLocaleDateString("en-IN")} — patient records</span>
                <button onClick={() => download(e.id)} disabled={downloading === e.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-medium hover:bg-amber-600 disabled:opacity-60">
                  <Download className="w-3.5 h-3.5" />
                  {downloading === e.id ? "Downloading..." : "Download"}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

    </div>
  );
}

export default function DoctorDashboard() {
  const {
    user,
    doctors,
    bookings,
    bookingsLoaded,
    updateDoctor,
    getOrCreateTokenState,
    regulateToken,
    completeCurrentToken,
    skipToken,
    completeSkippedToken,
    closeSession,
    setPrioritySlot,
    cancelSession,
    isSessionCancelled,
    tokenStates,
    getBookingsForSession,
    hospitals,
    refreshFromStorage,
  } = useStore();

  const { logout: doctorLogout } = useStore();
  const doctorUser = user as { doctorId: string; code: string };
  const doctor = doctors.find((d) => d.id === doctorUser.doctorId)!;
  const [hasPharmacyRaw, setHasPharmacy] = useState(false);
  const { has: hasModule } = useModules();
  const hasPharmacy = hasPharmacyRaw && hasModule("pharmacy");
  useEffect(() => {
    const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
    fetch(`${BASE}/hospitals?_=${Date.now()}`)
      .then(r => r.json())
      .then(data => {
        const h = data.find((h: any) => h.id === doctor?.hospitalId);
        setHasPharmacy(!!(h?.hasPharmacy));
      })
      .catch(() => {});
  }, [doctor?.hospitalId]);
  // Staff Management is a Basic-plan feature; the server decides (Premium hospitals never see it).
  const [staffEnabled, setStaffEnabled] = useState(false);
  const [staffChecked, setStaffChecked] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchStaffAccess().then((ok) => {
      if (!alive) return;
      setStaffEnabled(ok);
      setStaffChecked(true);
    });
    return () => { alive = false; };
  }, []);
  const { nav: extraNav, loading: extraLoading } = useExtraNav(["live_patients", "lab"]);
  // The open page lives in the URL: /doctor/dashboard, /doctor/profile, /doctor/live-tokens ...
  // A URL for a page this doctor may not open is replaced with the dashboard.
  const allowedTabs = [
    "regulator", "livetokens", "profile", "followups", "presets", "nurse", "intakevitals", "leaves",
    ...(staffEnabled ? ["staff"] : []),
    ...extraNav.map((n) => n.key),
  ];
  const [activeTab, goDoctorTab] = useTabRoute("/doctor", { allowed: allowedTabs, ready: staffChecked && !extraLoading });
  // Sidebar visibility (shown by default); toggled by the hamburger in TopNav
  const [sidebarOpen, setSidebarOpen] = useState(true);
  useEffect(() => {
    const toggle = () => setSidebarOpen((v) => !v);
    window.addEventListener("doctor-sidebar-toggle", toggle);
    return () => window.removeEventListener("doctor-sidebar-toggle", toggle);
  }, []);

  const [profileForm, setProfileForm] = useState({
    name: doctor?.name ?? "",
    specialty: doctor?.specialty ?? "",
    tokensPerSession: String(doctor?.tokensPerSession ?? 20),
    doctorFee: (doctor as any)?.doctorFee != null ? String((doctor as any).doctorFee) : "",
    walkInInterval: String(doctor?.walkInInterval ?? 5),
    avgMinutesPerPatient: String((doctor as any)?.avgMinutesPerPatient ?? 5),
    sessions: ((doctor?.sessions ?? []) as string[]).filter((s): s is SessionType => ["morning","afternoon","evening"].includes(s)),
    contactPhone: (doctor as any)?.contactPhone || doctor?.phone || "",
    sessionTimings: sanitizeSessionTimings(doctor?.sessionTimings),
    scheduleConfig: (doctor as any)?.scheduleConfig ?? { weekday: {}, weekend: {} } as {
      weekday: Partial<Record<SessionType, { count: number; start: string; end: string }>>;
      weekend: Partial<Record<SessionType, { count: number; start: string; end: string }>>;
    },
  });

  // Active tab for the weekday/weekend schedule toggle
  const [scheduleTab, setScheduleTab] = useState<"weekday" | "weekend">("weekday");
  // Text being typed in a Tokens box, so clearing it does not switch the session off
  const [countDraft, setCountDraft] = useState<{ key: string; value: string } | null>(null);

  // ── Sync profileForm when doctor reloads from server ─────────────────────
  // Runs whenever the doctor object changes (30s background refresh)
  // Critical: phone number must always reflect server value so login keeps working
  const hasInitialized = useRef(false);
  useEffect(() => {
    if (!doctor) return;
    if (!hasInitialized.current) {
      // First load — sync everything including timings
      hasInitialized.current = true;
      setProfileForm({
        name: doctor.name ?? "",
        specialty: doctor.specialty ?? "",
        tokensPerSession: String(doctor.tokensPerSession ?? 20),
        doctorFee: (doctor as any).doctorFee != null ? String((doctor as any).doctorFee) : "",
        walkInInterval: String(doctor.walkInInterval ?? 5),
        avgMinutesPerPatient: String((doctor as any).avgMinutesPerPatient ?? 5),
        sessions: ((doctor.sessions ?? []) as string[]).filter((s): s is SessionType => ["morning","afternoon","evening"].includes(s)),
        contactPhone: (doctor as any).contactPhone || doctor?.phone || "",
        sessionTimings: sanitizeSessionTimings(doctor.sessionTimings),
        scheduleConfig: (doctor as any).scheduleConfig ?? { weekday: {}, weekend: {} },
      });
    } else {
      // Background refresh — only update non-timing fields
      setProfileForm((prev) => ({
        ...prev,
        name: doctor.name ?? prev.name,
        specialty: doctor.specialty ?? prev.specialty,
        tokensPerSession: String(doctor.tokensPerSession ?? prev.tokensPerSession),
        walkInInterval: String(doctor.walkInInterval ?? prev.walkInInterval),
        avgMinutesPerPatient: String((doctor as any).avgMinutesPerPatient ?? prev.avgMinutesPerPatient),
        contactPhone: (doctor as any).contactPhone || doctor?.phone || prev.contactPhone,
        // ✅ sessions and sessionTimings are NOT overwritten — user edits preserved
      }));
    }
  }, [doctor?.id, doctor?.phone]);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const today = new Date().toISOString().split("T")[0];
  const [regDate, setRegDate] = useState(today);
  const [regSession, setRegSession] = useState<SessionType>(
    (doctor?.sessions?.[0] as SessionType | undefined) ?? "morning",
  );
  const [priorityDialog, setPriorityDialog] = useState<{
    open: boolean;
    index: number;
    slot: PrioritySlotState | null;
  }>({ open: false, index: 0, slot: null });
  const [sessionActionResult, setSessionActionResult] = useState<{
    type: "ended" | "cancelled";
    session: string;
  } | null>(null);

  const [doctorStatusOverride, setDoctorStatusOverride] = useState<string>(
    (doctor as any)?.statusOverride ?? "not_yet_arrived"
  );

  // Re-sync the local selector whenever the doctor record (re)loads — e.g. on
  // page refresh the doctor list is re-fetched from the server, and without
  // this the dropdown would stay stuck on its initial mount value
  // ("not_yet_arrived") even though the server has a saved status.
  useEffect(() => {
    if (doctor && (doctor as any).statusOverride) {
      setDoctorStatusOverride((doctor as any).statusOverride);
    }
  }, [doctor && (doctor as any).statusOverride]);

  function handleSaveDoctorStatus() {
    if (!doctor) return;
    updateDoctor(doctor.id, { statusOverride: doctorStatusOverride } as any);
    toast.success("Status updated — patients can see this now.");
  }

  // Live Tokens tab state
  const [liveTokensView, setLiveTokensView] = useState<"tovisit" | "visited" | "archived">("tovisit");
  const [historyFor, setHistoryFor] = useState<{ patientId: string; patientName: string; bookingId: string } | null>(null);
  const [historyReturnToken, setHistoryReturnToken] = useState<number | null>(null);
  const [foInfo, setFoInfo] = useState<Record<string, { checked_in_at: string | null; vitals: Vitals | null; vitals_at?: string | null }>>({});
  useEffect(() => {
    let off = false;
    const foBase = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
    async function pull() {
      try {
        const r = await fetch(foBase + "/front-office/my-patients", { headers: { Authorization: "Bearer " + foGetToken() } });
        if (!r.ok) return;
        const j = await r.json();
        if (off) return;
        const m: Record<string, { checked_in_at: string | null; vitals: Vitals | null; vitals_at?: string | null }> = {};
        for (const x of j.bookings || []) m[x.id] = { checked_in_at: x.checked_in_at, vitals: x.vitals, vitals_at: x.vitals_at };
        setFoInfo(m);
      } catch {}
    }
    pull();
    const t = setInterval(pull, 4000);
    return () => { off = true; clearInterval(t); };
  }, []);
  const allDoctorBookings = doctor
    ? bookings.filter((b: any) => b.doctorId === doctor.id)
    : [];
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const liveToVisit = allDoctorBookings.filter((b: any) => isLiveBookingStatus(b.status));
  // Visited = only today's completed/unvisited (resets at midnight)
  const liveVisited = allDoctorBookings.filter((b: any) =>
    ["completed", "unvisited"].includes(normalizeBookingStatus(b.status)) && b.date === todayStr
  );
  // Archived = all past days completed/unvisited (before today)
  const liveArchived = allDoctorBookings.filter((b: any) =>
    ["completed", "unvisited"].includes(normalizeBookingStatus(b.status)) && b.date < todayStr
  );
  const [tokenDialog, setTokenDialog] = useState<{
    open: boolean;
    tokenNum: number | null;
  }>({ open: false, tokenNum: null });
  // ── Break guard: token actions are blocked while the doctor is On Break ──
  const [breakState, setBreakState] = useState<{ onBreak: boolean; version: number } | null>(null);
  const [breakPrompt, setBreakPrompt] = useState<{
    open: boolean;
    action: { type: "token"; tokenNum: number } | { type: "priority"; slotIndex: number } | null;
  }>({ open: false, action: null });
  const [breakResuming, setBreakResuming] = useState(false);
  const [breakRefresh, setBreakRefresh] = useState(0);
  const [closeReason, setCloseReason] = useState("");
  const [carryChoice, setCarryChoice] = useState<"carry" | "skip">("carry");
  // Session the doctor tried to move on to while patients are still waiting in the current one
  const [switchPrompt, setSwitchPrompt] = useState<SessionType | null>(null);
  const [showPrescription, setShowPrescription] = useState(false);
  const [completionMode, setCompletionMode] = useState<"normal" | "skipped">("normal");
  const [nurseAuto, setNurseAuto] = useState(false);

  // Clock tick (every 30s) so sessions hide / auto-end on time without a refresh
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // True once the session end time + 10 minutes has passed
  function isPastAutoEnd(date: string, session: string): boolean {
    if (date < today) return true;
    if (date > today) return false;
    const times =
      doctor?.sessionTimings?.[session as SessionType] ?? SESSION_TIMES[session as SessionType];
    if (!times) return false;
    const [h, m] = times.end.split(":").map(Number);
    const end = new Date(nowTick);
    end.setHours(h, m + 10, 0, 0);
    return nowTick >= end.getTime();
  }

  // True once the scheduled end time (no grace) has passed - today only
  function isPastScheduledEnd(date: string, session: string): boolean {
    if (date !== today) return false;
    const times =
      doctor?.sessionTimings?.[session as SessionType] ?? SESSION_TIMES[session as SessionType];
    if (!times) return false;
    const [h, m] = times.end.split(":").map(Number);
    const end = new Date(nowTick);
    end.setHours(h, m, 0, 0);
    return nowTick >= end.getTime();
  }

  // Patients of a session who are still waiting / being seen.
  // Uses BOTH token colours and bookings and takes the larger number, so a half-loaded
  // store can never make a busy session look empty.
  function pendingCountFor(date: string, session: string): number {
    if (!doctor) return 0;
    const sid = makeSessionId(doctor.id, date, session);
    const fromTokens = Object.values(tokenStates[sid]?.tokenStatuses ?? {}).filter(
      (s) => s === "red" || s === "yellow" || s === "orange",
    ).length;
    const fromBookings = getBookingsForSession(sid).filter((b) =>
      isLiveBookingStatus(b.status),
    ).length;
    return Math.max(fromTokens, fromBookings);
  }

  // Safe to close this session and move on: past dates always; today only once the scheduled end
  // time has passed AND bookings have loaded AND nobody is still waiting.
  function shouldAutoSwitch(date: string, session: string): boolean {
    if (date < today) return true;
    if (date > today) return false;
    return bookingsLoaded && isPastScheduledEnd(date, session) && pendingCountFor(date, session) === 0;
  }

  const visibleSessions = useMemo((): SessionType[] => {
    if (!doctor) return [];
    return (doctor.sessions as string[]).filter((s) => {
      if (isSessionCancelled(doctor.id, regDate, s)) return false;
      const sid = makeSessionId(doctor.id, regDate, s);
      if (tokenStates[sid]?.isClosed === true) return false;
      // Ended and nobody waiting -> hide (auto switch). Waiting patients, or bookings not loaded yet -> keep.
      if (shouldAutoSwitch(regDate, s)) return false;
      return true;
    }) as SessionType[];
  }, [doctor, regDate, tokenStates, isSessionCancelled, nowTick, bookings, bookingsLoaded]);

  // Pick the session that is running now, otherwise the next one; leave an ended one
  const sessionInitRef = useRef(false);
  useEffect(() => {
    if (!doctor || visibleSessions.length === 0 || !bookingsLoaded) return;
    const startMin = (s: SessionType) => {
      const tm = doctor.sessionTimings?.[s] ?? SESSION_TIMES[s];
      if (!tm) return 0;
      const [h, m] = tm.start.split(":").map(Number);
      return h * 60 + m;
    };
    const sorted = [...visibleSessions].sort((a, b) => startMin(a) - startMin(b));
    const overrun = sorted.find(
      (s) => isPastScheduledEnd(regDate, s) && pendingCountFor(regDate, s) > 0,
    );
    const running = sorted.find((s) => isSessionAccessibleForRegulator(regDate, s, doctor.sessionTimings));
    const best = overrun ?? running ?? sorted[0];
    const invalid = !visibleSessions.includes(regSession);
    if (invalid || (!sessionInitRef.current && regDate === today)) {
      sessionInitRef.current = true;
      if (best !== regSession) setRegSession(best);
    }
  }, [doctor, visibleSessions, regDate, regSession, nowTick, bookingsLoaded]);

  // Auto-end: if not ended manually, close it at end time + 10 minutes
  const autoEndedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!doctor) return;
    for (const s of doctor.sessions as string[]) {
      if (!shouldAutoSwitch(today, s)) continue;
      if (isSessionCancelled(doctor.id, today, s)) continue;
      const sid = makeSessionId(doctor.id, today, s);
      const st = tokenStates[sid];
      if (!st || st.isClosed === true) continue;
      // Patients still waiting -> never auto-close (it would mark them unvisited + refund them)
      if (pendingCountFor(today, s) > 0) continue;
      if (autoEndedRef.current.has(sid)) continue;
      autoEndedRef.current.add(sid);
      const label = getSessionLabel(s as SessionType, doctor.sessionTimings);
      closeSession(sid, "Session ended automatically")
        .then(() => toast.info(label + " ended automatically"))
        .catch((e: unknown) => console.warn("Auto-end failed", sid, e));
    }
  }, [nowTick, doctor, tokenStates, bookings, bookingsLoaded]);

  const availableDates = useMemo(() => getAvailableDates(), []);

  const sessionId = doctor ? makeSessionId(doctor.id, regDate, regSession) : "";
  const tokenState = doctor
    ? getOrCreateTokenState(sessionId, doctor.id, regDate, regSession)
    : null;
  const statuses = tokenState?.tokenStatuses ?? {};
  const isClosed = tokenState?.isClosed ?? false;
  const cancelled = doctor
    ? isSessionCancelled(doctor.id, regDate, regSession)
    : false;

  // Session is only accessible for token regulation when date=today AND time >= session start
  const overrunPending =
    regDate === today && !isClosed && !cancelled && isPastScheduledEnd(regDate, regSession)
      ? pendingCountFor(regDate, regSession)
      : 0;
  const isSessionAccessibleNow =
    isSessionAccessibleForRegulator(regDate, regSession, doctor?.sessionTimings) ||
    overrunPending > 0;

  // ── Carry-over: waiting patients can move to the next session of the day ──
  const sessionStartMinutes = (s: string) => {
    const tm = doctor?.sessionTimings?.[s as SessionType] ?? SESSION_TIMES[s as SessionType];
    if (!tm) return 0;
    const [h, m] = tm.start.split(":").map(Number);
    return h * 60 + m;
  };
  const carryTarget: SessionType | null =
    doctor && regDate === today
      ? ([...visibleSessions]
          .filter(
            (s) =>
              s !== regSession &&
              sessionStartMinutes(s) > sessionStartMinutes(regSession) &&
              !isPastScheduledEnd(regDate, s),
          )
          .sort((a, b) => sessionStartMinutes(a) - sessionStartMinutes(b))[0] ?? null)
      : null;
  const carryTargetLabel = carryTarget ? getSessionLabel(carryTarget, doctor?.sessionTimings) : "";
  const capName = (s: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
  const waitingTokens = Object.values(statuses).filter((s) => s === "red" || s === "yellow").length;
  const carryMode = !!carryTarget && waitingTokens > 0 && carryChoice === "carry";

  // Show cancel button for future sessions OR today's sessions that haven't started yet
  const canCancelSession =
    !cancelled &&
    !isClosed &&
    (regDate > today || (regDate === today && !isSessionAccessibleNow));

  // Get the session start time for display
  function getSessionStartTime(session: SessionType): string {
    const custom = doctor?.sessionTimings?.[session];
    const times = custom ?? SESSION_TIMES[session];
    return times ? formatTime12h(times.start) : "";
  }

  // Derive info for the token dialog
  const dialogTokenBooking = useMemo(() => {
    if (tokenDialog.tokenNum === null) return null;

    const sessionBookings = getBookingsForSession(sessionId);
    const bySession = sessionBookings.find((b) => b.tokenNumber === tokenDialog.tokenNum);
    if (bySession) return bySession;

    if (!doctor) return null;

    return (
      bookings.find(
        (b) =>
          b.doctorId === doctor.id &&
          b.date === regDate &&
          b.session === regSession &&
          b.tokenNumber === tokenDialog.tokenNum,
      ) ??
      bookings.find(
        (b) =>
          b.doctorId === doctor.id &&
          b.tokenNumber === tokenDialog.tokenNum &&
          b.date === regDate,
      ) ??
      bookings.find(
        (b) => b.doctorId === doctor.id && b.tokenNumber === tokenDialog.tokenNum,
      ) ??
      null
    );
  }, [tokenDialog.tokenNum, sessionId, getBookingsForSession, doctor, regDate, regSession, bookings]);

  const dialogTokenStatus: TokenStatus | null = useMemo(() => {
    if (tokenDialog.tokenNum === null) return null;
    return (statuses[tokenDialog.tokenNum] as TokenStatus) ?? "white";
  }, [tokenDialog.tokenNum, statuses]);

  function handleSaveProfile() {
    const normalizedTimings = sanitizeSessionTimings(profileForm.sessionTimings);

    for (const session of profileForm.sessions) {
      const timing = normalizedTimings[session] ?? DEFAULT_TIMINGS[session];
      if (!isStartBeforeEnd(timing.start, timing.end)) {
        toast.error(`${session.charAt(0).toUpperCase() + session.slice(1)} session: start time must be earlier than end time.`);
        return;
      }
    }

    const walkInIntervalNum = Number(profileForm.walkInInterval);
    if (!Number.isInteger(walkInIntervalNum) || walkInIntervalNum < 1) {
      toast.error("Walk-in interval must be a whole number of 1 or more.");
      return;
    }

    const avgMinutesNum = Number(profileForm.avgMinutesPerPatient);
    const finalAvgMinutes = Number.isInteger(avgMinutesNum) && avgMinutesNum >= 1 ? avgMinutesNum : 5;

    // Validate scheduleConfig times for both weekday and weekend
    for (const dayType of ["weekday", "weekend"] as const) {
      for (const session of profileForm.sessions) {
        const entry = profileForm.scheduleConfig[dayType][session];
        if (entry && !isStartBeforeEnd(entry.start, entry.end)) {
          const label = dayType.charAt(0).toUpperCase() + dayType.slice(1);
          toast.error(`${label} ${session}: start time must be earlier than end time.`);
          return;
        }
      }
    }

    // Derive legacy flat sessionTimings from weekday entries (used by patient-facing views)
    const derivedTimings: Record<string, { start: string; end: string }> = {};
    for (const session of profileForm.sessions) {
      const wdEntry = profileForm.scheduleConfig.weekday[session as SessionType];
      if (wdEntry) {
        derivedTimings[session] = { start: wdEntry.start, end: wdEntry.end };
      } else {
        const t = normalizedTimings[session as SessionType] ?? DEFAULT_TIMINGS[session as SessionType];
        if (t) derivedTimings[session] = t;
      }
    }

    let feeNum: number | undefined;
    if (profileForm.doctorFee.trim() !== "") {
      feeNum = Number(profileForm.doctorFee);
      if (!Number.isFinite(feeNum) || feeNum < 0 || feeNum > 100000) {
        toast.error("Enter a valid consultation fee.");
        return;
      }
    }

    const payload: Record<string, unknown> = {
      name: profileForm.name,
      specialty: profileForm.specialty,
      price: 10,
      tokensPerSession: Number(profileForm.tokensPerSession),
      walkInInterval: walkInIntervalNum,
      avgMinutesPerPatient: finalAvgMinutes,
      sessions: profileForm.sessions,
      consultationFee: 10,
      doctorFee: feeNum,
      sessionTimings: derivedTimings,
      scheduleConfig: profileForm.scheduleConfig,
    };
    // Only send phone if it has a value — never overwrite with empty string
    // Phone is the doctor's login password so it must never be blanked
    if (profileForm.contactPhone.trim() && (!/^\+?[0-9\s-]+$/.test(profileForm.contactPhone.trim()) || profileForm.contactPhone.replace(/\D/g, "").length < 10 || profileForm.contactPhone.replace(/\D/g, "").length > 15)) {
      toast.error("Enter a valid phone number (10 to 15 digits)");
      return;
    }
    if (profileForm.contactPhone.trim()) {
      payload.contactPhone = profileForm.contactPhone.trim();
      payload.phone = profileForm.contactPhone.trim();
    }
    updateDoctor(doctor.id, payload as any);
    hasInitialized.current = false;
    setProfileForm((prev) => ({ ...prev, sessionTimings: normalizedTimings }));
    toast.success("Profile updated successfully");
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      updateDoctor(doctor.id, { photo: base64 });
      toast.success("Photo updated successfully");
    };
    reader.readAsDataURL(file);
  }

  /**
   * Turns a session on/off for ONE day type (weekday or weekend).
   * Off = that day type's token count is set to 0 (patient booking, the front
   * desk and the server already treat 0 as closed). `sessions` stays the union
   * of both day types, so every screen that reads `sessions` keeps working.
   */
  function toggleSession(s: SessionType, dayType: "weekday" | "weekend") {
    setProfileForm((prev) => {
      const other = dayType === "weekday" ? "weekend" : "weekday";
      const def = DEFAULT_TIMINGS[s] ?? { start: "09:00", end: "12:00" };
      const offered = prev.sessions.includes(s);
      const cur = prev.scheduleConfig[dayType][s];
      const oth = prev.scheduleConfig[other][s];
      const thisOn = offered && cur?.count !== 0;
      const otherOn = offered && oth?.count !== 0;
      const defCount = Number(prev.tokensPerSession) || 20;
      // Hours: this day type's own, else the other day type's, else defaults
      const hours = (a: typeof cur, b: typeof cur) => ({
        start: a?.start || b?.start || def.start,
        end: a?.end || b?.end || def.end,
      });
      const nextThis = {
        count: thisOn ? 0 : cur && cur.count > 0 ? cur.count : defCount,
        ...hours(cur, oth),
      };
      // A session that was not offered at all must start OFF on the other day type
      const otherBucket = offered
        ? prev.scheduleConfig[other]
        : { ...prev.scheduleConfig[other], [s]: { count: 0, ...hours(oth, cur) } };
      const keep = !thisOn || otherOn;
      const sessions = keep
        ? offered
          ? prev.sessions
          : [...prev.sessions, s]
        : prev.sessions.filter((x) => x !== s);
      return {
        ...prev,
        sessions,
        scheduleConfig: {
          ...prev.scheduleConfig,
          [dayType]: { ...prev.scheduleConfig[dayType], [s]: nextThis },
          [other]: otherBucket,
        },
      };
    });
  }

  function updateSessionTiming(
    session: SessionType,
    field: "start" | "end",
    value: string,
  ) {
    setProfileForm((prev) => {
      const existing = prev.sessionTimings[session] ?? DEFAULT_TIMINGS[session];
      const normalizedValue = normalizeTimeValue(value);
      if (!normalizedValue) return prev;

      const nextTiming = {
        ...existing,
        [field]: normalizedValue,
      };

      if (!isStartBeforeEnd(nextTiming.start, nextTiming.end)) {
        toast.error("Start time must be earlier than end time.");
        return prev;
      }

      return {
        ...prev,
        sessionTimings: {
          ...prev.sessionTimings,
          [session]: nextTiming,
        },
      };
    });
  }

  /** Writes scheduleConfig[dayType][session] = { count, start, end } */
  function updateScheduleEntry(
    dayType: "weekday" | "weekend",
    session: SessionType,
    field: "count" | "start" | "end",
    value: string,
  ) {
    setProfileForm((prev) => {
      const defaultTiming = DEFAULT_TIMINGS[session] ?? { start: "09:00", end: "12:00" };
      const raw = prev.scheduleConfig[dayType][session];
      const existing = {
        count: raw?.count ?? (Number(prev.tokensPerSession) || 20),
        start: raw?.start || defaultTiming.start,
        end: raw?.end || defaultTiming.end,
      };
      let updated = { ...existing };
      if (field === "count") {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0) return prev;
        if (n > 200) toast.error("Maximum 200 tokens per session.");
        updated.count = Math.min(n, 200);
      } else {
        const normalizedValue = normalizeTimeValue(value);
        if (!normalizedValue) return prev;
        updated = { ...updated, [field]: normalizedValue };
        if (!isStartBeforeEnd(updated.start, updated.end)) {
          toast.error("Start time must be earlier than end time.");
          return prev;
        }
      }
      return {
        ...prev,
        scheduleConfig: {
          ...prev.scheduleConfig,
          [dayType]: {
            ...prev.scheduleConfig[dayType],
            [session]: updated,
          },
        },
      };
    });
  }

  // Returns true (and opens the "resume consultation?" prompt) when the doctor is still On Break.
  function blockedByBreak(
    action: { type: "token"; tokenNum: number } | { type: "priority"; slotIndex: number },
  ): boolean {
    if (!breakState?.onBreak) return false;
    setBreakPrompt({ open: true, action });
    return true;
  }

  // Same guard for actions started from inside the token dialog (e.g. a break began on another device).
  function blockedInDialog(): boolean {
    if (tokenDialog.tokenNum === null) return false;
    if (!blockedByBreak({ type: "token", tokenNum: tokenDialog.tokenNum })) return false;
    setTokenDialog({ open: false, tokenNum: null });
    return true;
  }

  async function handleResumeFromPrompt() {
    if (breakResuming) return;
    setBreakResuming(true);
    try {
      const r = await resumeBreakNow(breakState?.version);
      const a = r.data.availability;
      if (a) setBreakState({ onBreak: a.status === "on_break", version: a.version });
      setBreakRefresh((n) => n + 1);
      if (!r.ok && a?.status !== "available") {
        toast.error(r.data.error || "Could not resume consultation. Please try again.");
        return;
      }
      if (r.ok) toast.success("Consultation resumed — patients are being notified.");
      const act = breakPrompt.action;
      setBreakPrompt({ open: false, action: null });
      // Continue with what the doctor was trying to do.
      if (act?.type === "token") setTokenDialog({ open: true, tokenNum: act.tokenNum });
      else if (act?.type === "priority") openPriorityDialogNow(act.slotIndex);
    } catch {
      toast.error("No connection. Check your internet and try again.");
    } finally {
      setBreakResuming(false);
    }
  }

  function handleTokenClick(tokenNum: number) {
    if (isClosed || !isSessionAccessibleNow) return;
    const st = statuses[tokenNum] as TokenStatus;
    if (
      st !== "red" &&
      st !== "yellow" &&
      st !== "orange" &&
      st !== "unvisited"
    )
      return;
    if (blockedByBreak({ type: "token", tokenNum })) return;
    setTokenDialog({ open: true, tokenNum });
  }

  function handleMarkAsOngoing() {
    if (tokenDialog.tokenNum === null) return;
    if (blockedInDialog()) return;
    const calledNum = tokenDialog.tokenNum;

    // If there's already an ongoing token (orange), show prescription first
    // then proceed to regulate after prescription is done/skipped
    const ongoingToken = Object.entries(statuses).find(([, s]) => s === "orange")?.[0];
    if (ongoingToken && hasPharmacy) {
      setCompletionMode("normal");
      setShowPrescription(true);
      // Store the next token to call after prescription
      (window as any)._pendingRegulateToken = calledNum;
      setTokenDialog({ open: false, tokenNum: Number(ongoingToken) });
      return;
    }

    proceedWithRegulate(calledNum);
  }

  function proceedWithRegulate(calledNum: number) {
    regulateToken(sessionId, calledNum);
    const nextRed = Object.entries(statuses)
      .filter(([n, s]) => s === "red" && Number(n) !== calledNum)
      .map(([n]) => Number(n))
      .sort((a, b) => a - b)[0] ?? null;
    if (nextRed !== null) {
      toast.success(
        `Token #${calledNum} is now with the doctor 🟠 — Token #${nextRed} please get ready 🟡`,
        { duration: 4000 }
      );
    } else {
      toast.success(`Token #${calledNum} is now with the doctor 🟠`);
    }
    setTokenDialog({ open: false, tokenNum: null });
  }

  function handleMarkCompleted() {
    if (blockedInDialog()) return;
    const doneNum = tokenDialog.tokenNum;
    completeCurrentToken(sessionId);
    // Find next queued token (yellow or next red) to notify
    const nextUp = state => {
      const s = state?.tokenStatuses ?? statuses;
      return Object.entries(s)
        .filter(([n, st]) => (st === "yellow" || st === "red") && Number(n) !== doneNum)
        .map(([n]) => Number(n))
        .sort((a, b) => a - b)[0] ?? null;
    };
    const nextToken = nextUp(null);
    if (nextToken !== null) {
      toast.success(
        `Token #${doneNum} completed ✓ — Next patient: Token #${nextToken} 🔔`,
        { duration: 4000 }
      );
    } else {
      toast.success(`Token #${doneNum} consultation completed ✓`);
    }
    setTokenDialog({ open: false, tokenNum: null });
  }

  function handleSkipToken() {
    if (blockedInDialog()) return;
    const skippedNum = tokenDialog.tokenNum;
    // Pass the explicit token number so backend marks THIS token as unvisited
    // even if it was never set to "ongoing" (currentToken would be null otherwise)
    skipToken(sessionId, skippedNum !== null ? skippedNum : undefined);
    // Find next red token to notify who is now "next up"
    const nextRed = Object.entries(statuses)
      .filter(([n, s]) => s === "red" && Number(n) !== skippedNum)
      .map(([n]) => Number(n))
      .sort((a, b) => a - b)[0] ?? null;
    if (nextRed !== null) {
      toast.success(
        `Token #${skippedNum} marked unavailable — Next up: Token #${nextRed} 🔔`,
        { duration: 4000 }
      );
    } else {
      toast.success(`Token #${skippedNum} marked unavailable.`);
    }
    setTokenDialog({ open: false, tokenNum: null });
  }

  function handleCompleteSkipped() {
    if (tokenDialog.tokenNum === null) return;
    completeSkippedToken(sessionId, tokenDialog.tokenNum);
    toast.success(`Token #${tokenDialog.tokenNum} marked as completed`);
    setTokenDialog({ open: false, tokenNum: null });
  }

  // Shift every waiting patient of the current session to a later session, then move on to it
  async function carryWaitingTo(target: SessionType) {
    const sessionLabel = getSessionLabel(regSession, doctor?.sessionTimings);
    const targetLabel = getSessionLabel(target, doctor?.sessionTimings);
    const moved = waitingTokens;
    try {
      await closeSession(sessionId, "", target);
      await refreshFromStorage();
      toast.success(
        `${moved} waiting patient${moved === 1 ? "" : "s"} moved to ${targetLabel}. They have been notified.`,
      );
      setRegSession(target);
      setSessionActionResult({ type: "ended", session: sessionLabel });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not shift the patients");
    }
  }

  async function handleCloseSession(reasonOverride?: unknown) {
    const sessionLabel = getSessionLabel(regSession, doctor?.sessionTimings);
    if (carryMode && carryTarget) {
      const moved = waitingTokens;
      try {
        await closeSession(sessionId, "", carryTarget);
        await refreshFromStorage();
        toast.success(
          `${moved} waiting patient${moved === 1 ? "" : "s"} moved to ${carryTargetLabel}. They have been notified.`,
        );
        setCloseReason("");
        setRegSession(carryTarget);
        setSessionActionResult({ type: "ended", session: sessionLabel });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not carry the patients over");
      }
      return;
    }
    closeSession(sessionId, (typeof reasonOverride === "string" ? reasonOverride : closeReason).trim());
    toast.success(
      "Session closed. Patients have been notified and refunds will be processed for paid tokens.",
    );
    setCloseReason("");
    const next = visibleSessions.find((s) => s !== regSession);
    if (next) setRegSession(next as SessionType);
    setSessionActionResult({ type: "ended", session: sessionLabel });
  }

  function handleCancelSession() {
    const sessionLabel = getSessionLabel(regSession, doctor?.sessionTimings);
    cancelSession(doctor.id, regDate, regSession);
    toast.success("Session cancelled. Patients will be notified.");
    const next = visibleSessions.find((s) => s !== regSession);
    if (next) setRegSession(next as SessionType);
    setSessionActionResult({ type: "cancelled", session: sessionLabel });
  }

  function openPriorityDialog(slotIndex: number) {
    if (blockedByBreak({ type: "priority", slotIndex })) return;
    openPriorityDialogNow(slotIndex);
  }

  function openPriorityDialogNow(slotIndex: number) {
    const existing = tokenState?.prioritySlots?.[slotIndex] ?? {
      label: `Priority Slot P${slotIndex}`,
      status: "waiting" as const,
    };
    setPriorityDialog({ open: true, index: slotIndex, slot: existing });
  }

  function handlePriorityUpdate(status: PrioritySlotState["status"]) {
    if (!priorityDialog.slot) return;
    setPrioritySlot(sessionId, priorityDialog.index, {
      ...priorityDialog.slot,
      status,
    });
    setPriorityDialog({ open: false, index: 0, slot: null });
  }

  const maxTokens = (() => {
    const sc = (doctor as any)?.scheduleConfig;
    if (sc && regDate && regSession) {
      const dow = new Date(regDate + "T00:00:00").getDay();
      const dayType = dow === 0 || dow === 6 ? "weekend" : "weekday";
      const entry = sc[dayType]?.[regSession];
      const count = typeof entry === "object" ? entry?.count : entry;
      if (count !== undefined && count !== null && Number.isFinite(Number(count))) return Number(count);
    }
    return doctor?.tokensPerSession ?? 20;
  })();
  const walkInInterval = doctor?.walkInInterval && doctor.walkInInterval > 0 ? doctor.walkInInterval : 5;

  function renderTokenGrid() {
    const elements: React.ReactNode[] = [];
    // Tokens whose patients have told us they're running late
    const bookingByToken = new Map<number, string>();
    for (const bk of getBookingsForSession(sessionId)) {
      if (bk.status !== "cancelled") bookingByToken.set(bk.tokenNumber, bk.id);
    }
    const arrivalRing = (n: number, st: TokenStatus) => {
      const bid = bookingByToken.get(n);
      if (!bid || !foInfo[bid]) return "";
      if (foInfo[bid].checked_in_at) return "ring-2 ring-emerald-500 ring-offset-1";
      return st === "red" || st === "yellow" ? "ring-2 ring-red-400 ring-offset-1" : "";
    };
    const lateTokens = new Set<number>(
      getBookingsForSession(sessionId)
        .filter((b) => b.lateFlag && b.status === "confirmed")
        .map((b) => b.tokenNumber),
    );
    for (let n = 1; n <= maxTokens; n++) {
      const st: TokenStatus = (statuses[n] as TokenStatus) ?? "white";
      const isClickable =
        (st === "red" ||
          st === "yellow" ||
          st === "orange" ||
          st === "unvisited") &&
        !isClosed &&
        isSessionAccessibleNow;
      elements.push(
        <button
          key={n}
          className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center text-sm font-semibold border-2 transition-all select-none ${
            TOKEN_CLASSES[st] ?? "token-white"
          } ${isClickable ? "cursor-pointer hover:scale-110" : ""} ${arrivalRing(n, st)} ${
            st === "orange" ? "scale-110 shadow-lg" : ""
          }`}
          type="button"
          disabled={!isClickable}
          onClick={() => handleTokenClick(n)}
          title={
            st === "orange"
              ? "Currently seeing — click to act"
              : st === "yellow"
                ? "Next up — click to call"
                : st === "green"
                  ? "Done"
                  : st === "red"
                    ? "Click to call"
                    : "Available"
          }
          data-ocid={`tokens.item.${n}`}
        >
          {n}
          {bookingByToken.get(n) && <FollowUpMark corner bookingId={bookingByToken.get(n) as string} />}
          {lateTokens.has(n) && (st === "red" || st === "yellow") && (
            <span
              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow ring-2 ring-white"
              title="Patient is running late"
            >
              <Clock className="w-3 h-3" />
            </span>
          )}
        </button>,
      );
      if (false && n % walkInInterval === 0 && n <= maxTokens) {
        const slotIndex = n / walkInInterval;
        const ps = tokenState?.prioritySlots?.[slotIndex] ?? {
          label: `Priority Slot P${slotIndex}`,
          status: "waiting" as const,
        };
        elements.push(
          <div key={`ps_${slotIndex}`} className="col-span-5 sm:col-span-10 mt-1">
            <button
              type="button"
              className={`w-full py-2.5 px-4 rounded-xl border-2 border-dashed text-xs font-semibold text-left flex items-center justify-between transition-all ${
                PRIORITY_STATUS_CLASSES[ps.status]
              }`}
              onClick={() => openPriorityDialog(slotIndex)}
              data-ocid="tokens.toggle"
            >
              <span className="truncate mr-2">
                ⚡ Walk-in Patient Slot W{slotIndex}
              </span>
              <Badge
                className={`text-[10px] border-0 shrink-0 ${
                  ps.status === "completed"
                    ? "bg-green-200 text-green-800"
                    : ps.status === "ongoing"
                      ? "bg-orange-200 text-orange-800"
                      : "bg-blue-200 text-blue-800"
                }`}
              >
                {ps.status === "completed"
                  ? "Completed"
                  : ps.status === "ongoing"
                    ? "Ongoing"
                    : "Waiting"}
              </Badge>
            </button>
          </div>,
        );
      }
    }
    return elements;
  }

  const currentDoctor = doctors.find((d) => d.id === doctorUser.doctorId);

  const nurseDate = (when: string) => {
    const d = new Date();
    if (when === "tomorrow") d.setDate(d.getDate() + 1);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  const nurseApi = {
    counts: () => {
      const v = Object.values(statuses) as string[];
      const n = (s: string) => v.filter((x) => x === s).length;
      const waiting = n("red") + n("yellow");
      const ongoing = n("orange");
      const seen = n("green");
      return { arrived: waiting + ongoing + seen, waiting, ongoing, seen, skipped: n("unvisited") };
    },
    nextToken: (): number | null => {
      if (isClosed || cancelled || regDate !== todayStr) return null;
      return Object.entries(statuses)
        .filter(([, s]) => s === "red" || s === "yellow")
        .map(([k]) => Number(k))
        .sort((a, b) => a - b)[0] ?? null;
    },
    ongoingToken: (): number | null => {
      const e = Object.entries(statuses).find(([, s]) => s === "orange");
      return e ? Number(e[0]) : null;
    },
    nameOf: (num: number): string =>
      getBookingsForSession(sessionId).find((b) => b.tokenNumber === num)?.patientName || "",
    call: (num: number) => proceedWithRegulate(num),
    blocked: (): string | null => {
      if (!doctor) return "Your profile is not loaded yet.";
      if (isClosed || cancelled) return "This session is closed.";
      if (breakState?.onBreak) return "You are on break. Resume consultation first.";
      if (!isSessionAccessibleNow) return "This session is not open for regulating yet.";
      return null;
    },
    canCall: (num: number): boolean => ["red", "yellow", "unvisited"].includes(String((statuses as any)[num])),
    canSkip: (num: number): boolean => ["red", "yellow", "orange"].includes(String((statuses as any)[num])),
    skip: (num: number) => {
      skipToken(sessionId, num);
      toast.success(`Token #${num} marked unavailable.`);
    },
    complete: (): string => {
      const e = Object.entries(statuses).find(([, st]) => st === "orange");
      if (!e) return "No patient is with you.";
      const num = Number(e[0]);
      if (hasPharmacy) {
        setTokenDialog({ open: false, tokenNum: num });
        setCompletionMode("normal");
        setNurseAuto(true);
        setShowPrescription(true);
        return "Token " + num + ". Please give the prescription first.";
      }
      completeCurrentToken(sessionId);
      toast.success(`Token #${num} consultation completed`);
      return "Token " + num + " completed.";
    },
    sessionLabel: (): string => getSessionLabel(regSession, doctor?.sessionTimings),
    previous: () => {
      if (!doctor) return null;
      const prev = (doctor.sessions as string[])
        .filter((x) => sessionStartMinutes(x) < sessionStartMinutes(regSession))
        .sort((a, b) => sessionStartMinutes(b) - sessionStartMinutes(a))[0];
      if (!prev) return null;
      const v = Object.values(tokenStates[makeSessionId(doctor.id, regDate, prev)]?.tokenStatuses ?? {}) as string[];
      const n = (x: string) => v.filter((y) => y === x).length;
      return {
        label: getSessionLabel(prev as SessionType, doctor.sessionTimings),
        seen: n("green"), waiting: n("red") + n("yellow"), ongoing: n("orange"), skipped: n("unvisited"),
      };
    },
    day: () => {
      const tot = { seen: 0, waiting: 0, ongoing: 0, skipped: 0 };
      if (!doctor) return tot;
      for (const x of doctor.sessions as string[]) {
        const v = Object.values(tokenStates[makeSessionId(doctor.id, regDate, x)]?.tokenStatuses ?? {}) as string[];
        const n = (y: string) => v.filter((z) => z === y).length;
        tot.seen += n("green"); tot.waiting += n("red") + n("yellow"); tot.ongoing += n("orange"); tot.skipped += n("unvisited");
      }
      return tot;
    },
    closeInfo: () => ({ waiting: waitingTokens, carryLabel: carryMode ? carryTargetLabel : "" }),
    closeSession: (reason: string) => { void handleCloseSession(reason); },
    breakOn: (): boolean => !!breakState?.onBreak,
    breakStart: async (reason: string, minutes?: number): Promise<string> => {
      if (breakState?.onBreak) return "You are already on a break.";
      if (Object.values(statuses).some((s) => s === "orange")) return "A patient is with you. Complete the consultation first.";
      try {
        const r = await startBreakNow(reason, minutes, breakState?.version);
        const a = r.data.availability;
        if (a) setBreakState({ onBreak: a.status === "on_break", version: a.version });
        setBreakRefresh((n) => n + 1);
        void refreshFromStorage();
        return r.ok ? "Break started" + (minutes ? " for " + minutes + " minutes" : "") + ". Patients are being notified." : (r.data.error || "Could not start the break.");
      } catch { return "No connection. Could not start the break."; }
    },
    breakExtend: async (minutes: number): Promise<string> => {
      if (!breakState?.onBreak) return "You are not on a break.";
      try {
        const r = await extendBreakNow(minutes, breakState?.version);
        const a = r.data.availability;
        if (a) setBreakState({ onBreak: a.status === "on_break", version: a.version });
        setBreakRefresh((n) => n + 1);
        return r.ok ? "Break extended by " + minutes + " minutes." : (r.data.error || "Could not extend the break.");
      } catch { return "No connection. Could not extend the break."; }
    },
    breakResume: async (): Promise<string> => {
      if (!breakState?.onBreak) return "You are not on a break.";
      try {
        const r = await resumeBreakNow(breakState?.version);
        const a = r.data.availability;
        if (a) setBreakState({ onBreak: a.status === "on_break", version: a.version });
        setBreakRefresh((n) => n + 1);
        void refreshFromStorage();
        return r.ok ? "Consultation resumed. Patients are being notified." : (r.data.error || "Could not resume.");
      } catch { return "No connection. Could not resume."; }
    },
    tabs: () => doctorNavItems.filter((x) => x.key !== "staff" && !x.key.startsWith("x:")).map((x) => ({ key: x.key, label: x.label })),
    sessionNames: (): string[] => (doctor ? (doctor.sessions as string[]) : []),
    leaveBooked: (when: string, sess: string): number => {
      if (!doctor) return 0;
      return (getBookingsForSession(makeSessionId(doctor.id, nurseDate(when), sess)) as any[]).filter((b) => b.status === "confirmed").length;
    },
    leaveMark: async (when: string, sess: string): Promise<string> => {
      if (!doctor) return "Your profile is not loaded yet.";
      const ds = nurseDate(when);
      const cnt = (getBookingsForSession(makeSessionId(doctor.id, ds, sess)) as any[]).filter((b) => b.status === "confirmed").length;
      try {
        await nurseLeavesApi.mark({ date: ds, session: sess, reason: undefined, confirm: cnt > 0 });
        void refreshFromStorage();
        return "Leave marked for " + when + " " + sess + ".";
      } catch (e) {
        return e instanceof Error ? e.message : "Could not mark leave.";
      }
    },
    prescribe: (): string => {
      const e = Object.entries(statuses).find(([, s]) => s === "orange");
      if (!e) return "No patient is with you. Say call the next patient first.";
      if (!hasPharmacy) return "Prescriptions are not enabled for this hospital.";
      setTokenDialog({ open: false, tokenNum: Number(e[0]) });
      setCompletionMode("normal");
      setNurseAuto(true);
      setShowPrescription(true);
      return "Token " + e[0] + ". Go ahead.";
    },
  };

  const doctorNavItems = [
    { key: "regulator", label: "Regulator", icon: Activity },
    { key: "livetokens", label: "Live", icon: Clock },
    { key: "profile", label: "Profile", icon: User },
    { key: "followups", label: "Follow-ups", icon: Bell },
    { key: "leaves", label: "Session Leave", icon: CalendarOff },
    { key: "presets", label: "Presets", icon: ClipboardList },
    { key: "nurse", label: "Nurse", icon: NurseMic },
    { key: "intakevitals", label: "Intake Vitals", icon: Activity },
    ...(staffEnabled ? [{ key: "staff", label: "Staff Management", icon: StaffIcon }] : []),
    ...extraNav.map((n) => ({ key: n.key, label: n.label, icon: n.icon })),
  ];

  return (
    <div className="flex min-h-screen bg-background">
      {/* Doctor sidebar (desktop) */}
      <aside className={`${sidebarOpen ? "flex" : "hidden"} w-[72px] md:w-64 bg-admin-sidebar text-admin-sidebar-fg flex-col shrink-0 sticky top-0 self-start h-screen`}>
        <div className="px-2 py-5 md:px-6 border-b border-white/10">
          <div className="flex items-center justify-center md:justify-start gap-3">
            <div className="w-9 h-9 rounded-full bg-teal-500 flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0 hidden md:block">
              <p className="font-bold text-white text-sm truncate">{doctor?.name}</p>
              <p className="text-[10px] text-white/50 uppercase tracking-wider">Doctor Console</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 px-1.5 md:px-3 py-4 space-y-1 overflow-y-auto">
          {doctorNavItems.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              data-ocid="doctor.tab"
              onClick={() => goDoctorTab(key)}
              className={`w-full flex flex-col md:flex-row items-center gap-1 md:gap-3 px-1 md:px-3 py-2 md:py-2.5 rounded-lg text-[10px] md:text-sm leading-tight text-center md:text-left font-medium transition-colors ${
                activeTab === key ? "bg-sky-400/25 text-white" : "text-white/60 hover:bg-white/10 hover:text-white/90"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="break-words max-w-full">{label}</span>
            </button>
          ))}
        </nav>
        <div className="shrink-0 border-t border-white/10 px-1.5 md:px-3 py-3 space-y-2">
          <div className="hidden md:flex items-center gap-2 px-3 min-w-0">
            <User className="w-4 h-4 text-white/50 shrink-0" />
            <span className="text-sm text-white/80 truncate">{doctor?.name}</span>
          </div>
          <ThemeToggle className="w-full mb-2" />
          <button
            type="button"
            data-ocid="nav.logout_button"
            title="Logout"
            aria-label="Logout"
            onClick={doctorLogout}
            className="w-full flex flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-3 px-1 md:px-3 py-2 md:py-2.5 rounded-lg text-[10px] md:text-sm font-medium text-white/70 hover:bg-red-500/20 hover:text-red-300 transition-colors"
          >
            <LogoutIcon className="w-4 h-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
            <div className="md:hidden px-3 pt-3">
        <button
          type="button"
          aria-label={sidebarOpen ? "Hide menu" : "Show menu"}
          title={sidebarOpen ? "Hide menu" : "Show menu"}
          onClick={() => window.dispatchEvent(new Event("doctor-sidebar-toggle"))}
          className="w-9 h-9 rounded-md bg-teal-600/90 flex flex-col items-center justify-center gap-[5px]"
        >
          <span className="block w-5 h-0.5 bg-white/70 rounded" />
          <span className="block w-5 h-0.5 bg-white/70 rounded" />
          <span className="block w-5 h-0.5 bg-white/70 rounded" />
        </button>
      </div>

      <div className={`${sidebarOpen ? "max-w-5xl mx-auto px-3 sm:px-4" : "w-full px-3 sm:px-6"} py-6 sm:py-8`}>
      {/* Title card */}
      <div className="mb-6">
        <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
          Token Control Panel
        </h2>
        <p className="text-gray-500 text-sm mt-1">
          Manage live patient queue — {doctor?.name} ·{" "}
          {currentDoctor?.specialty}
        </p>
      </div>

      {/* ── Doctor Patient Export Banner ── */}
      <DoctorExportBanner token={localStorage.getItem("db_jwt") ?? ""} />
      <MonthlyArchiveBanner base="/api/doctor" who="doctor" onCleared={() => window.location.reload()} />

      <Tabs
        value={activeTab}
        onValueChange={goDoctorTab}
        className="w-full"
      >

      

        {/* Token Regulator Tab */}

      <TabsContent value="regulator">
          <div className="space-y-6">

            {/* ── Current Position shown to patients ── */}
            <Card className="border border-gray-100 shadow-sm">
              <CardContent className="p-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                  Current Position Shown to Patients
                </p>
                <p className="text-sm text-gray-500 mb-3">
                  Update the live status patients see before you regulate tokens.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                  <Select
                    value={doctorStatusOverride}
                    onValueChange={setDoctorStatusOverride}
                  >
                    <SelectTrigger className="w-full sm:w-56">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DOCTOR_STATUS_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    className="bg-teal-700 hover:bg-teal-800 text-white gap-1.5 shrink-0"
                    onClick={handleSaveDoctorStatus}
                  >
                    <Save className="w-3.5 h-3.5" /> Save Current Position
                  </Button>
                </div>
                {/* Live preview */}
                {doctorStatusOverride && doctorStatusOverride !== "not_yet_arrived" && (
                  <div className="mt-4 border border-red-200 bg-red-50 rounded-xl p-3">
                    <p className="text-xs font-bold text-red-500 uppercase tracking-wider mb-1">Live Preview</p>
                    <p className="text-sm font-bold text-red-700">
                      {DOCTOR_STATUS_OPTIONS.find(o => o.value === doctorStatusOverride)?.preview}
                    </p>
                    <p className="text-xs text-red-500 mt-0.5">
                      {DOCTOR_STATUS_OPTIONS.find(o => o.value === doctorStatusOverride)?.detail}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* ── Break Management ── */}
            <BreakManagementCard
                doctorId={doctor?.id}
                onChanged={() => { void refreshFromStorage(); }}
                onAvailabilityChange={setBreakState}
                refreshSignal={breakRefresh}
              />

            {/* Session selectors */}
            <Card className="border border-gray-100 shadow-sm">
              <CardContent className="p-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                  <div className="space-y-1">
                    <Label className="text-xs text-gray-500">Date</Label>
                    <Select value={regDate} onValueChange={setRegDate}>
                      <SelectTrigger
                        className="w-full sm:w-44"
                        data-ocid="doctor.select"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {availableDates.map((d) => (
                          <SelectItem key={d} value={d}>
                            {new Date(`${d}T00:00:00`).toLocaleDateString(
                              "en-IN",
                              {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                              },
                            )}
                            {d === today ? " (Today)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-gray-500">Session</Label>
                    <Select
                      value={regSession}
                      onValueChange={(v) => {
                        // Moving on to a later session while patients are still waiting here -> warn first
                        if (
                          v !== regSession &&
                          regDate === today &&
                          !isClosed &&
                          !cancelled &&
                          isPastScheduledEnd(regDate, regSession) &&
                          waitingTokens > 0 &&
                          sessionStartMinutes(v) > sessionStartMinutes(regSession)
                        ) {
                          setSwitchPrompt(v as SessionType);
                          return;
                        }
                        setRegSession(v as SessionType);
                      }}
                    >
                      <SelectTrigger
                        className="w-full sm:w-72 [&>span]:truncate"
                        data-ocid="doctor.select"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {visibleSessions.map((s) => (
                          <SelectItem key={s} value={s}>
                            {getSessionLabel(s, doctor?.sessionTimings)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:ml-auto">
                    {cancelled ? (
                      <span className="bg-red-100 text-red-700 text-xs font-medium px-3 py-1.5 rounded-full">
                        Session Cancelled
                      </span>
                    ) : isClosed ? (
                      <span className="bg-gray-100 text-gray-600 text-xs font-medium px-3 py-1.5 rounded-full">
                        Session Closed
                      </span>
                    ) : regDate > today ? (
                      <span className="bg-blue-100 text-blue-700 text-xs font-medium px-3 py-1.5 rounded-full">
                        Upcoming
                      </span>
                    ) : !isSessionAccessibleNow ? (
                      <span className="bg-yellow-100 text-yellow-700 text-xs font-medium px-3 py-1.5 rounded-full">
                        Not Started Yet
                      </span>
                    ) : overrunPending > 0 ? (
                      <span className="bg-amber-100 text-amber-800 text-xs font-medium px-3 py-1.5 rounded-full">
                        Past scheduled time - {overrunPending} waiting
                      </span>
                    ) : (
                      <span className="bg-green-100 text-green-700 text-xs font-medium px-3 py-1.5 rounded-full">
                        Session Active
                      </span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Token Grid Card */}
            <Card className="border border-gray-100 shadow-sm">
              <CardHeader>
                <div className="flex flex-col gap-3">
                  <CardTitle className="text-base">
                    <Clock className="w-4 h-4 inline mr-2 text-teal-500" />
                    {getSessionLabel(regSession, doctor?.sessionTimings)} —{" "}
                    {new Date(`${regDate}T00:00:00`).toLocaleDateString(
                      "en-IN",
                      {
                        day: "numeric",
                        month: "long",
                      },
                    )}
                  </CardTitle>
                  {overrunPending > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                      <div className="flex items-center gap-2 text-sm text-amber-900">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                        <span>
                          <b>{overrunPending} patient{overrunPending === 1 ? "" : "s"} waiting</b>
                          {" · session time is over"}
                        </span>
                      </div>
                      {carryTarget &&
                        waitingTokens > 0 &&
                        isSessionAccessibleForRegulator(regDate, carryTarget, doctor?.sessionTimings) && (
                          <Button
                            size="sm"
                            className="bg-teal-700 hover:bg-teal-800 text-white"
                            onClick={() => setSwitchPrompt(carryTarget)}
                          >
                            Start {capName(carryTarget)}
                          </Button>
                        )}
                    </div>
                  )}
                  <AlertDialog
                    open={switchPrompt !== null}
                    onOpenChange={(v) => { if (!v) setSwitchPrompt(null); }}
                  >
                    <AlertDialogContent data-ocid="tokens.dialog">
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          {waitingTokens} patient{waitingTokens === 1 ? "" : "s"} still waiting
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          Shift to {capName(switchPrompt)}, or continue {capName(regSession)}?
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Continue {capName(regSession)}</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => {
                            const t = switchPrompt;
                            if (t) void carryWaitingTo(t);
                          }}
                        >
                          Shift to {capName(switchPrompt)}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                  <div className="flex flex-wrap items-center gap-2">
                    {/* End Session: only when session is accessible now */}
                    {!isClosed && !cancelled && isSessionAccessibleNow && (
                      <AlertDialog onOpenChange={(v) => { if (!v) setCloseReason(""); setCarryChoice("carry"); }}>
                        <AlertDialogTrigger asChild>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-red-300 text-red-600 hover:bg-red-50 flex-1 sm:flex-none"
                            data-ocid="tokens.close_button"
                          >
                            <XCircle className="w-3.5 h-3.5 mr-1.5" />
                            End Session
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent data-ocid="tokens.dialog">
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              Close This Session?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              {carryMode ? (
                                <>
                                  The {waitingTokens} waiting patient(s) will move to the {carryTargetLabel} session
                                  with new token numbers. They are notified.
                                </>
                              ) : (
                                <>
                                  {pendingCountFor(regDate, regSession) > 0 && (
                                    <span className="block font-semibold text-red-600 mb-1">
                                      {pendingCountFor(regDate, regSession)} patient(s) are still waiting and will be marked unvisited.
                                    </span>
                                  )}
                                  All remaining booked tokens will be marked as
                                  unvisited. This cannot be
                                  undone.
                                </>
                              )}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          {carryTarget && waitingTokens > 0 && (
                            <div className="space-y-2 py-1">
                              <p className="text-sm font-medium">
                                What should happen to the {waitingTokens} waiting patient(s)?
                              </p>
                              <label className="flex items-start gap-2 rounded-lg border p-3 cursor-pointer text-sm">
                                <input
                                  type="radio"
                                  name="carry-choice"
                                  className="mt-1"
                                  checked={carryChoice === "carry"}
                                  onChange={() => setCarryChoice("carry")}
                                />
                                <span>
                                  <b>Carry over to {carryTargetLabel}</b>
                                  <br />
                                  <span className="text-gray-500">
                                    They get new tokens at the end of that queue, and are notified.
                                  </span>
                                </span>
                              </label>
                              <label className="flex items-start gap-2 rounded-lg border p-3 cursor-pointer text-sm">
                                <input
                                  type="radio"
                                  name="carry-choice"
                                  className="mt-1"
                                  checked={carryChoice === "skip"}
                                  onChange={() => setCarryChoice("skip")}
                                />
                                <span>
                                  <b>End and mark unvisited</b>
                                  <br />
                                  <span className="text-gray-500">
                                    They are told the session ended early (reason required).
                                  </span>
                                </span>
                              </label>
                            </div>
                          )}
                          <div className={"space-y-1.5 py-1" + (carryMode ? " hidden" : "")}>
                            <Label htmlFor="close-reason">
                              Reason for ending early <span className="text-red-500">*</span>
                            </Label>
                            <Textarea
                              id="close-reason"
                              placeholder="e.g. Medical emergency, unwell, called away suddenly..."
                              value={closeReason}
                              onChange={(e) => setCloseReason(e.target.value)}
                              rows={3}
                            />
                            <p className="text-xs text-gray-500">
                              This will be shown to patients who weren't seen today.
                            </p>
                          </div>
                          <AlertDialogFooter>
                            <AlertDialogCancel data-ocid="tokens.cancel_button">
                              Cancel
                            </AlertDialogCancel>
                            <AlertDialogAction
                              onClick={handleCloseSession}
                              disabled={!carryMode && !closeReason.trim()}
                              data-ocid="tokens.confirm_button"
                            >
                              {carryMode ? "Close & Carry Over Patients" : "Close Session"}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                    {/* Cancel Session: for future dates or today's sessions before start time */}
                    {canCancelSession && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-red-300 text-red-600 hover:bg-red-50 flex-1 sm:flex-none"
                            data-ocid="tokens.delete_button"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 mr-1.5" />
                            Cancel Session
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent data-ocid="tokens.dialog">
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              Cancel This Session?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              This will cancel the{" "}
                              {getSessionLabel(
                                regSession,
                                doctor?.sessionTimings,
                              )}{" "}
                              session on {regDate}. All booked patients will be
                              refunded.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel data-ocid="tokens.cancel_button">
                              Keep Session
                            </AlertDialogCancel>
                            <AlertDialogAction
                              onClick={handleCancelSession}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              data-ocid="tokens.confirm_button"
                            >
                              Cancel Session
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {cancelled ? (
                  <div className="py-10 text-center">
                    <AlertTriangle className="w-8 h-8 text-red-400 mx-auto mb-2" />
                    <p className="text-gray-500 text-sm">
                      This session has been cancelled.
                    </p>
                  </div>
                ) : regDate > today ? (
                  /* Future date — show token grid behind transparent lock overlay */
                  <div className="relative">
                    {/* Token grid — visible but non-interactive */}
                    <div className="pointer-events-none select-none opacity-40">
                      <div className="flex flex-wrap gap-3 mb-4">
                        {([["#fff","Available"],["#ef4444","Booked"]] as [string,string][]).map(([color,label]) => (
                          <div key={label} className="flex items-center gap-1.5">
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: color }} />
                            <span className="text-xs text-gray-500">{label}</span>
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-5 sm:grid-cols-10 gap-3">
                        {renderTokenGrid()}
                      </div>
                    </div>
                    {/* Transparent lock overlay */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-white/70 backdrop-blur-[2px]">
                      <div className="bg-white/90 border border-blue-100 rounded-2xl px-6 py-5 text-center shadow-sm max-w-xs">
                        <Lock className="w-8 h-8 text-blue-300 mx-auto mb-2" />
                        <p className="text-gray-700 font-semibold text-sm">
                          Session Not Yet Started
                        </p>
                        <p className="text-gray-500 text-xs mt-1">
                          Scheduled for{" "}
                          {new Date(`${regDate}T00:00:00`).toLocaleDateString("en-IN",
                            { weekday: "long", day: "numeric", month: "long" }
                          )}
                          {" "}at {getSessionStartTime(regSession)}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : !isSessionAccessibleNow && !isClosed ? (
                  /* Today but session hasn't started — show grid behind transparent lock */
                  <div className="relative">
                    {/* Token grid — visible but non-interactive */}
                    <div className="pointer-events-none select-none opacity-40">
                      <div className="flex flex-wrap gap-3 mb-4">
                        {([["#fff","Available"],["#ef4444","Booked"]] as [string,string][]).map(([color,label]) => (
                          <div key={label} className="flex items-center gap-1.5">
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: color }} />
                            <span className="text-xs text-gray-500">{label}</span>
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-5 sm:grid-cols-10 gap-3">
                        {renderTokenGrid()}
                      </div>
                    </div>
                    {/* Transparent lock overlay with Start Session Now button */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-white/70 backdrop-blur-[2px]">
                      <div className="bg-white/90 border border-yellow-100 rounded-2xl px-6 py-5 text-center shadow-sm max-w-xs">
                        <Lock className="w-8 h-8 text-yellow-400 mx-auto mb-2" />
                        <p className="text-gray-700 font-semibold text-sm">
                          Session Starts at {getSessionStartTime(regSession)}
                        </p>
                        <p className="text-gray-500 text-xs mt-1">
                          Unlocks 30 min before start. You can see booked tokens above.
                        </p>
                        <Button
                          size="sm"
                          className="mt-3 bg-teal-700 hover:bg-teal-800 text-white px-4 text-xs"
                          onClick={() => {
                            toast.success("Session unlocked — you can now regulate tokens.");
                          }}
                        >
                          <Activity className="w-3.5 h-3.5 mr-1.5" />
                          Start Session Now
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-3 mb-4">
                      {(
                        [
                          ["#fff", "Available"],
                          ["#ef4444", "Booked"],
                          ["#f97316", "Ongoing"],
                          ["#22c55e", "Done"],
                          ["#7c3aed", "Skipped"],
                        ] as [string, string][]
                      ).map(([color, label]) => (
                        <div key={label} className="flex items-center gap-1.5">
                          <div
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                          <span className="text-xs text-gray-500">{label}</span>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-3">
                      {renderTokenGrid()}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Profile Tab */}
        {/* ── Live Tokens Tab ── */}

      <TabsContent value="livetokens">
          <Card className="border border-gray-100 shadow-sm">
            <CardContent className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div>
                  <p className="font-semibold text-gray-900">All patients in one view</p>
                  <p className="text-xs text-gray-500 mt-0.5">Switch between patients who are waiting and patients who already visited.</p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setLiveTokensView("tovisit")}
                    className={`px-4 py-1.5 rounded-full text-sm font-medium border transition ${liveTokensView === "tovisit" ? "bg-white border-gray-300 text-gray-800 shadow-sm" : "border-transparent text-gray-500 hover:text-gray-600"}`}
                  >
                    To Visit ({liveToVisit.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveTokensView("visited")}
                    className={`px-4 py-1.5 rounded-full text-sm font-medium border transition ${liveTokensView === "visited" ? "bg-white border-gray-300 text-gray-800 shadow-sm" : "border-transparent text-gray-500 hover:text-gray-600"}`}
                  >
                    Visited ({liveVisited.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveTokensView("archived")}
                    className={`px-4 py-1.5 rounded-full text-sm font-medium border transition ${liveTokensView === "archived" ? "bg-white border-gray-300 text-gray-800 shadow-sm" : "border-transparent text-gray-500 hover:text-gray-600"}`}
                  >
                    Archived ({liveArchived.length})
                  </button>
                </div>
                {liveTokensView === "visited" && (
                  <button
                    type="button"
                    onClick={async () => {
                      const token = localStorage.getItem("db_jwt") ?? "";
                      const API = (import.meta.env.VITE_API_URL ?? "").replace(/\/api$/, "");
                      const r = await fetch(`${API}/api/doctor/exports/download-and-delete?range=today`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      if (r.status === 404) { alert("No patient records for today."); return; }
                      if (!r.ok) { alert("Export failed. Please try again."); return; }
                      const blob = await r.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `patients_today_${todayStr}.xlsx`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-4 py-1.5 rounded-full text-sm font-medium border border-teal-300 bg-teal-50 text-teal-700 hover:bg-teal-100 transition flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Download Today
                  </button>
                )}
                {liveTokensView === "archived" && (
                  <button
                    type="button"
                    onClick={async () => {
                      const token = localStorage.getItem("db_jwt") ?? "";
                      const API = (import.meta.env.VITE_API_URL ?? "").replace(/\/api$/, "");
                      const r = await fetch(`${API}/api/doctor/exports/download-and-delete`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      if (r.status === 404) { alert("No archived patient records found."); return; }
                      if (!r.ok) { alert("Export failed. Please try again."); return; }
                      const blob = await r.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = "all_patients_archive.xlsx";
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-4 py-1.5 rounded-full text-sm font-medium border border-purple-300 bg-purple-50 text-purple-700 hover:bg-purple-100 transition flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Download All Archive
                  </button>
                )}
              </div>

              {(liveTokensView === "tovisit" ? liveToVisit : liveTokensView === "visited" ? liveVisited : liveArchived).length === 0 ? (
                <div className="py-16 flex flex-col items-center gap-3 text-gray-500">
                  <Clock className="w-12 h-12" />
                  <p className="font-medium text-gray-500">No patients in this view</p>
                  <p className="text-xs">{liveTokensView === "visited" ? "Today's visited patients will appear here." : liveTokensView === "archived" ? "Past days' records will appear here." : "Switch to the other view or wait for bookings to appear."}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {(liveTokensView === "tovisit" ? liveToVisit : liveTokensView === "visited" ? liveVisited : liveArchived).map((b) => (
                    <div key={b.id} className={"flex items-center justify-between rounded-xl px-4 py-3 " + (b.status === "confirmed" && foInfo[b.id] ? (foInfo[b.id].checked_in_at ? "bg-emerald-50 border-2 border-emerald-500" : "bg-red-50 border-2 border-red-400") : "bg-gray-50 border border-gray-100")}>
                      <div>
                        <p className="font-semibold text-gray-900 text-sm flex items-center gap-1.5 flex-wrap">
                          {getBookingPatientName(b.patientName)}
                          {b.patientAge != null && (
                            <span className="font-normal text-gray-500"> · {b.patientAge} yrs</span>
                          )}
                          {b.status === "unvisited" && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 bg-red-50 border border-red-200 rounded-full px-2 py-0.5">
                              <XCircle className="w-3 h-3" /> Unvisited
                            </span>
                          )}
                          {b.lateFlag && b.status === "confirmed" && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                              ⏰ Running ~{b.lateEtaMinutes} min late
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1.5">
                          <Phone className="w-3 h-3 text-gray-500" />
                          {getBookingPhone(b.phone)}
                        </p>
                        {foInfo[b.id]?.checked_in_at && (
                          <p className="mt-1"><span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            Checked in {new Date(foInfo[b.id].checked_in_at as string).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                          </span></p>
                        )}
                        {foInfo[b.id]?.vitals && (
                          <p className="text-xs text-teal-700 bg-teal-50 border border-teal-100 rounded-md px-2 py-1 mt-1">{vitalsText(foInfo[b.id].vitals as Vitals)}</p>
                        )}
                        {foInfo[b.id]?.checked_in_at && !foInfo[b.id]?.vitals && (
                          <p className="mt-1"><span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-full px-2 py-0.5">&#9888; Vitals pending</span></p>
                        )}
                        <p className="text-xs text-gray-500 mt-0.5">{b.session} · {b.date}</p>
                        {b.complaint && <p className="text-xs text-gray-500 mt-0.5 italic line-clamp-2">📋 {b.complaint}</p>}
                        {b.patientId && (
                          <button
                            type="button"
                            onClick={() => setHistoryFor({ patientId: b.patientId, patientName: getBookingPatientName(b.patientName), bookingId: b.id })}
                            className="mt-1.5 text-xs font-medium text-teal-600 hover:text-teal-700"
                          >
                            View Full History &rarr;
                          </button>
                        )}
                      </div>
                      <div className="flex items-baseline gap-0.5 shrink-0 ml-3">
                        <span className="text-base font-bold text-teal-500">#</span>
                        <span className="text-2xl font-bold text-teal-600">{b.tokenNumber}</span>
                        <FollowUpMark bookingId={b.id} patientId={b.patientId} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

      {extraNav.map(n => (<TabsContent key={n.key} value={n.key}><ExtraPanel moduleKey={n.key.slice(2)} /></TabsContent>))}
        <TabsContent value="leaves">
            <div className="max-w-3xl">
              <SessionLeaveCard doctor={doctor} onChanged={() => { void refreshFromStorage(); }} />
            </div>
          </TabsContent>
          <TabsContent value="followups"><FollowUpsPanel /></TabsContent>
        {staffEnabled && <TabsContent value="staff"><StaffManagementPanel /></TabsContent>}
        <TabsContent value="presets">
        <PrescriptionPresetsManager doctor={doctor} />
      </TabsContent>

      <TabsContent value="nurse" forceMount className="data-[state=inactive]:hidden"><NurseTab onNavigate={goDoctorTab} nurse={nurseApi} busy={showPrescription} closed={isClosed || cancelled} activeTab={activeTab} /></TabsContent>
      <TabsContent value="intakevitals"><DoctorIntakeVitals /></TabsContent>
      <TabsContent value="profile">
          <div className="space-y-4">
            {/* PHOTO IDENTITY */}
            <div className="border border-gray-200 rounded-2xl p-5 bg-white shadow-sm">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                Photo Identity
              </p>
              <div className="flex items-center gap-5">
                {/* Avatar */}
                <div className="relative shrink-0">
                  {currentDoctor?.photo ? (
                    <img
                      src={currentDoctor.photo}
                      alt={currentDoctor.name}
                      className="w-20 h-20 rounded-2xl object-cover border-2 border-teal-100"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-2xl bg-teal-100 flex items-center justify-center border-2 border-teal-200">
                      <User className="w-9 h-9 text-teal-600" />
                    </div>
                  )}
                </div>
                {/* Identity info */}
                <div className="flex-1 min-w-0">
                  <p className="text-lg font-bold text-gray-900 truncate">
                    {currentDoctor?.name || profileForm.name || "Doctor Name"}
                  </p>
                  <p className="text-sm text-teal-600 font-medium mt-0.5">
                    {currentDoctor?.specialty ||
                      profileForm.specialty ||
                      "Specialty"}
                  </p>
                  <span className="inline-block mt-1.5 text-xs bg-gray-100 text-gray-500 px-2.5 py-1 rounded-full font-mono">
                    Code: {doctorUser.code}
                  </span>
                  <div className="mt-2">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                    <button
                      type="button"
                      className="flex items-center gap-1.5 text-sm text-teal-600 hover:text-teal-700 font-medium transition-colors"
                      onClick={() => photoInputRef.current?.click()}
                      data-ocid="profile.upload_button"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload new photo
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* PERSONAL DETAILS */}
            <div className="border border-gray-200 rounded-2xl p-5 bg-white shadow-sm">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                Personal Details
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="doc-name"
                    className="flex items-center gap-1.5 text-sm font-medium"
                  >
                    <User className="w-3.5 h-3.5 text-gray-500" /> Full Name
                  </Label>
                  <Input
                    id="doc-name"
                    value={profileForm.name}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, name: e.target.value }))
                    }
                    data-ocid="profile.input"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="doc-specialty"
                    className="flex items-center gap-1.5 text-sm font-medium"
                  >
                    <Activity className="w-3.5 h-3.5 text-gray-500" /> Specialty
                  </Label>
                  <Input
                    id="doc-specialty"
                    value={profileForm.specialty}
                    onChange={(e) =>
                      setProfileForm((p) => ({
                        ...p,
                        specialty: e.target.value,
                      }))
                    }
                    data-ocid="profile.input"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-fee">Consultation Fee (₹)</Label>
                  <Input id="doc-fee" type="number" min="0" inputMode="numeric" placeholder="e.g. 500"
                    value={profileForm.doctorFee}
                    onChange={(e) => setProfileForm((prev) => ({ ...prev, doctorFee: e.target.value }))} />
                  <p className="text-xs text-gray-500">Shown in bold to patients on your card. Online booking payment is unaffected.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-phone" className="flex items-center gap-1.5 text-sm font-medium">
                    <Phone className="w-3.5 h-3.5 text-gray-500" /> Phone Number
                  </Label>
                  <Input
                    id="doc-phone"
                    type="tel"
                    inputMode="tel"
                    value={profileForm.contactPhone}
                    onChange={(e) => setProfileForm((p) => ({ ...p, contactPhone: e.target.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").replace(/^[^6-9]+/, "").slice(0, 10) }))}
                    placeholder="Your registered phone number"
                    data-ocid="profile.input"
                  />
                  <p className="text-xs text-gray-500">Saved with the Save button below. Changing it does not change your login password.</p>
                </div>
                <DoctorLoginPassword />
              </div>
            </div>

            {/* SESSION SETTINGS */}
            <div className="border border-gray-200 rounded-2xl p-5 bg-white shadow-sm">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                Session Settings
              </p>
              <div className="grid grid-cols-1 gap-4 mb-5">
                <div className="space-y-1.5">
                  <Label htmlFor="doc-avg-minutes" className="text-sm font-medium">
                    Avg. time per patient (minutes)
                  </Label>
                  <Input
                    id="doc-avg-minutes"
                    type="number"
                    min={1}
                    max={60}
                    value={profileForm.avgMinutesPerPatient}
                    onChange={(e) =>
                      setProfileForm((p) => ({
                        ...p,
                        avgMinutesPerPatient: e.target.value,
                      }))
                    }
                    data-ocid="profile.input"
                  />
                  <p className="text-xs text-gray-500">
                    Used to show patients their estimated wait time. Default is 5 min per patient.
                  </p>
                </div>
              </div>

              {/* Weekday / Weekend schedule toggle */}
              <div className="space-y-3">
                <Label className="text-sm font-medium">
                  Sessions & Timings
                </Label>
                <p className="text-xs text-gray-500">
                  Set independent schedules for weekdays and weekends. Each
                  enabled session gets its own start time, end time, and token
                  count. Patients will see the correct times for their chosen
                  date.
                </p>

                {/* Weekday / Weekend tab switcher */}
                <div className="flex rounded-lg border border-gray-200 bg-gray-50 p-1 gap-1">
                  {(["weekday", "weekend"] as const).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => setScheduleTab(dt)}
                      className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors ${
                        scheduleTab === dt
                          ? "bg-white shadow-sm text-teal-700"
                          : "text-gray-500 hover:text-gray-700"
                      }`}
                    >
                      {dt.charAt(0).toUpperCase() + dt.slice(1)}
                    </button>
                  ))}
                </div>

                <button
                      type="button"
                      onClick={() => {
                        setProfileForm((prev) => ({
                          ...prev,
                          scheduleConfig: {
                            ...prev.scheduleConfig,
                            weekend: { ...prev.scheduleConfig.weekday },
                          },
                        }));
                        toast.success("Weekend timings copied from weekday");
                      }}
                      className="text-xs text-teal-700 underline"
                    >
                      {scheduleTab === "weekend" ? "Copy weekday timings here" : "Copy these timings to weekend"}
                    </button>

                    {/* Session cards for the active tab */}
                {(["morning", "afternoon", "evening"] as SessionType[]).map((s) => {
                  const isEnabled = profileForm.sessions.includes(s) && profileForm.scheduleConfig[scheduleTab][s]?.count !== 0;
                  const sessionName = s.charAt(0).toUpperCase() + s.slice(1);
                  const entry = profileForm.scheduleConfig[scheduleTab][s] ?? {
                    count: Number(profileForm.tokensPerSession) || 20,
                    ...(DEFAULT_TIMINGS[s] ?? { start: "09:00", end: "12:00" }),
                  };
                  return (
                    <div
                      key={s}
                      className={`rounded-xl border-2 p-4 transition-colors ${
                        isEnabled
                          ? "border-teal-200 bg-teal-50/50"
                          : "border-gray-100 bg-gray-50"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-3">
                        <Checkbox
                          id={`sess_${scheduleTab}_${s}`}
                          checked={isEnabled}
                          onCheckedChange={() => toggleSession(s, scheduleTab)}
                          data-ocid="profile.checkbox"
                        />
                        <Label
                          htmlFor={`sess_${scheduleTab}_${s}`}
                          className="font-semibold cursor-pointer text-sm"
                        >
                          {sessionName} Session
                        </Label>
                        {isEnabled && (
                          <span className="ml-auto text-xs bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full font-medium">
                            Active
                          </span>
                        )}
                      </div>
                      {isEnabled && (
                        <div className="grid grid-cols-3 gap-3">
                          <div className="space-y-1">
                            <Label className="text-xs text-gray-500 font-medium">
                              Start Time
                            </Label>
                            <select
                                  value={entry.start}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateScheduleEntry(scheduleTab, s, "start", v);
                                    if (sessMins(v) >= sessMins(entry.end)) {
                                      updateScheduleEntry(scheduleTab, s, "end", sessFmt(Math.min(sessMins(v) + 60, 23 * 60 + 45)));
                                    }
                                  }}
                                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                                  data-ocid="profile.input"
                                >
                                  {sessTimeOptions(5 * 60, 23 * 60 + 30, entry.start).map((t) => (
                                    <option key={t} value={t}>{sess12(t)}</option>
                                  ))}
                                </select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-gray-500 font-medium">
                              End Time
                            </Label>
                            <select
                                  value={entry.end}
                                  onChange={(e) =>
                                    updateScheduleEntry(scheduleTab, s, "end", e.target.value)
                                  }
                                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                                  data-ocid="profile.input"
                                >
                                  {sessTimeOptions(sessMins(entry.start) + 15, 23 * 60 + 45, entry.end).map((t) => (
                                    <option key={t} value={t}>{sess12(t)}</option>
                                  ))}
                                </select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-gray-500 font-medium">
                              Tokens
                            </Label>
                            <Input
                              type="number"
                              min={1}
                              max={200}
                              value={countDraft?.key === `${scheduleTab}_${s}` ? countDraft.value : entry.count}
                              onChange={(e) => {
                                const v = e.target.value;
                                setCountDraft({ key: `${scheduleTab}_${s}`, value: v });
                                if (/^[0-9]+$/.test(v) && Number(v) >= 1) {
                                  updateScheduleEntry(scheduleTab, s, "count", v);
                                }
                              }}
                              onBlur={() => setCountDraft(null)}
                              className="text-sm"
                              data-ocid="profile.input"
                            />
                          </div>
                        </div>
                      )}
                          {isEnabled && (() => {
                            const mins = sessMins(entry.end) - sessMins(entry.start);
                            const avg = Number(profileForm.avgMinutesPerPatient) || 5;
                            const fit = mins > 0 ? Math.floor(mins / avg) : 0;
                            return (
                              <div className="mt-3 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs text-gray-500">Quick set:</span>
                                  {(SESSION_PRESETS[s] ?? []).map((pr) => (
                                    <button
                                      key={pr.label}
                                      type="button"
                                      onClick={() => {
                                        updateScheduleEntry(scheduleTab, s, "start", pr.start);
                                        updateScheduleEntry(scheduleTab, s, "end", pr.end);
                                      }}
                                      className="text-xs border border-teal-200 bg-white text-teal-700 rounded-full px-2.5 py-0.5 hover:bg-teal-50"
                                    >
                                      {pr.label}
                                    </button>
                                  ))}
                                </div>
                                {mins > 0 && (
                                  <p className="text-xs text-gray-500">
                                    {sess12(entry.start)} to {sess12(entry.end)}, {entry.count} tokens.
                                    {fit > 0 && entry.count !== fit && (
                                      <>
                                        {" "}Fits about {fit} patients at {avg} min each.{" "}
                                        <button
                                          type="button"
                                          onClick={() => updateScheduleEntry(scheduleTab, s, "count", String(fit))}
                                          className="text-teal-700 underline"
                                        >
                                          Use {fit}
                                        </button>
                                      </>
                                    )}
                                  </p>
                                )}
                              </div>
                            );
                          })()}
                    </div>
                  );
                })}
                <p className="text-xs text-gray-500">
                  Token count of 0 means the session is deliberately closed for that day type. Maximum 200 tokens per session.
                </p>
              </div>
            </div>

            {/* Save Button */}
            <div className="flex justify-end pb-2">
              <Button
                className="bg-teal-700 hover:bg-teal-800 text-white px-8"
                onClick={handleSaveProfile}
                data-ocid="profile.save_button"
              >
                <Save className="w-4 h-4 mr-2" /> Save Profile
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {historyFor && (
        <PatientHistoryModal
          patientId={historyFor.patientId}
          patientName={historyFor.patientName}
          bookingId={historyFor.bookingId}
          onClose={() => {
            setHistoryFor(null);
            if (historyReturnToken !== null) {
              setTokenDialog({ open: true, tokenNum: historyReturnToken });
              setHistoryReturnToken(null);
            }
          }}
        />
      )}

      {/* Break guard: shown when a token action is attempted while On Break */}
      <AlertDialog
        open={breakPrompt.open}
        onOpenChange={(v) => {
          if (!v && !breakResuming) setBreakPrompt({ open: false, action: null });
        }}
      >
        <AlertDialogContent data-ocid="break_guard.dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>You are on a break</AlertDialogTitle>
            <AlertDialogDescription>
              You are currently on a break. Would you like to resume consultation?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              variant="outline"
              disabled={breakResuming}
              onClick={() => setBreakPrompt({ open: false, action: null })}
              data-ocid="break_guard.cancel_button"
            >
              Continue Break
            </Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white"
              disabled={breakResuming}
              onClick={() => void handleResumeFromPrompt()}
              data-ocid="break_guard.confirm_button"
            >
              {breakResuming ? "Resuming…" : "Resume Consultation"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Token Action Dialog */}
      <Dialog
        open={tokenDialog.open}
        onOpenChange={(v) => {
          if (!v) setTokenDialog({ open: false, tokenNum: null });
        }}
      >
        <DialogContent className="max-w-sm" data-ocid="tokens.dialog">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              Token #{tokenDialog.tokenNum}
            </DialogTitle>
          </DialogHeader>

          {/* Patient info */}
          <div className="space-y-4 py-1">
            <p className="text-sm text-gray-700">
              Patient:{" "}
              <span className="font-semibold">
                {getBookingPatientName(dialogTokenBooking?.patientName, "Walk-in Patient")}
              </span>
              {dialogTokenBooking?.patientAge != null && (
                <span className="text-gray-500"> ({dialogTokenBooking.patientAge} yrs)</span>
              )}
            </p>
            <p className="text-sm text-gray-700 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-gray-500" />
              <span className="font-medium">Phone:</span>
              <span>{getBookingPhone(dialogTokenBooking?.phone, "Phone not provided")}</span>
            </p>

            {/* Complaint box */}
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
              <div className="flex items-center gap-1.5 mb-1.5">
                <FileText className="w-3.5 h-3.5 text-gray-500" />
                <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                  Patient Complaint
                </span>
              </div>
              {dialogTokenBooking?.complaint ? (
                <p className="text-sm text-gray-700">
                  {dialogTokenBooking.complaint}
                </p>
              ) : (
                <p className="text-sm text-gray-500 italic">
                  No complaint submitted
                </p>
              )}
            </div>

            {dialogTokenBooking?.id && (foInfo[dialogTokenBooking.id]?.checked_in_at || foInfo[dialogTokenBooking.id]?.vitals) && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                    Intake vitals{foInfo[dialogTokenBooking.id].checked_in_at ? <> &middot; arrived {new Date(foInfo[dialogTokenBooking.id].checked_in_at as string).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</> : null}
                  </span>
                </div>
                {foInfo[dialogTokenBooking.id].vitals ? (
                  <>
                    <VitalsPanel vitals={foInfo[dialogTokenBooking.id].vitals as Vitals} />
                    <VitalsRecordedBy bookingId={dialogTokenBooking.id} stamp={String(foInfo[dialogTokenBooking.id].vitals_at || "")} />
                  </>
                ) : (
                  <p className="text-sm font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-md px-2 py-1.5">&#9888; Vitals pending &mdash; not yet recorded by nurse / front office</p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
            {dialogTokenBooking?.patientId && <FollowUpMark bookingId={dialogTokenBooking.id} patientId={dialogTokenBooking.patientId} label />}

            {dialogTokenBooking?.patientId && (
              <button
                type="button"
                onClick={() => {
                  const bk = dialogTokenBooking;
                  setHistoryReturnToken(tokenDialog.tokenNum);
                  setTokenDialog({ open: false, tokenNum: null });
                  setHistoryFor({ patientId: bk.patientId, patientName: getBookingPatientName(bk.patientName, "Walk-in Patient"), bookingId: bk.id });
                }}
                className="text-xs font-medium text-teal-600 hover:text-teal-700"
              >
                View Full History &rarr;
              </button>
            )}
            </div>

            {/* ── Running-late notice from the patient ── */}
            {dialogTokenBooking?.lateFlag &&
              (dialogTokenStatus === "red" || dialogTokenStatus === "yellow") && (
                <div
                  className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5"
                  data-ocid="tokens.late_notice"
                >
                  <Clock className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                      Patient is running late
                    </p>
                    <p className="text-sm text-amber-900 font-medium mt-0.5">
                      {dialogTokenBooking.lateEtaMinutes
                        ? `Will arrive in about ${dialogTokenBooking.lateEtaMinutes} min`
                        : "Delay time not specified"}
                    </p>
                    <p className="text-xs text-amber-700 mt-0.5">
                      You may want to call the next patient first.
                    </p>
                  </div>
                </div>
              )}

            {/* Action buttons based on token status */}

            {/* ── RED / YELLOW: patient is waiting — first interaction ── */}
            {(dialogTokenStatus === "red" || dialogTokenStatus === "yellow") && (
              <div className="space-y-2">
                <p className="text-sm text-gray-600 font-medium">
                  Patient is waiting. Choose an action:
                </p>
                {/* PRIMARY: call patient in */}
                <Button
                  className="w-full bg-teal-700 hover:bg-teal-800 text-white font-bold h-11"
                  onClick={handleMarkAsOngoing}
                  data-ocid="tokens.primary_button"
                >
                  <Activity className="w-4 h-4 mr-2" />
                  Call Patient In (Mark as Ongoing)
                </Button>
                {/* SECONDARY: patient not present — mark unavailable immediately */}
                <Button
                  className="w-full bg-purple-500 hover:bg-purple-600 text-white font-bold h-11"
                  onClick={handleSkipToken}
                  data-ocid="tokens.secondary_button"
                >
                  <SkipForward className="w-4 h-4 mr-2" />
                  Patient Unavailable (Skip &amp; Refund)
                </Button>
              </div>
            )}

            {/* ── ORANGE: patient is currently with doctor — final step ── */}
            {dialogTokenStatus === "orange" && (
              <div className="space-y-2">
                <p className="text-sm text-gray-600 font-medium">
                  Patient is currently with the doctor.
                </p>
                <Button
                  className="w-full bg-green-600 hover:bg-green-700 text-white font-bold h-11"
                  onClick={() => { if (hasPharmacy) { setCompletionMode("normal"); setShowPrescription(true); } else { handleMarkCompleted(); } }}
                  data-ocid="tokens.confirm_button"
                >
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Consultation Done (Mark Completed)
                </Button>
                <p className="text-xs text-gray-500 text-center">
                  This marks the consultation as finished. No refund will be issued.
                </p>
              </div>
            )}

            {/* ── PURPLE / UNVISITED: was skipped — patient returned ── */}
            {dialogTokenStatus === "unvisited" && (
              <div className="space-y-2">
                <div className="bg-purple-50 border border-purple-200 rounded-xl p-3">
                  <p className="text-sm text-purple-700 font-semibold">
                    Previously marked unavailable
                  </p>
                  <p className="text-xs text-purple-500 mt-0.5">
                    This patient was skipped earlier. If they have returned, mark them completed. Otherwise they remain eligible for a refund.
                  </p>
                </div>
                <Button
                  className="w-full bg-green-600 hover:bg-green-700 text-white font-bold h-11"
                  onClick={() => { if (hasPharmacy) { setCompletionMode("skipped"); setShowPrescription(true); } else { handleCompleteSkipped(); } }}
                  data-ocid="tokens.confirm_button"
                >
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Patient Returned — Mark Completed
                </Button>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTokenDialog({ open: false, tokenNum: null })}
              data-ocid="tokens.close_button"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Priority Slot Dialog */}
      <Dialog
        open={priorityDialog.open}
        onOpenChange={(v) =>
          !v && setPriorityDialog((p) => ({ ...p, open: false }))
        }
      >
        <DialogContent data-ocid="tokens.dialog">
          <DialogHeader>
            <DialogTitle>
              Walk-in Patient Slot W{priorityDialog.index}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-500">
            Update the status for this priority slot.
          </p>
          <div className="grid grid-cols-3 gap-3 py-2">
            <Button
              variant="outline"
              className="flex-col h-16 gap-1"
              onClick={() => handlePriorityUpdate("waiting")}
              data-ocid="tokens.secondary_button"
            >
              <Clock className="w-5 h-5 text-blue-500" />
              <span className="text-xs">Waiting</span>
            </Button>
            <Button
              variant="outline"
              className="flex-col h-16 gap-1"
              onClick={() => handlePriorityUpdate("ongoing")}
              data-ocid="tokens.secondary_button"
            >
              <Activity className="w-5 h-5 text-orange-500" />
              <span className="text-xs">Ongoing</span>
            </Button>
            <Button
              variant="outline"
              className="flex-col h-16 gap-1"
              onClick={() => handlePriorityUpdate("completed")}
              data-ocid="tokens.secondary_button"
            >
              <CheckCircle className="w-5 h-5 text-green-500" />
              <span className="text-xs">Completed</span>
            </Button>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPriorityDialog((p) => ({ ...p, open: false }))}
              data-ocid="tokens.close_button"
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Session Action Confirmation Dialog */}
      <Dialog
        open={sessionActionResult !== null}
        onOpenChange={(v) => {
          if (!v) setSessionActionResult(null);
        }}
      >
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          data-ocid="session.dialog"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {sessionActionResult?.type === "cancelled" ? (
                <XCircle className="w-5 h-5 text-red-500" />
              ) : (
                <CheckCircle className="w-5 h-5 text-green-500" />
              )}
              {sessionActionResult?.type === "ended"
                ? "Session Ended"
                : "Session Cancelled"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600 py-2">
            {sessionActionResult?.type === "ended"
              ? `The ${sessionActionResult.session} session has been successfully ended. All remaining unvisited tokens are marked for refund processing.`
              : `The ${sessionActionResult?.session} session has been successfully cancelled. All booked patients will be notified and refunded.`}
          </p>
          <DialogFooter>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white"
              onClick={() => setSessionActionResult(null)}
              data-ocid="session.confirm_button"
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PrescriptionDialog
        open={showPrescription}
        autoListen={nurseAuto}
        onClose={() => { setShowPrescription(false); setNurseAuto(false); }}
        onConfirm={() => {
          setShowPrescription(false);
          setNurseAuto(false);
          const pendingToken = (window as any)._pendingRegulateToken;
          if (pendingToken != null) {
            (window as any)._pendingRegulateToken = null;
            proceedWithRegulate(pendingToken);
          } else if (completionMode === "skipped") {
            handleCompleteSkipped();
          } else {
            handleMarkCompleted();
          }
        }}
        booking={dialogTokenBooking ? { ...dialogTokenBooking, patientAge: dialogTokenBooking.patientAge ?? undefined } : null}
        doctorId={doctor?.id ?? ""}
        doctorName={doctor?.name ?? ""}
        hospitalId={doctor?.hospitalId ?? ""}
        hospitalName={(user as any)?.hospitalName ?? ""}
      />
    </div>
    </div>
    </div>
  );
}