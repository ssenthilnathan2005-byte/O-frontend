import { Check } from "lucide-react";
import { THEME_OPTIONS, useTheme } from "@/lib/theme";

export default function AppearanceCard() {
  const [mode, setMode] = useTheme();
  return (
    <div className="space-y-3 bg-white border border-gray-200 rounded-2xl p-4 mt-4">
      <h2 className="text-sm font-semibold text-gray-900">Appearance</h2>
      <p className="text-xs text-gray-500">Choose a colour theme. It is saved on this device.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {THEME_OPTIONS.map((o) => {
          const active = mode === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => setMode(o.value)}
              className={
                "flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors " +
                (active
                  ? "border-teal-600 bg-teal-50 text-teal-800"
                  : "border-gray-200 text-gray-700 hover:bg-gray-50")
              }
            >
              {o.label}
              {active && <Check className="w-4 h-4" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
