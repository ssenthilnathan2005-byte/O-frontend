import { ChevronRight, Hospital } from "lucide-react";
import { useRouter } from "../router/RouterContext";

export default function DirectoryCard() {
  const { navigate } = useRouter();
  return (
    <button type="button" onClick={() => navigate({ path: "/patient/directory" })}
      className="shrink-0 w-full flex items-center gap-3 bg-white border border-teal-200 rounded-2xl px-4 py-3 text-left shadow-sm hover:border-teal-400 hover:shadow-md transition-all">
      <span className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center shrink-0"><Hospital className="w-5 h-5 text-teal-700" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-gray-900">Tamil Nadu hospital directory</span>
        <span className="block text-xs text-gray-500">Search by district, name or pincode</span>
      </span>
      <ChevronRight className="w-4 h-4 text-teal-700 shrink-0" />
    </button>
  );
}
