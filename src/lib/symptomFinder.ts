// DRAFT symptom list: a doctor must approve it before patients use it.
const EMERGENCY = [
  "chest pain","pain in chest","nenju vali","நெஞ்சு வலி","breath","moochu","மூச்சு","face droop","slurred","kai kaal varala","செயலிழப்பு",
  "unconscious","suya ninaivu","சுயநினைவு","\\bfits\\b","seizure","valippu","வலிப்பு","heavy bleeding","niraya ratham","ரத்தப்போக்கு",
  "head injury","accident","adi ?pattu","thalaila adi","விபத்து","(?<!heart )\\bburn(t|s)?\\b","theekayam","தீக்காயம்","snake","paambu","பாம்பு","poison","visham","விஷம்",
  "severe stomach","romba vayiru","கடுமையான","pregnan.*bleed","bleed.*pregnan","swollen (face|throat)","veekkam","வீக்கம்","vision loss","kannu theriyala","பார்வை இழப்பு",
];
const SELF_HARM = ["suicid","end my life","kill myself","saaganum","தற்கொலை","சாகணும்"];

const RULES: [string, string[]][] = [
  ["Orthopaedics", ["knee","back pain","joint","muttu","muthugu","முழங்கால்","முதுகு"]],
  ["ENT", ["\\bear\\b","throat","kaadhu","thondai","காது","தொண்டை"]],
  ["Dental", ["tooth","teeth","\\bpal vali","பல் வலி"]],
  ["Eye", ["\\beyes?\\b","kannu","கண்"]],
  ["Dermatology", ["itch","rash","skin","arippu","அரிப்பு","தடிப்பு"]],
  ["Cardiology", ["palpitation","\\bbp\\b","padapadapp","படபடப்பு","ரத்த அழுத்தம்"]],
  ["Diabetology", ["sugar","diabet","சர்க்கரை"]],
  ["Gynaecology", ["period","pregnan","மாதவிடாய்","கர்ப்ப"]],
  ["Urology", ["urin","neer kaduppu","சிறுநீர்"]],
  ["Neurology", ["numb","marathu","மரத்து"]],
  ["Psychiatry", ["stress","sleep","tension","thookam","மன அழுத்தம்","தூக்க"]],
  ["General Medicine", ["fever","kaichal","காய்ச்சல்","cold","cough","sali","irumal","சளி","இருமல்","headache","thalai ?vali","தலைவலி","stomach","acidity","vayiru","வயிற்று","vomit","loose motion","vaanthi","bedhi","வாந்தி"]],
];

const SPECIALTY: Record<string, RegExp> = {
  "Orthopaedics": /ortho/i, "ENT": /\bent\b|otolar/i, "Dental": /dent/i, "Eye": /ophthal|\beye/i, "Dermatology": /derma|skin/i,
  "Cardiology": /cardio|heart/i, "Diabetology": /diabet|endocrin/i, "Gynaecology": /gyn|obste/i, "Urology": /\burolog/i,
  "Neurology": /neuro/i, "Psychiatry": /psychiat/i, "Paediatrics": /p(a)?ediat|child/i, "General Medicine": /general|physician|family/i,
};

const has = (text: string, list: string[]) => list.some((p) => new RegExp(p, "i").test(text));

export type Match = { kind: "emergency"; selfHarm: boolean } | { kind: "doctor"; specialty: string; sure: boolean };

export function matchSymptom(text: string): Match {
  if (has(text, SELF_HARM)) return { kind: "emergency", selfHarm: true };
  if (has(text, EMERGENCY)) return { kind: "emergency", selfHarm: false };
  const hit = RULES.find(([, words]) => has(text, words));
  if (has(text, ["child","baby","kuzhandha","குழந்தை"])) return { kind: "doctor", specialty: "Paediatrics", sure: true };
  return { kind: "doctor", specialty: hit ? hit[0] : "General Medicine", sure: !!hit };
}

export const doctorMatches = (docSpecialty: string | undefined, wanted: string) => !!SPECIALTY[wanted]?.test(docSpecialty || "");
