// The symptom list lives in src/data/symptomLibrary.txt: add new words there.
import LIBRARY from "../data/symptomLibrary.txt?raw";

const SPECIALTY: Record<string, RegExp> = {
  "Orthopaedics": /ortho(?!dont)/i, "ENT": /\bent\b|otolar/i, "Dental": /dent/i, "Eye": /ophthal|\beye/i, "Dermatology": /derma|skin/i,
  "Cardiology": /cardio|heart/i, "Diabetology": /diabet|endocrin/i, "Gynaecology": /gyn|obste/i, "Urology": /\burolog/i,
  "Neurology": /neuro/i, "Psychiatry": /psychiat/i, "Paediatrics": /p(a)?ediat|child/i, "General Medicine": /general (practi|physician|medicine)|\bgp\b|physician\b(?<!sleep medicine physician)|family|intern(ist|al)/i,
  "Gastroenterology": /gastro|hepat/i, "General Surgeon": /general surg|colorectal/i, "Rheumatology": /rheumat|ortho(?!dont)/i,
  "Physiotherapy": /physio|rehabilitation/i, "Endocrinology": /endocrin/i, "Pulmonology": /pulmon|chest|respirat/i,
  "Nephrology": /nephro/i, "Oncology": /oncolog/i, "Hematology": /h(a)?ematolog/i,
};

// Lower case, no punctuation, and the same sound spelled one way (aa=a, zh=l, th=t, dh=d).
// Every "it hurts" form becomes "vali", and joined words such as "palvali" are split.
function words(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF ]+/g, " ")
    .replace(/zh/g, "l").replace(/th/g, "t").replace(/dh/g, "d").replace(/([a-z])\1+/g, "$1")
    .split(" ").filter(Boolean)
    .map((w) => (/^(pain|paining|pains|ache|aching)$/.test(w) ? "vali" : w))
    .map((w) => w.replace(/(vali(k|c)[a-z]*|valkuu?[a-z]*|nogu[a-z]*|வலிக்[\u0B80-\u0BFF]*)$/, (m) => (m.startsWith("வ") ? "வலி" : "vali")))
    .flatMap((w) => {
      const m = w.match(/^(.{2,}?)(vali|வலி)$/);
      return m ? [m[1].replace(/u?v?$/, "") || m[1], m[2]] : [w];
    });
}

// Words too common to identify a symptom on their own.
const COMMON = new Set(("pain vali ache problem severe high low blood head kai kaal thalai thala speech injury bite face loose motion heavy kill end life my pressure " +
  "body leg hand arm eye ear nose throat mouth tooth skin hair stone infection loss change doctor child baby sudden deep long water health check " +
  "swelling discharge bleeding kan kannu pal pallu nenju vayiru udambu mudi mooku thondai kadhu narambu irukken illa varala no not want die self bp " +
  "kadi veekam erichal adaipu katti noi test scan pudhu kal mana dog cat shock current drug master electric white black period stomach heart " +
  "கை கால் தலை கண் பல் காது நெஞ்சு வயிறு உடம்பு வலி ரத்தம் நோய் குழந்தை வீக்கம் எரிச்சல் கடி வாய் மூக்கு தொண்டை").split(" ").map((w) => words(w)[0]));
const SKIP = new Set("la le i a am is in on of the and have has got having my me with for very enaku irukku iruku romba".split(" "));

// Number of typing mistakes between two words (swapped letters count as one).
function edits(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

// 1 = exact, 0.8 = unfinished word, 0.7 = spelling mistake, 0 = no match.
function wordScore(typed: string, term: string) {
  if (typed === term) return 1;
  if (typed.length < 3 || typed[0] !== term[0] || COMMON.has(typed)) return 0;
  if (term.startsWith(typed)) return 0.8;
  if (typed.length < 4) return 0;
  return term.length >= 4 && edits(typed, term) <= (term.length >= 8 ? 2 : 1) ? 0.7 : 0;
}

const SYMPTOMS = LIBRARY.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((line) => {
  const [spec, label, terms] = line.split("|");
  return { specialty: spec.replace("!", ""), urgent: spec.startsWith("!"), label, terms: terms.split(";").map((t) => words(t).filter((w) => !SKIP.has(w))) };
});

export type Match = { specialty: string; label: string; urgent: boolean; selfHarm: boolean; known: boolean; corrected: boolean };

export function matchSymptom(text: string): Match {
  const typed = words(text).filter((w) => !SKIP.has(w));
  let best: (typeof SYMPTOMS)[number] | null = null;
  let top = 0, exact = false;
  for (const s of SYMPTOMS) {
    for (const term of s.terms) {
      const scores = term.map((t) => Math.max(0, ...typed.map((w) => wordScore(w, t))));
      const full = scores.every((x) => x > 0);
      // Half a phrase counts only when the word found is distinctive, e.g. "chest".
      const partial = !full && term.some((t, i) => scores[i] > 0 && !COMMON.has(t));
      if (!full && !partial) continue;
      const sum = scores.reduce((a, b) => a + b, 0);
      // Whole phrases beat half phrases; then danger symptoms; then closer spelling.
      const rank = (full ? 100 : 0) + (20 * sum) / term.length + (s.urgent ? 3 : 0) + 4 * sum;
      if (rank > top) { top = rank; best = s; exact = full && sum === term.length; }
    }
  }
  if (!best) return { specialty: "General Medicine", label: "", urgent: false, selfHarm: false, known: false, corrected: false };
  const child = typed.some((w) => ["child", "baby", "kulandai", "குழந்தை"].includes(w));
  return {
    specialty: child && !best.urgent ? "Paediatrics" : best.specialty,
    label: best.label, urgent: best.urgent, selfHarm: best.label.includes("self-harm"), known: true, corrected: !exact,
  };
}

export const doctorMatches = (docSpecialty: string | undefined, wanted: string) => !!SPECIALTY[wanted]?.test(docSpecialty || "");
