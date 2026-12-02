import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";

export type DialogField = { key: string; label: string; type?: "text" | "number" | "date" | "textarea"; required?: boolean; value?: string; placeholder?: string };
export type DialogSpec = { title: string; message?: string; fields?: DialogField[]; okLabel?: string; danger?: boolean };

export function useDialog() {
  const [spec, setSpec] = useState<DialogSpec | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const resolver = useRef<((v: Record<string, string> | null) => void) | null>(null);

  function ask(s: DialogSpec): Promise<Record<string, string> | null> {
    const init: Record<string, string> = {};
    (s.fields || []).forEach((f) => { init[f.key] = f.value || ""; });
    setVals(init); setErr(""); setSpec(s);
    return new Promise((resolve) => { resolver.current = resolve; });
  }
  async function confirmBox(message: string, okLabel = "Yes", title = "Please confirm"): Promise<boolean> {
    const r = await ask({ title, message, okLabel });
    return !!r;
  }
  function finish(v: Record<string, string> | null) {
    const r = resolver.current;
    resolver.current = null;
    setSpec(null);
    if (r) r(v);
  }
  function submit() {
    if (!spec) return;
    for (const f of spec.fields || []) {
      if (f.required && !String(vals[f.key] || "").trim()) { setErr("Enter " + f.label.toLowerCase()); return; }
    }
    finish(vals);
  }
  useEffect(() => {
    if (!spec) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") finish(null); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [spec]);

  const dialog = spec ? (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={() => finish(null)}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 space-y-4 my-16 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div>
          <p className="text-lg font-semibold text-gray-900">{spec.title}</p>
          {spec.message ? <p className="text-sm text-gray-500 mt-1">{spec.message}</p> : null}
        </div>
        {(spec.fields || []).map((f, i) => (
          <div key={f.key}>
            <label className="block text-xs font-medium text-gray-600 mb-1">{f.label}</label>
            {f.type === "textarea" ? (
              <textarea className="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm" rows={3} autoFocus={i === 0} value={vals[f.key] || ""} onChange={(e) => setVals((p) => ({ ...p, [f.key]: e.target.value }))} />
            ) : (
              <Input type={f.type || "text"} autoFocus={i === 0} placeholder={f.placeholder} value={vals[f.key] || ""} onChange={(e) => setVals((p) => ({ ...p, [f.key]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
            )}
          </div>
        ))}
        {err ? <p className="text-xs text-red-600">{err}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => finish(null)} className="px-5 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium">Cancel</button>
          <button type="button" onClick={submit} className={"px-5 py-2 rounded-lg text-white text-sm font-medium " + (spec.danger ? "bg-red-600" : "bg-teal-500")}>{spec.okLabel || "OK"}</button>
        </div>
      </div>
    </div>
  ) : null;

  return { ask, confirmBox, dialog };
}