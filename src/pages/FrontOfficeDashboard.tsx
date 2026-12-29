import ThemeToggle from "@/components/ThemeToggle";
import { shortPhone } from "../lib/utils";
import { hasSessionEndedForDate, getSessionLabelForDate, isSessionEndingSoon } from "../data/seed";
import VitalsScanAll from "@/components/VitalsScanAll";
import DateInput from "@/components/DateInput";
import { useState, useEffect, useCallback, useRef } from "react";
import { useTabRoute } from "@/router/RouterContext";
import { toast } from "sonner";
import { LogOut, RefreshCw, UserCheck, BedDouble, Undo2, ClipboardList, Activity, Receipt, Printer, UserPlus, Menu, X } from "lucide-react";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSymptomsForSpecialty } from "@/data/doctorSymptoms";
import { getToken } from "@/api";
import { useStore } from "../context/StoreContext";
import { Vitals, vitalsText } from "@/lib/vitals";
import { useExtraNav, ExtraPanel } from "@/components/StaffExtras";
import useModules from "@/hooks/useModules";
import InsuranceSendButton from "../components/InsuranceSendButton";
import HABedRequests from "./hospital-admin/HABedRequests";
import IPDBillModal from "./hospital-admin/IPDBillModal";
import { maternityApi } from "@/lib/maternityApi";
import { printMaternityRecord } from "@/lib/maternityRecord";
import PatientProfileModal from "@/components/PatientProfileModal";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

