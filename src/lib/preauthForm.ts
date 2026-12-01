import { downloadFile } from "./downloadFile";

// ---------------------------------------------------------------------------------------------
// Pre-authorisation form: a small template engine.
//
// A template is plain data: sections made of labelled fields. Each field says how to read its value
// from the form data. The engine only knows how to lay a template out on A4 pages, so a new insurer
// form later means a new template object (or a coordinate map onto that insurer's own PDF) and no
// change to the engine. The standard template below is the hospital's own cashless request form.
// ---------------------------------------------------------------------------------------------

export interface PreauthFormData {
  generatedAt: string;
  hospital: { name: string; address: string; phone: string };
  patient: {
    name: string; age: number | null; gender: string; phone: string; uhid: string; area: string;
    ward: string; bed: string; admittedAt: string | null; admittingDoctor: string; admissionDiagnosis: string;
  };
  insurance: {
    insurer: string; tpa: string; policyNumber: string; memberId: string; policyHolder: string;
    validTill: string; sumInsured: number | null; coverageType: string; verification: string;
  };
  request: {
    id: string; kind: string; status: string; diagnosis: string; proposedTreatment: string;
    expectedStayDays: number | null; doctor: string; clinicalNotes: string; requestedAmount: number;
    createdAt: string | null; submittedAt: string | null; previouslyApproved: number | null; previousRef: string;
  };
  estimate: { roomRatePerDay: number; days: number | null; roomTotal: number | null };
}

export interface FormField {
  label: string;
  value: (d: PreauthFormData) => string;
  wide?: boolean; // takes the whole row
  long?: boolean; // free text: grows with its content and leaves writing space when blank
  hide?: (d: PreauthFormData) => boolean;
}
export interface FormSection { title: string; fields: FormField[]; cols?: number } // cols: short fields per row (default 2)
export interface FormTemplate {
  id: string;
  title: (d: PreauthFormData) => string;
  sections: FormSection[];
  declaration: string[];
  signatures: string[];
  footerNote: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDay = (s?: string | null): string => {
  if (!s) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return m[3] + " " + MONTHS[Number(m[2]) - 1] + " " + m[1];
  const d = new Date(s);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
};
const rs = (n: number | null | undefined): string =>
  n == null ? "" : "Rs. " + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COVER: Record<string, string> = { cashless: "Cashless", reimbursement: "Reimbursement", both: "Cashless and reimbursement" };

// The built-in PDF fonts only draw Latin-1 characters. Anything else would print as garbage, so it
// becomes "?" and the desk can see it needs writing in by hand.
export const safe = (v: unknown): string =>
  String(v == null ? "" : v)
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-")
    .replace(/\u20B9/g, "Rs. ").replace(/\u00B7/g, "-")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "?");

const isEnh = (d: PreauthFormData) => d.request.kind === "enhancement";

