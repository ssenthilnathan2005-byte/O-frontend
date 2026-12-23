import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Activity, AlertCircle, ArrowLeft, Calendar, CheckCircle2, Clock,
         CreditCard, FileText, Hash, IndianRupee, Loader2, MapPin, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { bookings as bookingsApi, payments, patients, familyMembers } from "../../api";
import { useStore } from "../../context/StoreContext";
import { useRouter } from "../../router/RouterContext";
import {
  getAvailableDates, getSessionLabel, getSessionLabelForDate,
  isSessionAvailable, isSessionAvailableForDate, makeSessionId, resolveSessionTiming,
} from "../../data/seed";
import { getSymptomsForSpecialty } from "../../data/doctorSymptoms";
import { fetchLiveWait } from "../../lib/liveWait";
import type { LiveWait } from "../../lib/liveWait";
import type { Doctor, Hospital, FamilyMember } from "../../api";
import type { SessionType } from "../../types";

let razorpayScriptPromise: Promise<boolean> | null = null;

// Razorpay script loader — loads once and reuses the same promise
function loadRazorpay(): Promise<boolean> {
  if ((window as any).Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );

    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(true), { once: true });
      existingScript.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });

  return razorpayScriptPromise;
}

interface Props {
  maxDate?: string;
  doctor: Doctor;
  hospital: Hospital;
  open: boolean;
  onClose: () => void;
}

type Step = "date" | "session" | "token" | "for-whom" | "complaint" | "payment" | "tracking-info" | "success";

