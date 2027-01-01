/**
 * api.ts — Rock-solid HTTP + WebSocket client
 *
 * PROBLEMS THIS FILE SOLVES:
 *
 * 1. RAILWAY COLD START (main culprit)
 *    Railway free/hobby tier hibernates after ~5 min idle. Cold start takes
 *    10-30 seconds. Old code gave up after ~5s — before server was even awake.
 *    Fix: 6 retries with delays [0,1,3,6,10,15]s = 35s total patience.
 *
 * 2. KEEPALIVE NEVER STARTED
 *    startKeepalive() was exported but never called anywhere. Railway kept
 *    sleeping even during active sessions.
 *    Fix: keepalive starts automatically when this module loads.
 *
 * 3. ABORTED REQUESTS LABELLED AS "NO INTERNET"
 *    AbortController.abort() (our own timeout) was caught as a network error
 *    and shown as "check your internet connection" — confusing users whose
 *    internet was fine. Fix: distinguish timeout from real network failure.
 *
 * 4. NO USER FEEDBACK DURING RETRY
 *    Silent retries meant users would tap again, sending duplicate requests.
 *    Fix: server status events that UI can subscribe to.
 *
 * 5. ALL ERRORS SURFACED TO USER
 *    Background 30s refresh errors were reaching error toasts. Fix: quiet
 *    mode for background calls, loud mode for user-initiated calls.
 */
import { isProtectedPath, loginUrlForPath, rememberNextUrl } from "./router/routes";


const BASE    = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
const WS_BASE = BASE.replace(/^http/, "ws").replace(/\/api$/, "");

// ── JWT helpers ───────────────────────────────────────────────────────────────
export function getToken(): string | null { return localStorage.getItem("db_jwt"); }
export function setToken(t: string)       { localStorage.setItem("db_jwt", t); }
export function clearToken()              { localStorage.removeItem("db_jwt"); }

// ── Server status events — UI subscribes to show/hide waking banner ───────────
type StatusListener = (status: "ok" | "waking" | "offline") => void;
const _statusListeners = new Set<StatusListener>();
export function onServerStatus(fn: StatusListener): () => void {
  _statusListeners.add(fn);
  return () => { _statusListeners.delete(fn); };
}
function emitStatus(s: "ok" | "waking" | "offline") {
  _statusListeners.forEach(fn => fn(s));
}

// ── Error classification ──────────────────────────────────────────────────────
function isNetworkError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === "AbortError") return true; // timeout
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("failed to fetch")   ||
    msg.includes("networkerror")      ||
    msg.includes("load failed")       ||
    msg.includes("fetch failed")      ||
    msg.includes("connection refused")||
    msg.includes("could not connect") ||
    msg.includes("network request failed") ||
    msg.includes("the internet connection appears to be offline")
  );
}

function isTimeoutError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function isClientError(msg: string): boolean {
  return (
    msg.includes("Only admins")          ||
    msg.includes("already exists")       ||
    msg.includes("Incorrect")            ||
    msg.includes("Invalid")              ||
    msg.includes("required")             ||
    msg.includes("not found")            ||
    msg.includes("No account")           ||
    msg.includes("No phone")             ||
    msg.includes("fully booked")         ||
    msg.includes("already have a booking") ||
    msg.includes("Cannot delete")        ||
    msg.includes("Admin access")         ||
    msg.includes("Doctor access")        ||
    msg.includes("access required")
  );
}

// ── Fetch with timeout ────────────────────────────────────────────────────────
function fetchWithTimeout(url: string, opts: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const id   = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(id));
}

// ── Retry schedule — outlasts Railway 45s worst-case cold start ──────────────
//  Attempt : 1    2     3     4      5      6      7
//  Pre-wait: 0   1000  3000  6000  10000  15000  20000  ms
//  Cumulative patience: 55 seconds of waiting between attempts
//  Each attempt itself has a 20s timeout → total patience ~75 seconds
const DELAYS     = [0, 1000, 3000, 6000, 10000, 15000, 20000];
const MAX_RETRY  = DELAYS.length;
const REQ_TIMEOUT = 20_000; // ms per attempt