export const STANDARD_PREAUTH: FormTemplate = {
  id: "standard-preauth",
  title: (d) => (isEnh(d) ? "ENHANCEMENT REQUEST (ADDITIONAL AMOUNT)" : "CASHLESS PRE-AUTHORISATION REQUEST"),
  sections: [
    {
      title: "1. Patient details",
      cols: 3,
      fields: [
        { label: "Patient name", value: (d) => d.patient.name },
        { label: "UHID", value: (d) => d.patient.uhid },
        { label: "Age / gender", value: (d) => [d.patient.age != null ? d.patient.age + " yrs" : "", d.patient.gender].filter(Boolean).join(" / ") },
        { label: "Contact number", value: (d) => d.patient.phone },
        { label: "Ward / bed", value: (d) => [d.patient.ward, d.patient.bed].filter(Boolean).join(" / ") },
        { label: "Date of admission", value: (d) => fmtDay(d.patient.admittedAt) },
        { label: "Area / address", value: (d) => d.patient.area, wide: true },
      ],
    },
    {
      title: "2. Insurance details",
      cols: 3,
      fields: [
        { label: "Insurance company", value: (d) => d.insurance.insurer },
        { label: "TPA", value: (d) => d.insurance.tpa },
        { label: "Policy number", value: (d) => d.insurance.policyNumber },
        { label: "Member / insurance ID", value: (d) => d.insurance.memberId },
        { label: "Policy holder", value: (d) => d.insurance.policyHolder },
        { label: "Policy valid till", value: (d) => fmtDay(d.insurance.validTill) },
        { label: "Sum insured", value: (d) => rs(d.insurance.sumInsured) },
        { label: "Type of claim", value: (d) => COVER[d.insurance.coverageType] || d.insurance.coverageType },
      ],
    },
    {
      title: "3. Clinical details",
      fields: [
        { label: "Treating doctor", value: (d) => d.request.doctor || d.patient.admittingDoctor },
        { label: "Expected length of stay (days)", value: (d) => (d.request.expectedStayDays != null ? String(d.request.expectedStayDays) : "") },
        { label: "Diagnosis", value: (d) => d.request.diagnosis || d.patient.admissionDiagnosis, wide: true, long: true },
        { label: "Proposed treatment / procedure", value: (d) => d.request.proposedTreatment, wide: true, long: true },
        { label: "Clinical notes / medical justification", value: (d) => d.request.clinicalNotes, wide: true, long: true, hide: isEnh },
        { label: "Reason for enhancement", value: (d) => d.request.clinicalNotes, wide: true, long: true, hide: (d) => !isEnh(d) },
      ],
    },
    {
      title: "4. Estimated cost",
      cols: 3,
      fields: [
        { label: "Room rent per day", value: (d) => (d.estimate.roomRatePerDay > 0 ? rs(d.estimate.roomRatePerDay) : "") },
        { label: "Estimated room charges", value: (d) => rs(d.estimate.roomTotal) },
        { label: "Previously approved amount", value: (d) => rs(d.request.previouslyApproved) + (d.request.previousRef ? "  (Ref " + d.request.previousRef + ")" : ""), wide: true, hide: (d) => !isEnh(d) },
        { label: "Total estimated cost requested", value: (d) => rs(d.request.requestedAmount), hide: isEnh },
        { label: "Additional amount requested", value: (d) => rs(d.request.requestedAmount), hide: (d) => !isEnh(d) },
      ],
    },
  ],
  declaration: [
    "Patient / insured: I confirm that the details given above are true and correct to the best of my knowledge. I authorise the hospital to share my medical and policy information with the insurance company and TPA for processing this request.",
    "Treating doctor: I confirm that the diagnosis and the proposed treatment stated above are medically necessary for this patient.",
  ],
  signatures: ["Patient / insured signature", "Treating doctor signature and seal", "Hospital authorised signatory and stamp"],
  footerNote: "Hospital standard format. If the insurer or TPA requires its own form, transfer these details to it.",
};

// ---------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------

const PAGE_W = 210, PAGE_H = 297, MARGIN = 14, CONTENT_W = PAGE_W - MARGIN * 2, BOTTOM = PAGE_H - 18;
const TEAL: [number, number, number] = [13, 148, 136];
const GREY: [number, number, number] = [107, 114, 128];

