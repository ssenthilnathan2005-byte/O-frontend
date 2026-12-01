import { ShieldCheck } from "lucide-react";

const rupee = (n: number) => "\u20B9" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

// One read-only line on the admission card. Shows nothing when the admission has no insurance.
// Internal details (rejection reasons, notes, claim numbers) are never sent to the patient app.
export function insuranceStatusText(i: any): { text: string; tone: "ok" | "wait" | "bad" } | null {
  if (!i || !i.hasInsurance) return null;
  const amt = Number(i.approvedAmount) > 0 ? " " + rupee(i.approvedAmount) : "";
  if (i.coverageType === "reimbursement") {
    switch (i.claimStatus) {
      case "draft": return { text: "Reimbursement claim is being prepared", tone: "wait" };
      case "submitted": return { text: "Reimbursement claim submitted", tone: "wait" };
      case "query": return { text: "The insurer has asked for more information", tone: "wait" };
      case "approved": return { text: "Claim approved" + amt + ", payment awaited", tone: "ok" };
      case "settled": return { text: "Claim settled", tone: "ok" };
      case "rejected": return { text: "Claim not accepted. Please contact the hospital", tone: "bad" };
      default: return { text: "Reimbursement: claim not started yet", tone: "wait" };
    }
  }
  switch (i.claimStatus) {
    case "settled": return { text: "Insurance settled", tone: "ok" };
    case "approved": return { text: "Insurance approved" + amt, tone: "ok" };
    case "submitted": return { text: "Final claim submitted to the insurer", tone: "wait" };
    case "query": return { text: "The insurer has asked for more information", tone: "wait" };
    case "rejected": return { text: "Claim not accepted. Please contact the hospital", tone: "bad" };
    default: break;
  }
  switch (i.preauthStatus) {
    case "approved": case "partially_approved": return { text: "Cashless pre-approved" + amt, tone: "ok" };
    case "query": return { text: "Cashless: query raised by the insurer", tone: "wait" };
    case "submitted": return { text: "Cashless pre-authorisation pending", tone: "wait" };
    case "draft": return { text: "Cashless pre-authorisation is being prepared", tone: "wait" };
    case "rejected": return { text: "Pre-authorisation not approved. Please contact the hospital", tone: "bad" };
    default: return { text: "Cashless: pre-authorisation not started yet", tone: "wait" };
  }
}

export default function InsuranceStatusLine({ info }: { info?: any }) {
  const s = insuranceStatusText(info);
  if (!s) return null;
  const cls = s.tone === "ok" ? "bg-green-50 text-green-800 border-green-200"
    : s.tone === "bad" ? "bg-red-50 text-red-700 border-red-200" : "bg-amber-50 text-amber-800 border-amber-200";
  return (
    <div className={"flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium " + cls}>
      <ShieldCheck className="w-4 h-4 shrink-0" />
      <span>{info.insurer ? info.insurer + ": " : "Insurance: "}{s.text}</span>
    </div>
  );
}