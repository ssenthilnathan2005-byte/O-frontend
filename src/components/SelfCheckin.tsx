import { useCallback, useEffect, useRef, useState } from "react";
import { Geolocation } from "@capacitor/geolocation";
import jsQR from "jsqr";
import { getToken } from "../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
const KEY = "db_checkin";
const SCAN = "db-scan-qr";

// Keep the hospital id from the QR link so it survives login.
const fromUrl = new URLSearchParams(window.location.search).get("checkin");
if (fromUrl) sessionStorage.setItem(KEY, fromUrl);

export const openScanner = () => window.dispatchEvent(new Event(SCAN));

async function call(path: string, method = "GET", body?: unknown) {
  const r = await fetch(BASE + "/self-checkin/" + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Request failed");
  return j;
}

function Scanner({ onFound }: { onFound: (hid: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState("Point the camera at the hospital QR code");
  useEffect(() => {
    let stream: MediaStream | undefined, timer = 0, off = false;
    const canvas = document.createElement("canvas");
    const tick = () => {
      const v = video.current;
      if (v && v.videoWidth) {
        canvas.width = v.videoWidth; canvas.height = v.videoHeight;
        const c = canvas.getContext("2d", { willReadFrequently: true })!;
        c.drawImage(v, 0, 0);
        const code = jsQR(c.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (code) {
          let hid: string | null = null;
          try { hid = new URL(code.data).searchParams.get("checkin"); } catch { /* not a link */ }
          if (hid) return onFound(hid);
          setMsg("This is not a check-in QR code");
        }
      }
      timer = window.setTimeout(tick, 250);
    };
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (off) return s.getTracks().forEach(t => t.stop());
        stream = s;
        video.current!.srcObject = s;
        await video.current!.play();
        tick();
      } catch { setMsg("Camera not available. Scan with your phone camera or Google Lens."); }
    })();
    return () => { off = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, [onFound]);
  return (
    <>
      <video ref={video} playsInline muted className="aspect-square w-full rounded-xl bg-black object-cover" />
      <p className="text-center text-sm text-gray-600">{msg}</p>
    </>
  );
}

export default function SelfCheckin({ enabled }: { enabled: boolean }) {
  const [hid, setHid] = useState(() => sessionStorage.getItem(KEY));
  const [scanning, setScanning] = useState(false);
  const [data, setData] = useState<{ hospital: string; bookings: any[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback((h: string) => call(encodeURIComponent(h)).then(setData).catch(e => setError(e.message)), []);
  const found = useCallback((h: string) => { setScanning(false); sessionStorage.setItem(KEY, h); setHid(h); }, []);
  const close = () => { sessionStorage.removeItem(KEY); setHid(null); setScanning(false); setData(null); setError(""); };

  useEffect(() => {
    const on = () => { setData(null); setError(""); setScanning(true); };
    window.addEventListener(SCAN, on);
    return () => window.removeEventListener(SCAN, on);
  }, []);
  useEffect(() => { if (enabled && hid) load(hid); }, [enabled, hid, load]);

  async function checkIn(bookingId: string) {
    setBusy(bookingId); setError("");
    try {
      const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000 });
      await call(encodeURIComponent(hid!), "POST", { bookingId, lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
      await load(hid!);
    } catch (e: any) {
      setError(e?.code !== undefined ? "Turn on location to check in, or go to the front office." : e.message);
    }
    setBusy("");
  }

  if (!scanning && !hid) return null;
  if (!enabled) return (
    <div className="fixed inset-x-3 top-3 z-[100] rounded-xl bg-teal-700 p-3 text-center text-sm font-semibold text-white shadow-lg">
      Log in as a patient to check in
    </div>
  );
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-full w-full max-w-sm space-y-3 overflow-y-auto rounded-2xl bg-white p-4">
        <p className="text-base font-bold text-gray-900">{data?.hospital || "Hospital check-in"}</p>
        {scanning ? <Scanner onFound={found} /> : (
          <>
            {!data && !error && <p className="text-sm text-gray-500">Loading...</p>}
            {data && data.bookings.length === 0 && <p className="text-sm font-semibold text-gray-700">No booking today</p>}
            {data?.bookings.map(b => (
              <div key={b.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3">
                <div>
                  <p className="text-sm font-semibold text-gray-900">Token #{b.token_number} · {b.patient_name}</p>
                  <p className="text-xs text-gray-500">Dr. {b.doctor_name} · {b.session}</p>
                </div>
                {b.checked_in_at
                  ? <span className="text-xs font-semibold text-emerald-700">Checked in ✓</span>
                  : <button type="button" disabled={!!busy} onClick={() => checkIn(b.id)} className="shrink-0 rounded-full bg-teal-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy === b.id ? "Checking..." : "Check In"}</button>}
              </div>
            ))}
            {error && <p className="text-sm text-red-600">{error}</p>}
          </>
        )}
        <button type="button" onClick={close} className="w-full rounded-full border border-gray-300 py-2 text-sm font-semibold text-gray-700">Close</button>
      </div>
    </div>
  );
}