export async function buildPreauthPdf(d: PreauthFormData, tpl: FormTemplate = STANDARD_PREAUTH): Promise<Blob> {
  const { default: JsPDF } = await import("jspdf");
  const doc = new JsPDF({ unit: "mm", format: "a4" });
  let y = MARGIN;

  const lh = (size: number) => size * 0.3528 * 1.3;
  const wrap = (text: string, w: number, size: number): string[] => {
    doc.setFontSize(size);
    return text ? (doc.splitTextToSize(safe(text), w) as string[]) : [];
  };
  const setText = (size: number, bold: boolean, color: [number, number, number] = [17, 17, 17]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(color[0], color[1], color[2]);
  };

  const pageHeader = (first: boolean) => {
    y = MARGIN;
    setText(first ? 15 : 10, true);
    doc.text(safe(d.hospital.name || "Hospital"), MARGIN, y + 5);
    if (first) {
      setText(8.5, false, GREY);
      const addr = [d.hospital.address, d.hospital.phone && "Phone " + d.hospital.phone].filter(Boolean).join("  |  ");
      const lines = wrap(addr, CONTENT_W, 8.5);
      lines.forEach((ln, i) => doc.text(ln, MARGIN, y + 10 + i * 3.8));
      y += 10 + Math.max(lines.length, 1) * 3.8;
    } else {
      setText(8, false, GREY);
      doc.text("Pre-authorisation request (continued)", PAGE_W - MARGIN, y + 5, { align: "right" });
      y += 8;
    }
    doc.setDrawColor(TEAL[0], TEAL[1], TEAL[2]); doc.setLineWidth(0.7);
    doc.line(MARGIN, y + 1.5, PAGE_W - MARGIN, y + 1.5);
    y += 6;
  };
  const ensure = (h: number) => {
    if (y + h > BOTTOM) { doc.addPage(); pageHeader(false); }
  };

  pageHeader(true);

  // Title block
  setText(13, true, TEAL);
  doc.text(safe(tpl.title(d)), MARGIN, y + 4);
  y += 8;
  setText(8.5, false, GREY);
  const meta = ["Request ID " + d.request.id, "Date " + fmtDay(d.request.createdAt || d.generatedAt)].join("   |   ");
  doc.text(safe(meta), MARGIN, y + 2);
  y += 7;

  // Sections
  for (const sec of tpl.sections) {
    const fields = sec.fields.filter((f) => !(f.hide && f.hide(d)));
    if (!fields.length) continue;
    ensure(22);
    doc.setFillColor(243, 244, 246); doc.setDrawColor(209, 213, 219); doc.setLineWidth(0.2);
    doc.rect(MARGIN, y, CONTENT_W, 6.5, "FD");
    setText(9.5, true);
    doc.text(safe(sec.title), MARGIN + 2, y + 4.5);
    y += 6.5;

    const perRow = Math.max(1, sec.cols || 2);
    const rows: FormField[][] = [];
    let cur: FormField[] = [];
    for (const f of fields) {
      if (f.wide) { if (cur.length) { rows.push(cur); cur = []; } rows.push([f]); }
      else { cur.push(f); if (cur.length === perRow) { rows.push(cur); cur = []; } }
    }
    if (cur.length) rows.push(cur);

    for (const row of rows) {
      const w = CONTENT_W / row.length;
      const prepared = row.map((f) => ({ f, lines: wrap(f.value(d), w - 4, 10) }));
      const heights = prepared.map((p) => 9.8 + (Math.max(p.lines.length, 1) - 1) * lh(10) + (p.f.long && !p.lines.length ? 9 : 0));
      const rowH = Math.max(...heights, 10);
      ensure(rowH);
      prepared.forEach((p, i) => {
        const x = MARGIN + i * w;
        doc.setDrawColor(209, 213, 219); doc.setLineWidth(0.2);
        doc.rect(x, y, w, rowH, "S");
        setText(7, false, GREY);
        doc.text(safe(p.f.label), x + 2, y + 3.6);
        setText(10, false);
        p.lines.forEach((ln, k) => doc.text(ln, x + 2, y + 7.6 + k * lh(10)));
      });
      y += rowH;
    }
    y += 3;
  }

  // Declaration and signatures
  ensure(60);
  doc.setFillColor(243, 244, 246); doc.setDrawColor(209, 213, 219); doc.setLineWidth(0.2);
  doc.rect(MARGIN, y, CONTENT_W, 6.5, "FD");
  setText(9.5, true);
  doc.text("5. Declaration", MARGIN + 2, y + 4.5);
  y += 10;
  setText(8.5, false);
  for (const para of tpl.declaration) {
    const lines = wrap(para, CONTENT_W, 8.5);
    ensure(lines.length * lh(8.5) + 3);
    lines.forEach((ln, i) => doc.text(ln, MARGIN, y + i * lh(8.5)));
    y += lines.length * lh(8.5) + 2.5;
  }
  y += 3;
  ensure(34);
  const gap = 4, boxW = (CONTENT_W - gap * (tpl.signatures.length - 1)) / tpl.signatures.length;
  tpl.signatures.forEach((label, i) => {
    const x = MARGIN + i * (boxW + gap);
    doc.setDrawColor(156, 163, 175); doc.setLineWidth(0.3);
    doc.rect(x, y, boxW, 20, "S");
    setText(7.5, false, GREY);
    const ls = wrap(label, boxW, 7.5);
    ls.forEach((ln, k) => doc.text(ln, x + boxW / 2, y + 24 + k * 3.2, { align: "center" }));
    doc.text("Date:", x + 2, y + 17.5);
  });
  y += 32;
  setText(8, false, GREY);
  wrap(tpl.footerNote, CONTENT_W, 8).forEach((ln, i) => doc.text(ln, MARGIN, y + i * 3.4));

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    setText(7.5, false, GREY);
    doc.text("Generated " + fmtDay(d.generatedAt) + " by Doctor Booked", MARGIN, PAGE_H - 9);
    doc.text("Page " + p + " of " + pages, PAGE_W - MARGIN, PAGE_H - 9, { align: "right" });
  }
  return doc.output("blob") as Blob;
}

export async function downloadPreauthPdf(d: PreauthFormData, tpl: FormTemplate = STANDARD_PREAUTH) {
  const blob = await buildPreauthPdf(d, tpl);
  const who = safe(d.patient.name || "patient").replace(/\W+/g, "_");
  const kind = d.request.kind === "enhancement" ? "Enhancement" : "PreAuth";
  await downloadFile(blob, kind + "_" + who + "_" + new Date().toISOString().slice(0, 10) + ".pdf");
}