async function call(path: string, method = "GET", body?: any) {
  const r = await fetch(BASE + "/front-office" + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Request failed");
  return j;
}

interface OPBooking {
  id: string; patient_name: string; patient_age: number | null; phone: string | null; complaint: string | null; patient_area?: string | null;
  doctor_name: string; session: string; token_number: number; status: string; checked_in_at: string | null; vitals?: Vitals | null;
  booking_source?: string | null; fee_amount?: number | null; fee_mode?: string | null; fee_paid_at?: string | null; doctor_fee?: number | null;
}
interface Bed { bed_id: string; bed_number: string; ward_id: string; ward_name: string }
interface Admitted {
  id: string; patient_name: string; phone: string | null; age: number | null; gender: string | null;
  ward: string | null; bed_number: string | null; admitting_doctor_name: string | null; diagnosis: string | null; admitted_at: string; area?: string | null; uhid?: string | null;
}

const sel = "w-full h-10 rounded-md border border-gray-200 bg-white px-3 text-sm";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function PatientFinder({ f, found, setFound, setField, onPick, onNew }: any) {
  const [skipPhone, setSkipPhone] = useState("");
  const [matches, setMatches] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  function pick(x: any) { setFound(x); onPick(x); }
  const u = String(f.uhid || "").trim();
  const ph = String(f.phone || "").replace(/\D/g, "");
  const searching = u.length >= 4 || ph.length >= 10;
  useEffect(() => {
    if (found) return;
    if (!searching) { setMatches([]); return; }
    let live = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await call("/patient-lookup?uhid=" + encodeURIComponent(u) + "&phone=" + encodeURIComponent(ph));
        if (!live) return;
        const list = r.patients || [];
        setMatches(list);
        if (list.length === 1 && !(skipPhone && skipPhone === ph && !u)) pick(list[0]);
      } catch (e: any) { if (live) { setMatches([]); toast.error(e.message); } }
      finally { if (live) setBusy(false); }
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [f.uhid, f.phone, found, skipPhone]);
  return (
    <div className="relative space-y-1.5 md:col-span-2">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label className="block">Patient DBID</Label>
          <Input style={{ height: 40 }} placeholder="e.g. DB09" value={f.uhid} onChange={(e: any) => setField("uhid", e.target.value)} /></div>
        <div className="space-y-1.5"><Label className="block">Phone</Label>
          <Input style={{ height: 40 }} inputMode="numeric" value={f.phone} onChange={(e: any) => setField("phone", e.target.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").replace(/^[^6-9]+/, "").slice(0, 10))} /></div>
      </div>
      <p className="text-[11px] text-gray-500">Type a DBID or a phone number. Leave the DBID blank for a new patient, who gets a DBID after saving.</p>
      {busy && <p className="text-xs text-gray-500">Searching...</p>}
      {!busy && searching && !found && matches.length === 0 && <p className="text-xs text-gray-500">No patient found. For a new patient, just fill the details below.</p>}
      {found && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 mt-1">
          <p className="text-xs font-semibold text-emerald-700 mb-1">Patient found</p>
          <div className="grid grid-cols-[84px_1fr] gap-y-1 text-sm">
            {([["DBID", found.uhid], ["Name", found.name], ["Age", found.age], ["Gender", found.gender], ["Phone", found.phone], ["Area", found.area], ["Blood group", found.blood_group]] as [string,any][]).map(([k,v]) => (
              <div key={k} className="contents">
                <span className="text-xs text-gray-500">{k}</span>
                <span className={(k==="DBID"?"font-mono font-bold ":"text-gray-900 ")+"break-words"}>{v!=null&&v!==""?String(v):"-"}</span>
              </div>
            ))}
          </div>
          <><button type="button" onClick={() => { setFound(null); setField("uhid",""); setField("phone",""); }} className="mt-2 text-[11px] text-red-500 hover:underline">Not this patient? Clear</button>
          {onNew && <button type="button" onClick={() => { setSkipPhone(ph); onNew(); }} className="mt-2 ml-3 text-[11px] text-teal-700 hover:underline">New person on this phone</button>}
          </>
        </div>
      )}
      {matches.length > 0 && (
        <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-2 space-y-1.5">
          <p className="text-[11px] font-medium text-gray-500">{matches.length > 1 ? matches.length + " patients found. Pick one" : "Patient found"}</p>
          {matches.map((m: any) => {
            const rows: [string, any][] = [["DBID", m.uhid], ["Name", m.name], ["Age", m.age], ["Gender", m.gender], ["Phone", m.phone], ["Area", m.area], ["Blood group", m.blood_group]];
            const sel = found && found.uhid === m.uhid;
            return (
              <button key={m.uhid} type="button" onClick={() => pick(m)}
                className={"w-full text-left rounded-lg border p-3 " + (sel ? "border-emerald-400 bg-emerald-50" : "border-gray-200 hover:bg-gray-50")}>
                <div className="grid grid-cols-[84px_1fr] gap-y-1.5 text-sm">
                  {rows.map(([k, v]) => (
                    <div key={k} className="contents">
                      <span className="text-xs text-gray-500">{k}</span>
                      <span className={(k === "DBID" ? "font-mono font-bold " : "text-gray-900 ") + "break-words"}>{v !== null && v !== undefined && v !== "" ? String(v) : "-"}</span>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
          {matches.length > 1 && !found && <p className="text-[11px] text-gray-500">A new person with this phone? Skip these and fill the details below.</p>}
        </div>
      )}
    </div>
  );
}

function RegisterWalkIn() {
  const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  const [docs, setDocs] = useState<any[]>([]);
  const empty = { patientName: "", phone: "", age: "", patientGender: "", complaint: "", description: "", doctorId: "", session: "morning", date: today, uhid: "", phoneRelation: "", patientArea: "" };
  const [spec, setSpec] = useState("");
  const [syms, setSyms] = useState<string[]>([]);
  const [dateText, setDateText] = useState(today.split("-").reverse().join("-"));
  const [f, setF] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<any>(null);
  const [found, setFound] = useState<any>(null);
  const selDoc: any = docs.find((d: any) => d.id === f.doctorId);
  const specialties = Array.from(new Set(docs.map((d: any) => d.specialty).filter(Boolean))).sort() as string[];
  const shownDocs = spec ? docs.filter((d: any) => d.specialty === spec) : docs;
  const symData = selDoc ? getSymptomsForSpecialty(selDoc.specialty || "") : null;
  const onDateText = (v: string) => {
    const t = v.replace(/[^\d-]/g, "").slice(0, 10);
    setDateText(t);
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(t);
    if (!m) return;
    const iso = m[3] + "-" + m[2] + "-" + m[1];
    const d = new Date(iso + "T00:00:00Z");
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso) setF((p) => ({ ...p, date: iso }));
  };
  const parseJ = (v: any) => { if (typeof v === "string") { try { return JSON.parse(v); } catch { return null; } } return v ?? null; };
  const sessionOptions: string[] = ["morning", "afternoon", "evening"].filter((sn) => {
    if (!selDoc) return false;
    const cfg = parseJ(selDoc.schedule_config);
    const tim = parseJ(selDoc.session_timings);
    const list = parseJ(selDoc.sessions);
    if (Array.isArray(list) && list.length) {
      if (!list.includes(sn)) return false;
    } else if (!(tim && tim[sn]) && !(cfg && ((cfg.weekday && cfg.weekday[sn]) || (cfg.weekend && cfg.weekend[sn])))) {
      return false;
    }
    const [yy, mm, dd] = f.date.split("-").map(Number);
    const dow = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
    const bucket = cfg && cfg[dow === 0 || dow === 6 ? "weekend" : "weekday"];
    const raw = bucket ? bucket[sn] : undefined;
    const cnt = raw && typeof raw === "object" ? raw.count : raw;
    if (cnt !== undefined && cnt !== null && cnt !== "" && Number(cnt) === 0) return false;
    if (((docs.find((d: any) => d.id === f.doctorId) as any)?.closed || []).includes(f.date + "|" + sn)) return false;
    return !hasSessionEndedForDate(f.date, sn as any, cfg as any, tim as any);
  });
  useEffect(() => {
    if (sessionOptions.length && !sessionOptions.includes(f.session)) setF((p) => ({ ...p, session: sessionOptions[0] }));
  }, [f.doctorId, f.date, sessionOptions.join()]);
  useEffect(() => { call("/walkin/doctors").then((r) => setDocs(r.doctors || [])).catch((e) => toast.error(e.message)); }, []);
  async function submit(confirmNew = false) {
    if (f.uhid.trim() && !found) return toast.error("Pick the patient from the list, or clear the DBID for a new patient");
    if (!f.patientName.trim()) return toast.error("Enter patient name");
    if (!f.patientGender) return toast.error("Select the patient's gender");
    if (!f.doctorId) return toast.error("Choose a doctor");
    if (dateText !== f.date.split("-").reverse().join("-")) return toast.error("Enter a valid date as dd-mm-yyyy");
    if (!sessionOptions.includes(f.session)) return toast.error("No session available for this doctor on this date");
    setSaving(true);
    try {
      const { description, ...rest } = f;
      const r = await call("/walkin", "POST", { ...rest, phoneRelation: f.phoneRelation || undefined, uhid: found ? found.uhid : undefined, confirmNew, complaint: [[...syms, f.complaint.trim()].filter(Boolean).join(", "), description.trim()].filter(Boolean).join(" - ") });
      setDone(r);
      setF({ ...empty, doctorId: f.doctorId, session: f.session, date: f.date });
      setSyms([]);
      setFound(null);
      toast.success("Token " + r.tokenNumber + " created");
    } catch (e: any) {
      if (!confirmNew && /different person/i.test(e.message || "") && window.confirm(e.message)) { return await submit(true); }
      toast.error(e.message);
    } finally { setSaving(false); }
  }
  return (
    <div className="grid w-full grid-flow-dense items-start gap-4 rounded-2xl border border-gray-200 bg-white p-5 md:grid-cols-2 md:p-6">
      {done && (
        <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm md:col-span-2">
          <b>{done.patientName}</b>: token <b>{done.tokenNumber}</b>, {done.doctorName} ({done.session}, {String(done.date || "").split("-").reverse().join("-")})
          {done.uhid && <div className="mt-1">DBID: <span className="font-mono font-bold">{done.uhid}</span>{done.newAccount ? " (new patient). Write it on the patient's slip." : ""}</div>}
        </div>
      )}
      <PatientFinder f={f} found={found} setFound={setFound}
        setField={(k: string, v: string) => { setF((p) => ({ ...p, [k]: v })); setFound(null); }}
        onPick={(r: any) => {
          const g = ["Male", "Female", "Other"].find((x) => x.toLowerCase() === String(r.gender || "").toLowerCase()) || "";
          setF((p) => ({ ...p, uhid: r.uhid, phone: shortPhone(r.phone) || p.phone, patientName: r.name || p.patientName, age: r.age != null ? String(r.age) : p.age, patientGender: g || p.patientGender, patientArea: r.area || p.patientArea }));
        }}
        onNew={() => { setFound(null); setF((p) => ({ ...p, uhid: "", patientName: "", age: "", patientGender: "", phoneRelation: "", patientArea: "" })); }} />
      <div className="space-y-1.5"><Label className="block">Patient name *</Label><Input style={{ height: 40 }} value={f.patientName} onChange={(e) => setF({ ...f, patientName: e.target.value })} /></div>
      {!found && String(f.phone || "").replace(/\D/g, "").length === 10 && (
        <div className="space-y-1.5 md:col-span-2">
          <Label className="block">Relation to the existing owner of this phone (only if the number is already registered)</Label>
          <select value={f.phoneRelation} onChange={(e) => setF({ ...f, phoneRelation: e.target.value })}
            className="w-full border border-gray-200 rounded-lg px-3 text-sm bg-white" style={{ height: 40 }}>
            <option value="">Not related / number is new</option>
            {["Spouse", "Child", "Parent", "Sibling", "Other family"].map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label className="block">Age</Label><Input style={{ height: 40 }} inputMode="numeric" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} /></div>
        <div className="space-y-1.5"><Label className="block">Gender</Label><select style={{ height: 40 }} className="w-full border border-input bg-background rounded-md px-3 text-sm" value={f.patientGender} onChange={(e) => setF({ ...f, patientGender: e.target.value })}><option value="">Select gender</option><option>Male</option><option>Female</option><option>Other</option></select></div>
      </div>
      
      <div className="space-y-1.5 md:col-span-2"><Label className="block">Address</Label><Input style={{ height: 40 }} placeholder="Street, area, city" value={f.patientArea} onChange={(e) => setF({ ...f, patientArea: e.target.value })} /></div>
      <div className="space-y-1.5"><Label className="block">Type of doctor</Label>
        <select className={sel} value={spec} onChange={(e) => { const v = e.target.value; setSpec(v); if (v && selDoc && selDoc.specialty !== v) { setF({ ...f, doctorId: "" }); setSyms([]); } }}>
          <option value="">All types</option>
          {specialties.map((sp) => <option key={sp} value={sp}>{sp}</option>)}
        </select>
      </div>
      <div className="space-y-1.5"><Label className="block">Doctor *</Label>
        <select className={sel} value={f.doctorId} onChange={(e) => { setF({ ...f, doctorId: e.target.value }); setSyms([]); }}>
          <option value="">Select doctor</option>
          {shownDocs.map((d) => <option key={d.id} value={d.id}>{d.name}{d.specialty ? " - " + d.specialty : ""}</option>)}
        </select>
      </div>
      {symData ? (
        <div className="space-y-1.5 md:col-span-2"><Label className="block">Symptoms / Reason for visit <span className="text-xs text-gray-500">({symData.label})</span></Label>
          <div className="rounded-md border border-gray-200 bg-white max-h-52 overflow-y-auto p-1">
            <p className="text-xs text-gray-500 px-2 pt-1 pb-1">Select all that apply</p>
            {symData.symptoms.map((sy) => (
              <label key={sy} className="flex items-center gap-2 px-2 py-1.5 text-sm rounded hover:bg-gray-50 cursor-pointer">
                <input type="checkbox" checked={syms.includes(sy)} onChange={() => setSyms((p) => p.includes(sy) ? p.filter((x) => x !== sy) : [...p, sy])} />
                {sy}
              </label>
            ))}
          </div>
          {syms.length > 0 && <p className="text-xs text-teal-600 font-medium">{syms.length} selected</p>}
        </div>
      ) : (
        <div className="space-y-1.5 md:col-span-2"><Label className="block">Complaint</Label><Input style={{ height: 40 }} value={f.complaint} onChange={(e) => setF({ ...f, complaint: e.target.value })} /></div>
      )}
      <div className="space-y-1.5 md:col-span-2"><Label className="block">Any other details (optional)</Label>
        <textarea rows={3} className="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm" placeholder="Anything else the doctor should know" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </div>
      <div className="grid grid-cols-2 gap-4 md:col-span-2">
        <div className="space-y-1.5"><Label className="block">Session</Label>
          <select className={sel} value={f.session} onChange={(e) => setF({ ...f, session: e.target.value })}>
            {sessionOptions.length === 0 ? <option value="">{f.doctorId ? "Doctor not available on this date" : "Select doctor first"}</option> : sessionOptions.map((sn) => <option key={sn} value={sn}>{getSessionLabelForDate(f.date, sn as any, parseJ(selDoc?.schedule_config) as any, parseJ(selDoc?.session_timings) as any)}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label className="block">Date</Label>
          <DateInput className="w-full" value={f.date} onChange={(e) => { const v = e.target.value; if (v) { setF({ ...f, date: v }); setDateText(v.split("-").reverse().join("-")); } }} />
        </div>
      </div>
      <div className="md:col-span-2"><Button onClick={() => submit()} disabled={saving}>{saving ? "Saving..." : "Create token"}</Button></div>
    </div>
  );
}

function Outpatients({ canVitals = true }: { canVitals?: boolean }) {
  const [date, setDate] = useState("");
  const { user: foUser } = useStore() as any;
  function printReceipt(b: OPBooking) {
    const esc = (x: any) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[c]);
    const w = window.open("", "_blank", "width=380,height=560");
    if (!w) { toast.error("Allow pop-ups to print"); return; }
    w.document.write("<html><head><title>Receipt</title><style>body{font-family:Arial,sans-serif;padding:18px;font-size:13px}h2{margin:0 0 2px}hr{margin:10px 0}td{padding:3px 0}.r{text-align:right}</style></head><body>" +
      "<h2>" + esc(foUser?.hospitalName) + "</h2><div>Consultation fee receipt</div><hr/><table width='100%'>" +
      "<tr><td>Date</td><td class='r'>" + esc(new Date(b.fee_paid_at as string).toLocaleString()) + "</td></tr>" +
      "<tr><td>Patient</td><td class='r'>" + esc(b.patient_name) + "</td></tr>" +
      "<tr><td>Doctor</td><td class='r'>" + esc(b.doctor_name) + "</td></tr>" +
      "<tr><td>Token</td><td class='r'>" + esc(b.token_number) + "</td></tr>" +
      "<tr><td>Paid by</td><td class='r'>" + esc(String(b.fee_mode).toUpperCase()) + "</td></tr>" +
      "<tr><td><b>Amount</b></td><td class='r'><b>Rs. " + esc(b.fee_amount) + "</b></td></tr></table><hr/><div>Thank you</div></body></html>");
    w.document.close(); w.focus(); w.print();
  }
  const [rows, setRows] = useState<OPBooking[]>([]);
  const [loading, setLoading] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [f, setF] = useState({ phone: "", patientAge: "", complaint: "" });
  const [q, setQ] = useState("");
  const [vitalsId, setVitalsId] = useState<string | null>(null);
  const [openEnded, setOpenEnded] = useState<Record<string, boolean>>({});
  const [docTab, setDocTab] = useState<string>("all");
  const [feeId, setFeeId] = useState<string | null>(null);
  const [feeAmt, setFeeAmt] = useState("");
  const [feeMode, setFeeMode] = useState("cash");
  const emptyV = { temperature: "", tempUnit: "F", bpSystolic: "", bpDiastolic: "", pulse: "", spo2: "", weight: "", notes: "" };
  const [vf, setVf] = useState(emptyV);
  const [intake, setIntake] = useState<any>(null);
  const [intakeErr, setIntakeErr] = useState(false);
  const intakeReq = useRef(0); // ignores a late answer for a previously opened patient
  const intakeCache = useRef<Record<string, { fields: any[] }>>({}); // each booking's doctor-specific vitals form, kept so reopening is instant
  const savingVitalsRef = useRef(false); // a double click on Save must not store two entries
  // Only the vitals this booking's doctor asked for. Nothing is assumed while the list is still loading.
  const ik = (k: string) => !!intake && (intake.fields || []).some((x: any) => x.key === k);

  const load = useCallback(async (silent?: boolean) => {
    if (silent !== true) setLoading(true);
    try {
      const res = await call("/today" + (date ? "?date=" + date : ""));
      setRows(res.bookings);
      if (!date) setDate(res.date);
    } catch (e: any) { if (silent !== true) toast.error(e.message); }
    finally { if (silent !== true) setLoading(false); }
  }, [date]);

  useEffect(() => { load(); const t = setInterval(() => load(true), 4000); return () => clearInterval(t); }, [load]);
  // Preload every checked-in patient's vitals form in the background, so clicking Vitals (even straight after Collect fee) opens instantly with no loading box.
  useEffect(() => {
    let stop = false;
    (async () => {
      for (const r of rows) {
        if (stop) return;
        if (!r.checked_in_at || intakeCache.current[r.id]) continue;
        try {
          const res = await fetch(BASE + "/doctor-vitals/booking/" + r.id, { headers: { Authorization: "Bearer " + getToken() } });
          const d = res.ok ? await res.json() : null;
          if (d && d.config && Array.isArray(d.config.fields)) intakeCache.current[r.id] = { fields: d.config.fields };
        } catch { /* the form loads it when opened */ }
      }
    })();
    return () => { stop = true; };
  }, [rows.map(r => r.id + (r.checked_in_at ? "1" : "0")).join(",")]);

  function startEdit(b: OPBooking) {
    setEditId(b.id);
    setF({ phone: shortPhone(b.phone), patientAge: b.patient_age != null ? String(b.patient_age) : "", complaint: b.complaint || "" });
  }
  async function checkIn(id: string) {
    try { await call("/bookings/" + id + "/check-in", "POST", f); toast.success("Checked in"); setEditId(null); load(); }
    catch (e: any) { toast.error(e.message); }
  }
  async function undo(id: string) {
    try { await call("/bookings/" + id + "/undo-check-in", "POST", {}); toast.success("Check-in undone"); load(); }
    catch (e: any) { toast.error(e.message); }
  }

  // NO_SHOW_V1
  const pj = (v: any) => { if (typeof v === "string") { try { return JSON.parse(v); } catch { return null; } } return v ?? null; };
  const sessionOver = (b: any) => !!date && hasSessionEndedForDate(date, String(b.session), pj(b.schedule_config) as any, pj(b.session_timings) as any);
  const WINDOW_MIN = 10;
  const autoNoShow = (b: any) => b.status === "confirmed" && !b.checked_in_at && b.rx_status == null && sessionOver(b);
  const noShowWindow = (b: any) => !!date && isSessionEndingSoon(date, String(b.session), pj(b.schedule_config) as any, pj(b.session_timings) as any, WINDOW_MIN);
  async function markNoShow(b: OPBooking) {
    if (!window.confirm("Mark " + b.patient_name + " (token " + b.token_number + ") as no-show?")) return;
    try { await call("/bookings/" + b.id + "/no-show", "POST", {}); toast.success("Marked as no-show"); load(); }
    catch (e: any) { toast.error(e.message); }
  }
  async function reopenNoShow(id: string) {
    try { await call("/bookings/" + id + "/reopen", "POST", {}); toast.success("Reopened"); load(); }
    catch (e: any) { toast.error(e.message); }
  }
  async function markAllNoShow(list: OPBooking[]) {
    if (!window.confirm("Mark " + list.length + " pending patient(s) as no-show?")) return;
    let failed = 0;
    for (const b of list) { try { await call("/bookings/" + b.id + "/no-show", "POST", {}); } catch { failed++; } }
    if (failed) toast.error(failed + " could not be marked (the doctor may have started them)"); else toast.success("Marked as no-show");
    load();
  }

  function fetchIntake(id: string) {
    const my = ++intakeReq.current;
    setIntake(intakeCache.current[id] || null); setIntakeErr(false); // a saved copy shows at once; the server copy is checked quietly below
    fetch(BASE + "/doctor-vitals/booking/" + id, { headers: { Authorization: "Bearer " + getToken() } })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (my !== intakeReq.current) return; if (d?.config) { const cfg = { fields: d.config.fields }; intakeCache.current[id] = cfg; setIntake((p: any) => (p && JSON.stringify(p) === JSON.stringify(cfg) ? p : cfg)); } else if (!intakeCache.current[id]) setIntakeErr(true); })
      .catch(() => { if (my === intakeReq.current) setIntakeErr(true); });
  }
  function startVitals(b: OPBooking) {
    if (vitalsId === b.id) return; // a second click on the same button must not restart the load
    setEditId(null); setFeeId(null); setVitalsId(b.id); // one panel at a time: opening Vitals closes an open Collect fee panel (like Collect fee already closes Vitals)
    fetchIntake(b.id);
    const v: any = b.vitals || {};
    setVf({ ...emptyV, ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x)])) } as any);
  }
  async function saveVitals(id: string) {
    if (savingVitalsRef.current) return;
    savingVitalsRef.current = true;
    try { await saveVitalsInner(id); } finally { savingVitalsRef.current = false; }
  }
  async function saveVitalsInner(id: string) {
    try {
      const had = !!rows.find(r => r.id === id)?.vitals;
      let reason = "";
      if (had) { reason = (window.prompt("Reason for correcting the saved vitals?") || "").trim(); if (!reason) return; }
      const r = await fetch(BASE + "/doctor-vitals/booking/" + id, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() }, body: JSON.stringify({ ...vf, reason }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Request failed");
      toast.success("Vitals saved"); setVitalsId(null); load();
    }
    catch (e: any) { toast.error(e.message); }
  }

  function startFee(b: OPBooking) { setEditId(null); setVitalsId(null); setFeeId(b.id); setFeeAmt(b.doctor_fee != null ? String(b.doctor_fee) : ""); setFeeMode("cash"); }
  async function saveFee(id: string) {
    try { await call("/bookings/" + id + "/fee", "POST", { amount: feeAmt, mode: feeMode }); toast.success("Fee collected"); setFeeId(null); load(); }
    catch (e: any) { toast.error(e.message); }
  }

  const ql = q.trim().toLowerCase();
  const shown = rows.filter(b => !ql || b.patient_name.toLowerCase().includes(ql) || (b.phone || "").includes(ql) || String(b.token_number) === ql);
  const groups: Record<string, OPBooking[]> = {};
  shown.forEach(b => { const k = cap(b.session) + " - " + b.doctor_name; (groups[k] = groups[k] || []).push(b); });
  const arrived = rows.filter(b => b.checked_in_at).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label>Date</Label><DateInput value={date} onChange={e => setDate(e.target.value)} /></div>
        <div className="space-y-1 flex-1 min-w-[160px]"><Label>Search</Label><Input placeholder="Name, phone or token" value={q} onChange={e => setQ(e.target.value)} /></div>
        <Button variant="outline" onClick={() => load()} disabled={loading}><RefreshCw className={"w-4 h-4 " + (loading ? "animate-spin" : "")} /></Button>
      </div>
      <p className="text-sm text-gray-500">{arrived} of {rows.length} patients checked in</p>
      {(() => {
        const pending: typeof shown = [];
        return pending.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <p className="flex-1 min-w-[180px] text-sm text-amber-800">{pending.length} patient{pending.length > 1 ? "s" : ""} still pending as the session is ending or has ended.</p>
            <Button size="sm" variant="outline" className="text-orange-700 border-orange-200" onClick={() => markAllNoShow(pending)}>Mark all as no-show</Button>
          </div>
        ) : null;
      })()}
      {(() => {
        const docNames = Array.from(new Set(shown.map(b => b.doctor_name)));
        if (docNames.length < 2) return null;
        const tabCls2 = (on: boolean) => "shrink-0 px-3 py-1.5 rounded-full text-sm font-medium border transition-colors " + (on ? "bg-teal-700 text-white border-teal-700" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50");
        return (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button type="button" className={tabCls2(docTab === "all" || !docNames.includes(docTab))} onClick={() => setDocTab("all")}>All doctors ({shown.length})</button>
            {docNames.map(n => (
              <button key={n} type="button" className={tabCls2(docTab === n)} onClick={() => setDocTab(n)}>{n} ({shown.filter(b => b.doctor_name === n).length})</button>
            ))}
          </div>
        );
      })()}
      {Object.keys(groups).length === 0 && <p className="text-sm text-gray-500 py-8 text-center">No bookings for this date.</p>}
      {Object.entries(groups).filter(([, a]) => docTab === "all" || !shown.some(b => b.doctor_name === docTab) || a[0].doctor_name === docTab).sort(([, a], [, c]) => Number(sessionOver(a[0])) - Number(sessionOver(c[0]))).map(([k, list]) => (
        <div key={k} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className={"px-4 py-2 bg-gray-50 text-sm font-semibold text-gray-700 flex items-center gap-2" + (sessionOver(list[0]) ? " cursor-pointer" : "")} onClick={() => { if (sessionOver(list[0])) setOpenEnded(p => ({ ...p, [k]: !p[k] })); }}>
            <span className="flex-1">{docTab === "all" || !shown.some(b => b.doctor_name === docTab) ? k : cap(list[0].session)}</span>
            {sessionOver(list[0]) && <span className="text-xs font-normal text-gray-500">Ended - {list.length} patient{list.length > 1 ? "s" : ""}</span>}
            {sessionOver(list[0]) && <span className="text-xs font-medium text-teal-700">{openEnded[k] ? "Collapse" : "Expand"}</span>}
          </div>
          {(sessionOver(list[0]) && !openEnded[k] ? [] : list).map(b => (
            <div key={b.id} className="px-4 py-3 border-t border-gray-100">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-[2.25rem] h-9 px-1 rounded-lg bg-teal-50 text-teal-700 font-bold flex items-center justify-center">{b.token_number}</div>
                <div className="flex-1 min-w-[140px]">
                  <p className="font-medium text-gray-900 truncate">{b.patient_name}{b.patient_age != null ? ", " + b.patient_age : ""}{(b as any).patient_gender ? " · " + (b as any).patient_gender[0] : ""}{b.booking_source === "front_desk" && <span className="ml-2 text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 rounded px-1.5 py-0.5">Front desk</span>}{(docTab === "all" || !shown.some(x => x.doctor_name === docTab)) && <span className="ml-2 text-[10px] font-semibold text-teal-700 bg-teal-50 border border-teal-100 rounded px-1.5 py-0.5">{b.doctor_name}</span>}</p>
                  <p className="text-xs text-gray-500 truncate">{shortPhone(b.phone) || "No phone"}{b.patient_area ? " | " + b.patient_area : ""}{b.complaint ? " | " + b.complaint : ""}</p>
                </div>
                {(b as any).stage && <span className={"text-xs font-medium rounded-md px-2 py-1 border " + ((b as any).stage === "collected" ? "bg-emerald-50 text-emerald-700 border-emerald-100" : (b as any).stage === "collect_tablets" ? "bg-amber-50 text-amber-700 border-amber-100" : (b as any).stage === "seen" ? "bg-blue-50 text-blue-700 border-blue-100" : "bg-gray-50 text-gray-600 border-gray-200")}>{({ waiting: "Waiting", seen: "Seen doctor", collect_tablets: "Collect tablets", collected: "Tablets collected" } as Record<string, string>)[(b as any).stage]}</span>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {([["Checked in", !!b.checked_in_at], ["Consulted", b.status === "completed"], ["Medicines", (b as any).rx_status === "handed_over"]] as [string, boolean][]).map(([l, d]) => (
                    <span key={l} className={d ? "font-medium text-emerald-700" : "text-gray-300"}>{d ? "\u2713" : "\u25CB"} {l}</span>
                  ))}
                </div>
                {(b.status !== "confirmed" || autoNoShow(b)) ? (
                  ((b.status === "unvisited" || autoNoShow(b)) ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-orange-700 bg-orange-50 border border-orange-100 rounded-md px-2 py-1">No-show</span>
                    {(b as any).no_show_at && <Button size="sm" variant="ghost" onClick={() => reopenNoShow(b.id)}>Reopen</Button>}
                  </div>
                ) : <span className="text-xs text-gray-500">{cap(b.status)}</span>)
                ) : b.checked_in_at ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-md px-2 py-1">{(b as any).checked_in_by === "self" ? "Self check-in" : "Checked in"}</span>
                    {canVitals && <Button size="sm" variant="outline" onClick={() => startVitals(b)}><Activity className="w-4 h-4 mr-1" />{b.vitals ? "Edit vitals" : "Vitals"}</Button>}
                    {b.fee_paid_at
                      ? <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-md px-2 py-1">Paid {"\u20B9"}{b.fee_amount} ({b.fee_mode})</span>
                      : <Button size="sm" variant="outline" onClick={() => startFee(b)}>Collect fee{b.doctor_fee != null ? " \u20B9" + b.doctor_fee : ""}</Button>}
                    {b.fee_paid_at && <Button size="sm" variant="outline" onClick={() => printReceipt(b)}>Receipt</Button>}
                    <Button size="sm" variant="ghost" onClick={() => undo(b.id)}><Undo2 className="w-4 h-4" /></Button>
                    
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => startEdit(b)}><UserCheck className="w-4 h-4 mr-1" />Check in</Button>
                    
                  </div>
                )}
              </div>
              {b.vitals && vitalsId !== b.id && <p className="mt-2 text-xs text-teal-700 bg-teal-50 border border-teal-100 rounded-md px-2 py-1">{vitalsText(b.vitals)}</p>}
              {vitalsId === b.id && (
                <div className="mt-3 space-y-2">
                  <p className="text-xs text-gray-500">All fields are optional. Fill only what was measured.</p>
                  {/* VITALS_GROUPS_V1 */}
                  {(() => {
                    const CORE = ["temperature", "bp", "pulse", "spo2", "weight", "height"];
                    const GROUPS: { title: string; keys: string[] }[] = [
                      { title: "Eye", keys: ["visualAcuityR", "visualAcuityL", "iop", "usesGlasses"] },
                      { title: "Maternity", keys: ["lmp", "edd", "pregnancyNo"] },
                      { title: "Pediatric", keys: ["headCirc", "immunization"] },
                      { title: "ENT", keys: ["affectedPart", "affectedSide"] },
                      { title: "Cardiac", keys: ["ecgDone"] },
                      { title: "Diabetes", keys: ["rbs", "hba1c"] },
                      { title: "Injury & pain", keys: ["painScore", "injurySite", "injuryDate"] },
                      { title: "Skin", keys: ["skinDuration"] },
                      { title: "History & risk", keys: ["dmBpHistory", "allergies", "bloodThinner"] },
                    ];
                    if (!intake) return (
                      <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-6 text-center text-sm text-gray-500 min-h-[140px] flex flex-col items-center justify-center gap-2">
                        {intakeErr
                          ? (<><p className="text-red-700">Could not load this doctor's vitals form.</p><Button size="sm" variant="outline" onClick={() => fetchIntake(b.id)}>Retry</Button></>)
                          : (<><RefreshCw className="w-4 h-4 animate-spin text-teal-600" /><p>Loading the vitals this doctor needs...</p></>)}
                      </div>
                    );
                    const fields: any[] = intake?.fields || [];
                    const used = new Set<string>(GROUPS.flatMap(g => g.keys));
                    const boxes = GROUPS.map(g => ({ title: g.title, items: fields.filter((x: any) => g.keys.includes(x.key)) }));
                    const other = fields.filter((x: any) => !CORE.includes(x.key) && !used.has(x.key));
                    if (other.length) boxes.push({ title: "Other", items: other });
                    const heightDef = fields.find((x: any) => x.key === "height");
                    const hasCore = CORE.some(k => k === "height" ? !!heightDef : ik(k));
                    const scanOn = ik("temperature") || ik("bp") || ik("pulse") || ik("spo2");
                    const renderField = (x: any) => {
                      const val = String((vf as any)[x.key] ?? "");
                      const set = (v: string) => setVf({ ...vf, [x.key]: v } as any);
                      return (
                        <div key={x.key} className="min-w-0">
                          <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">{x.label}{x.unit ? " (" + x.unit + ")" : ""}</label>
                          {x.kind === "bool" ? (
                            <select className={sel} value={val} onChange={e => set(e.target.value)}><option value="">-</option><option value="true">Yes</option><option value="false">No</option></select>
                          ) : x.kind === "select" ? (
                            <select className={sel} value={val} onChange={e => set(e.target.value)}><option value="">-</option>{(x.options || []).map((o: string) => <option key={o} value={o}>{o}</option>)}</select>
                          ) : x.kind === "date" ? (
                            <DateInput className="w-full" value={val} onChange={e => set(e.target.value)} />
                          ) : (
                            <Input inputMode={x.kind === "number" ? "decimal" : undefined} value={val} onChange={e => set(e.target.value)} />
                          )}
                        </div>
                      );
                    };
                    return (
                      <div className="space-y-3" data-enter-next="ENTER_NEXT_V1" onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        const t = e.target as HTMLElement;
                        if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement)) return;
                        e.preventDefault();
                        const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("input, select")).filter((el: any) => !el.disabled && el.type !== "file" && el.type !== "hidden" && !el.dataset.skipEnter && el.offsetParent !== null);
                        const i = els.indexOf(t);
                        if (i >= 0 && i < els.length - 1) els[i + 1].focus();
                        else saveVitals(b.id);
                      }}>
                        {hasCore && (
                          <div>
                            <p className="text-xs font-semibold text-gray-700 mb-1.5">Vitals</p>
                            {scanOn && <div className="mb-2"><VitalsScanAll include={[ik("temperature") && "temperature", ik("bp") && "bpSystolic", ik("bp") && "bpDiastolic", ik("pulse") && "pulse", ik("spo2") && "spo2"].filter(Boolean) as any[]} onApply={v => setVf(f => ({ ...f, ...v }))} /></div>}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {ik("temperature") && (
                                <div className="min-w-0">
                                  <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">Temperature (&deg;{vf.tempUnit || "F"})</label>
                                  <div className="flex gap-1 min-w-0">
                                    <Input className="min-w-0" value={vf.temperature} onChange={e => setVf({ ...vf, temperature: e.target.value })} />
                                    <select data-skip-enter="1" className="h-10 rounded-md border border-gray-200 bg-white px-1 text-sm" value={vf.tempUnit} onChange={e => setVf({ ...vf, tempUnit: e.target.value })}><option value="F">F</option><option value="C">C</option></select>
                                  </div>
                                </div>
                              )}
                              {ik("bp") && (
                                <div className="col-span-2 grid grid-cols-2 gap-2 min-w-0">
                                  <div className="min-w-0">
                                    <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">BP Systolic (mmHg)</label>
                                    <Input className="min-w-0" value={vf.bpSystolic} onChange={e => setVf({ ...vf, bpSystolic: e.target.value })} />
                                  </div>
                                  <div className="min-w-0">
                                    <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">BP Diastolic (mmHg)</label>
                                    <Input className="min-w-0" value={vf.bpDiastolic} onChange={e => setVf({ ...vf, bpDiastolic: e.target.value })} />
                                  </div>
                                </div>
                              )}
                              {ik("pulse") && (
                                <div className="min-w-0">
                                  <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">Pulse (bpm)</label>
                                  <Input value={vf.pulse} onChange={e => setVf({ ...vf, pulse: e.target.value })} />
                                </div>
                              )}
                              {ik("spo2") && (
                                <div className="min-w-0">
                                  <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">SpO&#8322; (%)</label>
                                  <Input value={vf.spo2} onChange={e => setVf({ ...vf, spo2: e.target.value })} />
                                </div>
                              )}
                              {ik("weight") && (
                                <div className="min-w-0">
                                  <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">Weight (kg)</label>
                                  <Input value={vf.weight} onChange={e => setVf({ ...vf, weight: e.target.value })} />
                                </div>
                              )}
                              {heightDef && renderField(heightDef)}
                            </div>
                          </div>
                        )}
                        {boxes.filter(bx => bx.items.length > 0).map(bx => (
                          <div key={bx.title} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 mb-2">{bx.title}</p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{bx.items.map(renderField)}</div>
                          </div>
                        ))}
                        <Input placeholder="Note" value={vf.notes} onChange={e => setVf({ ...vf, notes: e.target.value })} />
                      </div>
                    );
                  })()}
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!intake} onClick={() => saveVitals(b.id)}>Save vitals</Button>
                    <Button size="sm" variant="ghost" onClick={() => setVitalsId(null)}>Cancel</Button>
                  </div>
                </div>
              )}
              {feeId === b.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Input className="w-28" placeholder="Amount" value={feeAmt} onChange={e => setFeeAmt(e.target.value)} />
                  <select className="h-10 rounded-md border border-gray-200 bg-white px-2 text-sm" value={feeMode} onChange={e => setFeeMode(e.target.value)}>
                    <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option>
                  </select>
                  <Button size="sm" onClick={() => saveFee(b.id)}>Confirm payment</Button>
                  <Button size="sm" variant="ghost" onClick={() => setFeeId(null)}>Cancel</Button>
                </div>
              )}
              {editId === b.id && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Input placeholder="Phone" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").replace(/^[^6-9]+/, "").slice(0, 10) })} />
                  <Input placeholder="Age" value={f.patientAge} onChange={e => setF({ ...f, patientAge: e.target.value })} />
                  <Input placeholder="Complaint" value={f.complaint} onChange={e => setF({ ...f, complaint: e.target.value })} />
                  <div className="sm:col-span-3 flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setEditId(null)}>Cancel</Button>
                    <Button size="sm" onClick={() => checkIn(b.id)}>Confirm check-in</Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Admit({ canBill = true }: { canBill?: boolean }) {
  const [billId, setBillId] = useState<string | null>(null);
  const [profileQ, setProfileQ] = useState<any>(null);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [matEligible, setMatEligible] = useState<Set<string>>(new Set());
  const [doctors, setDoctors] = useState<{ id: string; name: string; specialty: string }[]>([]);
  const [beds, setBeds] = useState<Bed[]>([]);
  const [inward, setInward] = useState<Admitted[]>([]);
  const [aq, setAq] = useState(""); // ADMIT_SEARCH_V1
  const insMods = useModules();
  const aql = aq.trim().toLowerCase();
  const inwardShown = inward.filter(p => !aql || [p.patient_name, p.phone, p.ward, p.bed_number, p.admitting_doctor_name, p.diagnosis, p.gender, p.area, p.uhid].some(v => (v || "").toLowerCase().includes(aql)));
  const empty = { patientName: "", phone: "", age: "", gender: "", admittingDoctorId: "", bed: "", diagnosis: "", notes: "", uhid: "", area: "" };
  const [f, setF] = useState(empty);
  const [saving, setSaving] = useState(false);

  const [found, setFound] = useState<any>(null);
  const [slip, setSlip] = useState<any>(null);
  const load = useCallback(async () => {
    try {
      const [d, b, i] = await Promise.all([call("/doctors"), call("/beds"), call("/inward")]);
      setDoctors(d); setBeds(b); setInward(i);
    } catch (e: any) { toast.error(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    maternityApi.eligible().then((r) => setMatEligible(new Set(r.ids))).catch(() => setMatEligible(new Set()));
  }, [inward]);

  async function submit(confirmNew = false) {
    if (f.uhid.trim() && !found) { toast.error("Pick the patient from the list, or clear the DBID for a new patient"); return; }
    if (!f.patientName.trim()) { toast.error("Enter the patient name"); return; }
    if (!f.bed) { toast.error("Choose a bed"); return; }
    const [wardId, bedId] = f.bed.split("|");
    setSaving(true);
    try {
      const res = await call("/admit", "POST", {
        patientName: f.patientName, phone: f.phone, age: f.age, gender: f.gender, area: f.area, uhid: found ? found.uhid : undefined, confirmNew,
        admittingDoctorId: f.admittingDoctorId || null, diagnosis: f.diagnosis, notes: f.notes, wardId, bedId,
      });
      toast.success("Admitted to " + res.ward + " / " + res.bed);
      setSlip({ name: res.patientName, uhid: res.uhid, where: res.ward + " / " + res.bed, isNew: res.newAccount });
      setF(empty); setFound(null); load();
    } catch (e: any) {
      if (!confirmNew && /different person/i.test(e.message || "") && window.confirm(e.message)) { return await submit(true); }
      toast.error(e.message); load();
    }
    finally { setSaving(false); }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <h2 className="font-semibold text-gray-900">Admit inpatient</h2>
        {slip && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <p className="font-semibold text-emerald-800">{slip.name} admitted to {slip.where}</p>
            <p className="text-emerald-700">DBID: <span className="font-mono font-bold">{slip.uhid || "-"}</span>{slip.isNew ? " (new patient)" : ""}</p>
            <p className="text-xs text-emerald-700/80">Write the DBID on the patient's slip.</p>
            
            <button type="button" className="text-xs underline text-emerald-800 mt-1" onClick={() => setSlip(null)}>Dismiss</button>
          </div>
        )}
        <PatientFinder f={f} found={found} setFound={setFound}
          setField={(k: string, v: string) => { setF((p) => ({ ...p, [k]: v })); setFound(null); }}
          onPick={(r: any) => setF((p) => ({ ...p, uhid: r.uhid, phone: shortPhone(r.phone) || p.phone, patientName: r.name || p.patientName, age: r.age != null ? String(r.age) : p.age, gender: r.gender || p.gender, area: r.area || p.area }))} />
        <div className="space-y-1"><Label>Patient name *</Label><Input value={f.patientName} onChange={e => setF({ ...f, patientName: e.target.value })} /></div>
        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1"><Label>Age</Label><Input value={f.age} onChange={e => setF({ ...f, age: e.target.value })} /></div>
        </div>
        <div className="space-y-1"><Label>Gender</Label>
          <select className={sel} value={f.gender} onChange={e => setF({ ...f, gender: e.target.value })}>
            <option value="">Select</option><option>Male</option><option>Female</option><option>Other</option>
          </select></div>
        <div className="space-y-1"><Label>Address</Label><Input placeholder="Street, area, city" value={f.area} onChange={e => setF({ ...f, area: e.target.value })} /></div>
        <div className="space-y-1"><Label>Ward / bed *</Label>
          <select className={sel} value={f.bed} onChange={e => setF({ ...f, bed: e.target.value })}>
            <option value="">{beds.length ? "Select an available bed" : "No beds available"}</option>
            {beds.map(b => <option key={b.bed_id} value={b.ward_id + "|" + b.bed_id}>{b.ward_name} - {b.bed_number}</option>)}
          </select></div>
        <div className="space-y-1"><Label>Admitting doctor</Label>
          <select className={sel} value={f.admittingDoctorId} onChange={e => setF({ ...f, admittingDoctorId: e.target.value })}>
            <option value="">Select</option>
            {doctors.map(d => <option key={d.id} value={d.id}>{d.name} ({d.specialty})</option>)}
          </select></div>
        <div className="space-y-1"><Label>Diagnosis</Label><Input value={f.diagnosis} onChange={e => setF({ ...f, diagnosis: e.target.value })} /></div>
        <div className="space-y-1"><Label>Notes</Label><Input value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></div>
        <Button className="w-full" onClick={() => submit()} disabled={saving}>{saving ? "Admitting..." : "Admit patient"}</Button>
      </div>
      <div className="bg-white border border-gray-200 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-gray-900">Currently admitted ({inward.length})</h2>
          <Button size="sm" variant="outline" onClick={load}><RefreshCw className="w-4 h-4" /></Button>
        </div>
        {inward.length > 0 && <Input className="mb-3" placeholder="Search admitted patients (name, DBID, phone, ward, bed, doctor, area)" value={aq} onChange={e => setAq(e.target.value)} />}
        {inward.length === 0 && <p className="text-sm text-gray-500 py-6 text-center">No admitted patients.</p>}
        {inward.length > 0 && inwardShown.length === 0 && <p className="text-sm text-gray-500 py-6 text-center">No admitted patient matches "{aq}".</p>}
        <div className="space-y-2">
          {inwardShown.map(p => (
            <div key={p.id} className="border border-gray-100 rounded-xl px-3.5 py-3 hover:border-teal-200 transition-colors cursor-pointer" onClick={() => setProfileQ({ inwardId: p.id, uhid: p.uhid || "", phone: p.phone || "", name: p.patient_name })}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 leading-tight truncate">{p.patient_name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{[p.age != null ? p.age + " yrs" : "", p.gender || ""].filter(Boolean).join(" \u00b7 ")}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                  {matEligible.has(p.id) && (
                    <button type="button" disabled={printingId === p.id}
                      onClick={async () => {
                        setPrintingId(p.id);
                        try { await printMaternityRecord(p.id); }
                        catch (e: any) { toast.error(e?.message || "Could not open the record"); }
                        setPrintingId(null);
                      }}
                      className="flex items-center gap-1 text-xs text-pink-700 border border-pink-200 rounded-md px-2 py-0.5 hover:bg-pink-50 disabled:opacity-50">
                      <Printer className="w-3 h-3" />{printingId === p.id ? "Preparing..." : "Print record"}
                    </button>
                  )}
                  {insMods.has("insurance") && <InsuranceSendButton inwardId={p.id} />} {canBill && <button type="button" onClick={() => setBillId(p.id)} className="flex items-center gap-1 text-xs text-teal-700 border border-teal-200 rounded-md px-2 py-0.5 hover:bg-teal-50"><Receipt className="w-3 h-3" />Bill</button>}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {p.uhid
                  ? <span className="inline-flex items-center gap-1 rounded-md bg-teal-50 border border-teal-100 px-2 py-0.5 text-[11px] font-semibold text-teal-800"><span className="text-[10px] font-medium uppercase tracking-wide text-teal-600">DBID</span><span className="font-mono tracking-wide">{p.uhid}</span></span>
                  : <span className="inline-flex items-center rounded-md bg-gray-50 border border-gray-200 px-2 py-0.5 text-[11px] text-gray-500">DBID not assigned</span>}
                <span className="inline-flex items-center gap-1 rounded-md bg-gray-50 border border-gray-100 px-2 py-0.5 text-[11px] text-gray-600"><BedDouble className="w-3 h-3 text-gray-500" />{p.ward} / {p.bed_number}</span>
              </div>
              {(p.admitting_doctor_name || p.area || p.diagnosis) && (
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                  {p.admitting_doctor_name && (<><dt className="text-gray-500">Doctor</dt><dd className="text-gray-700 truncate">{p.admitting_doctor_name}</dd></>)}
                  {p.area && (<><dt className="text-gray-500">Area</dt><dd className="text-gray-700 truncate">{p.area}</dd></>)}
                  {p.diagnosis && (<><dt className="text-gray-500">Diagnosis</dt><dd className="text-gray-700">{p.diagnosis}</dd></>)}
                </dl>
              )}
            </div>
          ))}
        </div>
      </div>
      {billId && <IPDBillModal inwardId={billId} onClose={() => setBillId(null)} />}
      {profileQ && <PatientProfileModal query={profileQ} onClose={() => setProfileQ(null)} />}
    </div>
  );
}

// FO_REDESIGN_V1
const FO_TAB_META: Record<string, { title: string; sub: string }> = {
  op: { title: "Today's outpatients", sub: "Check in today's patients and collect fees." },
  walkin: { title: "Register patient", sub: "For patients without the app. The patient gets the next token in the doctor's queue." },
  admit: { title: "Admit inpatient", sub: "Admit a patient to a ward and bed, and see who is currently admitted." },
  beds: { title: "Bed requests", sub: "Bed requests from patients, waiting for the front office." },
};

export default function FrontOfficeDashboard() {
  const { user, logout } = useStore() as any;
  const { has } = useModules();
  // FO_PERMS_V1: only "ipd" is built in (Admit inpatient); every other ticked permission shows as its own page
  const { nav: extraNav, can, loading: extraLoading } = useExtraNav([]); // FO_IPD_PAGE_V1: IPD / Inward is its own page; Admit inpatient stays separate
  // IPD / Inward sub-permissions (an older IPD / Inward with no sub-permissions means all three)
  const ipdSub = (k: string) => can(k) || (can("ipd") && !["ipd_bed_requests", "ipd_collections", "ipd_patient_ops", "ipd_patient_billing"].some((s) => can(s)));
  const showAdmit = has("ipd") && ipdSub("ipd_patient_ops");
  const showBeds = has("bed_bookings") && (ipdSub("ipd_bed_requests") || can("beds_wards"));
  // The open page lives in the URL: /front-office/dashboard, /front-office/register-patient ...
  const [tab, setTab] = useTabRoute("/front-office", {
    allowed: ["op", "walkin", ...(showAdmit ? ["admit"] : []), ...(showBeds ? ["beds"] : []), ...extraNav.map((n: any) => n.key)],
    ready: !extraLoading,
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  useBodyScrollLock(drawerOpen);
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overflow;
    const prevBody = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => { html.style.overflow = prevHtml; body.style.overflow = prevBody; };
  }, []);

  const hospitalName = user?.hospitalName || "Front Office";
  const searchNav = extraNav.filter((n: any) => n.key === "x:all_patients");
  const ipdNav = extraNav.filter((n: any) => n.key === "x:ipd");
  const moreNav = extraNav.filter((n: any) => n.key !== "x:all_patients" && n.key !== "x:ipd");
  const groups: { title: string; items: { key: string; label: string; icon: any }[] }[] = [
    { title: "Outpatient", items: [
      { key: "op", label: "Today's outpatients", icon: UserCheck },
      { key: "walkin", label: "Register patient", icon: UserPlus },
    ] },
    { title: "Inpatient", items: [
      ...(showAdmit ? [{ key: "admit", label: "Admit inpatient", icon: BedDouble }] : []),
      ...(showBeds ? [{ key: "beds", label: "Bed requests", icon: BedDouble }] : []),
      ...ipdNav.map((n: any) => ({ key: n.key, label: n.label, icon: n.icon })),
    ] },
    { title: "Search", items: searchNav.map((n: any) => ({ key: n.key, label: n.label, icon: n.icon })) },
    { title: "More", items: moreNav.map((n: any) => ({ key: n.key, label: n.label, icon: n.icon })) },
  ].filter(g => g.items.length > 0);

  const navList = (onNavigate?: () => void) => (
    <>
      {groups.map((g, gi) => (
        <div key={g.title} className={gi === 0 ? "space-y-1" : "pt-3 space-y-1"}>
          <p className="px-3 pb-1 text-[11px] font-medium tracking-wide text-white/40">{g.title}</p>
          {g.items.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => { setTab(key); onNavigate?.(); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                tab === key ? "bg-white/15 text-white border-l-2 border-teal-400" : "text-white/60 hover:bg-white/8 hover:text-white/90"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-left leading-tight">{label}</span>
            </button>
          ))}
        </div>
      ))}
    </>
  );

  const meta = FO_TAB_META[tab];
  const isExtra = tab.startsWith("x:");

  return (
    <div className="fixed inset-0 flex overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 h-full overflow-hidden bg-admin-sidebar text-admin-sidebar-fg flex-col shrink-0">
        <div className="px-6 py-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-teal-500 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-white text-sm truncate">{hospitalName}</p>
              <p className="text-[10px] text-white/50 uppercase tracking-wider">Front Office</p>
            </div>
          </div>
        </div>
        <nav className="violet-scroll-dark flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-4">
          {navList()}
        </nav>
        <div className="px-3 pt-4 pb-6 border-t border-white/10 shrink-0">
          <ThemeToggle className="w-full mb-2" />
          <button
            type="button"
            onClick={() => logout()}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/60 hover:bg-white/8 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-40 bg-admin-sidebar text-white flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <ClipboardList className="w-5 h-5 shrink-0" />
          <span className="font-bold text-sm truncate">{hospitalName}</span>
        </div>
        <button type="button" aria-label="Open menu" onClick={() => setDrawerOpen(true)} className="p-2 rounded-lg hover:bg-white/10 transition-colors">
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Mobile drawer */}
      {drawerOpen && (
        <>
          <button
            type="button"
            aria-label="Close menu"
            className="lg:hidden fixed inset-0 z-50 bg-black/50 cursor-default"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="lg:hidden fixed left-0 top-0 bottom-0 w-72 z-50 bg-admin-sidebar flex flex-col overflow-hidden" style={{ height: "100dvh" }}>
            <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <ClipboardList className="w-6 h-6 text-white shrink-0" />
                <p className="font-bold text-white text-sm truncate">{hospitalName}</p>
              </div>
              <button type="button" aria-label="Close menu" onClick={() => setDrawerOpen(false)} className="p-1.5 rounded-lg hover:bg-white/10">
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
            <nav className="violet-scroll-dark flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-3 py-4">
              {navList(() => setDrawerOpen(false))}
            </nav>
            <div className="px-3 pt-4 pb-6 border-t border-white/10 shrink-0">
              <ThemeToggle className="w-full mb-2" />
              <button
                type="button"
                onClick={() => logout()}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/60 hover:bg-white/10 hover:text-white transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            </div>
          </div>
        </>
      )}

      <main className="violet-scroll flex-1 min-w-0 h-full overflow-y-auto overscroll-contain lg:pt-0 pt-14">
        <div className="mx-auto w-full max-w-[1760px]">
          {isExtra ? (
            <ExtraPanel moduleKey={tab.slice(2)} />
          ) : (
            <div className="w-full space-y-4 p-4 md:p-6">
              {meta && (
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                    {tab === "op" ? <UserCheck className="h-5 w-5" /> : tab === "walkin" ? <UserPlus className="h-5 w-5" /> : <BedDouble className="h-5 w-5" />}
                  </div>
                  <div>
                    <h1 className="text-xl font-bold text-gray-900">{meta.title}</h1>
                    <p className="text-sm text-gray-500">{meta.sub}</p>
                  </div>
                </div>
              )}
              {tab === "op" ? <Outpatients canVitals={can("vitals")} /> : tab === "walkin" ? <RegisterWalkIn /> : tab === "beds" && showBeds ? <HABedRequests /> : tab === "admit" && showAdmit ? <Admit canBill={ipdSub("ipd_patient_billing")} /> : <Outpatients canVitals={can("vitals")} />}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function ClaimCodeButton({ uhid }: { uhid: string }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  async function issue() {
    if (phone.replace(/\D/g, "").length !== 10) { alert("Enter a 10-digit phone number"); return; }
    setBusy(true);
    try {
      const r = await fetch((import.meta.env.VITE_API_URL || "") + "/api/front-office/claim-code", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + localStorage.getItem("db_jwt") },
        body: JSON.stringify({ uhid, phone: phone.replace(/\D/g, "") }),
      });
      const d = await r.json();
      if (!r.ok) { alert(d.error || "Failed"); return; }
      setCode(d.code);
    } catch { alert("Network error"); }
    finally { setBusy(false); }
  }
  if (code) return <p className="mt-1 text-sm font-mono font-bold text-emerald-900 bg-emerald-100 rounded px-2 py-1">Claim code: {code} — write this on the slip. It expires in 7 days.</p>;
  return (
    <div className="mt-1 flex gap-2 items-center">
      <input className="rounded border px-2 py-1 text-xs w-32" placeholder="Patient phone" maxLength={10} value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0,10))} />
      <button type="button" disabled={busy} onClick={issue} className="text-xs bg-emerald-700 text-white rounded px-2 py-1 disabled:opacity-50">{busy ? "…" : "Issue claim code"}</button>
    </div>
  );
}
