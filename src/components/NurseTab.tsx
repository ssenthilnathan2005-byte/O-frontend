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
};

const TABS = [
  { tab: "regulator", words: ["regulat", "control panel"], say: "Opening the regulator." },
  { tab: "livetokens", words: ["live"], say: "Opening live patients." },
  { tab: "followups", words: ["follow up", "follow-up", "followup"], say: "Opening follow-ups." },
  { tab: "presets", words: ["preset"], say: "Opening presets." },
  { tab: "profile", words: ["profile"], say: "Opening your profile." },
];

const WAKE_TEST = /\b(nurse|nurses|nurs|narse|nars)\b/i;
const WAKE_CUT = /\b(nurse|nurses|nurs|narse|nars)\b[,.!? ]*/gi;
const JUNK = /^(thank you|thanks|you|bye)[.! ]*$/i;
const FOLLOW_MS = 12000;
type Pending = { kind: "call" | "skip" | "end" | "reason" | "endyes"; tok?: number; reason?: string };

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

export default function NurseTab({ onNavigate, nurse, busy = false, closed = false }: {
  onNavigate: (tab: string) => void;
  nurse: NurseApi;
  busy?: boolean;
  closed?: boolean;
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
  const busyRef = useRef(busy); busyRef.current = busy;
  const wakeRef = useRef(needWake); wakeRef.current = needWake;
  const pendingRef = useRef<Pending | null>(null);
  const onRef = useRef(false);
  const speakingRef = useRef(false);
  const speakSeq = useRef(0);
  const followUntil = useRef(0);
  const mic = useRef<MicState | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const failRef = useRef(0);
  const sentRef = useRef(0);
  const srvRef = useRef("-");
  const dbgAt = useRef(0);
  const [dbg, setDbg] = useState("");
  const lockRef = useRef<any>(null);

  function say(msg: string) {
    setReply(msg);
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
  function setPending(p: Pending | null) { pendingRef.current = p; setPendingAct(p); }

  function confirmCall() {
    const p = pendingRef.current;
    setPending(null);
    if (!p) return;
    const n = nurseRef.current;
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
    const t = text.toLowerCase();
    const n = nurseRef.current;
    const p = pendingRef.current;
    const withName = (k: number) => { const nm = n.nameOf(k); return "token " + k + (nm ? ", " + nm : ""); };
    if (p) {
      if (p.kind === "reason") {
        if (/\b(cancel|never ?mind|stop)\b/.test(t)) return cancelCall();
        const reason = text.trim();
        const ci = n.closeInfo();
        setPending({ kind: "endyes", reason });
        return say("Close the session because: " + reason + "." + (ci.waiting ? " " + ci.waiting + " waiting patients will be notified and refunded." : "") + " Say yes or no.");
      }
      if (/\b(yes|yeah|yep|yup|ok|okay|confirm|sure|haan)\b/.test(t)) return confirmCall();
      if (/\b(no|nope|cancel|stop|wait)\b/.test(t)) return cancelCall();
      return say("Please say yes or no.");
    }
    const num = t.match(/\b(?:token|number)\s*(\d{1,3})\b/)?.[1];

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

    const navHit = TABS.find(c => c.words.some(w => t.includes(w)));
    if (navHit && /\b(go|open|show|move|take|switch|start|begin)\b/.test(t) && !/how many|how much/.test(t)) {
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
    if (hit) { say(hit.say); navRef.current(hit.tab); return; }
    say("Sorry. Try: how many patients today, call the next patient, skip, complete, prescribe, or end the session.");
  }

  function onTranscript(raw: string) {
    const text = raw.trim();
    if (!text || JUNK.test(text)) return;
    setHeard(text);
    const inFollow = pendingRef.current !== null || Date.now() < followUntil.current;
    let cmd = text;
    if (WAKE_TEST.test(text)) cmd = text.replace(WAKE_CUT, " ").replace(/\s+/g, " ").trim();
    else if (wakeRef.current && !inFollow) return;
    if (!cmd) { say("Yes?"); return; }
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
    if (busy) { closeMic(); setPhase("paused"); return; }
    const t = window.setTimeout(async () => {
      if (!onRef.current || busyRef.current || mic.current) return;
      if (await openMic()) setPhase("listening"); else turnOff();
    }, 1200);
    return () => window.clearTimeout(t);
  }, [busy]); // eslint-disable-line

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

  useEffect(() => () => {
    onRef.current = false;
    closeMic();
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    releaseWakeLock();
  }, []); // eslint-disable-line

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
