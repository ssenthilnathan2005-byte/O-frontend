import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Geolocation } from "@capacitor/geolocation";
import qrcode from "qrcode-generator";
import { getToken } from "../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

export default function CheckinQr() {
  const [site, setSite] = useState<{ hospitalId: string; saved: boolean } | null>(null);
  const headers = () => ({ "Content-Type": "application/json", Authorization: "Bearer " + getToken() });
  const load = () => fetch(BASE + "/self-checkin/site", { headers: headers() })
    .then(r => (r.ok ? r.json() : null)).then(setSite).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!site) return null;

  const qr = qrcode(0, "M");
  qr.addData("https://doctorbooked.in/?checkin=" + encodeURIComponent(site.hospitalId));
  qr.make();
  const img = qr.createDataURL(10, 40);

  async function saveLocation() {
    try {
      const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000 });
      if (p.coords.accuracy > 100) return void toast.error("Location is not accurate enough. Use a phone at the entrance.");
      const r = await fetch(BASE + "/self-checkin/site", { method: "PUT", headers: headers(), body: JSON.stringify({ lat: p.coords.latitude, lng: p.coords.longitude }) });
      if (!r.ok) throw new Error();
      toast.success("Entrance location saved");
      load();
    } catch { toast.error("Could not save location"); }
  }

  return (
    <div className="flex flex-wrap items-center gap-4 border-b border-gray-100 p-4 md:px-5">
      <img src={img} alt="Self check-in QR code" className="h-32 w-32" />
      <div className="space-y-2">
        <p className="text-sm font-semibold text-gray-900">Patient self check-in QR</p>
        <p className="text-xs text-gray-500">{site.saved ? "Entrance location saved" : "Stand at the entrance and save the location first"}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={saveLocation} className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white">Save entrance location</button>
          <a href={img} download="checkin-qr.gif" className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700">Download QR</a>
        </div>
      </div>
    </div>
  );
}
