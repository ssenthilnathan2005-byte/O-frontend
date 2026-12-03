interface RoundOffToggleProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  compact?: boolean;
}

// Optional "Round Off" switch (off by default). compact = smaller version for the prescription cards.
export default function RoundOffToggle({ checked, onChange, compact = false }: RoundOffToggleProps) {
  return (
    <div className={"flex items-center justify-between gap-3 " + (compact ? "" : "rounded-lg border border-gray-200 bg-gray-50 px-3 py-2")}>
      <div className="min-w-0">
        <p className={(compact ? "text-xs" : "text-sm") + " font-medium text-gray-800"}>Round Off</p>
        {!compact && <p className="text-xs text-gray-500">Round the final bill to the nearest whole rupee</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label="Round off the final bill"
        onClick={() => onChange(!checked)}
        className={"relative inline-flex shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 " + (compact ? "h-5 w-9 " : "h-6 w-11 ") + (checked ? "bg-teal-600" : "bg-gray-300")}
      >
        <span className={"ml-0.5 inline-block rounded-full bg-white shadow transition-transform " + (compact ? "h-4 w-4 " : "h-5 w-5 ") + (checked ? (compact ? "translate-x-4" : "translate-x-5") : "translate-x-0")} />
      </button>
    </div>
  );
}
