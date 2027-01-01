import { useEffect, useState, useCallback } from "react";
import { getToken } from "@/api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

export type ModulesStatus = "loading" | "ready" | "failed";

type LoadResult = { ok: true; modules: string[] | null } | { ok: false };

// ok + list  -> hospital staff: only the modules in the list are on.
// ok + null  -> the server says this user is not hospital staff (no hospital), so the
//               server applies no module limit to them either.
// not ok     -> the request failed or the reply was not understood: nothing is enabled.
async function loadModules(): Promise<LoadResult> {
  try {
    const t = getToken();
    if (!t) return { ok: false };
    const res = await fetch(`${BASE}/my-modules`, { headers: { Authorization: `Bearer ${t}` } });
    if (!res.ok) return { ok: false };
    const d = await res.json();
    if (Array.isArray(d.modules)) return { ok: true, modules: d.modules };
    if (d.modules === null) return { ok: true, modules: null };
    return { ok: false };
  } catch { return { ok: false }; }
}

// Kept for older callers: null means "not loaded or no limit". Prefer useModules().
export async function fetchModules(): Promise<string[] | null> {
  const r = await loadModules();
  return r.ok ? r.modules : null;
}

// Last good answer, kept only for the login token it was loaded with.
let cached: { modules: string[] | null } | null = null;
let cachedFor = "";

export default function useModules() {
  const start = cached && cachedFor === (getToken() || "") ? cached : null;
  const [modules, setModules] = useState<string[] | null>(start ? start.modules : null);
  const [unrestricted, setUnrestricted] = useState<boolean>(!!start && start.modules === null);
  const [status, setStatus] = useState<ModulesStatus>(start ? "ready" : "loading");
  const refresh = useCallback(async () => {
    const r = await loadModules();
    if (r.ok) {
      cached = { modules: r.modules };
      cachedFor = getToken() || "";
      setModules(r.modules);
      setUnrestricted(r.modules === null);
      setStatus("ready");
    } else {
      // Failed or not understood: never fall back to "all modules on".
      cached = null;
      cachedFor = "";
      setModules(null);
      setUnrestricted(false);
      setStatus("failed");
    }
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener("modules-changed", refresh);
    return () => window.removeEventListener("modules-changed", refresh);
  }, [refresh]);
  const has = useCallback(
    (k?: string) => !k || (status === "ready" && (unrestricted || (modules !== null && modules.includes(k)))),
    [modules, unrestricted, status]
  );
  return { modules, has, refresh, status, loading: status === "loading", failed: status === "failed" };
}
