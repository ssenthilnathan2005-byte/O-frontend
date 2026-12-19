import { THEME_OPTIONS, useTheme, type ThemeMode } from "@/lib/theme";

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const [mode, setMode] = useTheme();
  return (
    <select
      aria-label="Colour theme"
      value={mode}
      onChange={(e) => setMode(e.target.value as ThemeMode)}
      className={
        "rounded-md border border-border bg-card px-2 py-1 text-sm text-foreground " + className
      }
    >
      {THEME_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