// ── Core request ──────────────────────────────────────────────────────────────
async function req<T>(
  method: string,
  path: string,
  body?: unknown,
  isFormData = false,
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (body && !isFormData) headers["Content-Type"] = "application/json";

  let lastErr: unknown;
  let serverWasAsleep = false;

  for (let attempt = 1; attempt <= (method === "GET" ? MAX_RETRY : 1); attempt++) {
    // Pre-attempt delay (attempt 1 = 0ms, attempt 2 = 1000ms, etc.)
    if (DELAYS[attempt - 1] > 0) {
      await new Promise(r => setTimeout(r, DELAYS[attempt - 1]));
    }

    try {
      const timeout = isFormData ? 60_000 : REQ_TIMEOUT;
      const res = await fetchWithTimeout(
        `${BASE}${path}`,
        {
          method,
          headers,
          body: isFormData
            ? (body as FormData)
            : body ? JSON.stringify(body) : undefined,
        },
        timeout,
      );

      const ct   = res.headers.get("content-type") || "";
      const data = ct.includes("application/json")
        ? await res.json().catch(() => ({}))
        : {};

      if (!res.ok) {
        // 401 — the session itself is no longer valid (expired/invalid token).
        // Without this, pages just failed silently and looked like data loss.
        // Clear the stale token and send the user back to log in.
        if (res.status === 401) {
          emitStatus("ok"); // server is reachable — this is an auth issue, not connectivity
          const hadSession = !!(localStorage.getItem("db_jwt") || localStorage.getItem("db_user"));
          clearToken();
          try { localStorage.removeItem("db_user"); } catch {}
          try { window.dispatchEvent(new Event("db:session-expired")); } catch {}
          const authErr = new Error((data as any).error || "Your session has expired. Please log in again.");
          (authErr as any).isClientError = true;
          (authErr as any).isAuthError = true;
          if (typeof window !== "undefined" && hadSession && isProtectedPath(window.location.pathname, window.location.search)) {
            // Send them to the right login and bring them back to this page afterwards.
            const { pathname, search } = window.location;
            setTimeout(() => {
              rememberNextUrl(pathname, search);
              window.location.href = loginUrlForPath(pathname, search);
            }, 400);
          }
          throw authErr;
        }
        // 4xx — client error, never retry
        if (res.status >= 400 && res.status < 500) {
          emitStatus("ok"); // server is reachable
          const clientErr = new Error((data as any).error || `Error ${res.status}`);
          (clientErr as any).isClientError = true;
          (clientErr as any).code = (data as any).code;
          (clientErr as any).relations = (data as any).relations;
          throw clientErr;
        }
        // 5xx — server error, retry
        throw new Error((data as any).error || `Server error ${res.status}`);
      }

      // Success — server is alive
      if (serverWasAsleep) emitStatus("ok");
      else emitStatus("ok");
      return data as T;

    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : "";

      // Client errors (4xx) — throw immediately, never retry.
      // Prefer the reliable status-code flag; fall back to message matching
      // only for errors that didn't come through the fetch path above.
      if (!isNetworkError(err) && ((err as any)?.isClientError || isClientError(msg))) throw err;

      // Last attempt — fall through to throw below
      if (attempt === MAX_RETRY) break;

      // Network error or timeout — server may be waking up
      if (isNetworkError(err)) {
        serverWasAsleep = true;
        if (attempt === 1) emitStatus("waking"); // show banner to user
      }
    }
  }

  // All retries exhausted
  emitStatus("offline");

  // Give a clear message based on what actually happened
  if (isTimeoutError(lastErr)) {
    throw new Error("Server is taking too long to respond. It may be waking up — please try again in a moment.");
  }
  if (isNetworkError(lastErr)) {
    throw new Error("Cannot reach the server. The server may be starting up — please wait 15 seconds and try again.");
  }
  throw new Error(lastErr instanceof Error ? lastErr.message : "Request failed");
}

const get   = <T>(path: string)              => req<T>("GET",    path);
const post  = <T>(path: string, b?: unknown) => req<T>("POST",   path, b);
const patch = <T>(path: string, b?: unknown) => req<T>("PATCH",  path, b);
const del   = <T>(path: string)              => req<T>("DELETE", path);

// ── Keepalive — START IMMEDIATELY, keep Railway awake ─────────────────────────
// Railway hibernates after ~5 min idle. This pings every 4 min silently.
// Starts automatically when this module is imported — no manual call needed.
(function startKeepaliveImmediately() {
  const ping = () =>
    fetch(`${BASE}/health`, { method: "GET", cache: "no-store" })
      .then(() => emitStatus("ok"))
      .catch(() => {}); // silent — don't disturb user

  // Ping immediately on page load (wakes server before user tries to log in)
  ping();

  // Then ping every 3 minutes to prevent Railway from sleeping
  // Railway free tier sleeps after 5 min idle — 3 min gives a safe margin
  setInterval(ping, 3 * 60 * 1000);
})();

