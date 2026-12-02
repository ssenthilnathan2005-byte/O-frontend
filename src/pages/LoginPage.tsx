import LanguageSwitcher from "@/components/LanguageSwitcher";
import FirstLoginPasswordForm from "@/components/FirstLoginPasswordForm";
import { Button } from "@/components/ui/button";
import { Capacitor } from "@capacitor/core";
import { nativeGoogleSignIn } from "@/lib/nativeGoogleAuth";
const IS_NATIVE = Capacitor.isNativePlatform();
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Activity, KeyRound, Loader2, Lock, Mail, Phone, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { auth, patients, forgotPassword, resetPasswordByToken, recoverWithCode, accessRequests } from "../api";
import { useStore } from "../context/StoreContext";
import { useRouter } from "../router/RouterContext";

const HIDDEN_ADMIN_CODE       = "Founder@db";
const HIDDEN_ADMIN_NAME       = "Founder@db";
const HIDDEN_ADMIN_PASSWORD   = "Senthil@founder.db";
const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || "";

declare global {
  interface Window {
    google?: {
      accounts: { id: {
        initialize: (c: object) => void;
        renderButton: (el: HTMLElement, c: object) => void;
        prompt: (listener?: (notification: {
          isNotDisplayed?: () => boolean;
          isSkippedMoment?: () => boolean;
          isDismissedMoment?: () => boolean;
          getNotDisplayedReason?: () => string;
          getSkippedReason?: () => string;
          getDismissedReason?: () => string;
        }) => void) => void;
        cancel: () => void;
      }};
    };
  }
}

type Screen =
  | "patient-form"
  | "forgot-email"
  | "recover-code"
  | "access-request"
  | "forgot-link-sent"
  | "forgot-new-password"
  | "uhid-start"
  | "claim-start"
  | "claim-otp"
  | "setup-password";

interface LoginPageProps {
  initialTab?: "patient" | "doctor";
  initialPatientMode?: "login" | "signup";
}