export default function BookingDialog({ doctor, hospital, open, onClose, maxDate }: Props) {
  const { user, bookings, tokenStates, isSessionCancelled, getOrCreateTokenState, addBookingToStore, refreshFromStorage } = useStore();
  const { navigate } = useRouter();
  const [step, setStep]                 = useState<Step>("date");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSession, setSelectedSession] = useState<SessionType | "">("");
  const [tokenNumber, setTokenNumber]   = useState(0);
  const [trackerSessionId, setTrackerSessionId] = useState("");
  const [complaint, setComplaint]       = useState("");
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [patientName, setPatientName]   = useState("");
  const [patientGender, setPatientGender] = useState("");
  const [patientBloodGroup, setPatientBloodGroup] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [patientAge, setPatientAge]     = useState("");
  const [bookingFor, setBookingFor]     = useState<"self" | "other" | "">("");
  const [familyMemberId, setFamilyMemberId] = useState("");
  const [showOthers, setShowOthers] = useState(false);
  const memberIdForBooking = () => (bookingFor === "other" && familyMemberId && family.find(m => m.id === familyMemberId)?.name === patientName ? familyMemberId : undefined);
  const [patientYob, setPatientYob] = useState("");
  const bookingYearNow = new Date().getFullYear();
  const patientYobNum = Number(patientYob);
  const patientYobValid = /^\d{4}$/.test(patientYob) && patientYobNum >= bookingYearNow - 120 && patientYobNum <= bookingYearNow;
  // Someone else: age is worked out from the year of birth. Myself: age comes from the saved profile.
  const patientAgeFinal = bookingFor === "other" ? (patientYobValid ? String(bookingYearNow - patientYobNum) : "") : patientAge;
  const [profile, setProfile] = useState<{ name: string; phone: string; age: string; yearOfBirth?: string; area?: string; bloodGroup?: string; gender?: string; isComplete: boolean } | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [family, setFamily] = useState<FamilyMember[]>([]);
  const [paying, setPaying]             = useState(false);
  const [payError, setPayError]         = useState("");
  const [isRazorpayReady, setIsRazorpayReady] = useState(false);
  const orderPrefetchInFlight = useRef(false);
  const [prefetchedOrder, setPrefetchedOrder] = useState<null | {
    keyId: string;
    amount: number;
    currency: string;
    orderId: string;
    doctorName: string;
    hospitalName: string;
  }>(null);
  const [prefetchingOrder, setPrefetchingOrder] = useState(false);
  // dialogOpen is false while Razorpay is active — releases Radix body overflow lock
  const [dialogOpen, setDialogOpen] = useState(false);

  // Back-button support: each forward step gets its own browser-history entry,
  // so the phone's back button and the on-screen Back button both step back
  // inside the dialog without reloading the page. All form data lives in this
  // component, so it is kept when going back and forward.
  const STEP_ORDER: Step[] = ["date", "session", "token", "for-whom", "complaint", "payment"];
  const stepRef = useRef<Step>("date");
  const payingRef = useRef(false);
  const pushedRef = useRef(0);
  stepRef.current = step;
  payingRef.current = paying;

  function goToStep(next: Step) {
    window.history.pushState({ ...(window.history.state ?? {}), bookingStep: next }, "");
    pushedRef.current = Math.max(0, STEP_ORDER.indexOf(next));
    setStep(next);
  }

  function goBackStep() {
    if (pushedRef.current > 0) window.history.back();
  }

  function dismiss() {
    const n = pushedRef.current;
    const finished = stepRef.current === "tracking-info" || stepRef.current === "success";
    handleClose();
    if (n > 0 && !finished) window.history.go(-n);
  }

  useEffect(() => {
    if (!open) return;
    const onPop = (e: PopStateEvent) => {
      if (payingRef.current) return;
      if (stepRef.current === "tracking-info" || stepRef.current === "success") return;
      const target = ((e.state as { bookingStep?: Step } | null)?.bookingStep ?? "date") as Step;
      pushedRef.current = Math.max(0, STEP_ORDER.indexOf(target));
      setStep(target);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  // Keep dialogOpen in sync with the external open prop, but hide dialog while paying
  useEffect(() => { setDialogOpen(open && !paying); }, [open, paying]);

  // Fetch the patient's saved profile whenever the dialog opens
  useEffect(() => {
    if (!open) return;
    setProfileLoading(true);
    patients.getProfile()
      .then(p => {
          setProfile(p);
          if (!p.area || !p.bloodGroup || !p.gender) {
            try { sessionStorage.setItem("db_after_profile", JSON.stringify({ path: "/patient/hospital", id: hospital.id })); } catch {}
            handleClose();
            navigate({ path: "/patient/profile" });
          }
        })
      .catch(() => setProfile(null))
      .finally(() => setProfileLoading(false));
  }, [open]);

  // Fetch family member pills whenever the dialog opens
  useEffect(() => {
    if (!open) return;
    familyMembers.list().then(setFamily).catch(() => setFamily([]));
  }, [open]);

  const availableDates = useMemo(() => {
    const base = getAvailableDates();
    if (!maxDate) return base;
    const out: string[] = [];
    const start = new Date(base[0] + "T00:00:00Z");
    for (let i = 0; i < 60; i++) {
      const d = new Date(start);
      d.setUTCDate(start.getUTCDate() + i);
      const ds = d.toISOString().slice(0, 10);
      if (ds > maxDate) break;
      out.push(ds);
    }
    if (out.length && out[out.length - 1] < maxDate) out.push(maxDate);
    return out.length ? out : base;
  }, [maxDate]);
  const patientUser = user as { id: string; email: string; name: string; role: "patient" };

  // Pre-load token states when dialog opens
  useEffect(() => {
    if (!open) return;
    const today = new Date().toISOString().split("T")[0];
    for (const s of doctor.sessions as SessionType[]) {
      const sid = makeSessionId(doctor.id, today, s);
      getOrCreateTokenState(sid, doctor.id, today, s);
    }
  }, [open, doctor.id, doctor.sessions, getOrCreateTokenState]);

  function getBookedCount(date: string, session: string): number {
    const sid = makeSessionId(doctor.id, date, session);
    const state = tokenStates[sid];
    if (state) return Object.keys(state.tokenStatuses).length;
    return bookings.filter(b => b.sessionId === sid && b.paymentDone && b.status !== "cancelled").length;
  }

  // -- Estimated wait ----------------------------------------------------------
  // Clock tick so the estimate stays fresh while the dialog is open.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (!open) return;
    setNowTick(Date.now());
    const t = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [open]);

  // Load the live queue for the chosen date (the preload above only covers today).
  useEffect(() => {
    if (!open || !selectedDate) return;
    for (const s of doctor.sessions as SessionType[]) {
      getOrCreateTokenState(makeSessionId(doctor.id, selectedDate, s), doctor.id, selectedDate, s);
    }
  }, [open, selectedDate, doctor.id, doctor.sessions]); // eslint-disable-line react-hooks/exhaustive-deps

  // Server wait estimate (average consultation time), the same one the token tracker and the finder show.
  const [liveWaits, setLiveWaits] = useState<Record<string, LiveWait | null>>({});
  useEffect(() => {
    if (!open || !selectedDate) return;
    let stop = false;
    const load = () => {
      for (const s of doctor.sessions as SessionType[]) {
        fetchLiveWait(doctor.id, selectedDate, s).then((w) => {
          if (!stop) setLiveWaits((p) => ({ ...p, [`${selectedDate}|${s}`]: w && !w.closed && typeof w.waitMinutes === "number" ? w : null }));
        });
      }
    };
    load();
    const t = window.setInterval(load, 30_000);
    return () => { stop = true; window.clearInterval(t); };
  }, [open, selectedDate, doctor.id, doctor.sessions]); // eslint-disable-line react-hooks/exhaustive-deps

  // Patients still waiting = red/yellow (waiting) + orange (with doctor now) + filled priority slots.
  // Before the session starts the wait is counted from the start time; during the session, from now.
  function getWaitInfo(date: string, session: string) {
    if (!date || !session) return null;
    const live = liveWaits[`${date}|${session}`];
    const avg = live ? Math.max(1, Math.round(live.avgMinutes)) : Math.max(1, Math.round(Number((doctor as any).avgMinutesPerPatient) || 5));
    const state = tokenStates[makeSessionId(doctor.id, date, session)];
    let ahead: number;
    if (state) {
      ahead = Object.values(state.tokenStatuses || {})
        .filter((s) => s === "red" || s === "yellow" || s === "orange").length;
      ahead += Object.values(state.prioritySlots || {})
        .filter((p) => !!p && !!p.patientName && p.status !== "completed").length;
    } else {
      ahead = getBookedCount(date, session);
    }
    const times = resolveSessionTiming(date, session as SessionType, (doctor as any).scheduleConfig, (doctor as any).sessionTimings);
    let startMs: number | null = null;
    if (times) {
      const [y, mo, d] = date.split("-").map(Number);
      const [h, m] = times.start.split(":").map(Number);
      startMs = new Date(y, mo - 1, d, h, m || 0, 0, 0).getTime();
    }
    const beforeStart = startMs !== null && nowTick < startMs;
    const waitMins = ahead === 0 ? 0 : live ? Math.max(1, live.waitMinutes ?? 0) : ahead * avg;
    const fmt = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
    const turnAt = fmt((beforeStart ? (startMs as number) : nowTick) + waitMins * 60_000);
    const startsAt = startMs !== null ? fmt(startMs) : "";
    return { ahead, avg, waitMins, beforeStart, turnAt, startsAt };
  }
  function fmtMins(m: number) {
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} hr ${r} min` : `${h} hr`;
  }
  function waitShort(w: NonNullable<ReturnType<typeof getWaitInfo>>) {
    const ahead = `${w.ahead} ahead`;
    if (w.ahead === 0) return w.beforeStart ? "No wait \u00b7 first in line" : "No wait \u00b7 you're next";
    return w.beforeStart
      ? `~${fmtMins(w.waitMins)} after session starts \u00b7 ${ahead}`
      : `~${fmtMins(w.waitMins)} wait \u00b7 ${ahead}`;
  }
  function waitDetail(w: NonNullable<ReturnType<typeof getWaitInfo>>) {
    const who = `${w.ahead} patient${w.ahead === 1 ? "" : "s"} ahead of you`;
    if (w.beforeStart) return `${who} \u00b7 session starts ${w.startsAt} \u00b7 your turn around ${w.turnAt}`;
    return `${who} \u00b7 your turn around ${w.turnAt}`;
  }

  // Same patient already booked in the chosen session (server rejects this at the last step).
  function existingFor(name?: string | null) {
    const n = String(name || "").trim().toLowerCase();
    if (!n || !selectedDate || !selectedSession) return null;
    const sid = makeSessionId(doctor.id, selectedDate, selectedSession);
    return bookings.find((b) => b.sessionId === sid && b.status !== "cancelled" && String(b.patientName || "").trim().toLowerCase() === n) || null;
  }

  function handleClose() {
    pushedRef.current = 0; setStep("date"); setSelectedDate(""); setSelectedSession("");
    setTokenNumber(0); setComplaint(""); setSelectedSymptoms([]); setPatientGender(""); setPatientBloodGroup(""); setPatientName(""); setPatientPhone(""); setPatientAge(""); setPatientYob(""); setBookingFor(""); setPayError(""); setShowOthers(false);
    setTrackerSessionId("");
    setPrefetchedOrder(null); setPrefetchingOrder(false);
    onClose();
  }

  function isValidPhone(value: string): boolean {
    return (/^[6-9]\d{9}$/.test(value.trim()) && !/^(\d)\1{9}$/.test(value.trim()));
  }

  function goToTracker() {
    if (!trackerSessionId || tokenNumber <= 0) {
      handleClose();
      return;
    }
    const sessionId = trackerSessionId;
    const currentToken = tokenNumber;
    handleClose();
    navigate({ path: "/patient/track", sessionId, tokenNumber: currentToken });
  }

  function formatDate(d: string) {
    return new Date(`${d}T00:00:00`).toLocaleDateString("en-IN",
      { weekday: "short", day: "numeric", month: "short" });
  }
  function getDayName(d: string) {
    return new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" });
  }
  function getDayNum(d: string) { return new Date(`${d}T00:00:00`).getDate(); }
  function getMonth(d: string) {
    return new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { month: "short" });
  }

  // ── Payment via Razorpay ────────────────────────────────────────────────────
  async function handlePay() {
    if (paying) return;
    setPaying(true);
    setPayError("");
    if (!isRazorpayReady) {
      setPayError("Preparing payment gateway. Please try again in a moment.");
      setPaying(false);
      return;
    }
    try {
      // Razorpay is already loaded and ready
      const loaded = await loadRazorpay();
      if (!loaded) {
        setPayError("Could not load payment gateway. Check your internet connection.");
        setPaying(false);
        return;
      }

      // Step 1: Use the prefetched order when available; otherwise create it now.
      const order = prefetchedOrder ?? await payments.createOrder({
        doctorId: doctor.id,
        date: selectedDate,
        session: selectedSession as SessionType,
        complaint: complaint.trim() || undefined,
        phone: patientPhone.trim(),
        patientName: patientName.trim() || undefined, familyMemberId: memberIdForBooking(),
        patientGender: patientGender || undefined,
        patientBloodGroup: patientBloodGroup || undefined,
        patientArea: profile?.area || undefined,
        patientAge: patientAgeFinal.trim() || undefined,
        patientYearOfBirth: patientYob.trim() || undefined,
      });

      // Step 2: Open Razorpay checkout
      await new Promise<void>((resolve, reject) => {
        const options = {
          key:         order.keyId,
          amount:      order.amount,
          currency:    order.currency,
          name:        "Doctor Booked",
          description: `Consultation — ${order.doctorName}`,
          image:       "/assets/Logo.jpg",
          order_id:    order.orderId,
          prefill: {
            name:    patientUser.name  || "",
            email:   patientUser.email || "",
            contact: patientPhone.trim(),
          },
          notes: {
            doctorName:   order.doctorName,
            hospitalName: order.hospitalName,
            date:         selectedDate,
            session:      selectedSession,
          },
          theme: { color: "#14b8a6" },   // teal — matches app colour
          config: {
            display: {
              blocks: {
                upi: {
                  name: "Pay via UPI",
                  instruments: [
                    { method: "upi" }
                  ]
                },
                card: {
                  name: "Pay via Card",
                  instruments: [
                    { method: "card" }
                  ]
                }
              },
              sequence: ["block.upi", "block.card"],
              preferences: { show_default_blocks: false }
            }
          },
          modal: {
            ondismiss: () => reject(new Error("Payment cancelled")),
            backdropclose: false,
            escape: false,
            animation: false,
          },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              // Step 3: Verify on backend and create booking
              const result = await payments.verifyPayment({
                razorpay_order_id:   response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature:  response.razorpay_signature,
              });

              if (result.success) {
                // Add booking to local store without a second API call
                if (addBookingToStore) addBookingToStore(result.booking);
                setTokenNumber(result.booking.tokenNumber);
                setTrackerSessionId(result.booking.sessionId);
                void refreshFromStorage();
                setStep("tracking-info");
                resolve();
              } else {
                reject(new Error("Payment verification failed."));
              }
            } catch (err: any) {
              reject(err);
            }
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.on("payment.failed", (response: any) => {
          reject(new Error(response.error?.description || "Payment failed"));
        });
        // Call open() immediately — animation:false means the iframe is
        // fully painted and touch-ready from the first frame, so no delay
        // is needed. A setTimeout here was the source of the touch lag.
        rzp.open();
      });

    } catch (err: any) {
      if (err.message !== "Payment cancelled") {
        setPayError(err.message || "Payment failed. Please try again.");
        toast.error(err.message || "Payment failed");
      }
    } finally {
      setPaying(false);
    }
  }

  // Free-hospital booking path — no Razorpay, no payment order. Hits the
  // direct booking endpoint (which the backend only allows when the
  // doctor's hospital is actually marked free) and goes straight to the
  // tracking-info step, mirroring the success path of handlePay above.
  async function handleFreeBook() {
    if (paying) return;
    setPaying(true);
    setPayError("");
    try {
      const booking = await bookingsApi.create({
        doctorId: doctor.id,
        date: selectedDate,
        session: selectedSession as SessionType,
        complaint: complaint.trim() || undefined,
        phone: patientPhone.trim(),
        patientName: patientName.trim() || undefined, familyMemberId: memberIdForBooking(),
        patientGender: patientGender || undefined,
        patientBloodGroup: patientBloodGroup || undefined,
        patientArea: profile?.area || undefined,
        patientAge: patientAgeFinal.trim() || undefined,
        patientYearOfBirth: patientYob.trim() || undefined,
      });

      if (addBookingToStore) addBookingToStore(booking);
      setTokenNumber(booking.tokenNumber);
      setTrackerSessionId(booking.sessionId);
      // Ensure booking is synced to store before navigation to avoid race condition
      await refreshFromStorage();
      setStep("tracking-info");
    } catch (err: any) {
      setPayError(err.message || "Could not complete booking. Please try again.");
      toast.error(err.message || "Booking failed");
    } finally {
      setPaying(false);
    }
  }

  const bookingFee = prefetchedOrder ? prefetchedOrder.amount / 100 : (doctor.consultationFee || doctor.price || 10); // matches backend: consultation_fee || price || 10

  useEffect(() => {
    if (!open) return;

    let mounted = true;
    void loadRazorpay().then((ready) => {
      if (mounted) setIsRazorpayReady(ready);
    });

    const isMobile = window.matchMedia("(max-width: 639px)").matches;
    if (!isMobile) {
      return () => {
        mounted = false;
        document.body.style.removeProperty("overflow");
        document.documentElement.style.removeProperty("overflow");
      };
    }

    return () => {
      mounted = false;
      document.body.style.removeProperty("overflow");
      document.documentElement.style.removeProperty("overflow");
    };
  }, [open]);

  useEffect(() => {
    if (step !== "payment" || isRazorpayReady) return;
    let mounted = true;

    void loadRazorpay().then((ready) => {
      if (mounted) setIsRazorpayReady(ready);
    });

    return () => {
      mounted = false;
    };
  }, [step, isRazorpayReady]);

  useEffect(() => {
    if (step !== "tracking-info" || !trackerSessionId || tokenNumber <= 0) return;

    const redirectTimer = window.setTimeout(() => {
      goToTracker();
    }, 3200);

    return () => window.clearTimeout(redirectTimer);
  }, [step, trackerSessionId, tokenNumber]);

  useEffect(() => {
    if (step !== "payment") {
      setPrefetchedOrder(null);
      setPrefetchingOrder(false);
      orderPrefetchInFlight.current = false;
      return;
    }

    if (!selectedDate || !selectedSession) return;
    // Guard with a ref (not state) so this effect doesn't list its own
    // async state in deps — putting prefetchingOrder/prefetchedOrder in the
    // dependency arrae caused this effect to re-run every time those states
    // changed, repeatedly calling createOrder and leaving the "Pay" button
    // stuck on "Preparing your payment order..." indefinitely.
    if (hospital.isFree) return; // free hospitals never need a payment order
    if (orderPrefetchInFlight.current) return;

    let cancelled = false;
    orderPrefetchInFlight.current = true;

    async function prefetchOrder() {
      setPrefetchingOrder(true);
      try {
        const order = await payments.createOrder({
          doctorId: doctor.id,
          date: selectedDate,
          session: selectedSession as SessionType,
          complaint: complaint.trim() || undefined,
          phone: patientPhone.trim(),
          patientName: patientName.trim() || undefined, familyMemberId: memberIdForBooking(),
        patientGender: patientGender || undefined,
        patientBloodGroup: patientBloodGroup || undefined,
        patientArea: profile?.area || undefined,
          patientAge: patientAgeFinal.trim() || undefined,
          patientYearOfBirth: patientYob.trim() || undefined,
        });

        if (cancelled) return;
        setPrefetchedOrder(order);
      } catch (err: any) {
        if (!cancelled) {
          setPayError(err.message || "Could not prepare payment. Please try again.");
        }
      } finally {
        if (!cancelled) {
          setPrefetchingOrder(false);
          orderPrefetchInFlight.current = false;
        }
      }
    }

    void prefetchOrder();

    return () => {
      cancelled = true;
    };
  }, [step, selectedDate, selectedSession, complaint, doctor.id, patientName, patientPhone, patientAge, patientYob, hospital.isFree]);

  return (
    <Dialog open={dialogOpen} onOpenChange={dismiss}>
      <DialogContent
        showOverlay={!(step === "payment" && !hospital.isFree) && !paying}
        overlayClassName="bg-black/50"
        className={`w-[calc(100vw-1rem)] max-w-md max-h-[calc(100svh-2rem)] overflow-y-auto overscroll-contain p-4 sm:p-6${paying ? " opacity-0 pointer-events-none select-none" : ""}`}
        data-ocid="booking.dialog"
      >
                {step !== "date" && step !== "tracking-info" && step !== "success" && (
          <button
            type="button"
            onClick={goBackStep}
            className="-mb-2 inline-flex items-center gap-1 self-start text-sm font-medium text-teal-600 hover:text-teal-700"
            data-ocid="booking.back_button"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
        )}
        <DialogHeader>
          <DialogTitle className="text-center text-lg sm:text-xl">
            {step === "tracking-info" || step === "success" ? "Booking Confirmed!" : "Book Appointment"}
          </DialogTitle>
        </DialogHeader>

        {/* ── Date ── */}
        {step === "date" && (
          <div className="space-y-4">
            <div className="bg-gray-50 rounded-xl p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                1. Select Date
              </p>
              <div className="flex flex-col gap-2">
                {availableDates.map((date, i) => (
                  <button key={date} type="button"
                    onClick={() => {
                      setSelectedDate(date);
                      setSelectedSession("");
                      setPrefetchedOrder(null);
                      setPrefetchingOrder(false);
                      goToStep("session");
                    }}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 border-gray-200 hover:border-teal-300 hover:bg-teal-50 transition-all"
                    data-ocid="booking.button">
                    <div className="flex items-baseline gap-3">
                      <span className="text-sm font-medium text-gray-500 w-9">{getDayName(date)}</span>
                      <span className="text-lg font-bold text-gray-900">{getDayNum(date)}</span>
                      <span className="text-sm text-gray-500">{getMonth(date)}</span>
                    </div>
                    {i === 0 && (
                      <span className="text-[11px] font-medium bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full">Today</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── Session ── */}
        {step === "session" && (
          <div className="space-y-3">
            <div className="bg-gray-50 rounded-xl p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">2. Select Session</p>
              <p className="text-xs text-gray-500 mb-3">{formatDate(selectedDate)}</p>
              <div className="space-y-2">
                {(doctor.sessions as SessionType[]).map((session) => {
                  const available    = isSessionAvailableForDate(selectedDate, session, (doctor as any).scheduleConfig, doctor.sessionTimings);
                  const booked       = getBookedCount(selectedDate, session);
                  const sc = (doctor as any).scheduleConfig;
                  const dow = new Date(selectedDate + "T00:00:00").getDay();
                  const dayType = dow === 0 || dow === 6 ? "weekend" : "weekday";
                  const scEntry = sc?.[dayType]?.[session];
                  const sessionCapacity = (() => {
                    const count = typeof scEntry === "object" ? scEntry?.count : scEntry;
                    if (count !== undefined && count !== null && Number.isFinite(Number(count))) return Number(count);
                    return doctor.tokensPerSession;
                  })();
                  const full         = booked >= sessionCapacity;
                  const cancelled    = isSessionCancelled(doctor.id, selectedDate, session);
                  const closed       = tokenStates[makeSessionId(doctor.id, selectedDate, session)]?.isClosed === true;
                  const unavailable  = !available || full || cancelled || closed;
                  return (
                    <button key={session} type="button"
                      className={`w-full p-4 rounded-xl border-2 text-left transition-all ${
                        unavailable ? "border-gray-100 bg-gray-50 opacity-50 cursor-not-allowed"
                                    : "border-gray-200 hover:border-teal-500 hover:bg-teal-50"
                      }`}
                      disabled={unavailable}
                      onClick={() => {
                        setSelectedSession(session);
                        setPrefetchedOrder(null);
                        setPrefetchingOrder(false);
                        setTokenNumber(getBookedCount(selectedDate, session) + 1);
                        goToStep("token");
                      }}
                      data-ocid="booking.button">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 text-gray-500" />
                          <span className="font-medium text-sm">{getSessionLabelForDate(selectedDate, session, (doctor as any).scheduleConfig, doctor.sessionTimings)}</span>
                        </div>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${
                          cancelled || closed || full ? "bg-red-100 text-red-600"
                          : !available ? "bg-gray-100 text-gray-500"
                          : "bg-teal-100 text-teal-700"
                        }`}>
                          {cancelled ? "Cancelled" : closed ? "Ended" : full ? "Full"
                           : !available ? "Unavailable"
                           : `${booked} / ${sessionCapacity} Booked`}
                        </span>
                      </div>
                      {!unavailable && (() => {
                        const w = getWaitInfo(selectedDate, session);
                        return w ? <p className="mt-1.5 pl-6 text-xs text-gray-500">{waitShort(w)}</p> : null;
                      })()}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── Token preview ── */}
        {step === "token" && (
          <div className="space-y-4">
            <div className="bg-teal-50 border border-teal-200 rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-teal-600 font-semibold uppercase tracking-wide">Your Token</p>
                  <p className="text-sm text-gray-600 mt-1">{doctor.name}</p>
                  <p className="text-xs text-gray-500">{formatDate(selectedDate)} · {getSessionLabelForDate(selectedDate, selectedSession as SessionType, (doctor as any).scheduleConfig, doctor.sessionTimings)}</p>
                </div>
                <button type="button" onClick={() => goToStep("for-whom")}
                  className="bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 rounded-full text-sm font-semibold transition-colors"
                  data-ocid="booking.confirm_button">
                  Generate Token →
                </button>
              </div>
            </div>
            <div className="border-2 border-teal-300 rounded-xl p-6 text-center">
              <Hash className="w-6 h-6 text-teal-500 mx-auto mb-2" />
              <p className="text-sm text-gray-500">Your Token Number</p>
              <p className="text-6xl font-bold text-teal-600 mt-1">{tokenNumber}</p>
            </div>
            {(() => {
              const w = getWaitInfo(selectedDate, selectedSession);
              if (!w) return null;
              return (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3" data-ocid="booking.wait_estimate">
                  <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold text-amber-700 uppercase tracking-wide">Estimated Wait</p>
                    <p className="text-lg font-bold text-gray-900">
                      {w.ahead === 0 ? (w.beforeStart ? "First in line" : "You're next") : `~${fmtMins(w.waitMins)}${w.beforeStart ? " after session starts" : ""}`}
                    </p>
                    <p className="text-xs text-gray-600 mt-0.5">{waitDetail(w)}</p>
                    <p className="text-[11px] text-gray-500 mt-1">Based on about {w.avg} min per patient. Actual time may vary.</p>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ── For whom ── */}
        {step === "for-whom" && (
          <div className="space-y-4">
            <div className="text-center pb-1">
              <h3 className="font-semibold text-gray-900 text-base">Who is this booking for?</h3>
              <p className="text-sm text-gray-500 mt-1">This helps us fill in the right details.</p>
            </div>
            <div className="space-y-3">
              <button
                type="button"
                disabled={profileLoading || !!existingFor(profile?.name)}
                onClick={() => {
                  if (!profile || !profile.isComplete) {
                    handleClose();
                    navigate({ path: "/patient/profile" });
                    return;
                  }
                  setPatientName(profile.name);
                  setPatientGender(profile.gender || "");
                  setPatientBloodGroup(profile.bloodGroup || "");
                  setPatientPhone(String(profile.phone || "").replace(/\D/g, "").slice(-10));
                  setPatientAge(profile.age);
                  setPatientYob(profile.yearOfBirth || "");
                  setBookingFor("self");
                  goToStep("complaint");
                }}
                className="w-full p-4 rounded-xl border-2 border-gray-200 hover:border-teal-500 hover:bg-teal-50 transition-all text-left disabled:opacity-50"
              >
                <p className="font-medium text-gray-900 text-sm">Booking for Myself</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {existingFor(profile?.name)
                    ? `You already have a booking in this session (Token #${existingFor(profile?.name)!.tokenNumber})`
                    : profileLoading
                    ? "Checking your profile…"
                    : profile?.isComplete
                    ? "We'll use your saved details"
                    : "You'll need to complete your profile first"}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setShowOthers(v => !v)}
                className="w-full p-4 rounded-xl border-2 border-gray-200 hover:border-teal-500 hover:bg-teal-50 transition-all text-left"
              >
                <p className="font-medium text-gray-900 text-sm">Book for Others</p>
                <p className="text-xs text-gray-500 mt-0.5">Choose from family members saved in your profile</p>
              </button>
              {showOthers && (
                <div className="rounded-xl border border-gray-200 p-3 space-y-3">
                  <p className="text-xs font-medium text-gray-500">Whom do you want to book for?</p>
                  {family.filter(m => m.relation !== "Self").length === 0 ? (
                    <p className="text-sm text-gray-500">No family members saved yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {family.filter(m => m.relation !== "Self").map(m => (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!!existingFor(m.name)}
                          onClick={() => {
                            setPatientName(m.name);
                            setFamilyMemberId(m.id);
                            setPatientGender(m.gender || "");
                            setPatientBloodGroup(m.bloodGroup || "");
                            setPatientPhone(String(profile?.phone || "").replace(/\D/g, "").slice(-10));
                            setPatientAge(m.age);
                            setPatientYob(m.yearOfBirth || "");
                            setBookingFor("other");
                            goToStep("complaint");
                          }}
                          className="px-3 py-1.5 rounded-full border border-teal-200 bg-teal-50 text-teal-700 text-sm font-medium hover:bg-teal-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-teal-50"
                        >
                          {m.relation} - {m.name}
                          {existingFor(m.name) ? ` (already booked, Token #${existingFor(m.name)!.tokenNumber})` : ""}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => { handleClose(); navigate({ path: "/patient/profile" }); }}
                    className="text-xs font-medium text-teal-600 hover:text-teal-700"
                  >
                    + Add a family member in My Profile
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Complaint ── */}
        {step === "complaint" && (
          <div className="space-y-4">
            <div className="text-center pb-1">
              <div className="w-12 h-12 bg-teal-50 rounded-full flex items-center justify-center mx-auto mb-3">
                <FileText className="w-6 h-6 text-teal-500" />
              </div>
              <h3 className="font-semibold text-gray-900 text-base">Patient Details</h3>
              <p className="text-sm text-gray-500 mt-1">
                {bookingFor === "self" ? "Just tell us what's wrong — we've filled in the rest." : "Please fill in all details before continuing."}
              </p>
            </div>
            <div className="space-y-3">
              {bookingFor === "self" ? (
                <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{patientName}</p>
                    <p className="text-xs text-gray-500">{patientPhone} · {patientAge} yrs</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goBackStep()}
                    className="text-xs font-medium text-teal-600 hover:text-teal-700"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label className="text-xs font-medium text-gray-600 mb-1 block">Patient Name <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      placeholder="Enter patient name"
                      value={patientName}
                      readOnly={!!familyMemberId}
                      onChange={e => setPatientName(e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-300"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-600 mb-1 block">Phone Number <span className="text-red-500">*</span></label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      placeholder="Enter 10-digit phone number"
                      value={patientPhone}
                      onChange={e => setPatientPhone(e.target.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").replace(/^[^6-9]+/, "").slice(0, 10))}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-300"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-gray-600 mb-1 block">Year of Birth <span className="text-red-500">*</span></label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="e.g. 1998"
                        value={patientYob}
                        onChange={e => setPatientYob(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        maxLength={4}
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-300"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-600 mb-1 block">Age</label>
                      <input
                        type="text"
                        value={patientAgeFinal}
                        readOnly
                        tabIndex={-1}
                        placeholder="Auto"
                        className="w-full border border-gray-200 bg-gray-50 text-gray-600 rounded-lg px-3 py-2 text-sm cursor-not-allowed focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              )}
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">
                  Symptoms / Reason for Visit <span className="text-red-500">*</span>
                </label>
                {(() => {
                  const matched = getSymptomsForSpecialty(doctor.specialty || "");
                  if (!matched) return (
                    <Textarea rows={3} placeholder="Describe symptoms or reason for visit..."
                      value={complaint} onChange={e => setComplaint(e.target.value)}
                      className="resize-none text-sm" data-ocid="booking.textarea" />
                  );
                  return (
                    <div className="space-y-2">
                      <p className="text-xs text-gray-500">{matched.label}</p>
                      <div className="border border-gray-200 rounded-lg overflow-hidden">
                        <p className="text-xs text-gray-500 px-3 pt-2 pb-1">Select all that apply</p>
                        <div className="max-h-40 overflow-y-auto px-2 pb-2 space-y-1">
                          {matched.symptoms.map((s) => {
                            const active = selectedSymptoms.includes(s);
                            return (
                              <button
                                key={s}
                                type="button"
                                onClick={() =>
                                  setSelectedSymptoms((prev) =>
                                    active ? prev.filter((x) => x !== s) : [...prev, s]
                                  )
                                }
                                className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors flex items-center gap-2 ${
                                  active
                                    ? "bg-teal-50 text-teal-700 font-medium"
                                    : "hover:bg-gray-50 text-gray-700"
                                }`}
                              >
                                <span className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center text-xs ${
                                  active ? "bg-teal-700 border-teal-700 text-white" : "border-gray-300"
                                }`}>
                                  {active ? "✓" : ""}
                                </span>
                                {s}
                              </button>
                            );
                          })}
                        </div>
                        {selectedSymptoms.length > 0 && (
                          <div className="border-t border-gray-100 px-3 py-1.5 bg-gray-50">
                            <p className="text-xs text-teal-600 font-medium">{selectedSymptoms.length} selected</p>
                          </div>
                        )}
                      </div>
                      <Textarea
                        rows={2}
                        placeholder="Any other details... (optional)"
                        value={complaint}
                        onChange={(e) => setComplaint(e.target.value)}
                        className="resize-none text-sm"
                        data-ocid="booking.textarea"
                      />
                    </div>
                  );
                })()}
              </div>
            </div>
            <div className="flex gap-3">
              <Button className="w-full bg-teal-500 hover:bg-teal-600 rounded-full"
                onClick={() => {
                  if (!patientName.trim() || !patientPhone.trim() || !patientAgeFinal.trim()) {
                    toast.error("Please fill in patient name, phone number, and a valid 4-digit year of birth");
                    return;
                  }
                  if (!isValidPhone(patientPhone)) {
                    toast.error("Please enter a valid 10-digit phone number");
                    return;
                  }
                  const hasSymptomData = selectedSymptoms.length > 0 || complaint.trim().length > 0;
                  if (!hasSymptomData) {
                    toast.error("Please select at least one symptom or describe your reason for visit");
                    return;
                  }
                  const combined = [
                    ...selectedSymptoms,
                    ...(complaint.trim() ? [complaint.trim()] : []),
                  ].join(", ");
                  setComplaint(combined);
                  goToStep("payment");
                }} data-ocid="booking.primary_button">
                {hospital.isFree ? "Continue to Booking" : "Continue to Payment"}
              </Button>
            </div>
          </div>
        )}

        {/* ── Payment ── */}
        {step === "payment" && (
          <div className="space-y-4">
            {/* Booking summary */}
            <div className="bg-gray-50 rounded-xl p-4 space-y-2">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Booking Summary</p>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Doctor</span>
                <span className="font-medium text-gray-900">{doctor.name}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Hospital</span>
                <span className="font-medium text-gray-900">{hospital.name}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Date</span>
                <span className="font-medium text-gray-900">{formatDate(selectedDate)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Session</span>
                <span className="font-medium text-gray-900">{getSessionLabelForDate(selectedDate, selectedSession as SessionType, (doctor as any).scheduleConfig, doctor.sessionTimings)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Token</span>
                <span className="font-bold text-teal-600">#{tokenNumber}</span>
              </div>
              {(() => {
                const w = getWaitInfo(selectedDate, selectedSession);
                if (!w) return null;
                return (
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-gray-500 shrink-0">Est. wait</span>
                    <span className="font-medium text-gray-900 text-right">
                      {w.ahead === 0 ? "No wait" : `~${fmtMins(w.waitMins)}`} (around {w.turnAt})
                    </span>
                  </div>
                );
              })()}
              <div className="border-t border-gray-200 mt-2 pt-2 flex justify-between">
                <span className="font-semibold text-gray-900">Booking Fee</span>
                {hospital.isFree ? (
                  <span className="font-bold text-teal-600 text-lg">Free</span>
                ) : (
                  <div className="flex items-center gap-0.5 font-bold text-gray-900 text-lg">
                    <IndianRupee className="w-4 h-4" />
                    {bookingFee}
                  </div>
                )}
              </div>
            </div>

            {/* Error */}
            {payError && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                <p className="text-sm text-red-700">{payError}</p>
              </div>
            )}

            {hospital.isFree ? (
              paying ? (
                <div className="py-4 text-center">
                  <Loader2 className="w-8 h-8 animate-spin text-teal-500 mx-auto mb-3" />
                  <p className="text-sm font-medium text-gray-700">Confirming your booking…</p>
                  <p className="text-xs text-gray-500 mt-1">Please wait</p>
                </div>
              ) : (
                <Button
                  className="w-full h-12 text-base bg-teal-500 hover:bg-teal-600 rounded-full gap-2"
                  onClick={handleFreeBook}
                  data-ocid="booking.primary_button"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  Book Appointment
                </Button>
              )
            ) : (
              <>
                {/* Security note */}
                <div className="flex items-center gap-2 text-xs text-gray-500 justify-center">
                  <ShieldCheck className="w-3.5 h-3.5 text-green-500" />
                  Secured by Razorpay — 100% safe payment
                </div>

                {paying ? (
                  <div className="py-4 text-center">
                    <Loader2 className="w-8 h-8 animate-spin text-teal-500 mx-auto mb-3" />
                    <p className="text-sm font-medium text-gray-700">Opening payment gateway…</p>
                    <p className="text-xs text-gray-500 mt-1">Please wait</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Button
                      className="w-full h-12 text-base bg-teal-500 hover:bg-teal-600 rounded-full gap-2"
                      onClick={handlePay}
                      disabled={!isRazorpayReady || prefetchingOrder}
                      data-ocid="booking.primary_button"
                    >
                      <CreditCard className="w-5 h-5" />
                      {isRazorpayReady ? `Pay ₹${bookingFee} with Razorpay` : "Preparing Razorpay..."}
                    </Button>
                    {!isRazorpayReady && (
                      <p className="text-xs text-center text-gray-500">
                        Razorpay is loading. Please wait a moment before tapping Pay.
                      </p>
                    )}
                    {prefetchingOrder && isRazorpayReady && (
                      <p className="text-xs text-center text-gray-500">
                        Preparing your payment order…
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ── Tracking Info (post-payment tab) ── */}
        {step === "tracking-info" && (
          <div className="text-center" data-ocid="booking.tracking_info_state">
            <div className="h-16 bg-teal-500 rounded-t-2xl -mx-6 -mt-2 mb-0 relative flex items-end justify-center pb-0">
              <div className="w-16 h-16 bg-white border-4 border-teal-500 rounded-full flex items-center justify-center translate-y-8 shadow-md">
                <Activity className="w-8 h-8 text-teal-500" />
              </div>
            </div>
            <div className="mt-12 space-y-3">
              <h2 className="text-xl font-bold text-gray-900">Track Your Token Live</h2>
              <p className="text-xs font-semibold text-teal-600 tracking-widest uppercase">Token #{tokenNumber}</p>
              <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-left space-y-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-lg">⚠️</span>
                </div>
                <p className="text-xs text-amber-700 leading-relaxed">
                  Do not close this app. Go to <strong>My Bookings</strong> and stay on the Live Tracker to see real-time queue updates. You will know exactly when it is your turn.
                </p>
              </div>
              <div className="flex gap-2 pt-2">
                <Button variant="outline" className="flex-1 rounded-full"
                  onClick={handleClose} data-ocid="booking.close_button">Back to Home</Button>
                <Button className="flex-1 bg-teal-500 hover:bg-teal-600 rounded-full"
                  onClick={goToTracker}
                  data-ocid="booking.secondary_button">Go to Live Tracker</Button>
              </div>
              <p className="text-[11px] text-gray-500">Auto-opening tracker in a moment...</p>
            </div>
          </div>
        )}

        {/* ── Success ── */}
        {step === "success" && (
          <div className="text-center" data-ocid="booking.success_state">
            <div className="h-16 bg-green-500 rounded-t-2xl -mx-6 -mt-2 mb-0 relative flex items-end justify-center pb-0">
              <div className="w-16 h-16 bg-white border-4 border-green-500 rounded-full flex items-center justify-center translate-y-8 shadow-md">
                <CheckCircle2 className="w-8 h-8 text-green-500" />
              </div>
            </div>
            <div className="mt-12 space-y-3">
              <h2 className="text-xl font-bold text-gray-900">Booking Confirmed!</h2>
              <p className="text-xs font-semibold text-teal-600 tracking-widest uppercase">Your Token Number</p>
              <p className="text-6xl font-bold text-gray-900">{tokenNumber}</p>
              <div className="rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-left space-y-1">
                <p className="text-sm font-semibold text-teal-800">Token tracking stays on this website</p>
                <p className="text-xs text-teal-700 leading-relaxed">
                  Stay on the site to track your token live. Booking updates and messages will appear here automatically as the background refreshes. Redirecting to live tracker...
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm text-left mt-4">
                <div className="flex items-center gap-2 text-gray-500">
                  <Activity className="w-4 h-4 text-teal-500 shrink-0" /><span>{doctor.name}</span>
                </div>
                <div className="flex items-center gap-2 text-gray-500">
                  <MapPin className="w-4 h-4 text-teal-500 shrink-0" /><span>{hospital.name}</span>
                </div>
                <div className="flex items-center gap-2 text-gray-500">
                  <Calendar className="w-4 h-4 text-teal-500 shrink-0" /><span>{formatDate(selectedDate)}</span>
                </div>
                <div className="flex items-center gap-2 text-gray-500">
                  <Clock className="w-4 h-4 text-teal-500 shrink-0" />
                  <span>{getSessionLabelForDate(selectedDate, selectedSession as SessionType, (doctor as any).scheduleConfig, doctor.sessionTimings)}</span>
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <Button variant="outline" className="flex-1 rounded-full"
                  onClick={handleClose} data-ocid="booking.close_button">Back to Home</Button>
                <Button className="flex-1 bg-teal-500 hover:bg-teal-600 rounded-full"
                  onClick={goToTracker}
                  data-ocid="booking.secondary_button">Track Queue Live</Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}