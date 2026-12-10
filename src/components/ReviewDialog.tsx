import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import { getToken } from "@/api";
import { useStore } from "../context/StoreContext";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
const MAX_TEXT = 500;
const COOLDOWN_MS = 10 * 60 * 1000; // after any action, wait before asking about another visit

type Pending = {
  bookingId: string; hospitalName: string; doctorName: string; date: string;
  remindCount: number; canRemind: boolean;
};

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

function prettyDate(d: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || "");
  if (!m) return "";
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  });
}

export default function ReviewDialog({ enabled }: { enabled: boolean }) {
  const { user } = useStore();
  const [pending, setPending] = useState<Pending | null>(null);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<"" | "submit" | "later" | "skip">("");
  const lastAction = useRef(0);
  const lastCheck = useRef(0);
  const openRef = useRef(false);
  openRef.current = !!pending;

  const check = useCallback(async () => {
    if (openRef.current || document.hidden) return;
    if (Date.now() - lastAction.current < COOLDOWN_MS) return;
    if (Date.now() - lastCheck.current < 20_000) return;
    lastCheck.current = Date.now();
    try {
      const r = await call<{ pending: Pending | null }>("GET", "/reviews/pending");
      if (r.pending) { setRating(0); setHover(0); setComment(""); setPending(r.pending); }
    } catch { /* quiet: never disturb the patient if this fails */ }
  }, []);

  useEffect(() => {
    if (!enabled || !user) return;
    const t = window.setTimeout(check, 3000); // let the home screen settle first
    const onVisible = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(t); window.clearInterval(iv); document.removeEventListener("visibilitychange", onVisible); };
  }, [enabled, user, check]);

  async function act(kind: "submit" | "later" | "skip") {
    if (!pending || busy) return;
    if (kind === "submit" && rating < 1) return;
    setBusy(kind);
    try {
      if (kind === "submit") {
        await call("POST", "/reviews", { bookingId: pending.bookingId, rating, comment: comment.trim() });
        toast.success("Thank you for your feedback");
      } else if (kind === "later") {
        await call("POST", `/reviews/${encodeURIComponent(pending.bookingId)}/remind-later`);
      } else {
        await call("POST", `/reviews/${encodeURIComponent(pending.bookingId)}/skip`);
      }
      lastAction.current = Date.now();
      setPending(null);
    } catch (e: any) {
      toast.error(e?.message || "Could not save. Please try again.");
    } finally {
      setBusy("");
    }
  }

  const shown = hover || rating;

  return (
    <Dialog open={!!pending} onOpenChange={() => { /* closes only through the three buttons */ }}>
      <DialogContent
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        className="gap-0 overflow-hidden p-0 sm:max-w-md"
      >
        <div className="bg-gradient-to-br from-teal-600 to-teal-500 px-6 pb-5 pt-6 text-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">Your feedback</p>
          <DialogTitle className="mt-1 text-xl font-bold leading-snug text-white">How was your visit?</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-white/85">
            {pending?.hospitalName}
            {pending?.doctorName ? ` \u00B7 ${pending.doctorName}` : ""}
            {pending?.date ? ` \u00B7 ${prettyDate(pending.date)}` : ""}
          </DialogDescription>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div>
            <div
              role="radiogroup"
              aria-label="Rate your visit out of 5 stars"
              className="flex justify-center gap-1.5"
              onMouseLeave={() => setHover(0)}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} star${n > 1 ? "s" : ""}`}
                  onMouseEnter={() => setHover(n)}
                  onClick={() => setRating(n)}
                  className="rounded-md p-1 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 active:scale-95"
                >
                  <Star
                    className={`h-9 w-9 transition-colors ${
                      n <= shown ? "fill-amber-400 text-amber-400" : "fill-transparent text-gray-300"
                    }`}
                  />
                </button>
              ))}
            </div>
            <p className="mt-1 h-5 text-center text-sm font-medium text-gray-600">
              {shown ? LABELS[shown] : "Tap a star to rate (required)"}
            </p>
          </div>

          <div>
            <label htmlFor="review-text" className="mb-1 block text-xs font-medium text-gray-500">
              Tell us more <span className="font-normal text-gray-400">(optional)</span>
            </label>
            <textarea
              id="review-text"
              value={comment}
              onChange={(e) => setComment(e.target.value.slice(0, MAX_TEXT))}
              rows={3}
              placeholder="What went well? What could be better?"
              className="w-full resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800 outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-100"
            />
            <p className="mt-0.5 text-right text-[11px] text-gray-400">{comment.length}/{MAX_TEXT}</p>
          </div>

          <Button
            type="button"
            onClick={() => act("submit")}
            disabled={rating < 1 || !!busy}
            className="h-11 w-full bg-teal-600 text-base font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {busy === "submit" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit review"}
          </Button>

          <div className="flex items-center justify-center gap-6 text-sm">
            {pending?.canRemind && (
              <button
                type="button"
                onClick={() => act("later")}
                disabled={!!busy}
                className="font-medium text-teal-700 hover:underline disabled:opacity-50"
              >
                {busy === "later" ? "Please wait..." : "Remind me later"}
              </button>
            )}
            <button
              type="button"
              onClick={() => act("skip")}
              disabled={!!busy}
              className="text-gray-500 hover:text-gray-700 hover:underline disabled:opacity-50"
            >
              {busy === "skip" ? "Please wait..." : "Skip"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}