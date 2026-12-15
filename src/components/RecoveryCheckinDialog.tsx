import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getToken } from "@/api";
import { useStore } from "../context/StoreContext";
import { useRouter } from "../router/RouterContext";

// Independent module: asks "How are you feeling now?" 3 days after a completed consultation.
const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

type Pending = {
  bookingId: string; doctorName: string; hospitalId: string; hospitalName: string;
  lastAnswer: string | null; canSnooze: boolean;
};
type Answer = "good" | "partial" | "none";

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any).error || `Error ${res.status}`);
  return data as T;
}

const OPTIONS: { id: Answer; emoji: string; title: string; sub: string; cls: string }[] = [
  { id: "good", emoji: "\u{1F60A}", title: "Good", sub: "Fully Recovered", cls: "border-emerald-200 bg-emerald-50 hover:border-emerald-400" },
  { id: "partial", emoji: "\u{1F642}", title: "Partial Recovery", sub: "Better, but not fully recovered", cls: "border-amber-200 bg-amber-50 hover:border-amber-400" },
  { id: "none", emoji: "\u{1F61F}", title: "No Improvement", sub: "Still not feeling better", cls: "border-rose-200 bg-rose-50 hover:border-rose-400" },
];

export default function RecoveryCheckinDialog({ enabled }: { enabled: boolean }) {
  const { user } = useStore();
  const { navigate } = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [stage, setStage] = useState<"ask" | "thanks" | "next">("ask");
  const [busy, setBusy] = useState(false);
  const openRef = useRef(false);
  const lastCheck = useRef(0);
  openRef.current = !!pending;

  const check = useCallback(async () => {
    if (openRef.current || document.hidden) return;
    if (Date.now() - lastCheck.current < 20_000) return;
    lastCheck.current = Date.now();
    try {
      const r = await call<{ pending: Pending | null }>("GET", "/recovery/pending");
      if (!r.pending) return;
      // Never stack on top of another dialog (e.g. the review dialog): try again shortly.
      if (document.querySelector('[role="dialog"]')) { window.setTimeout(() => void check(), 30_000); return; }
      setStage(r.pending.lastAnswer && r.pending.lastAnswer !== "recovered" ? "next" : "ask");
      setPending(r.pending);
    } catch { /* quiet: never disturb the patient if this fails */ }
  }, []);

  useEffect(() => {
    if (!enabled || !user) return;
    const t = window.setTimeout(check, 6000); // after the home screen and other prompts settle
    const onVisible = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [enabled, user, check]);

  async function answer(a: Answer) {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await call("POST", `/recovery/${encodeURIComponent(pending.bookingId)}/respond`, { answer: a });
      if (a === "good") setStage("thanks");
      else { setPending({ ...pending, lastAnswer: a }); setStage("next"); }
    } catch (e: any) {
      toast.error(e?.message || "Could not save. Please try again.");
    } finally { setBusy(false); }
  }

  async function snooze() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await call("POST", `/recovery/${encodeURIComponent(pending.bookingId)}/snooze`);
      toast.success("We will ask you again in 2 days");
      setPending(null);
    } catch (e: any) {
      toast.error(e?.message || "Could not save. Please try again.");
    } finally { setBusy(false); }
  }

  async function bookAgain() {
    if (!pending || busy) return;
    setBusy(true);
    const hospitalId = pending.hospitalId;
    try {
      await call("POST", `/recovery/${encodeURIComponent(pending.bookingId)}/book-again`);
      setPending(null);
      if (hospitalId) navigate({ path: "/patient/hospital", id: hospitalId });
    } catch (e: any) {
      toast.error(e?.message || "Could not save. Please try again.");
    } finally { setBusy(false); }
  }

  const sad = pending?.lastAnswer === "none";

  return (
    <Dialog open={!!pending} onOpenChange={() => { /* closes only through its buttons */ }}>
      <DialogContent
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        className="gap-0 overflow-hidden p-0 sm:max-w-md"
      >
        <div className="bg-gradient-to-br from-teal-600 to-teal-500 px-6 pb-5 pt-6 text-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">Recovery check-in</p>
          <DialogTitle className="mt-1 text-xl font-bold leading-snug text-white">
            {stage === "ask" ? "How are you feeling now?" : stage === "thanks" ? "Glad to hear you're feeling better!" : sad ? "Sorry you're still unwell" : "Good to hear you're improving"}
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-white/85">
            {pending?.doctorName ? `After your visit with ${pending.doctorName}` : "After your recent visit"}
            {pending?.hospitalName ? ` \u00B7 ${pending.hospitalName}` : ""}
          </DialogDescription>
        </div>

        <div className="space-y-3 px-6 py-5">
          {stage === "ask" && OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              disabled={busy}
              onClick={() => answer(o.id)}
              className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition active:scale-[0.98] disabled:opacity-60 ${o.cls}`}
            >
              <span className="text-3xl leading-none">{o.emoji}</span>
              <span>
                <span className="block text-base font-semibold text-gray-900">{o.title}</span>
                <span className="block text-sm text-gray-600">{o.sub}</span>
              </span>
              {busy && <Loader2 className="ml-auto h-4 w-4 animate-spin text-gray-400" />}
            </button>
          ))}

          {stage === "thanks" && (
            <>
              <p className="text-center text-sm text-gray-600">Take care and stay healthy.</p>
              <button
                type="button"
                onClick={() => setPending(null)}
                className="h-11 w-full rounded-lg bg-teal-600 text-base font-semibold text-white hover:bg-teal-700"
              >
                Close
              </button>
            </>
          )}

          {stage === "next" && (
            <>
              <p className="text-center text-sm text-gray-600">
                {sad ? "Would you like to see a doctor again?" : "Would you like another check-up, or should we check on you again?"}
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={bookAgain}
                className="h-11 w-full rounded-lg bg-teal-600 text-base font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                Book Again
              </button>
              {pending?.canSnooze && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={snooze}
                  className="h-11 w-full rounded-lg border border-teal-200 bg-white text-base font-semibold text-teal-700 hover:bg-teal-50 disabled:opacity-60"
                >
                  Ask again in 2 days
                </button>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}