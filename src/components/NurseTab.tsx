import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import { Mic, MicOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getToken } from "@/api";
const API = import.meta.env.VITE_API_URL || "http://localhost:4000/api";

export type NurseApi = {
  counts: () => { arrived: number; waiting: number; ongoing: number; seen: number; skipped: number };
  nextToken: () => number | null;
  ongoingToken: () => number | null;
  nameOf: (n: number) => string;
  call: (n: number) => void;
  prescribe: () => string;
  blocked: () => string | null;
  canCall: (n: number) => boolean;
  canSkip: (n: number) => boolean;
  skip: (n: number) => void;
  complete: () => string;
  sessionLabel: () => string;
  previous: () => { label: string; seen: number; waiting: number; ongoing: number; skipped: number } | null;
  day: () => { seen: number; waiting: number; ongoing: number; skipped: number };
  closeInfo: () => { waiting: number; carryLabel: string };
  closeSession: (reason: string) => void;
  breakOn: () => boolean;
  breakStart: (reason: string, minutes?: number) => Promise<string>;
  breakExtend: (minutes: number) => Promise<string>;
  breakResume: () => Promise<string>;
  tabs: () => { key: string; label: string }[];
  sessionNames: () => string[];
  leaveBooked: (when: string, sess: string) => number;
  leaveMark: (when: string, sess: string) => Promise<string>;
};

const TABS = [
  { tab: "regulator", words: ["regulat", "control panel"], say: "Opening the regulator." },
  { tab: "livetokens", words: ["live"], say: "Opening live patients." },
  { tab: "followups", words: ["follow up", "follow-up", "followup"], say: "Opening follow-ups." },
  { tab: "presets", words: ["preset"], say: "Opening presets." },
  { tab: "leaves", words: ["session leave", "leaves", "leave"], say: "Opening session leave." },
  { tab: "intakevitals", words: ["intake", "vitals"], say: "Opening intake vitals." },
  { tab: "staff", words: ["staff"], say: "Opening staff management." },
  { tab: "profile", words: ["profile"], say: "Opening your profile." },
];

const WAKE_TEST = /\b(nurse|nurses|nurs|narse|nars)\b/i;
const WAKE_CUT = /\b(nurse|nurses|nurs|narse|nars)\b[,.!? ]*/gi;
const JUNK = /^(thank you|thanks|you|bye)[.! ]*$/i;
const FOLLOW_MS = 12000;
const EXTRA_WORDS: Record<string, string[]> = {
  revenue: ["revenue", "income", "collection", "earnings"],
  billing: ["billing", "bills", "revenue"],
  ipd: ["ipd", "inward", "inpatient", "inpatients", "admitted patients"],
  inventory: ["inventory", "stock"],
  hr: ["hr", "human resources", "hospital staff", "hospital management"],
  beds_wards: ["beds", "bed", "wards", "ward"],
  all_patients: ["all patients", "patient records"],
  live_patients: ["live patients"],
  attendance: ["attendance"],
  pharmacy: ["pharmacy", "medical store", "medicals"],
  lab: ["lab", "laboratory", "lab reports"],
};
function findExtra(tabs: { key: string; label: string }[], t: string) {
  return tabs.filter(x => x.key.startsWith("x:")).find(x => {
    const own = x.label.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    return [own, ...(EXTRA_WORDS[x.key.slice(2)] || [])].some(w => new RegExp("\\b" + w + "\\b").test(t));
  });
}
type Pending = { kind: "call" | "skip" | "end" | "reason" | "endyes" | "leave" | "break"; tok?: number; reason?: string; when?: string; sess?: string; mins?: number };

type Seg = { rec: MediaRecorder; chunks: Blob[]; t0: number; last: number; spoke: boolean; send: boolean };
type MicState = { stream: MediaStream; ctx: AudioContext; an: AnalyserNode; mime: string; buf: any; floor: number; timer: number; cur: Seg | null };

function speak(text: string, onEnd?: () => void) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-IN";
    u.onend = () => onEnd?.();
    u.onerror = () => onEnd?.();
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch { onEnd?.(); }
}