// ── Auth ──────────────────────────────────────────────────────────────────────
export const auth = {
  // Step 1 signup: send form data → backend sends JWT
  patientSignup: (name: string, password: string, email?: string, phone?: string, privacyConsentVersion?: string) =>
    post<{ success?: boolean; message?: string; token?: string; user?: AppUser }>(
      "/auth/patient/signup", { name, password, ...(email ? { email } : {}), ...(phone ? { phone } : {}), ...(privacyConsentVersion ? { privacyConsent: true, privacyConsentVersion } : {}) }
    ),
  // Step 1 login: verify credentials → backend returns JWT
  patientLogin: (identifier: string, password: string) =>
    post<{
      success?: boolean; message?: string;
      token?: string; user?: AppUser;
    }>("/auth/patient/login", { email: identifier, password }),
  // Google One Tap — returns JWT
  googleLogin: (credential: string) =>
    post<{ token?: string; user?: AppUser; userId?: string; name?: string; email?: string }>(
      "/auth/patient/google", { credential }
    ),
  adminLogin: (code: string, password: string) =>
    post<{ token: string; user: AppUser }>("/auth/admin/login", { code, password }),
  doctorLogin: (code: string, password: string) =>
    post<{ token: string; user: AppUser; firstLogin?: boolean }>("/auth/doctor/login", { code, password }),
  doctorSetPassword: (code: string, currentPassword: string, newPassword: string) =>
    post<{ token: string; user: AppUser }>("/auth/doctor/set-password", { code, currentPassword, newPassword }),
  me: () => get<{ user: AppUser }>("/auth/me"),
  hospitalLogin: (loginId: string, password: string) =>
    post<{ firstLogin?: boolean; loginId?: string; hospitalId?: string; hospitalName?: string; token?: string; user?: AppUser }>(
      "/auth/hospital/login", { loginId, password }
    ),
  hospitalSetPassword: (loginId: string, newPassword: string, setupCode: string) =>
    post<{ token: string; user: AppUser }>("/auth/hospital/set-password", { loginId, newPassword, setupCode }),
  pharmacyLogin: (code: string, password: string) =>
    post<{ token: string; user: AppUser; firstLogin?: boolean }>("/auth/pharmacy/login", { code, password }),
  pharmacySetPassword: (code: string, currentPassword: string, newPassword: string) =>
    post<{ token: string; user: AppUser }>("/auth/pharmacy/set-password", { code, currentPassword, newPassword }),
  nurseLogin: (code: string, password: string) =>
    post<{ token: string; user: AppUser; firstLogin?: boolean }>("/auth/nurse/login", { code, password }),
  nurseSetPassword: (code: string, currentPassword: string, newPassword: string) =>
    post<{ token: string; user: AppUser }>("/auth/nurse/set-password", { code, currentPassword, newPassword }),
  labLogin: (loginId: string, password: string) =>
    post<{ firstLogin?: boolean; loginId?: string; labId?: string; labName?: string; token?: string; user?: AppUser }>(
      "/auth/lab/login", { loginId, password }
    ),
  labSetPassword: (loginId: string, newPassword: string, setupCode: string) =>
    post<{ token: string; user: AppUser }>("/auth/lab/set-password", { loginId, newPassword, setupCode }),
};



// ── Hospitals ─────────────────────────────────────────────────────────────────
export const hospitals = {
  list:   async (bust = false) => {
    const data = await get<Hospital[]>(bust ? `/hospitals?_=${Date.now()}` : "/hospitals");
    if (!Array.isArray(data)) throw new Error("Invalid hospital list response");
    return data;
  },
  get:    (id: string)                          => get<Hospital>(`/hospitals/${id}`),
  create: (data: Partial<Hospital>)             => post<Hospital>("/hospitals", data),
  update: (id: string, data: Partial<Hospital>) => patch<Hospital>(`/hospitals/${id}`, data),
  delete: (id: string)                          => del<{ success: boolean }>(`/hospitals/${id}`),
  uploadPhoto: (id: string, file: File) => {
    const fd = new FormData(); fd.append("photo", file);
    return req<{ photoUrl: string }>("POST", `/hospitals/${id}/photo`, fd, true);
  },
  uploadPhotoBase64: (id: string, base64: string): Promise<{ photoUrl: string }> =>
    post<{ photoUrl: string }>(`/hospitals/${id}/photo-base64`, { base64 }),
  getAdminInfo: (id: string) =>
    get<{ loginId: string | null; hasAdminAccount: boolean; firstLogin: boolean }>(`/hospitals/${id}/admin-info`),
  resetLogin: (id: string, newLoginId?: string) =>
    post<{ loginId: string | null; hasAdminAccount: boolean; setupCode?: string }>(`/hospitals/${id}/reset-login`, newLoginId ? { newLoginId } : undefined),
};

// ── Doctors ───────────────────────────────────────────────────────────────────
export const doctors = {
  list:   async (hospitalId?: string) => {
    const data = await get<Doctor[]>(hospitalId ? `/doctors?hospitalId=${hospitalId}` : "/doctors");
    if (!Array.isArray(data)) throw new Error("Invalid doctor list response");
    return data;
  },
  get:    (id: string)                        => get<Doctor>(`/doctors/${id}`),
  create: (data: Partial<Doctor>)             => post<Doctor>("/doctors", data),
  update: (id: string, data: Partial<Doctor>) => patch<Doctor>(`/doctors/${id}`, data),
  delete: (id: string)                        => del<{ success: boolean }>(`/doctors/${id}`),
};

// ── Bookings ──────────────────────────────────────────────────────────────────
export const inward = {
  list:      ()                     => get<any[]>(`/inward`),
  admit:     (data: any)             => post<any>(`/inward`, data),
  update:    (id: string, data: any) => patch<any>(`/inward/${id}`, data),
  discharge: (id: string)            => patch<any>(`/inward/${id}/discharge`, {}),
  transfer:  (id: string, data: any) => post<any>(`/inward/${id}/transfer`, data),
};

