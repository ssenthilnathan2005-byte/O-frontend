import { useEffect, useState, type ReactNode } from "react";
import { patients } from "../api";
import { useStore } from "../context/StoreContext";
import { useRouter } from "../router/RouterContext";

const OPEN = ["/patient/profile", "/login", "/ambulance", "/terms", "/privacy", "/delete-account", "/cookies", "/about"];

export default function ProfileGate({ children }: { children: ReactNode }) {
  const { user } = useStore();
  const { route, replace } = useRouter();
  const [okId, setOkId] = useState("");
  const u = user as any;
  const id = u?.role === "patient" ? String(u.id) : "";
  const check = !!id && okId !== id && !OPEN.includes(route.path);

  useEffect(() => {
    if (!check) return;
    let stop = false;
    patients.getProfile()
      .then((p: any) => {
        if (stop) return;
        const full = [p.name, p.phone, p.yearOfBirth, p.area, p.bloodGroup, p.gender].every(Boolean);
        if (full) setOkId(id);
        else replace({ path: "/patient/profile" });
      })
      .catch(() => { if (!stop) setOkId(id); });
    return () => { stop = true; };
  }, [check, id, route.path, replace]);

  if (check) return <div className="min-h-screen flex items-center justify-center text-sm text-gray-500">Loading...</div>;
  return <>{children}</>;
}
