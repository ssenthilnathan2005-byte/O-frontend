import { Star } from "lucide-react";

// Average of real patient reviews (backend sends reviewRating). Renders nothing when there is no rating.
export function hospitalRating(h: object): number | null {
  const v = (h as { reviewRating?: number | null }).reviewRating;
  return v != null && Number(v) > 0 ? Number(v) : null;
}

export default function HospitalRating({
  hospital, onDark = false, size = "md",
}: { hospital: object; onDark?: boolean; size?: "sm" | "md" }) {
  const r = hospitalRating(hospital);
  if (r === null) return null;
  const box = size === "sm" ? "px-1 text-[10px]" : "px-1.5 py-0.5 text-xs";
  const tone = onDark ? "bg-white/20 text-white" : "bg-amber-50 text-amber-700";
  return (
    <span title="Patient rating" className={`shrink-0 inline-flex items-center gap-0.5 rounded-full font-semibold ${box} ${tone}`}>
      <Star className={size === "sm" ? "h-2.5 w-2.5 fill-amber-400 text-amber-400" : "h-3 w-3 fill-amber-400 text-amber-400"} />
      {r.toFixed(1)}
    </span>
  );
}