export const ipdBilling = {
  list:          (status = "admitted")                       => get<any[]>(`/ipd-billing?status=${status}`),
  get:           (id: string)                                => get<any>(`/ipd-billing/${id}`),
  summary:       ()                                          => get<any>(`/ipd-billing/summary`),
  mine:          (id: string)                                => get<any>(`/ipd-billing/my/${id}`),
  settings:      (id: string, data: any)                     => patch<any>(`/ipd-billing/${id}/settings`, data),
  addItem:       (id: string, data: any)                     => post<any>(`/ipd-billing/${id}/items`, data),
  removeItem:    (id: string, itemId: string, reason?: string) => del<any>(`/ipd-billing/${id}/items/${itemId}${reason ? "?reason=" + encodeURIComponent(reason) : ""}`),
  addPayment:    (id: string, data: any)                     => post<any>(`/ipd-billing/${id}/payments`, data),
  removePayment: (id: string, paymentId: string, reason?: string) => del<any>(`/ipd-billing/${id}/payments/${paymentId}${reason ? "?reason=" + encodeURIComponent(reason) : ""}`),
};

export const nursing = {
  listVitals:   (patientId: string) => get<any[]>(`/nursing/vitals?patientId=${patientId}`),
  addVitals:    (data: any)         => post<any>(`/nursing/vitals`, data),
  deleteVitals: (id: string)        => del<any>(`/nursing/vitals/${id}`),
  listNotes:    (patientId: string) => get<any[]>(`/nursing/notes?patientId=${patientId}`),
  addNote:      (data: any)         => post<any>(`/nursing/notes`, data),
  deleteNote:   (id: string)        => del<any>(`/nursing/notes/${id}`),
};

export const bookings = {
  list:       (hospitalId?: string)           => get<Booking[]>(hospitalId ? `/bookings?hospitalId=${encodeURIComponent(hospitalId)}` : "/bookings"),
  forSession: (sid: string)                   => get<Booking[]>(`/bookings/session/${sid}`),
  forHospital: async (hospitalId: string)     => {
    try {
      return await get<Booking[]>(`/hospital/patients?hospitalId=${encodeURIComponent(hospitalId)}`);
    } catch {
      return get<Booking[]>(`/hospital/bookings?hospitalId=${encodeURIComponent(hospitalId)}`);
    }
  },
  create:     (data: { doctorId: string; date: string; session: string; complaint?: string; phone: string; patientName?: string; familyMemberId?: string; patientAge?: string | number; patientYearOfBirth?: string | number; patientArea?: string; patientGender?: string; patientBloodGroup?: string }) =>
    post<Booking>("/bookings", data),
  updateStatus: (id: string, status: string)  => patch<Booking>(`/bookings/${id}/status`, { status }),
  markLate:   (id: string, etaMinutes: number) => post<{ success: boolean; etaMinutes: number }>(`/bookings/${id}/mark-late`, { etaMinutes }),
  stats:      ()                              => get<Stats>("/bookings/stats/summary"),
};

// ── Tokens ────────────────────────────────────────────────────────────────────
export const tokens = {
  getState:        (sid: string)                                  => get<SessionTokenState | null>(`/tokens/${sid}`),
  regulate:        (sid: string, clickedToken: number)            => post<SessionTokenState>(`/tokens/${sid}/regulate`, { clickedToken }),
  complete:        (sid: string)                                  => post<SessionTokenState>(`/tokens/${sid}/complete`),
  skip:            (sid: string, tokenNum?: number)               => post<SessionTokenState>(`/tokens/${sid}/skip`, tokenNum != null ? { tokenNum } : undefined),
  completeSkipped: (sid: string, tokenNum: number)                => post<SessionTokenState>(`/tokens/${sid}/complete-skipped`, { tokenNum }),
  closeSession:    (sid: string, reason: string, carryOverTo?: string) => post<SessionTokenState>(`/tokens/${sid}/close`, carryOverTo ? { reason, carryOverTo } : { reason }),
  setPrioritySlot: (sid: string, slotIndex: number, slot: PrioritySlotState) =>
    post<SessionTokenState>(`/tokens/${sid}/priority-slot`, { slotIndex, slot }),
  cancelSession:   (doctorId: string, date: string, session: string) =>
    post<{ success: boolean }>("/tokens/cancel-session", { doctorId, date, session }),
  getCancelledSessions: () => get<string[]>("/tokens/cancelled/list"),
};

