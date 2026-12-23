// DRAFT symptom list: needs a doctor's review. "!" marks a danger symptom.
// Each line: specialty | name shown | words patients type (English, Tanglish, Tamil), separated by ;
const LIST = `
!Cardiology|Chest pain|chest pain;heart pain;heart attack;nenju vali;nenjil vali;நெஞ்சு வலி
!General Medicine|Breathing difficulty|breathing difficulty;breathlessness;cant breathe;moochu thinaral;moochu vida;மூச்சுத் திணறல்
!Neurology|Possible stroke|stroke;face drooping;slurred speech;kai kaal varala;செயலிழப்பு
!General Medicine|Fainting or fits|unconscious;fits;seizure;valippu;suya ninaivu;வலிப்பு;சுயநினைவு
!General Medicine|Injury or heavy bleeding|heavy bleeding;head injury;accident;niraya ratham;thalaila adi;விபத்து;ரத்தப்போக்கு
!General Medicine|Burn, bite or poison|burn;snake bite;poison;theekayam;paambu kadi;visham;தீக்காயம்;பாம்புக்கடி;விஷம்
!Psychiatry|Thoughts of self-harm|suicide;suicidal;kill myself;end my life;saaganum;தற்கொலை
General Medicine|Fever|fever;kaichal;kaachal;juram;காய்ச்சல்
General Medicine|Cold and cough|cold;cough;cof;sali;irumal;சளி;இருமல்
General Medicine|Headache|headache;head ache;head pain;thalai vali;thala vali;தலைவலி
General Medicine|Stomach pain|stomach pain;stomach ache;acidity;heartburn;vayiru vali;vayitru vali;வயிற்று வலி
General Medicine|Vomiting or loose motion|vomiting;loose motion;diarrhea;vaanthi;bedhi;வாந்தி;வயிற்றுப்போக்கு
Orthopaedics|Knee, back or joint pain|knee pain;back pain;joint pain;leg pain;shoulder pain;neck pain;fracture;muttu vali;muthugu vali;kaal vali;முழங்கால் வலி;முதுகு வலி
ENT|Ear, nose or throat problem|ear pain;throat pain;sore throat;nose block;kaadhu vali;thondai vali;காது வலி;தொண்டை வலி
Dental|Tooth problem|tooth pain;toothache;teeth;gum;bad breath;pal vali;பல் வலி
Eye|Eye problem|eye pain;eye redness;blurred vision;kannu vali;கண் வலி
Dermatology|Skin problem|skin;itching;rash;allergy;pimples;hair fall;arippu;அரிப்பு;தடிப்பு
Cardiology|Palpitations or blood pressure|palpitation;blood pressure;high bp;bp;padapadappu;படபடப்பு;ரத்த அழுத்தம்
Diabetology|Sugar (diabetes)|diabetes;sugar;சர்க்கரை
Gynaecology|Periods or pregnancy|periods;pregnancy;pregnant;மாதவிடாய்;கர்ப்பம்
Urology|Urine problem|urine problem;burning urine;kidney stone;neer kaduppu;சிறுநீர்
Neurology|Numbness or dizziness|numbness;dizziness;giddiness;giddy;migraine;marathu;thalai suthu;மரத்துப்போதல்;தலை சுற்றல்
Psychiatry|Stress or sleep problem|stress;anxiety;depression;sleep;tension;thookam;மன அழுத்தம்;தூக்கம்
`;

const SPECIALTY: Record<string, RegExp> = {
  "Orthopaedics": /ortho/i, "ENT": /\bent\b|otolar/i, "Dental": /dent/i, "Eye": /ophthal|\beye/i, "Dermatology": /derma|skin/i,
  "Cardiology": /cardio|heart/i, "Diabetology": /diabet|endocrin/i, "Gynaecology": /gyn|obste/i, "Urology": /\burolog/i,
  "Neurology": /neuro/i, "Psychiatry": /psychiat/i, "Paediatrics": /p(a)?ediat|child/i, "General Medicine": /general|physician|family/i,
};

// Words too common to identify a symptom on their own.
const COMMON = new Set("pain vali ache problem severe high blood head kai kaal thalai speech injury bite face loose motion heavy kill end life my pressure breath".split(" "));
COMMON.delete("breath");
const SKIP = new Set("i a am is in on of the and have has got having my me with for very enaku irukku iruku romba".split(" "));

// Lower case, no punctuation, and the same sound spelled one way (aa=a, zh=l, th=t).
const words = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF ]+/g, " ").replace(/zh/g, "l").replace(/th/g, "t").replace(/([a-z])\1+/g, "$1").split(" ").filter(Boolean);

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

const SYMPTOMS = LIST.trim().split("\n").map((line) => {
  const [spec, label, terms] = line.split("|");
  return { specialty: spec.replace("!", ""), urgent: spec.startsWith("!"), label, terms: terms.split(";").map(words) };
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
      const rank = (full ? 100 : 0) + (20 * sum) / term.length + (s.urgent ? 3 : 0) + sum / 10;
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
