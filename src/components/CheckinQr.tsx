import { useEffect, useState } from "react";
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

  return (
    <div className="flex flex-wrap items-center gap-4 border-b border-gray-100 p-4 md:px-5">
      <img src={img} alt="Self check-in QR code" className="h-32 w-32" />
      <div className="space-y-2">
        <p className="text-sm font-semibold text-gray-900">Patient self check-in QR</p>
        <p className="text-xs text-gray-500">Print this and place it at the hospital entrance</p>
        <div className="flex flex-wrap gap-2">
          <a href={img} download="checkin-qr.gif" className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700">Download QR</a>
        </div>
      </div>
    </div>
  );
}