async function apiPost(url: string, body: object) {
  const r = await fetch(((import.meta.env.VITE_API_URL as string) || "").replace(/\/api\/?$/, "") + url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Request failed");
  return d;
}

function loadGoogleScript(): Promise<void> {
  return new Promise((resolve) => {
    if (window.google?.accounts?.id) { resolve(); return; }
    const existing = document.getElementById("google-gsi-script");
    if (existing) { existing.addEventListener("load", () => resolve(), { once: true }); return; }
    const s = document.createElement("script");
    s.id = "google-gsi-script"; s.src = "https://accounts.google.com/gsi/client";
    s.async = true; s.defer = true; s.onload = () => resolve();
    document.head.appendChild(s);
  });
}

export default function LoginPage({
  initialTab = "patient",
  initialPatientMode = "login",
}: LoginPageProps) {
  const { login } = useStore();
  const { navigate, replace } = useRouter();

  const [activeTab, setActiveTab] = useState<"patient" | "doctor">(initialTab);
  const [patientMode, setPatientMode] = useState<"login" | "signup">(initialPatientMode);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [name, setName]             = useState("");
  const [email, setEmail]           = useState("");
  const [phone, setPhone]           = useState("");
  const [password, setPassword]     = useState("");

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState("");
  const [recUhid, setRecUhid] = useState("");
  const [recCode, setRecCode] = useState("");
  const [recPw, setRecPw] = useState("");
  const [recPw2, setRecPw2] = useState("");
  const [arName, setArName] = useState("");
  const [arContact, setArContact] = useState("");
  const [arUhid, setArUhid] = useState("");
  const [arMsg, setArMsg] = useState("");
  const [arWebsite, setArWebsite] = useState("");
  const [arSent, setArSent] = useState(false);
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [screen, setScreen]           = useState<Screen>("patient-form");

  const [doctorCode, setDoctorCode] = useState("");
  const [doctorPass, setDoctorPass] = useState("");
  const [showStaffOptions, setShowStaffOptions] = useState(false);
  const [staffGroup, setStaffGroup] = useState(false);
  const [loading, setLoading]       = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [loginMethod, setLoginMethod] = useState<"phone" | "email" | "uhid">("phone");
  const [uhidInput, setUhidInput] = useState("");
  const [claimUhid, setClaimUhid] = useState("");
  const [claimCode, setClaimCode] = useState("");
  const [claimId, setClaimId] = useState("");
  const [claimPhone, setClaimPhone] = useState("");
  const [claimOtp, setClaimOtp] = useState("");
  const [setupUhid, setSetupUhid] = useState("");
  const [setupPw, setSetupPw] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [claimPw, setClaimPw] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);
  const [setupName, setSetupName] = useState("");
  const [signupMethod, setSignupMethod] = useState<"phone" | "email">("phone");
  const [signupEmailTouched, setSignupEmailTouched] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  function isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
  }
  function isValidPhone(value: string): boolean {
    return /^[6-9]\d{9}$/.test(value.replace(/\s/g, ""));
  }
  function identifierType(value: string): "email" | "phone" | "uhid" | "unknown" {
    if (/^DB\d{2,}$/i.test(value.trim())) return "uhid";
    const v = value.trim();
    if (isValidEmail(v)) return "email";
    if (isValidPhone(v)) return "phone";
    return "unknown";
  }


  const googleBtnRef = useRef<HTMLDivElement>(null);
  const googleReady  = useRef(false);
  const oneTapPromptedRef = useRef(false);

  useEffect(() => {
    setActiveTab(initialTab);
    setPatientMode(initialPatientMode);
    setScreen("patient-form");
  }, [initialTab, initialPatientMode]);

  useEffect(() => {
    if (window.location.pathname !== "/login") return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    const patientModeParam = params.get("patientMode");
    if (tab === "doctor") setActiveTab("doctor");
    if (patientModeParam === "login" || patientModeParam === "signup") {
      setPatientMode(patientModeParam);
    }
  }, []);

  useEffect(() => {
    if (window.location.pathname !== "/login" || screen !== "patient-form") return;
    const url = new URL(window.location.href);
    url.pathname = "/login";

    if (activeTab === "patient" && patientMode === "signup") {
      url.searchParams.delete("tab");
      url.searchParams.delete("patientMode");
    } else {
      url.searchParams.set("tab", activeTab);
      url.searchParams.set("patientMode", patientMode);
    }

    window.history.replaceState(window.history.state, "", url.toString());
  }, [activeTab, patientMode, screen]);

  // Handle reset links opened from email: /login?mode=reset&token=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    const mode = params.get("mode");
    if (token && (!mode || mode === "reset")) {
      setResetToken(token);
      setActiveTab("patient");
      setPatientMode("login");
      setScreen("forgot-new-password");
    }
  }, []);

  // ── Handlers ───────────────────────────────────────────────────────────────

  // ── Google button ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || screen !== "patient-form" || activeTab !== "patient") return;
    async function setup() {
      await loadGoogleScript();
      if (!googleReady.current) {
        window.google?.accounts?.id?.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleGoogleCredential,
          auto_select: false, cancel_on_tap_outside: true,
        });
        googleReady.current = true;
      }
      requestAnimationFrame(() => {
        if (googleBtnRef.current && window.google) {
          googleBtnRef.current.innerHTML = "";
          window.google.accounts.id.renderButton(googleBtnRef.current, {
            type: "standard", theme: "outline", size: "large",
            text: "continue_with", shape: "pill", logo_alignment: "left",
            width: Math.min(googleBtnRef.current.offsetWidth || 320, 400),
          });
        }
      });

      // Trigger Google One Tap prompt once per page load for quick cloud sign-in.
      if (!oneTapPromptedRef.current && window.google) {
        oneTapPromptedRef.current = true;
        window.google.accounts.id.prompt((notification) => {
          if (notification.isNotDisplayed?.()) {
            console.info("[google one-tap] not displayed:", notification.getNotDisplayedReason?.());
          } else if (notification.isSkippedMoment?.()) {
            console.info("[google one-tap] skipped:", notification.getSkippedReason?.());
          } else if (notification.isDismissedMoment?.()) {
            console.info("[google one-tap] dismissed:", notification.getDismissedReason?.());
          }
        });
      }
    }
    setup().catch(console.error);
  }, [activeTab, patientMode, screen]);

  // ── Google credential callback ──────────────────────────────────────────────
  async function routeAfterLogin() {
    try {
      const p = await patients.getProfile();
      // The route guard has already opened the dashboard (or the page they asked for);
      // only a patient with an unfinished profile is sent to complete it first.
      if (!p.isComplete) replace({ path: "/patient/profile" });
    } catch {
      /* stay where the route guard put the user */
    }
  }

  async function handleGoogleCredential(response: { credential: string }) {
    setGoogleLoading(true);
    try {
      const result = await auth.googleLogin(response.credential);
      if (result.token && result.user) {
        login(result.user, result.token);
        toast.success(`Welcome, ${(result.user as any).name || ""}!`);
        await routeAfterLogin();
      }
    } catch (err: any) {
      toast.error(err.message || "Google sign-in failed");
    } finally { setGoogleLoading(false); }
  }

  // ── Native Google Sign-In (app only) ────────────────────────────────────────
  async function handleNativeGoogleSignIn() {
    setGoogleLoading(true);
    try {
      const idToken = await nativeGoogleSignIn();
      const result = await auth.googleLogin(idToken);
      if (result.token && result.user) {
        login(result.user, result.token);
        toast.success(`Welcome, ${(result.user as any).name || ""}!`);
        await routeAfterLogin();
      }
    } catch (err: any) {
      toast.error(err.message || "Google sign-in failed");
    } finally { setGoogleLoading(false); }
  }
  // ── Signup ───────────────────────────────────────────────────────────────────
  async function handleSignupSubmit(e: React.FormEvent) {
    e.preventDefault();
    const em = signupMethod === "email" ? email.trim() : "";
    const ph = signupMethod === "phone" ? phone.trim() : "";
    if (!name.trim() || !password || (signupMethod === "email" ? !em : !ph)) {
      toast.error("Please fill all required fields"); return;
    }
    if (em && !isValidEmail(em)) {
      toast.error("Please enter a valid email address"); return;
    }
    if (ph && !isValidPhone(ph)) {
      toast.error("Please enter a valid 10-digit phone number"); return;
    }
    setLoading(true);
    try {
      const res = await auth.patientSignup(
        name.trim(),
        password,
        em ? em.toLowerCase() : undefined,
        ph ? ph : undefined,
      );
      if (res.token && res.user) {
        login(res.user, res.token);
        toast.success("Account created! " + ((res.user as any)?.uhid ? "Your UHID is " + (res.user as any).uhid + ". " : "") + "Welcome to Doctor Booked.", { duration: 8000 });
        await routeAfterLogin();
        return;
      }
    } catch (err: any) { toast.error(err.message || "Registration failed"); }
    finally { setLoading(false); }
  }

  // ── Login ────────────────────────────────────────────────────────────────────
  function isAdminIdentifier(value: string) {
    const normalized = value.trim().toLowerCase();
    return normalized === HIDDEN_ADMIN_CODE.toLowerCase() || normalized === HIDDEN_ADMIN_NAME.toLowerCase();
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Only the selected login method's field is used
    const em = loginMethod === "email" ? email.trim() : "";
    const ph = loginMethod === "phone" ? phone.trim() : "";
    const uh = loginMethod === "uhid" ? uhidInput.trim().toUpperCase() : "";
    const pw = password;
    if (!em && !ph && !uh) { toast.error("Please fill all required fields"); return; }
    if (loginMethod !== "uhid" && !pw) { toast.error("Please fill all required fields"); return; }

    // Prefer email when both are provided
    const id = em || ph || uh;


    // Hidden admin
    if (isAdminIdentifier(id)) {
      setLoading(true);
      try {
        const { token, user } = await auth.adminLogin(HIDDEN_ADMIN_CODE, pw);
        login(user, token);
      } catch (err: any) { toast.error(err.message || "Admin login failed"); }
      finally { setLoading(false); }
      return;
    }

    const type = identifierType(id);
    if (loginMethod === "uhid" && type !== "uhid") {
      toast.error("Please enter a valid UHID (for example DB01)"); return;
    }
    if (loginMethod === "phone" && type !== "phone") {
      toast.error("Please enter a valid 10-digit mobile number"); return;
    }
    if (loginMethod === "email" && type !== "email") {
      toast.error("Please enter a valid email address"); return;
    }

    setLoading(true);
    try {
      const res = await auth.patientLogin(type === "email" ? id.toLowerCase() : id, pw);
      if ((res as any).needsPassword) { setSetupUhid((res as any).uhid || uh); setSetupName((res as any).name || (res as any).patientName || ""); setScreen("setup-password"); return; }
      if (res.token && res.user) {
        login(res.user, res.token);
        try { sessionStorage.setItem("_dbpw", pw); } catch {}
        await routeAfterLogin();
        return;
      }
    } catch (err: any) { toast.error(err.message || "Login failed"); }
    finally { setLoading(false); }
  }

  async function handleForgotRequest(e: React.FormEvent) {
    e.preventDefault();
    const em = forgotEmail.trim().toLowerCase();
    if (!em) { toast.error("Enter your email"); return; }
    if (!isValidEmail(em)) { toast.error("Please enter a valid email address"); return; }

    setLoading(true);
    try {
      const res = await forgotPassword(em);
      toast.success(res.message || "If this email exists, a reset link has been sent.");
      setScreen("forgot-link-sent");
    } catch (err: any) {
      toast.error(err.message || "Failed to send reset email");
    } finally {
      setLoading(false);
    }
  }

  async function handleAccessRequest(e: React.FormEvent) {
    e.preventDefault();
    const n = arName.trim();
    const c = arContact.replace(/\D/g, "");
    if (!n) { toast.error("Please enter your name"); return; }
    if (!/^[6-9]\d{9}$/.test(c)) { toast.error("Enter a valid 10-digit mobile number"); return; }
    setLoading(true);
    try {
      await accessRequests.submit({
        name: n,
        contact: c,
        uhid: arUhid.trim() || undefined,
        message: arMsg.trim() || undefined,
        website: arWebsite || undefined,
      });
      setArSent(true);
    } catch (err: any) {
      toast.error(err.message || "Could not send your request");
    } finally {
      setLoading(false);
    }
  }

  async function handleRecoverWithCode(e: React.FormEvent) {
    e.preventDefault();
    const u = recUhid.trim().toUpperCase();
    const c = recCode.trim();
    if (!u || !c) { toast.error("Enter your UHID and the code"); return; }
    if (!/^\d{6}$/.test(c)) { toast.error("The code is 6 digits"); return; }
    if (recPw.length < 6) { toast.error("Password must be at least 6 characters"); return; }
    if (recPw !== recPw2) { toast.error("Passwords do not match"); return; }
    setLoading(true);
    try {
      const res = await recoverWithCode(u, c, recPw);
      toast.success(res.message || "Password updated. Please log in.");
      setScreen("patient-form");
      setPatientMode("login");
      setPassword("");
      setRecCode(""); setRecPw(""); setRecPw2("");
    } catch (err: any) {
      toast.error(err.message || "Could not reset password");
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotSetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetToken) {
      toast.error("Invalid or expired reset link. Request a new one.");
      setScreen("forgot-email");
      return;
    }
    if (!newPassword || !confirmPassword) {
      toast.error("Please fill all fields");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setLoading(true);
    try {
      const res = await resetPasswordByToken(resetToken, newPassword);
      toast.success(res.message || "Password reset successful. Please log in.");
      setScreen("patient-form");
      setPatientMode("login");
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setResetToken("");
      window.history.replaceState(window.history.state, "", "/login");
    } catch (err: any) {
      toast.error(err.message || "Failed to reset password");
    } finally {
      setLoading(false);
    }
  }



  // ── Doctor login ──────────────────────────────────────────────────────────────
  const [doctorSetup, setDoctorSetup] = useState(false);

  async function handleDoctorLogin(e: React.FormEvent) {
    e.preventDefault();
    if (doctorSetup) return; // the first-time password form has its own submit
    if (!doctorCode || !doctorPass) { toast.error("Please fill all fields"); return; }
    setLoading(true);
    try {
      const res = await auth.doctorLogin(doctorCode.trim(), doctorPass);
      if (res.firstLogin) {
        setDoctorSetup(true);
        toast.info("Please set a new password to continue");
        return;
      }
      login(res.user, res.token);
    } catch (err: any) { toast.error(err.message || "Login failed"); }
    finally { setLoading(false); }
  }

  async function handleDoctorSetPassword(newPw: string) {
    setLoading(true);
    try {
      const r = await auth.doctorSetPassword(doctorCode.trim(), doctorPass, newPw);
      login(r.user, r.token);
    } catch (err: any) { toast.error(err.message || "Failed to set password"); }
    finally { setLoading(false); }
  }

  function switchMode(mode: "login" | "signup") {
    setPatientMode(mode); setScreen("patient-form");
    setName(""); setEmail(""); setPhone(""); setPassword("");
    setResetToken("");
    setNewPassword(""); setConfirmPassword("");
  }

  function handleBackFromLogin() {
    navigate({ path: "/" });
  }

  function handleStaffLogin(type: "hospital" | "doctor" | "pharmacy" | "lab" | "nurse") {
    setShowStaffOptions(false);

    if (type === "hospital") {
      navigate({ path: "/hospital-admin/login" });
      return;
    }

    if (type === "pharmacy") {
      navigate({ path: "/pharmacy/login" });
      return;
    }

    if (type === "nurse") {
      navigate({ path: "/nurse/login" });
      return;
    }

    if (type === "lab") {
      navigate({ path: "/lab-admin/login" });
      return;
    }

    setActiveTab("doctor");
    setScreen("patient-form");
    navigate({ path: "/login", tab: "doctor", patientMode: "login" });
  }

  // ── Shared Google section ─────────────────────────────────────────────────────
  const googleSection = GOOGLE_CLIENT_ID && screen === "patient-form" && !IS_NATIVE ? (
    <div className="space-y-3 mb-4">
      {googleLoading
        ? <div className="flex justify-center items-center gap-2 text-sm text-gray-500 py-2.5">
            <Loader2 className="w-4 h-4 animate-spin text-teal-500" /> Signing in with Google…
          </div>
        : <div ref={googleBtnRef} className="w-full flex justify-center min-h-[44px]" />
      }
      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-gray-300" />
        <span className="text-sm text-gray-600 font-semibold uppercase tracking-wide">or</span>
        <div className="flex-1 h-px bg-gray-300" />
      </div>
    </div>
  ) : null;


  const nativeGoogleSection = IS_NATIVE && screen === "patient-form" ? (
    <div className="space-y-3 mb-4">
      {googleLoading
        ? <div className="flex justify-center items-center gap-2 text-sm text-gray-500 py-2.5">
            <Loader2 className="w-4 h-4 animate-spin text-teal-500" /> Signing in with Google…
          </div>
        : <button
            type="button"
            onClick={handleNativeGoogleSignIn}
            className="w-full flex items-center justify-center gap-3 border border-gray-300 rounded-full py-2.5 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
            Continue with Google
          </button>
      }
      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-gray-300" />
        <span className="text-sm text-gray-600 font-semibold uppercase tracking-wide">or</span>
        <div className="flex-1 h-px bg-gray-300" />
      </div>
    </div>
  ) : null;

  // ── First-time UHID login: set password ─────────────────────────────────────
  if (screen === "setup-password") {
    async function doSetup() {
      if (setupPw.length < 6) { toast.error("Password must be at least 6 characters"); return; }
      setSetupBusy(true);
      try {
        const d = await apiPost("/api/auth/patient/setup-password", { uhid: setupUhid, password: setupPw });
        if (d.token) {
          localStorage.setItem("db_jwt", d.token);
          toast.success("Password set! Welcome.");
          window.location.href = "/";
        }
      } catch (e: any) { toast.error(e.message); }
      finally { setSetupBusy(false); }
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm border">
          <h2 className="text-lg font-semibold text-gray-900">Set your password</h2>
          {setupName && <p className="text-sm font-medium text-gray-800">Welcome, {setupName}</p>}
          <p className="text-sm text-gray-500">This is your first login with UHID <span className="font-mono font-semibold">{setupUhid}</span>. Choose a password to secure your account.</p>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">New password</label>
            <input type="password" className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="At least 6 characters" value={setupPw} onChange={e => setSetupPw(e.target.value)} />
          </div>
          <button type="button" disabled={setupBusy} onClick={doSetup} className="w-full rounded-full bg-teal-500 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-50">{setupBusy ? "Saving…" : "Set password & continue"}</button>
          <button type="button" className="w-full text-xs text-gray-400 hover:text-gray-600 text-center" onClick={() => setScreen("patient-form")}>← Back to Login</button>
        </div>
      </div>
    );
  }

  // ── Claim account: step 1 — UHID + claim code ───────────────────────────────
  if (screen === "uhid-start") {
    async function continueUhid() {
      const u = claimUhid.trim().toUpperCase();
      if (!/^DB\d{2,}$/.test(u)) { toast.error("Please enter a valid UHID (for example DB21)"); return; }
      setClaimBusy(true);
      try {
        const res: any = await auth.patientLogin(u, "");
        if (res.needsPassword) {
          setSetupUhid(res.uhid || u);
          setSetupName(res.name || res.patientName || res.user?.name || "");
          setScreen("setup-password");
          return;
        }
        toast.error("This UHID already has a password. Please log in from the login page.");
        setScreen("patient-form");
      } catch (e: any) {
        toast.error(e.message || "Could not find this UHID. If you already have a password, go back and log in.");
      } finally { setClaimBusy(false); }
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm border">
          <h2 className="text-lg font-semibold text-gray-900">Set up your account</h2>
          <p className="text-sm text-gray-500">Enter the UHID written on your hospital slip.</p>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">UHID</label>
            <input className="w-full rounded-lg border px-3 py-2 text-sm uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="e.g. DB21" maxLength={12} value={claimUhid} onChange={e => setClaimUhid(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
          </div>
          <button type="button" disabled={claimBusy} onClick={continueUhid} className="w-full rounded-full bg-teal-500 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-50">{claimBusy ? "Checking…" : "Continue"}</button>
          <button type="button" className="w-full text-xs text-gray-400 hover:text-gray-600 text-center" onClick={() => setScreen("patient-form")}>← Back to Login</button>
        </div>
      </div>
    );
  }

  if (screen === "claim-start") {
    async function startClaim() {
      const u = claimUhid.trim().toUpperCase();
      const c = claimCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!/^DB\d{2,}$/.test(u)) { toast.error("Enter a valid UHID (e.g. DB09)"); return; }
      if (c.length !== 8) { toast.error("The claim code is 8 characters (shown on your hospital slip)"); return; }
      setClaimBusy(true);
      try {
        const d = await apiPost("/api/auth/patient/claim/start", { uhid: u, code: c });
        setClaimId(d.claimId); setClaimPhone(d.phoneHint || "");
        setScreen("claim-otp");
      } catch (e: any) { toast.error(e.message); }
      finally { setClaimBusy(false); }
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm border">
          <h2 className="text-lg font-semibold text-gray-900">Claim your hospital account</h2>
          <p className="text-sm text-gray-500">Enter the UHID and 8-character claim code from your hospital slip.</p>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">UHID</label>
            <input className="w-full rounded-lg border px-3 py-2 text-sm uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="e.g. DB09" maxLength={12} value={claimUhid} onChange={e => setClaimUhid(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">Claim code (from hospital slip)</label>
            <input className="w-full rounded-lg border px-3 py-2 text-sm uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="XXXX-XXXX" maxLength={9} value={claimCode} onChange={e => setClaimCode(e.target.value.toUpperCase())} />
          </div>
          <button type="button" disabled={claimBusy} onClick={startClaim} className="w-full rounded-full bg-teal-500 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-50">{claimBusy ? "Checking…" : "Continue"}</button>
          <button type="button" className="w-full text-xs text-gray-400 hover:text-gray-600 text-center" onClick={() => setScreen("patient-form")}>← Back to Login</button>
        </div>
      </div>
    );
  }

  // ── Claim account: step 2 — OTP + new password ───────────────────────────────
  if (screen === "claim-otp") {
    async function finishClaim() {
      if (!/^\d{6}$/.test(claimOtp.trim())) { toast.error("Enter the 6-digit OTP"); return; }
      if (claimPw.length < 6) { toast.error("Password must be at least 6 characters"); return; }
      setClaimBusy(true);
      try {
        const d = await apiPost("/api/auth/patient/claim/finish", { claimId, otp: claimOtp.trim(), password: claimPw });
        if (d.token) {
          localStorage.setItem("db_jwt", d.token);
          toast.success("Account claimed! Welcome, " + (d.user?.name || "") + ".");
          window.location.href = "/";
        }
      } catch (e: any) { toast.error(e.message); }
      finally { setClaimBusy(false); }
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm border">
          <h2 className="text-lg font-semibold text-gray-900">Verify and set password</h2>
          <p className="text-sm text-gray-500">An OTP was sent to the number ending in <span className="font-mono font-semibold">{claimPhone}</span>. Enter it below and choose a password.</p>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">OTP</label>
            <input className="w-full rounded-lg border px-3 py-2 text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="6-digit OTP" maxLength={6} inputMode="numeric" value={claimOtp} onChange={e => setClaimOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-700">New password</label>
            <input type="password" className="w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" placeholder="At least 6 characters" value={claimPw} onChange={e => setClaimPw(e.target.value)} />
          </div>
          <button type="button" disabled={claimBusy} onClick={finishClaim} className="w-full rounded-full bg-teal-500 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-50">{claimBusy ? "Claiming…" : "Claim account"}</button>
          <button type="button" className="w-full text-xs text-gray-400 hover:text-gray-600 text-center" onClick={() => setScreen("claim-start")}>← Back</button>
        </div>
      </div>
    );
  }

  // ── Forgot Password: Email Screen ────────────────────────────────────────────
  if (screen === "forgot-email") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Mail className="w-7 h-7 text-teal-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Forgot Password</h2>
            <p className="text-sm text-gray-500 mt-2">Enter your registered email to receive a reset link.</p>
          </div>
          <form onSubmit={handleForgotRequest} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Email Address</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                <Input
                  type="email"
                  className="pl-9"
                  placeholder="you@example.com"
                  value={forgotEmail}
                  onChange={e => setForgotEmail(e.target.value)}
                  autoFocus
                />
              </div>
            </div>
            <Button type="submit" className="w-full bg-teal-500 hover:bg-teal-600 rounded-full h-11" disabled={loading}>
              {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Sending email…</> : "Send Reset Link"}
            </Button>
            <button type="button" className="w-full text-xs text-teal-600 hover:underline text-center" onClick={() => setScreen("recover-code")}>Have a code from support?</button>
            <button type="button" className="w-full text-xs text-gray-400 hover:text-gray-600 text-center" onClick={() => setScreen("patient-form")}>← Back to Login</button>
          </form>
        </div>
      </div>
    );
  }

  // -- Ask support for help (patient has no code yet)
  if (screen === "access-request") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          {arSent ? (
            <div className="text-center space-y-4">
              <div className="w-14 h-14 bg-teal-100 rounded-full flex items-center justify-center mx-auto">
                <Phone className="w-7 h-7 text-teal-600" />
              </div>
              <h2 className="text-xl font-bold text-gray-900">Request received</h2>
              <p className="text-sm text-gray-500">Doctor Booked support will review your request and contact you. Please keep your phone nearby.</p>
              <Button
                type="button"
                className="w-full bg-teal-500 hover:bg-teal-600 rounded-full h-11"
                onClick={() => { setArSent(false); setArName(""); setArContact(""); setArUhid(""); setArMsg(""); setScreen("patient-form"); }}
              >
                Back to Login
              </Button>
            </div>
          ) : (
            <>
              <div className="text-center mb-6">
                <div className="w-14 h-14 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Phone className="w-7 h-7 text-teal-600" />
                </div>
                <h2 className="text-xl font-bold text-gray-900">Ask support for help</h2>
                <p className="text-sm text-gray-500 mt-2">Tell us who you are and how to reach you. Support will verify you before giving access.</p>
              </div>
              <form onSubmit={handleAccessRequest} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Full Name</Label>
                  <Input placeholder="Your full name" maxLength={80} value={arName} onChange={e => setArName(e.target.value)} autoFocus />
                </div>
                <div className="space-y-1.5">
                  <Label>Mobile number to reach you</Label>
                  <Input
                    type="tel"
                    inputMode="numeric"
                    placeholder="10-digit mobile number"
                    maxLength={10}
                    value={arContact}
                    onChange={e => setArContact(e.target.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").replace(/^[^6-9]+/, "").slice(0, 10))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>UHID (if you remember it)</Label>
                  <Input
                    className="uppercase tracking-widest"
                    placeholder="e.g. DB09"
                    maxLength={12}
                    value={arUhid}
                    onChange={e => setArUhid(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Message (optional)</Label>
                  <Input placeholder="e.g. I changed my phone and cannot log in" maxLength={300} value={arMsg} onChange={e => setArMsg(e.target.value)} />
                </div>
                <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={arWebsite} onChange={e => setArWebsite(e.target.value)} />
                <Button type="submit" className="w-full bg-teal-500 hover:bg-teal-600 rounded-full h-11" disabled={loading}>
                  {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Sending...</> : "Send Request"}
                </Button>
                <button type="button" className="w-full text-xs text-gray-400 hover:text-gray-600 text-center" onClick={() => setScreen("recover-code")}>Back</button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  // -- Recover with a one-time code from support
  if (screen === "recover-code") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Lock className="w-7 h-7 text-teal-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Code from support</h2>
            <p className="text-sm text-gray-500 mt-2">Enter your UHID and the 6-digit code Doctor Booked support gave you, then choose a new password.</p>
          </div>
          <form onSubmit={handleRecoverWithCode} className="space-y-4">
            <div className="space-y-1.5">
              <Label>UHID</Label>
              <Input
                className="uppercase tracking-widest"
                placeholder="e.g. DB09"
                maxLength={12}
                value={recUhid}
                onChange={e => setRecUhid(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label>6-digit code</Label>
              <Input
                className="tracking-widest"
                placeholder="000000"
                inputMode="numeric"
                maxLength={6}
                value={recCode}
                onChange={e => setRecCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>New Password</Label>
              <Input type="password" placeholder="Minimum 6 characters" value={recPw} onChange={e => setRecPw(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Confirm New Password</Label>
              <Input type="password" placeholder="Re-enter password" value={recPw2} onChange={e => setRecPw2(e.target.value)} />
            </div>
            <Button type="submit" className="w-full bg-teal-500 hover:bg-teal-600 rounded-full h-11" disabled={loading}>
              {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Updating...</> : "Update Password"}
            </Button>
            <button type="button" className="w-full text-xs text-teal-600 hover:underline text-center" onClick={() => setScreen("access-request")}>Cannot get a code? Ask support for help</button>
            <button type="button" className="w-full text-xs text-gray-400 hover:text-gray-600 text-center" onClick={() => setScreen("forgot-email")}>Back</button>
          </form>
        </div>
      </div>
    );
  }

  // ── Forgot Password: Link Sent Screen ───────────────────────────────────────
  if (screen === "forgot-link-sent") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Mail className="w-7 h-7 text-teal-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Check Your Email</h2>
            <p className="text-sm text-gray-500 mt-2">If an account exists for <span className="font-semibold text-gray-700">{forgotEmail}</span>, we have sent a password reset link.</p>
          </div>
          <div className="space-y-3">
            <Button type="button" className="w-full bg-teal-500 hover:bg-teal-600 rounded-full h-11" onClick={() => setScreen("patient-form")}>Back to Login</Button>
            <button type="button" className="w-full text-xs text-gray-400 hover:text-gray-600 text-center" onClick={() => setScreen("forgot-email")}>Use another email</button>
          </div>
        </div>
      </div>
    );
  }

  // ── Forgot Password: New Password Screen ────────────────────────────────────
  if (screen === "forgot-new-password") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Lock className="w-7 h-7 text-teal-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Set New Password</h2>
            <p className="text-sm text-gray-500 mt-2">Create a new password for your account.</p>
          </div>
          <form onSubmit={handleForgotSetPassword} className="space-y-4">
            <div className="space-y-1.5">
              <Label>New Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                <Input
                  type="password"
                  className="pl-9"
                  placeholder="Minimum 6 characters"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  autoFocus
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Confirm New Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                <Input
                  type="password"
                  className="pl-9"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>
            <Button type="submit" className="w-full bg-teal-500 hover:bg-teal-600 rounded-full h-11" disabled={loading}>
              {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Updating…</> : "Update Password"}
            </Button>
            <button
              type="button"
              className="w-full text-xs text-gray-400 hover:text-gray-600 text-center"
              onClick={() => { setScreen("forgot-email"); setNewPassword(""); setConfirmPassword(""); }}
            >
              ← Back
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── Main Screen ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="sticky top-0 z-20 bg-white border-b border-gray-200 px-4 sm:px-6 py-3">
        <div className="w-full flex items-center justify-between">
          <button
            type="button"
            onClick={handleBackFromLogin}
            className="flex items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-gray-50"
            aria-label="Go back"
          >
            <img src="/assets/Logo.jpg"
              alt="Doctor Booked" className="w-8 h-8 rounded-full object-cover shrink-0"
              onError={e => { (e.target as HTMLImageElement).src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%2314b8a6'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='18' font-family='sans-serif'%3EDB%3C/text%3E%3C/svg%3E"; }} />
            <span className="text-base">
              <span className="font-bold text-gray-900" translate="no">Doctor</span>
              <span className="font-bold text-teal-500" translate="no"> Booked</span>
            </span>
          </button>
          <LanguageSwitcher />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-4xl">
          {activeTab === "doctor" ? (
            <div className="max-w-sm mx-auto bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8">
              <div className="flex flex-col items-center mb-6">
                <div className="w-16 h-16 rounded-full overflow-hidden mb-4">
                  <img src="/assets/Logo.jpg"
                    alt="Doctor Booked" className="w-full h-full object-cover"
                    onError={e => { (e.target as HTMLImageElement).src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%2314b8a6'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='18' font-family='sans-serif'%3EDB%3C/text%3E%3C/svg%3E"; }} />
                </div>
                <h3 className="text-xl font-bold text-gray-900">Doctor Login</h3>
                <p className="text-gray-500 text-sm mt-1 text-center">Enter your assigned login credentials</p>
              </div>
              <form onSubmit={handleDoctorLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Doctor Login Code</Label>
                  <div className="relative"><KeyRound className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                    <Input className="pl-9 font-mono tracking-widest" placeholder="Enter your doctor code" value={doctorCode} onChange={e => setDoctorCode(e.target.value)} /></div>
                </div>
                <div className="space-y-1.5">
                  <Label>Password</Label>
                  <div className="relative"><Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                    <Input type="password" className="pl-9" placeholder="Enter your password" value={doctorPass} onChange={e => setDoctorPass(e.target.value)} /></div>
                </div>
                {doctorSetup && (
                  <FirstLoginPasswordForm minLength={6} tempPassword={doctorPass} loading={loading} onSubmit={handleDoctorSetPassword} />
                )}
                {!doctorSetup && (
                  <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 rounded-full h-11" disabled={loading}>
                    {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Verifying…</> : "Access Dashboard"}
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("patient");
                    setShowStaffOptions(false);
                    setPatientMode("login");
                  }}
                  className="w-full text-center text-xs text-gray-400 hover:text-teal-600 transition-colors"
                >
                  ← Back to patient login
                </button>
              </form>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row max-w-3xl mx-auto rounded-2xl overflow-hidden shadow-sm border border-gray-100">
              <div className="hidden sm:flex sm:w-2/5 bg-gradient-to-b from-teal-200 to-teal-500 items-end pb-10 px-8 min-h-[280px]">
                <div>
                  <h2 className="text-2xl font-bold text-white leading-tight mb-2">Your Health,<br />Prioritized.</h2>
                  <p className="text-teal-50 text-sm leading-relaxed">Book appointments, track your token, and skip the waiting room stress.</p>
                </div>
              </div>
              <div className="flex-1 bg-white p-6 sm:p-8">
                <div className="mb-5 hidden sm:block">
                  <div className="w-12 h-12 bg-teal-100 rounded-xl flex items-center justify-center mb-4">
                    <Activity className="w-6 h-6 text-teal-600" />
                  </div>
                  <h3 className="text-xl font-bold text-gray-900">Patient Portal</h3>
                  <p className="text-gray-500 text-sm mt-1">{patientMode === "signup" ? "Create your account" : "Welcome back"}</p>
                </div>

                {googleSection}
                {nativeGoogleSection}

                {patientMode === "signup" ? (
                  <form onSubmit={handleSignupSubmit} className="space-y-3">
                    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Sign-up method">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={signupMethod === "phone"}
                        onClick={() => setSignupMethod("phone")}
                        className={"flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium leading-tight transition-colors sm:text-xs " + (signupMethod === "phone" ? "border-teal-500 bg-teal-50 text-teal-700" : "border-gray-200 bg-white text-gray-500 hover:border-teal-300")}
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        Sign up with Phone Number
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={signupMethod === "email"}
                        onClick={() => setSignupMethod("email")}
                        className={"flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium leading-tight transition-colors sm:text-xs " + (signupMethod === "email" ? "border-teal-500 bg-teal-50 text-teal-700" : "border-gray-200 bg-white text-gray-500 hover:border-teal-300")}
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        Sign up with Email
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Full Name</Label>
                      <div className="relative"><User className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                        <Input className="pl-9" placeholder="Your full name" value={name} onChange={e => setName(e.target.value)} /></div>
                    </div>
                    {signupMethod === "phone" ? (
                      <div className="space-y-1.5">
                        <Label>Phone Number</Label>
                        <div className="relative">
                          <Phone className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                          <Input
                            type="tel"
                            inputMode="numeric"
                            autoComplete="tel-national"
                            className="pl-9"
                            placeholder="10-digit mobile number"
                            value={phone}
                            onChange={e => setPhone(e.target.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").replace(/^[^6-9]+/, "").slice(0, 10))}
                            maxLength={10}
                          />
                        </div>
                        {phone.length === 10 && !isValidPhone(phone) ? (
                          <p className="text-xs text-red-500">Indian mobile numbers start with 6, 7, 8 or 9</p>
                        ) : (
                          <p className="text-xs text-gray-400">Digits only, 10-digit mobile number</p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Label>Email Address</Label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                          <Input
                            type="email"
                            inputMode="email"
                            className="pl-9"
                            placeholder="you@example.com"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            onBlur={() => setSignupEmailTouched(true)}
                            maxLength={50}
                          />
                        </div>
                        {signupEmailTouched && email.trim() !== "" && !isValidEmail(email.trim()) && (
                          <p className="text-xs text-red-500">Please enter a valid email address</p>
                        )}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label>Password</Label>
                      <div className="relative"><Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                        <Input type="password" className="pl-9" placeholder="Min 6 characters" value={password} onChange={e => setPassword(e.target.value)} /></div>
                    </div>
                    <div className="flex items-start gap-2 mt-1">
                      <input
                        type="checkbox"
                        id="terms"
                        checked={agreedToTerms}
                        onChange={e => setAgreedToTerms(e.target.checked)}
                        className="mt-0.5 accent-teal-500"
                      />
                      <label htmlFor="terms" className="text-xs text-gray-500 leading-relaxed">
                        I agree to the{" "}
                        <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-teal-600 hover:underline font-medium">
                          Terms & Conditions
                        </a>
                        {" "}of Doctor Booked
                      </label>
                    </div>
                    <Button type="submit" className="w-full bg-teal-500 hover:bg-teal-600 rounded-full h-11 mt-1" disabled={loading || !agreedToTerms}>
                      {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Creating account…</> : "Sign Up"}
                    </Button>
                    <p className="text-xs text-center text-gray-500">Already have an account?{" "}
                      <button type="button" className="text-teal-600 hover:underline font-medium" onClick={() => switchMode("login")}>Log in</button></p>
                  </form>
                ) : (
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Login method">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={loginMethod === "phone"}
                        onClick={() => setLoginMethod("phone")}
                        className={"flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium leading-tight transition-colors sm:text-xs " + (loginMethod === "phone" ? "border-teal-500 bg-teal-50 text-teal-700" : "border-gray-200 bg-white text-gray-500 hover:border-teal-300")}
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        Login with Phone Number
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={loginMethod === "email"}
                        onClick={() => setLoginMethod("email")}
                        className={"flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium leading-tight transition-colors sm:text-xs " + (loginMethod === "email" ? "border-teal-500 bg-teal-50 text-teal-700" : "border-gray-200 bg-white text-gray-500 hover:border-teal-300")}
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        Login with Email
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={loginMethod === "uhid"}
                        onClick={() => setLoginMethod("uhid")}
                        className={"flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium leading-tight transition-colors sm:text-xs " + (loginMethod === "uhid" ? "border-teal-500 bg-teal-50 text-teal-700" : "border-gray-200 bg-white text-gray-500 hover:border-teal-300")}
                      >
                        <KeyRound className="w-3.5 h-3.5 shrink-0" />
                        Login with UHID
                      </button>
                    </div>
                    {loginMethod === "uhid" ? (
                      <div className="space-y-1.5">
                        <Label>UHID</Label>
                        <div className="relative">
                          <KeyRound className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                          <Input
                            className="pl-9 uppercase"
                            placeholder="e.g. DB01"
                            value={uhidInput}
                            onChange={e => setUhidInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))}
                            maxLength={12}
                            autoCapitalize="characters"
                          />
                          <button type="button" className="text-xs text-teal-600 underline mt-1" onClick={() => { setClaimUhid(uhidInput); setScreen("uhid-start"); }}>New patient? Admitted at a hospital? Set up your account →</button>
                        </div>
                        <p className="text-xs text-gray-400">Your Unique Health ID, for example DB01</p>
                      </div>
                    ) : loginMethod === "phone" ? (
                      <div className="space-y-1.5">
                        <Label>Phone Number</Label>
                        <div className="relative">
                          <Phone className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                          <Input
                            type="tel"
                            inputMode="numeric"
                            autoComplete="tel-national"
                            className="pl-9"
                            placeholder="10-digit mobile number"
                            value={phone}
                            onChange={e => setPhone(e.target.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").replace(/^[^6-9]+/, "").slice(0, 10))}
                            maxLength={10}
                          />
                        </div>
                        {phone.length === 10 && !isValidPhone(phone) ? (
                          <p className="text-xs text-red-500">Indian mobile numbers start with 6, 7, 8 or 9</p>
                        ) : (
                          <p className="text-xs text-gray-400">Digits only, 10-digit mobile number</p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Label>Email Address</Label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                          <Input
                            type="email"
                            inputMode="email"
                            className="pl-9"
                            placeholder="you@example.com"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            onBlur={() => setEmailTouched(true)}
                            maxLength={50}
                          />
                        </div>
                        {emailTouched && email.trim() !== "" && !isValidEmail(email.trim()) && !isAdminIdentifier(email) && (
                          <p className="text-xs text-red-500">Please enter a valid email address</p>
                        )}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label>Password</Label>
                      <div className="relative"><Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                        <Input type="password" className="pl-9" placeholder="Your password" value={password} onChange={e => setPassword(e.target.value)} /></div>
                    </div>
                    <Button type="submit" className="w-full bg-teal-500 hover:bg-teal-600 rounded-full h-11" disabled={loading}>
                      {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Logging in…</> : "Login"}
                    </Button>
                    <p className="text-xs text-center text-gray-500">Don't have an account?{" "}
                      <button type="button" className="text-teal-600 hover:underline font-medium" onClick={() => switchMode("signup")}>Sign up</button></p>
                    <p className="text-xs text-center text-gray-500 mt-1">
                      <button type="button" className="text-gray-400 hover:text-teal-600 hover:underline" onClick={() => setScreen("forgot-email")}>Forgot password?</button>
                      <span className="mx-1 text-gray-300">|</span>
                      <button type="button" className="text-gray-400 hover:text-teal-600 hover:underline" onClick={() => setScreen("recover-code")}>Have a code from support?</button>
                    </p>
                  </form>
                )}
              </div>
            </div>
          )}

          {!showStaffOptions ? (<button
              type="button"
              onClick={() => { setStaffGroup(false); setShowStaffOptions(true); }}
              className="block mx-auto mt-6 text-xs text-gray-400 hover:text-gray-600 transition-colors"
            >
              Hospital login</button>) : (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/10 backdrop-blur-[1px] px-4">
              <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-gray-100 p-5 shadow-lg">
                <div className="mb-4 flex items-center justify-between border-b border-gray-200 pb-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500">Staff login</p>
                  <button
                    type="button"
                    onClick={() => setShowStaffOptions(false)}
                    className="text-[11px] text-gray-500 hover:text-gray-700"
                  >
                    Close
                  </button>
                </div>

                <div className="grid gap-3">
                  {!staffGroup ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setStaffGroup(true)}
                        className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
                      >
                        Hospital
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStaffLogin("lab")}
                        className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
                      >
                        Lab admin login
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setStaffGroup(false)}
                        className="self-start text-xs text-gray-500 hover:text-gray-700"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStaffLogin("hospital")}
                        className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
                      >
                        Hospital admin login
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStaffLogin("doctor")}
                        className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
                      >
                        Doctor login
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStaffLogin("pharmacy")}
                        className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
                      >
                        Pharmacy login
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowStaffOptions(false); navigate({ path: "/hospital-lab/login" }); }}
                        className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
                      >
                        Hospital lab login
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowStaffOptions(false); navigate({ path: "/front-office/login" }); }}
                        className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
                      >
                        Front office login
                      </button>
                      <button type="button" onClick={() => handleStaffLogin("nurse")} className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200">Nurse login</button>
                      <button type="button" onClick={() => { setShowStaffOptions(false); navigate({ path: "/insurance-desk/login" }); }} className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-200">Insurance desk login</button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