export default function NurseTab({ onNavigate, nurse, busy = false, closed = false, activeTab = "" }: {
  onNavigate: (tab: string) => void;
  nurse: NurseApi;
  busy?: boolean;
  closed?: boolean;
  activeTab?: string;
}) {
  const [on, setOn] = useState(false);
  const [phase, setPhase] = useState<"off" | "listening" | "hearing" | "processing" | "paused">("off");
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [pendingAct, setPendingAct] = useState<Pending | null>(null);
  const [needWake, setNeedWake] = useState(true);
  const nurseRef = useRef(nurse); nurseRef.current = nurse;
  const navRef = useRef(onNavigate); navRef.current = onNavigate;
  const activeRef = useRef(activeTab); activeRef.current = activeTab;
  const [fu, setFu] = useState(false);
  const effBusy = busy && !fu;
  const busyRef = useRef(effBusy); busyRef.current = effBusy;
  const wakeRef = useRef(needWake); wakeRef.current = needWake;
  const [canBarge, setCanBarge] = useState(true);
  const bargeRef = useRef(true); bargeRef.current = canBarge;
  const bargeSince = useRef(0);
  const bargeNow = useRef(false);
  const pendingRef = useRef<Pending | null>(null);
  const onRef = useRef(false);
  const speakingRef = useRef(false);
  const speakSeq = useRef(0);
  const followUntil = useRef(0);
  const mic = useRef<MicState | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const failRef = useRef(0);
  const saidRef = useRef("");
  const saidAt = useRef(0);
  const unkRef = useRef(0);
  const mountedRef = useRef(true);
  const pendingAt = useRef(0);
  const fuRef = useRef(false);
  const sentRef = useRef(0);
  const srvRef = useRef("-");
  const dbgAt = useRef(0);
  const [dbg, setDbg] = useState("");
  const lockRef = useRef<any>(null);

  function say(msg: string) {
    if (!mountedRef.current) return;
    setReply(msg);
    if (Date.now() - saidAt.current > 20000) saidRef.current = "";
    saidAt.current = Date.now();
    saidRef.current = (saidRef.current + " " + msg).slice(-700);
    const seq = ++speakSeq.current;
    speakingRef.current = true;
    const done = () => {
      if (speakSeq.current !== seq) return;
      window.setTimeout(() => {
        if (speakSeq.current === seq) { speakingRef.current = false; followUntil.current = Date.now() + FOLLOW_MS; }
      }, 500);
    };
    speak(msg, done);
    // some phones never report the end of speech; do not stay deaf
    window.setTimeout(done, Math.min(15000, 2500 + msg.length * 90));
  }
  function setPending(p: Pending | null) { pendingRef.current = p; pendingAt.current = Date.now(); setPendingAct(p); }

  function confirmCall() {
    const p = pendingRef.current;
    setPending(null);
    if (!p) return;
    const n = nurseRef.current;
    if (p.kind === "break") {
      say("Starting the break.");
      void n.breakStart(p.reason || "personal", p.mins).then(m => say(m));
      return;
    }
    if (p.kind === "leave") {
      say("Marking leave.");
      void n.leaveMark(p.when || "today", p.sess || "").then(m => say(m));
      return;
    }
    if (p.kind === "end" || p.kind === "endyes") {
      n.closeSession(p.reason || "");
      say("Closing the session.");
      return;
    }
    const b = n.blocked();
    if (b) { say(b); return; }
    if (p.tok === undefined) return;
    if (p.kind === "call") {
      if (n.ongoingToken() !== null || !n.canCall(p.tok)) { say("The queue changed. Please ask again."); return; }
      n.call(p.tok);
      say("Token " + p.tok + " is now with you.");
      return;
    }
    if (!n.canSkip(p.tok)) { say("The queue changed. Please ask again."); return; }
    n.skip(p.tok);
    say("Token " + p.tok + " marked unavailable.");
  }
  function cancelCall() { setPending(null); say("Okay, cancelled."); }

  function handle(text: string) {
    const prevUnk = unkRef.current;
    unkRef.current = 0;
    const t = text.toLowerCase();
    const n = nurseRef.current;
    const p = pendingRef.current;
    if (p && Date.now() - pendingAt.current > 30000) { setPending(null); handle(canon(text)); return; }
    const withName = (k: number) => { const nm = n.nameOf(k); return "token " + k + (nm ? ", " + nm : ""); };
    if (fuRef.current) {
      const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fifteen: 15 };
      const fire = (d: number, msg: string) => { window.dispatchEvent(new CustomEvent("nurse:followup", { detail: { days: d } })); say(msg); };
      if (/\b(no|none|without|skip|not needed)\b/.test(t)) return fire(0, "No follow-up.");
      const raw = digitize(t).match(/(\d{1,3})/)?.[1] ?? Object.keys(words).find(k => new RegExp("\\b" + k + "\\b").test(t));
      const d = raw === undefined ? NaN : (words[raw] ?? Number(raw));
      if (!(d >= 1)) return say("Say 1 day, 2 days, 3 days, a number of days, or no follow-up.");
      const days = Math.min(d, 365);
      return fire(days, "Follow-up set for " + days + (days === 1 ? " day." : " days."));
    }
    if (p) {
      if (p.kind === "reason") {
        if (/\b(cancel|never ?mind|stop)\b/.test(t)) return cancelCall();
        const reason = text.trim();
        const ci = n.closeInfo();
        setPending({ kind: "endyes", reason });
        return say("Close the session because: " + reason + "." + (ci.waiting ? " " + ci.waiting + " waiting patients will be notified and refunded." : "") + " Say yes or no.");
      }
      if (/\b(dont|don't|do not|not now|never ?mind|hold on|hold it|leave it|not yet|wrong|not right|not correct)\b/.test(t)) return cancelCall();
      if (/\b(yes|yeah|yep|yup|ya|ok|okay|confirm|confirmed|sure|haan|sari|seri|correct|right|proceed|go ahead|do it|go on|please do|alright|fine|absolutely|definitely|of course)\b/.test(t)) return confirmCall();
      if (/\b(no|nope|cancel|stop|wait)\b/.test(t)) return cancelCall();
      return say("Please say yes or no.");
    }
    const num = t.match(/\b(?:token|number)\s*(\d{1,3})\b/)?.[1];

    if (t.startsWith("presets ")) {
      const rest = t.slice(8);
      const already = activeRef.current === "presets";
      if (!already) navRef.current("presets");
      let replied = false;
      const onP = (e: any) => { replied = true; window.removeEventListener("nurse:presets-reply", onP); say(String(e?.detail?.text || "Done.")); };
      window.addEventListener("nurse:presets-reply", onP);
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("nurse:presets", { detail: { text: rest } }));
        window.setTimeout(() => {
          if (!replied) { window.removeEventListener("nurse:presets-reply", onP); say("The presets page is not ready. Please try again."); }
        }, 6000);
      }, already ? 0 : 800);
      return;
    }

    if (t.startsWith("followups ")) {
      const rest = t.slice(10);
      const already = activeRef.current === "followups";
      if (!already) navRef.current("followups");
      let replied = false;
      const onF = (e: any) => { replied = true; window.removeEventListener("nurse:followups-reply", onF); say(String(e?.detail?.text || "Done.")); };
      window.addEventListener("nurse:followups-reply", onF);
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("nurse:followups", { detail: { text: rest } }));
        window.setTimeout(() => {
          if (!replied) { window.removeEventListener("nurse:followups-reply", onF); say("The follow-ups page is not ready. Please try again."); }
        }, 6000);
      }, already ? 0 : 800);
      return;
    }

    if (t.startsWith("vitals ")) {
      const rest = t.slice(7);
      const already = activeRef.current === "intakevitals";
      if (!already) navRef.current("intakevitals");
      let replied = false;
      const onR = (e: any) => { replied = true; window.removeEventListener("nurse:vitals-reply", onR); say(String(e?.detail?.text || "Done.")); };
      window.addEventListener("nurse:vitals-reply", onR);
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("nurse:vitals", { detail: { text: rest } }));
        window.setTimeout(() => {
          if (!replied) { window.removeEventListener("nurse:vitals-reply", onR); say("The vitals page is not ready. Please try again."); }
        }, 2500);
      }, already ? 0 : 1500);
      return;
    }

    if (/turn off|switch off|stop listening|go to sleep|nurse off/.test(t)) { turnOff(); setReply("Nurse is off."); return; }

    if (/\b(end|close|finish)\b/.test(t) && /\bsession\b/.test(t)) {
      const ci = n.closeInfo();
      if (ci.carryLabel) {
        setPending({ kind: "end" });
        return say(ci.waiting + " waiting patients will move to " + ci.carryLabel + ". Close " + n.sessionLabel() + "? Say yes or no.");
      }
      setPending({ kind: "reason" });
      return say("Why are you ending the session? Say the reason, or say cancel.");
    }

    const brk = /\bbreak\b/.test(t);
    if (brk || (n.breakOn() && /\b(resume|back to work|continue)\b/.test(t))) {
      const mWords: Record<string, number> = { five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, sixty: 60 };
      const dm = t.match(/(\d{1,3})/)?.[1];
      const wm = Object.keys(mWords).find(k => new RegExp("\\b" + k + "\\b").test(t));
      const mins: number | undefined = dm ? Number(dm) : wm ? mWords[wm] : /half an hour|half hour/.test(t) ? 30 : /\b(an|one) hour\b/.test(t) ? 60 : undefined;
      if (/\b(extend|extra|more|add|another)\b/.test(t)) {
        if (!n.breakOn()) return say("You are not on a break.");
        if (!mins) return say("Say extend the break by 5, 10, 15 or 30 minutes.");
        void n.breakExtend(Math.min(mins, 240)).then(m => say(m));
        return;
      }
      if (/\b(resume|end|finish|stop|over|back)\b/.test(t) && !/\b(start|take|begin)\b/.test(t)) {
        if (!n.breakOn()) return say("You are not on a break.");
        void n.breakResume().then(m => say(m));
        return;
      }
      if (n.breakOn()) return say("You are already on a break. Say resume, or extend by 10 minutes.");
      const reason = /lunch|food|\beat\b/.test(t) ? "lunch" : /\btea\b|coffee/.test(t) ? "tea" : /emergency/.test(t) ? "emergency" : /meeting/.test(t) ? "meeting" : "personal";
      if (!mins && reason !== "emergency") return say("How long? Say, start a 10 minute lunch break.");
      if (mins && mins > 240) return say("The longest break is 240 minutes.");
      setPending({ kind: "break", reason, mins });
      return say("Start a " + (mins ? mins + " minute " : "") + reason + " break? Patients will be notified. Say yes or no.");
    }

    if (/\bleave\b/.test(t) && /\b(mark|apply|take|put|set|add)\b/.test(t) && !/\b(back|remove|cancel)\b/.test(t)) {
      const names = n.sessionNames();
      const when = /tomorrow/.test(t) ? "tomorrow" : "today";
      const sess = names.find(x => t.includes(x.toLowerCase()));
      if (!sess) return say("Which session? Say mark leave for " + when + " " + (names.join(" or ") || "morning") + ".");
      const bk = n.leaveBooked(when, sess);
      setPending({ kind: "leave", when, sess });
      return say("Mark leave for " + when + " " + sess + "?" + (bk ? " " + bk + " booked patients will be cancelled and refunded." : "") + " Say yes or no.");
    }

    const dyn = findExtra(n.tabs(), t);
    if (dyn && /\b(open|go|show|take|switch|move|see|view|check|display|bring|pull|visit|navigate)\b/.test(t) && !/how many|how much/.test(t)) {
      navRef.current(dyn.key);
      return say("Opening " + dyn.label + ".");
    }

    const navHit = TABS.find(c => c.words.some(w => t.includes(w)));
    if (navHit && /\b(go|open|show|move|take|switch|start|begin)\b/.test(t) && !/how many|how much/.test(t)) {
      if (!n.tabs().some(x => x.key === navHit.tab)) return say("I cannot open that. I only help with your consultation work.");
      navRef.current(navHit.tab);
      if (navHit.tab === "regulator" && /\b(start|begin|regulating|regulate)\b/.test(t)) {
        const b = n.blocked();
        if (b) return say("Opening the regulator. " + b);
        const o = n.ongoingToken();
        if (o !== null) return say("Opening the regulator. " + withName(o) + " is with you.");
        const nx = n.nextToken();
        if (nx === null) return say("Opening the regulator. No patients are waiting.");
        setPending({ kind: "call", tok: nx });
        return say("Opening the regulator. Call " + withName(nx) + "? Say yes or no.");
      }
      return say(navHit.say);
    }

    if (/previous|last session|earlier session/.test(t)) {
      const pv = n.previous();
      if (!pv) return say("There is no earlier session today.");
      return say(pv.label + " session: " + pv.seen + " seen, " + pv.skipped + " skipped" + (pv.waiting ? ", " + pv.waiting + " still waiting" : "") + ".");
    }

    if (/how many|how much|\bcount\b|status|summary|\bqueue\b/.test(t)) {
      navRef.current("livetokens");
      const whole = /today|total|\ball\b|whole|entire/.test(t);
      const c = whole ? n.day() : n.counts();
      const scope = whole ? "Today" : n.sessionLabel();
      if (/waiting|left|remaining/.test(t)) return say(scope + ": " + c.waiting + " waiting.");
      if (/seen|completed|finished/.test(t)) return say(scope + ": " + c.seen + " seen.");
      if (/skipped|absent|unavailable/.test(t)) return say(scope + ": " + c.skipped + " skipped.");
      const parts = [(c.seen + c.waiting + c.ongoing) + " patients have come", c.seen + " seen"];
      if (c.ongoing) parts.push(c.ongoing + " with you");
      parts.push(c.waiting + " waiting");
      if (c.skipped) parts.push(c.skipped + " skipped");
      return say(scope + ": " + parts.join(", ") + ".");
    }

    if (/\bwho\b/.test(t)) {
      if (/next/.test(t)) {
        const nx = n.nextToken();
        return say(nx === null ? "No patients are waiting." : "Next is " + withName(nx) + ".");
      }
      const o = n.ongoingToken();
      return say(o === null ? "No patient is with you." : withName(o) + " is with you.");
    }

    if (/prescri|medicine|write/.test(t)) {
      const b = n.blocked();
      if (b) return say(b);
      return say(n.prescribe());
    }

    if (/\b(complete|completed|finish|finished|done)\b/.test(t)) {
      const b = n.blocked();
      if (b) return say(b);
      return say(n.complete());
    }

    if (/\bskip\b|\babsent\b|\bunavailable\b|not here|no show|not come/.test(t)) {
      const b = n.blocked();
      if (b) return say(b);
      const tok: number | null = num !== undefined ? Number(num) : (n.ongoingToken() ?? n.nextToken());
      if (tok === null) return say("No patient to skip.");
      if (!n.canSkip(tok)) return say("Token " + tok + " cannot be skipped.");
      setPending({ kind: "skip", tok });
      return say("Mark " + withName(tok) + " unavailable? Say yes or no.");
    }

    if (/\b(call|next|first|send|bring)\b/.test(t) && (num !== undefined || /\b(patient|token|next|first|in)\b/.test(t))) {
      const b = n.blocked();
      if (b) return say(b);
      const o = n.ongoingToken();
      if (o !== null) return say("Token " + o + " is still with you. Say complete or prescribe to finish.");
      const tok: number | null = num !== undefined ? Number(num) : n.nextToken();
      if (tok === null) return say("No patients are waiting.");
      if (!n.canCall(tok)) return say("Token " + tok + " cannot be called now.");
      setPending({ kind: "call", tok });
      return say("Call " + withName(tok) + "? Say yes or no.");
    }

    const hit = TABS.find(c => c.words.some(w => t.includes(w)));
    if (hit) {
      if (!n.tabs().some(x => x.key === hit.tab)) return say("I cannot open that. I only help with your consultation work.");
      say(hit.say); navRef.current(hit.tab); return;
    }
    if (/\b(revenue|billing|income|inventory|stock|pharmacy|ipd|inward|wards?|beds?|attendance|staff|front desk|hospital management|hr)\b/.test(t)) return say("I cannot open that. I only help with your consultation work.");
    unkRef.current = prevUnk + 1;
    if (unkRef.current === 1) return say("Sorry, say that again.");
    if (unkRef.current === 2) return say("Sorry doctor. Try: call the next patient, or how many are waiting.");
    followUntil.current = 0;
    return say("Say Nurse, then your command.");
  }

  const NUMW: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  function digitize(x: string): string {
    let r = x.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/g, (_m: string, a: string, b: string) => String(NUMW[a] + NUMW[b]));
    r = r.replace(/\b(token|number|no|patient)\s+one\b/g, "$1 1").replace(/\bone\s+(minutes?|days?|hours?|mins?)\b/g, "1 $1");
    return r.replace(/\b(zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g, (m: string) => String(NUMW[m]));
  }

  function smallTalk(t0: string): boolean {
    const t = t0.toLowerCase().replace(/['?]/g, "").replace(/[.,!?]/g, " ").replace(/\s+/g, " ").trim();
    if (/^(hello|hi|hey|good (morning|afternoon|evening))( nurse)?$|^are you (there|listening|awake|ready)$|^can you hear me$|^test(ing)?$/.test(t)) { say("Yes doctor, I am here and listening."); return true; }
    if (/^(thank you|thanks|thank you so much|thanks a lot|ok thank you|okay thank you|great|good|nice|well done|good job|fine)( nurse)?$/.test(t)) { say("You are welcome, doctor."); return true; }
    if (/\b(what can you do|what commands|what can i say|what all can you do|how do i use)\b/.test(t)) { say("I can call patients, skip, complete, prescribe, set follow-ups, mark leave, manage breaks, end the session, tell counts and open any page. Just talk naturally."); return true; }
    return false;
  }

  function canon(raw: string): string {
    const n = nurseRef.current;
    let t = raw.toLowerCase().replace(/['?]/g, "").replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
    t = digitize(t);
    t = t.replace(/\b(please|kindly|doctor|sir|madam|actually|basically|hey|just)\b/g, " ")
      .replace(/\b(can|could|would|will) you\b/g, " ")
      .replace(/\bi (want|need|would like|wish) (you )?to\b/g, " ")
      .replace(/\s+/g, " ").trim();
    const has = (re: RegExp) => re.test(t);
    const tok = t.match(/\b(?:token|number|no|patient)\s*(\d{1,3})\b/)?.[1];
    const tk = tok ? " token " + tok : "";
    const when = has(/\btomorrow\b/) ? "tomorrow" : "today";

    if (has(/^(turn|switch|shut)\s+(it\s+|yourself\s+|the nurse\s+|nurse\s+)?off(\s+now)?$|\b(turn|switch|shut)\s+(yourself|the nurse|nurse)\s+off\b|\bstop listening\b|\bgo to sleep\b/)) return "turn off";
    const vWord = has(/\b(vitals?|vital signs|intake)\b/);
    const vOnPage = activeRef.current === "intakevitals";
    const vStrong = has(/\b(turn (on|off)|switch (on|off)|enable|disable|tick|untick|uncheck|include|exclude|hide|stop collecting|start collecting|collect|add|remove|save|reset|template|defaults?)\b/);
    if ((vWord && (vStrong || has(/\b(which|what|list|currently|selected|are on)\b/))) || (vOnPage && vStrong)) return "vitals " + t;
    if (has(/\bfollow[\s-]?ups?\b/) && has(/\b(read|tell|list|who|how many|any|due|overdue|pending|late|missed|count|number|what)\b/)) return "followups " + t;
    if (has(/\b(presets?|saved prescriptions?)\b/) && has(/\b(read|tell|list|how many|which|what|any|count|names?|medicines?|medications?|for|edit|change|modify|update)\b/) && !has(/^(open|go to|show|take me to|switch to)( the| my)? presets?$/)) return "presets " + t;

    // leave
    if ((has(/\b(leave|holiday|vacation|day off|off day)\b/) && has(/\b(mark|apply|take|taking|put|set|add|need|want|going|go|be on|am on|on)\b/) && !has(/\b(back|remove|cancel|withdraw|open|show|see|view|page)\b/))
      || (has(/\b(i|ill|im|we)\b/) && has(/\b(wont|will not|cant|cannot|not)\b.*\b(coming|available|attending|attend|come|here|in)\b/) && has(/\b(today|tomorrow)\b/) && has(/\b(morning|afternoon|evening|session|clinic|opd)\b/))) {
      const sess = ["morning", "afternoon", "evening"].find(x => t.includes(x)) || (t.includes("noon") ? "afternoon" : "");
      return "mark leave for " + when + (sess ? " " + sess : "");
    }

    // end session
    if (has(/\b(end|close|finish|wrap up|conclude|stop|shut)\b.*\b(session|clinic|opd|shift)\b|\b(session|clinic|opd)\b.*\b(over|finished|complete|done|ended)\b|\bim done for (the day|today|now)\b|\bcall it a day\b|\bno more patients\b|\bthats (all|it) for (the day|today|this session)\b/)) return "end the session";

    // breaks
    const onB = n.breakOn();
    if (has(/\b(end|stop|finish|over)\b.*\bbreak\b|\bim back\b|\bi am back\b|\bback from (the |my )?(break|lunch|tea|coffee)\b|\bbreak (is )?(over|done|finished|complete)\b|\bresume\b|\bcontinue (the )?(consultation|consultations|session|work|patients)\b|\bready to continue\b|\bwe can continue\b|\bstart (the )?(consultation|consultations|patients) again\b|\bbring (in )?the patients\b/)) return "resume the break";
    if ((onB && has(/\b(extend|extra|more|another|add|longer|little|few|give me)\b/)) || (has(/\bextend\b/) && has(/\b(break|lunch|tea|coffee)\b/))) {
      const m = t.match(/(\d{1,3})/)?.[1];
      return "extend the break by " + (m || (has(/half an hour|half hour/) ? "30" : "10")) + " minutes";
    }
    if (has(/\b(take|start|begin|need|want|going for|going to|going out|step out|stepping out|have|grab|go for|go on)\b.*\b(break|lunch|tea|coffee|snack|dinner)\b|\b(lunch|tea|coffee) (time|break)\b|\bill be back in\b|\bbe right back\b/)) {
      const mm = t.match(/(\d{1,3})\s*(?:min|mins|minute|minutes)\b/)?.[1] || (has(/half an hour|half hour/) ? "30" : has(/\b(an|1) hour\b/) ? "60" : "");
      const rs = has(/\b(lunch|food|meal|eat|dinner)\b/) ? "lunch" : has(/\b(tea|coffee|snack)\b/) ? "tea" : has(/emergency/) ? "emergency" : has(/meeting/) ? "meeting" : "personal";
      return "start a " + (mm ? mm + " minute " : "") + rs + " break";
    }

    // questions
    if (has(/\bwho\b.*\b(with me|inside|current|now|here)\b|\bcurrent patient\b|\bwho am i seeing\b|\bwhich (token|patient)\b.*\b(running|current|ongoing|inside|now)\b/)) return "who is with me";
    if (has(/\bwho\b.*\b(next|after|coming|waiting)\b|\bname of the next\b|\bnext patients? name\b|\bwhos up\b/)) return "who is next";
    if (has(/\b(previous|last|earlier|before)\b.*\b(session|shift|batch|round)\b|\bsession before\b/)) return "previous session";
    if (has(/\bhow many\b|\bhow much\b|\bcount\b|\bstatus\b|\bsummary\b|\bupdate\b|\bhow busy\b|\bhows the (queue|clinic|opd|day|rush)\b|\bqueue\b|\bwho all\b|\bany(one| patient| patients)? (waiting|left|outside|pending|there)\b|\bwhats the (situation|position|count)\b|\bsituation\b|\btotal\b/)) {
      if (has(/\b(waiting|left|remaining|outside|pending)\b/)) return "how many waiting";
      if (has(/\b(seen|completed|finished|done|treated|consulted)\b/)) return "how many seen";
      if (has(/\b(skipped|absent|missed|no show|unavailable)\b/)) return "how many skipped";
      if (has(/\b(today|total|all|whole|day|entire|overall)\b/)) return "how many patients today";
      return "how many patients";
    }

    // actions
    if (has(/\bprescrib\w*\b|\bprescription\b|\brx\b/) || (has(/\b(write|give|add|enter|note|start|open|need|let me|ill|going to)\b/) && has(/\b(medicines?|medications?|tablets?|drugs?)\b/))) return "prescribe";
    if (has(/\b(done|finished|completed|over|through)\b|\ball done\b|\bthats (all|it)\b|\bmark\b.*\b(seen|complete|completed|done)\b|\b(has|have|had|is|was) been seen\b|\balready seen\b|\bseen (him|her|them)\b/)) return "complete";
    if (has(/\b(skip|absent|no show|noshow|not here|isnt here|not come|not coming|didnt come|hasnt come|not turned up|not available|unavailable|left|gone|missing|not present|pass this one|leave this one|bypass)\b/)) return "skip" + tk;
    if (has(/\b(lets|let us) (start|begin|get started|go)\b|\bstart (the )?(clinic|opd|consultation|consultations|work|day|session)\b|\bbegin (the )?(clinic|opd|consultation|day)\b|\bstart regulating\b/)) return "go to the regulator and start regulating";

    const callish = /\b(call|bring|send|let|allow|invite|get|ask|tell|take|show|see|check|attend|examine|consult|proceed|move|go|start|begin|admit|permit|ready)\b/;
    if ((has(/\b(next|first|following|waiting|another|new|upcoming)\b/) && has(/\b(patient|patients|person|one|case|token|turn)\b/) && has(callish))
      || has(/^next( patient| one| person| case)?$/)
      || has(/\bnext (one|please|patient|person|case|token)\b/)
      || (has(/\b(let|allow|permit|send|bring|call|invite|ask|tell|get)\b/) && has(/\b(patient|patients|him|her|them|person|someone|somebody|anyone)\b/) && has(/\b(in|inside|enter|come|seen|see|consult|consultation|room|cabin|chamber)\b/))
      || has(/\b(ill|i will|let me|i can|i am ready to|im ready to|ready to)\b.*\b(see|take|check|attend|examine)\b/)
      || has(/\bready for (the )?(next|patient|someone)\b|\bim ready\b/)) {
      return tok ? "call token " + tok : "call the next patient";
    }
    if (tok) return "call token " + tok;

    // pages
    if (has(/\b(regulat\w*|control panel|token control|main screen|home|dashboard)\b/)) return has(/\b(start|begin|lets|resume|get started)\b/) ? "go to the regulator and start regulating" : "open regulator";
    if (has(/\b(live|waiting list|patient list|patients list|todays patients|queue screen|all patients|token list|todays tokens)\b/)) return "open live";
    if (has(/\bfollow[\s-]?ups?\b|\breturn patients\b|\brevisits?\b/)) return "open follow-ups";
    if (has(/\b(presets?|templates?|saved prescriptions?|shortcuts?)\b/)) return "open presets";
    if (has(/\b(intake|vitals|vital signs|blood pressure|bp)\b/)) return "open intake vitals";
    if (has(/\b(leaves|session leave|holidays|leave)\b/)) return "open session leave";
    if (has(/\bprofile\b|\bmy account\b|\bmy details\b/)) return "open profile";
    if (has(/\bstaff\b/)) return "open staff management";
    const xt = findExtra(n.tabs(), t);
    if (xt && !has(/\b(open|go|show|take|switch|move|see|view|check|display|bring|pull|visit|navigate)\b/)) return "open " + xt.label.toLowerCase();
    return t;
  }

  function onTranscript(raw: string) {
    const text = raw.trim();
    if (!text || JUNK.test(text)) return;
    const lowT = text.toLowerCase();
    if (/did not understand|say that again|i cannot open that|say nurse, then your command|nurse is on/.test(lowT)) return;
    const normW = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    const ws = normW(text).split(" ").filter(w => w.length > 2);
    if (ws.length >= 3 && Date.now() - saidAt.current < 20000) {
      const said = " " + normW(saidRef.current) + " ";
      const hit = ws.filter(w => said.includes(" " + w + " ")).length;
      if (hit / ws.length >= 0.7) return;
    }
    setHeard(text);
    const inFollow = pendingRef.current !== null || fuRef.current || Date.now() < followUntil.current;
    let cmd = text;
    if (WAKE_TEST.test(text)) cmd = text.replace(WAKE_CUT, " ").replace(/\s+/g, " ").trim();
    else if (wakeRef.current && !inFollow) return;
    if (!cmd) { say("Yes?"); return; }
    if (pendingRef.current === null && !fuRef.current) {
      if (smallTalk(cmd)) return;
      handle(canon(cmd));
      return;
    }
    handle(cmd);
  }

  async function getWakeLock() {
    try { const wl = (navigator as any).wakeLock; if (wl) lockRef.current = await wl.request("screen"); } catch { /* not supported */ }
  }
  function releaseWakeLock() {
    try { lockRef.current?.release(); } catch { /* ignore */ }
    lockRef.current = null;
  }

  function beginSegment() {
    const m = mic.current;
    if (!m) return;
    const rec = new MediaRecorder(m.stream, m.mime ? { mimeType: m.mime } : undefined);
    const now = Date.now();
    const seg: Seg = { rec, chunks: [], t0: now, last: now, spoke: false, send: false };
    m.cur = seg;
    if (bargeNow.current) { seg.spoke = true; seg.last = now; bargeNow.current = false; }
    rec.ondataavailable = e => { if (e.data?.size) seg.chunks.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(seg.chunks, { type: rec.mimeType || m.mime || "audio/webm" });
      if (seg.send && blob.size >= 1500) queue.current = queue.current.then(() => transcribeAndHandle(blob));
      if (mic.current === m && onRef.current && !busyRef.current) beginSegment();
    };
    try { rec.start(); } catch { setError("Could not start the microphone."); }
  }

  function endSegment(send: boolean) {
    const c = mic.current?.cur;
    if (!c) return;
    c.send = send;
    try { if (c.rec.state !== "inactive") c.rec.stop(); } catch { /* ignore */ }
  }

  function tick() {
    const m = mic.current;
    const c = m?.cur;
    if (!m || !c) return;
    m.an.getByteTimeDomainData(m.buf);
    let sum = 0;
    for (let i = 0; i < m.buf.length; i++) { const v = (m.buf[i] - 128) / 128; sum += v * v; }
    const rms = Math.sqrt(sum / m.buf.length);
    const now = Date.now();
    const muted = speakingRef.current || busyRef.current;
    const thr = Math.max(0.02, m.floor * 3);
    const loud = rms > thr;
    if (m.ctx.state !== "running") m.ctx.resume().catch(() => {});
    if (now - dbgAt.current > 300) {
      dbgAt.current = now;
      setDbg("mic " + Math.round(rms * 1000) + "/" + Math.round(thr * 1000) + " | audio " + m.ctx.state + " | heard " + (c.spoke ? "yes" : "no") + " | sent " + sentRef.current + " | server " + srvRef.current);
    }
    if (speakingRef.current && !busyRef.current && bargeRef.current) {
      const bt = Math.max(0.1, m.floor * 8);
      if (rms > bt) {
        if (!bargeSince.current) bargeSince.current = now;
        if (now - bargeSince.current > 350) {
          bargeSince.current = 0;
          speakSeq.current++;
          speakingRef.current = false;
          try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
          followUntil.current = Date.now() + FOLLOW_MS;
          bargeNow.current = true;
          endSegment(false);
          setPhase(p => (p === "listening" ? "hearing" : p));
          return;
        }
      } else bargeSince.current = 0;
    } else bargeSince.current = 0;
    if (muted) { c.spoke = false; c.last = now; }
    else if (loud) { if (!c.spoke) setPhase(p => (p === "listening" ? "hearing" : p)); c.spoke = true; c.last = now; }
    else m.floor = m.floor * 0.95 + rms * 0.05;
    const done = c.spoke && now - c.last > 1200;
    const tooLong = now - c.t0 > 20000;
    const idle = !c.spoke && now - c.t0 > 6000;
    if (done || tooLong || idle) {
      endSegment(c.spoke && !muted);
      setPhase(p => (p === "hearing" ? "listening" : p));
    }
  }

  async function openMic(): Promise<boolean> {
    try {
      if (Capacitor.isNativePlatform()) {
        const p = await SpeechRecognition.requestPermissions();
        if (p.speechRecognition !== "granted") { setError("Microphone access is off for this app."); return false; }
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new AC();
      await ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t)) || "";
      const m: MicState = { stream, ctx, an, mime, buf: new Uint8Array(an.fftSize), floor: 0.01, timer: 0, cur: null };
      mic.current = m;
      stream.getAudioTracks()[0]?.addEventListener("ended", () => {
        if (mic.current === m && onRef.current && !busyRef.current) {
          turnOff();
          setError("The microphone stopped. Turn the nurse on again.");
        }
      });
      beginSegment();
      m.timer = window.setInterval(tick, 100);
      return true;
    } catch {
      setError("Could not start the microphone.");
      return false;
    }
  }

  function closeMic() {
    const m = mic.current;
    mic.current = null;
    if (!m) return;
    window.clearInterval(m.timer);
    if (m.cur) { m.cur.send = false; try { if (m.cur.rec.state !== "inactive") m.cur.rec.stop(); } catch { /* ignore */ } }
    m.stream.getTracks().forEach(t => t.stop());
    m.ctx.close().catch(() => {});
  }

  async function transcribeAndHandle(blob: Blob) {
    if (!onRef.current || busyRef.current) return;
    sentRef.current++; srvRef.current = "sending";
    setPhase("processing");
    try {
      const form = new FormData();
      form.append("audio", blob, "speech." + (blob.type.includes("mp4") ? "m4a" : "webm"));
      form.append("language", "en");
      const res = await fetch(`${API}/voice/transcribe`, { method: "POST", headers: { Authorization: `Bearer ${getToken()}` }, body: form });
      if (!res.ok) { srvRef.current = "HTTP " + res.status; throw new Error("status " + res.status); }
      const data = await res.json();
      failRef.current = 0; srvRef.current = "ok: " + String(data?.text || "").slice(0, 40);
      setError("");
      if (onRef.current && !busyRef.current) onTranscript(String(data?.text || ""));
    } catch {
      failRef.current++;
      setError("The speech service could not be reached. Still trying.");
    }
    if (onRef.current) setPhase(busyRef.current ? "paused" : "listening");
  }

  async function turnOn() {
    if (onRef.current) return;
    setError(""); setHeard(""); setReply("");
    onRef.current = true;
    if (!(await openMic())) { onRef.current = false; return; }
    setOn(true);
    setPhase(busyRef.current ? "paused" : "listening");
    void getWakeLock();
    say(wakeRef.current ? "Nurse is on. Say Nurse, then your command." : "Nurse is on.");
  }

  function turnOff() {
    onRef.current = false;
    closeMic();
    speakSeq.current++;
    speakingRef.current = false;
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    setPending(null);
    releaseWakeLock();
    setOn(false);
    setPhase("off");
  }

  // pause the nurse's mic while the prescription dialog uses it, then take it back
  useEffect(() => {
    if (!onRef.current) return;
    if (effBusy) { closeMic(); setPhase("paused"); return; }
    const t = window.setTimeout(async () => {
      if (!onRef.current || busyRef.current || mic.current) return;
      if (await openMic()) setPhase("listening"); else turnOff();
    }, 1200);
    return () => window.clearTimeout(t);
  }, [effBusy]); // eslint-disable-line

  // follow-up dialog opens inside the prescription: keep listening for the days
  useEffect(() => {
    const o = () => { fuRef.current = true; setFu(true); if (onRef.current) say("Follow-up. Say 1 day, 2 days, 3 days, any number of days, or no follow-up."); };
    const c = () => { fuRef.current = false; setFu(false); };
    window.addEventListener("nurse:fu-open", o);
    window.addEventListener("nurse:fu-close", c);
    return () => { window.removeEventListener("nurse:fu-open", o); window.removeEventListener("nurse:fu-close", c); };
  }, []); // eslint-disable-line

  // the nurse ends with the session
  useEffect(() => { if (closed && onRef.current) { turnOff(); setReply("Session ended. Nurse is off."); } }, [closed]); // eslint-disable-line

  // phones drop the mic when the app is in the background; take it back on return
  useEffect(() => {
    const onVis = async () => {
      if (document.visibilityState !== "visible" || !onRef.current || busyRef.current) return;
      void getWakeLock();
      const live = mic.current?.stream.getAudioTracks().some(t => t.readyState === "live");
      if (!live) { closeMic(); if (!(await openMic())) turnOff(); }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []); // eslint-disable-line

  useEffect(() => { mountedRef.current = true; return () => {
    mountedRef.current = false;
    speakSeq.current++;
    speakingRef.current = false;
    onRef.current = false;
    closeMic();
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    releaseWakeLock();
  }; }, []); // eslint-disable-line

  const status: Record<typeof phase, string> = {
    off: "",
    listening: needWake ? 'Listening. Say "Nurse" and then your command.' : "Listening.",
    hearing: "Hearing you.",
    processing: "Thinking.",
    paused: "Paused while the prescription is open.",
  };

  return (
    <div className="max-w-md mx-auto py-8 text-center space-y-5">
      <h2 className="text-xl font-bold text-gray-900">Personal Nurse</h2>
      <p className="text-sm text-gray-500">
        Turn the nurse on once and it keeps listening until you turn it off or the session ends. Try: "Nurse, how many patients today", "Nurse, call the next patient", "Nurse, prescribe".
      </p>
      <Button
        onClick={on ? turnOff : turnOn}
        className={`h-20 w-20 rounded-full ${on ? "bg-red-600 hover:bg-red-700" : ""} ${phase === "hearing" ? "animate-pulse" : ""}`}
      >
        {phase === "processing" ? <Loader2 className="w-8 h-8 animate-spin" /> : on ? <Mic className="w-8 h-8" /> : <MicOff className="w-8 h-8" />}
      </Button>
      <p className="text-sm font-semibold text-gray-800">{on ? "Nurse is ON (tap to turn off)" : "Nurse is OFF (tap to turn on)"}</p>
      {on && <p className="text-sm text-red-600">{status[phase]}</p>}
      {on && dbg && <p className="text-[10px] font-mono text-gray-400">{dbg}</p>}
      <label className="flex items-center justify-center gap-2 text-xs text-gray-600">
        <input type="checkbox" checked={canBarge} onChange={e => setCanBarge(e.target.checked)} />
        Allow interrupting the nurse
      </label>
      <label className="flex items-center justify-center gap-2 text-xs text-gray-600">
        <input type="checkbox" checked={needWake} onChange={e => setNeedWake(e.target.checked)} />
        Say "Nurse" before each command
      </label>
      {heard && <p className="text-sm text-gray-700">You said: {heard}</p>}
      {reply && <p className="text-sm font-medium text-sky-700">{reply}</p>}
      {pendingAct && pendingAct.kind !== "reason" && (
        <div className="flex justify-center gap-3">
          <Button onClick={confirmCall}>Yes</Button>
          <Button variant="outline" onClick={cancelCall}>No</Button>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