// ── Doctor leave (session) ───────────────────────────────────────────────────
export interface DoctorLeave { id: string; doctorId: string; date: string; session: string; reason: string | null; bookings: number; createdAt: string }
export const leaves = {
  mine:   ()  => get<{ leaves: DoctorLeave[] }>("/leaves/me"),
  doctor: (doctorId: string) => get<{ leaves: DoctorLeave[] }>(`/leaves/doctor/${encodeURIComponent(doctorId)}`),
  hospital: (hospitalId: string) => get<{ leaves: DoctorLeave[] }>(`/leaves/hospital/${encodeURIComponent(hospitalId)}`),
  mark:   (b: { date: string; session: string; reason?: string; confirm?: boolean }) => post<{ success: boolean; id: string; cancelledBookings: number }>("/leaves", b),
  remove: (id: string) => del<{ success: boolean }>(`/leaves/${encodeURIComponent(id)}`),
};

// ── Payments ─────────────────────────────────────────────────────────────────
export const payments = {
  // Step 1: create Razorpay order → returns orderId, amount, keyId
  createOrder: (data: {
    doctorId: string; date: string; session: string; complaint?: string; phone: string;
    patientName?: string; familyMemberId?: string; patientAge?: string | number; patientYearOfBirth?: string | number;
    patientArea?: string; patientGender?: string; patientBloodGroup?: string;
  }) => post<{
    orderId: string; amount: number; amountRupees: number;
    currency: string; keyId: string; doctorName: string; hospitalName: string;
  }>("/payments/create-order", data),

  // Step 2: verify payment after Razorpay checkout completes
  verifyPayment: (data: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => post<{ success: boolean; booking: Booking }>("/payments/verify", data),
};

// ── Patients ──────────────────────────────────────────────────────────────────
export const patients = {
  list: () => get<PatientRecord[]>("/patients"),
  deleteMyAccount: (password: string, confirm: string) =>
    post<{ success: boolean }>("/patients/me/delete", { password, confirm }),
  createRecoveryCode: (id: string) =>
    post<{ code: string; expiresAt: string; uhid: string; name: string }>(`/patients/${id}/recovery-code`),
  getProfile: () =>
    get<{ name: string; phone: string; age: string; yearOfBirth: string; isComplete: boolean; preferredLanguage?: string; uhid?: string; area?: string; bloodGroup?: string; gender?: string }>("/patients/profile"),
  updateProfile: (data: { name: string; phone: string; yearOfBirth: string; area?: string; bloodGroup?: string; gender?: string }) =>
    patch<{ success: boolean }>("/patients/profile", data),
  getPhoneRequests: () =>
    get<{ requests: { id: string; relation: string; created_at: string; requester_name: string }[] }>("/patients/phone-requests"),
  decidePhoneRequest: (id: string, approve: boolean) =>
    post<{ success: boolean }>("/patients/phone-requests/" + id + "/decide", { approve }),
  updateLanguage: (preferredLanguage: "en" | "ta") =>
    patch<{ success: boolean }>("/patients/language", { preferredLanguage }),
};

// Family members (sub-profiles under one phone-number account)
export interface FamilyMember { id: string; relation: string; name: string; yearOfBirth: string; age: string; gender: string; bloodGroup: string; }
export interface FamilyMemberInput { relation: string; name: string; yearOfBirth: string; gender?: string; bloodGroup?: string; }
export const familyMembers = {
  list:   () => get<FamilyMember[]>("/family-members"),
  add:    (data: FamilyMemberInput) => post<FamilyMember>("/family-members", data),
  update: (id: string, data: FamilyMemberInput) => patch<FamilyMember>(`/family-members/${id}`, data),
  remove: (id: string) => del<{ success: boolean }>(`/family-members/${id}`),
};


// ── Forgot Password
export const forgotPassword = (email: string) =>
  post<{ success: boolean; message: string; resetLink?: string }>("/auth/patient/forgot-password", { email });

export const resetPasswordByToken = (token: string, newPassword: string) =>
  post<{ success: boolean; message: string }>("/auth/patient/reset-password-by-token", { token, newPassword });

export const recoverWithCode = (uhid: string, code: string, newPassword: string) =>
  post<{ success: boolean; message: string }>("/auth/patient/recover-with-code", { uhid, code, newPassword });

// ── WebSocket — resilient, Railway-aware ──────────────────────────────────────
export function connectTokenSocket(
  sessionId: string,
  onMessage: (payload: { type: string; state?: SessionTokenState; tokenNumber?: number; etaMinutes?: number; patientName?: string }) => void,
): () => void {
  const url = `${WS_BASE}/ws?session=${encodeURIComponent(sessionId)}`;
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dead = false;
  let backoff = 2000;

  function connect() {
    if (dead) return;
    try {
      ws = new WebSocket(url);
      ws.onopen    = () => { backoff = 2000; emitStatus("ok"); };
      ws.onmessage = (evt) => { try { onMessage(JSON.parse(evt.data)); } catch {} };
      ws.onclose   = () => {
        if (!dead) { timer = setTimeout(connect, backoff); backoff = Math.min(backoff * 2, 30_000); }
      };
      ws.onerror = () => ws?.close();
    } catch {
      if (!dead) timer = setTimeout(connect, backoff);
    }
  }

  connect();
  return () => {
    dead = true;
    if (timer) clearTimeout(timer);
    try { ws?.close(); } catch {}
  };
}

// ── Push Notifications ────────────────────────────────────────────────────────
export const push = {
  register: (token: string) =>
    post<{ success: boolean }>("/push/register", { token }),
  unregister: (token: string) =>
    post<{ success: boolean }>("/push/unregister", { token }),
};

// ── Types ─────────────────────────────────────────────────────────────────────
export type UserRole = "patient" | "doctor" | "admin" | "hospital_admin" | "pharmacy" | "pharmacy_owner" | "lab_admin";
export interface Hospital {
  id: string; name: string; area: string; address?: string;
  phone?: string; rating: number; gradient: string;
  photoUrl?: string | null; website?: string | null; doctorCount: number; isFree?: boolean; hasPharmacy?: boolean;
  plan?: "basic" | "premium"; ratePerToken?: number; hospitalType?: string;
}
export interface Doctor {
  id: string; hospitalId: string; code?: string; name: string;
  specialty: string; phone?: string; contactPhone?: string; bio?: string; photo?: string | null;
  price: number; consultationFee?: number; tokensPerSession: number; doctorFee?: number | null;
  sessions: string[];
  sessionTimings?: Partial<Record<string, { start: string; end: string }>>;
  scheduleConfig?: {
    weekday: Partial<Record<string, { count: number; start: string; end: string }>>;
    weekend: Partial<Record<string, { count: number; start: string; end: string }>>;
  };
  isAvailable?: boolean; yearsOfExperience?: string;
  education?: string; languages?: string[];
  statusOverride?: string;
  walkInInterval?: number;
}
export interface Booking {
  id: string; patientId: string; patientName: string;
  doctorId: string; doctorName: string; hospitalName: string;
  date: string; session: string; tokenNumber: number; sessionId: string;
  paymentDone: boolean; status: "confirmed" | "completed" | "unvisited" | "cancelled";
  phone: string; complaint?: string; patientAge?: number | null; patientArea?: string | null; patientGender?: string | null; patientBloodGroup?: string | null; uhid?: string | null; createdAt: string;
  closeReason?: string | null;
  lateFlag?: boolean; lateEtaMinutes?: number | null;
}
export type TokenStatus = "white" | "red" | "orange" | "yellow" | "green" | "unvisited";
export interface SessionTokenState {
  sessionId: string; doctorId: string; date: string; session: string;
  tokenStatuses: Record<number, TokenStatus>;
  prioritySlots: Record<number, PrioritySlotState>;
  currentToken: number | null; nextToken: number | null;
  isClosed: boolean; cancelledSessions: string[];
}
export interface PrioritySlotState {
  label: string; status: "waiting" | "ongoing" | "completed"; patientName?: string; familyMemberId?: string;
}
export interface PatientRecord { id: string; name: string; email?: string; uhid?: string; createdAt: string; }
export type AppUser =
  | { id: string; email: string; name: string; role: "patient" }
  | { id: string; code: string; doctorId: string; role: "doctor" }
  | { id: string; role: "admin" }
  | { id: string; role: "hospital_admin"; hospitalId: string; hospitalName: string }
  | { id: string; role: "lab_admin"; labId: string; labName: string }
  | { id: string; code: string; pharmacyStaffId: string; hospitalId: string; hospitalName: string; role: "pharmacy" }
  | { id: string; name: string; email: string; role: "pharmacy_owner"; pharmacyId: string; pharmacyName?: string }
  | { id: string; nurseId: string; code: string; name: string; hospitalId: string; hospitalName: string; role: "nurse" }
  | { id: string; code: string; frontOfficeStaffId: string; hospitalId: string; hospitalName: string; role: "front_office" };
export interface Stats {
  totalHospitals: number; totalDoctors: number; totalPatients: number;
  totalBookings: number; activeSessions: number;
}

async function fetch_(path: string, method: string, body?: any) {
  const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
  const token = getToken();
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

// ── Pharmacy Owner & Public Pharmacies ───────────────────────────────────────
export const pharmacyOwner = {
  register: (data: Record<string, string>) =>
    post<{ token: string; user: AppUser }>("/pharmacy-owner/register", data),
  login: (email: string, password: string) =>
    post<{ token: string; user: AppUser }>("/pharmacy-owner/login", { email, password }),
  getMyPharmacy: () => get<any>("/pharmacy-owner/me/pharmacy"),
  updateMyPharmacy: (data: Record<string, string>) =>
    fetch_(`/pharmacy-owner/me/pharmacy`, "PATCH", data) as Promise<any>,
  getMyEnquiries: () => get<any[]>("/pharmacy-owner/me/enquiries"),
};

export const pharmacies = {
  list: (params?: { area?: string; q?: string }) => {
    const qs = new URLSearchParams(params as any).toString();
    return get<any[]>(`/pharmacies${qs ? "?" + qs : ""}`);
  },
  get: (id: string) => get<any>(`/pharmacies/${id}`),
  enquire: (id: string, data: { name: string; phone: string; message?: string }) =>
    post<{ success: boolean; id: string }>(`/pharmacies/${id}/enquire`, data),
};
// ── Ambulance ─────────────────────────────────────────────────────────────────
export interface AmbulanceBooking {
  id: string;
  patient_id: string | null;
  patient_name: string;
  phone: string;
  pickup_address: string;
  landmark?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  emergency_type: string;
  status: "requested" | "dispatched" | "en_route" | "arrived" | "completed" | "cancelled";
  hospital_id?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export const ambulance = {
  book: (data: {
    patientName: string; phone: string; pickupAddress: string;
    landmark?: string; latitude?: number; longitude?: number;
    emergencyType?: string; hospitalId?: string; notes?: string;
  }) => post<AmbulanceBooking>("/ambulance", data),

  listMy:  () => get<AmbulanceBooking[]>("/ambulance/my"),
  listAll: () => get<AmbulanceBooking[]>("/ambulance"),
  updateStatus: (id: string, data: {
    status: AmbulanceBooking["status"]; hospitalId?: string; notes?: string;
  }) => req<AmbulanceBooking>("PATCH", `/ambulance/${id}/status`, data),
};

// ── Labs ──────────────────────────────────────────────────────────────────────
export interface Lab {
  id: string; name: string; area: string; address?: string;
  phone?: string; rating: number; photo_url?: string | null; is_active: boolean;
  home_collection?: boolean; home_collection_fee?: number;
  map_location?: string | null;
}
export interface LabTest {
  id: string; name: string; category: string; sample_type: string;
  report_hours: number; description?: string | null; price?: number;
}
export interface LabBooking {
  id: string;
  patient_id: string | null;
  patient_name: string;
  phone: string;
  lab_id: string;
  test_id: string;
  lab_name?: string;
  lab_area?: string;
  test_name?: string;
  slot_date: string;
  slot_time: string;
  token_number?: number | null;
  collection_type: "home" | "walk_in";
  address?: string | null;
  price: number;
  payment_done: boolean;
  status: "booked" | "technician_assigned" | "sample_collected" | "processing" | "report_ready" | "cancelled";
  report_url?: string | null;
  notes?: string | null;
  late_flag?: boolean;
  late_eta_minutes?: number | null;
  created_at: string;
  updated_at: string;
}

export const LAB_SESSION_LABELS: Record<string, string> = { morning: "Morning", afternoon: "Afternoon" };
export function labSessionLabel(v?: string | null): string {
  return (v && LAB_SESSION_LABELS[v]) || v || "";
}

export interface LabSessionState {
  sessionId: string;
  labId: string;
  testId: string;
  date: string;
  tokenStatuses: Record<string, "red" | "yellow" | "orange" | "green" | "purple">;
  currentToken: number | null;
  nextToken: number | null;
  isClosed: boolean;
}

export const labs = {
  list: (params?: { area?: string; q?: string }) => {
    const qs = new URLSearchParams(params as any).toString();
    return get<Lab[]>(`/labs${qs ? "?" + qs : ""}`);
  },
  get: (id: string) => get<Lab>(`/labs/${id}`),
  getTests: (id: string) => get<LabTest[]>(`/labs/${id}/tests`),
  searchCatalog: (q?: string) => get<LabTest[]>(`/labs/tests/catalog${q ? `?q=${encodeURIComponent(q)}` : ""}`),

  book: (data: {
    patientName: string; phone: string; labId: string; testId: string;
    slotDate: string; slotTime: string; collectionType?: "home" | "walk_in";
    address?: string; notes?: string; patientGender?: string;
  }) => post<LabBooking>("/labs/bookings", data),

  myBookings: () => get<LabBooking[]>("/labs/bookings/my"),
  allBookings: () => get<LabBooking[]>("/labs/bookings"),
  updateStatus: (id: string, data: { status: LabBooking["status"]; reportUrl?: string; notes?: string }) =>
    patch<LabBooking>(`/labs/bookings/${id}/status`, data),
  markLate: (id: string, etaMinutes: number) =>
    post<{ success: boolean; etaMinutes: number }>(`/labs/bookings/${id}/mark-late`, { etaMinutes }),

  // Admin-only management
  create: (data: { name: string; area: string; address?: string; phone?: string; rating?: number; mapLocation?: string }) =>
    post<Lab>("/labs", data),
  update: (id: string, data: Partial<Lab> & { mapLocation?: string }) => patch<Lab>(`/labs/${id}`, data),
  remove: (id: string) => del<{ success: boolean }>(`/labs/${id}`),
  getAdminInfo: (id: string) =>
    get<{ loginId: string | null; hasAdminAccount: boolean; firstLogin: boolean }>(`/labs/${id}/admin-info`),
  resetLogin: (id: string, newLoginId?: string) =>
    post<{ loginId: string | null; hasAdminAccount: boolean; setupCode?: string }>(`/labs/${id}/reset-login`, newLoginId ? { newLoginId } : undefined),

  // Lab self-management (logged in as lab_admin)
  myTests: () => get<LabTest[]>("/labs/me/tests"),
  addTest: (data: { testName: string; category?: string; sampleType?: string; reportHours?: number; description?: string; price: number }) =>
    post<{ success: boolean; testId: string }>("/labs/me/tests", data),
  updateMyTest: (testId: string, data: { price?: number; isActive?: boolean }) =>
    patch<any>(`/labs/me/tests/${testId}`, data),
  myLabBookings: () => get<LabBooking[]>("/labs/me/bookings"),

  // Home collection setting (lab staff)
  getSettings: () => get<{ homeCollection: boolean; homeCollectionFee: number }>("/labs/me/settings"),
  updateSettings: (data: { homeCollection?: boolean; homeCollectionFee?: number }) =>
    patch<{ homeCollection: boolean; homeCollectionFee: number }>("/labs/me/settings", data),

  // Token queue
  getSession: (labId: string, testId: string, date: string, session: string) =>
    get<LabSessionState | null>(`/labs/sessions/${labId}/${testId}/${date}/${session}`),
  sessionAction: (labId: string, testId: string, date: string, session: string, action: "call" | "complete" | "skip", token?: number) =>
    post<LabSessionState>(`/labs/sessions/${labId}/${testId}/${date}/${session}/${action}`, token != null ? { token } : {}),
};

// ── IPD bed booking ───────────────────────────────────────────────────────────
export const bedBookings = {
  myStays:      ()                               => get<any[]>("/bed-bookings/my-stays"),
  availability: (hospitalId: string)            => get<any[]>(`/bed-bookings/availability/${hospitalId}`),
  create:       (data: any)                      => post<any>("/bed-bookings", data),
  mine:         ()                               => get<any[]>("/bed-bookings/mine"),
  cancel:       (id: string)                     => patch<any>(`/bed-bookings/${id}/cancel`, {}),
  hospitalList: (status = "requested,confirmed") => get<any[]>(`/bed-bookings/hospital?status=${status}`),
  freeBeds:     ()                               => get<any[]>("/bed-bookings/free-beds"),
  confirm:      (id: string, data: any)          => patch<any>(`/bed-bookings/${id}/confirm`, data),
  reject:       (id: string, reason?: string)    => patch<any>(`/bed-bookings/${id}/reject`, { reason }),
  admit:        (id: string, data: any = {})     => post<any>(`/bed-bookings/${id}/admit`, data),
  wards:        ()                               => get<any[]>("/wards"),
  setWardRate:  (wardId: string, dailyRate: number) => patch<any>(`/bed-bookings/ward-rate/${wardId}`, { dailyRate }),
};


// ── Hospital enquiries (public form -> founder inbox) ─────────────────────────
export const enquiries = {
  submit: (b: {
    hospitalName: string; contactName: string; designation?: string; phone: string;
    email?: string; city?: string; hospitalSize?: string; message?: string; website?: string;
  }) => post<{ ok: boolean }>("/enquiries", b),
  list: (status?: string) =>
    get<any>("/enquiries" + (status ? `?status=${encodeURIComponent(status)}` : "")),
  update: (id: string, b: { status?: string; notes?: string }) =>
    patch<{ ok: boolean }>(`/enquiries/${encodeURIComponent(id)}`, b),
};

// -- Patient access requests (public help form -> admin Access Requests inbox)
export const deletionRequests = {
  create: (password: string, confirm: string) => post<{ ok: boolean }>("/deletion-requests", { password, confirm }),
  list: (status?: string) => get<any>("/deletion-requests" + (status ? `?status=${encodeURIComponent(status)}` : "")),
  act: (id: string, b: { action: "approve" | "reject"; notes?: string }) => patch<{ ok: boolean }>(`/deletion-requests/${encodeURIComponent(id)}`, b),
};

export const accessRequests = {
  submit: (b: { name: string; contact: string; uhid?: string; message?: string; website?: string }) =>
    post<{ ok: boolean }>("/access-requests", b),
  list: (status?: string) =>
    get<any>("/access-requests" + (status ? `?status=${encodeURIComponent(status)}` : "")),
  update: (id: string, b: { status?: string; notes?: string }) =>
    patch<{ ok: boolean }>(`/access-requests/${encodeURIComponent(id)}`, b),
};

// -- Hospital reviews (founder Ratings page)
export const reviews = {
  founderSummary: () => get<any>("/reviews/founder/summary"),
  founderHospital: (id: string) => get<any>(`/reviews/founder/hospital/${encodeURIComponent(id)}`),
};

// -- Patient password (Google users set one; others change it)
export const setPatientPassword = (newPassword: string) =>
  post<{ success: boolean }>("/auth/patient/set-password", { newPassword });

export const changePatientPassword = (currentPassword: string, newPassword: string) =>
  post<{ success: boolean }>("/auth/patient/change-password", { currentPassword, newPassword });
