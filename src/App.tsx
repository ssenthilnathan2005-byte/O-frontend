import { escapeHtml } from "./lib/escapeHtml";
import ProfileGate from "./components/ProfileGate";
import { Toaster } from "@/components/ui/sonner";
import SplashScreen from "./components/SplashScreen";
import AboutPage from "./components/AboutPage";
import PullToRefresh from "./components/PullToRefresh";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Calendar, ChevronRight, Clock, MapPin, User, Search, Navigation, Loader2, XCircle, Users, Hospital, Pill, Ambulance, FileText, FlaskConical } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useCallback, useState, useState as useMobileState } from "react";
import { useNearMe } from "./hooks/useNearMe";
import { loadGoogleMaps } from "./lib/googleMaps";
import { motion } from "motion/react";
import TopNav from "./components/layout/TopNav";
import MobileDesign from "./mobile/MobileDesign";
import LanguageSwitcher from "./components/LanguageSwitcher";
import { StoreProvider, useStore } from "./context/StoreContext";
import TermsPage from "./pages/TermsPage";
import PrivacyPage from "./pages/PrivacyPage";
import AboutUsPage from "./pages/AboutUsPage";
import DeleteAccountPage from "./pages/DeleteAccountPage";
import CookiePolicyPage from "./pages/CookiePolicyPage";
import LoginPage from "./pages/LoginPage";
import HospitalAdminLogin from "./pages/HospitalAdminLogin";
import PharmacyDashboard from "./pages/PharmacyDashboard";
import PharmacyLogin from "./pages/PharmacyLogin";
import FrontOfficeLogin from "./pages/FrontOfficeLogin";
import FrontOfficeDashboard from "./pages/FrontOfficeDashboard";
import NurseLogin from "./pages/NurseLogin";
import NurseDashboard from "./pages/NurseDashboard";
import AdminPanel from "./pages/admin/AdminPanel";
import HospitalAdminPanel from "./pages/hospital-admin/HospitalAdminPanel";
import DoctorDashboard from "./pages/doctor/DoctorDashboard";
import HospitalDoctorsPage from "./pages/patient/HospitalDoctorsPage";
import HospitalsPage from "./pages/patient/HospitalsPage";
import MyTokensPage from "./pages/patient/MyTokensPage";
import MyPrescriptionsPage from "./pages/patient/MyPrescriptionsPage";
import MyAdmissionPage from "./pages/patient/MyAdmissionPage";
import TokenTrackerPage from "./pages/patient/TokenTrackerPage";
import PharmaciesPage from "./pages/patient/PharmaciesPage"; // eslint-disable-line -- kept for quick revert, see ComingSoonPage swap below
import LabsPage from "./pages/patient/LabsPage";
import DirectoryPage from "./pages/patient/DirectoryPage";
import LabDetailPage from "./pages/patient/LabDetailPage";
import LabTrackingPage from "./pages/patient/LabTrackingPage";
import LabLogin from "./pages/LabLogin";
import HospitalLabLogin from "./pages/HospitalLabLogin";
import HospitalLabDashboard from "./pages/HospitalLabDashboard";
import InsuranceDeskLogin from "./pages/InsuranceDeskLogin";
import InsuranceDeskDashboard from "./pages/InsuranceDeskDashboard";
import ComingSoonPage from "./pages/patient/ComingSoonPage";
import PharmacyDetailPage from "./pages/patient/PharmacyDetailPage";
import PharmacyOwnerLogin from "./pages/PharmacyOwnerLogin";
import PharmacyOwnerRegister from "./pages/PharmacyOwnerRegister";
import PharmacyOwnerDashboard from "./pages/PharmacyOwnerDashboard";
import LabDashboard from "./pages/LabDashboard";
import AmbulancePage from "./pages/patient/AmbulancePage";
import PatientHomePage from "./pages/patient/PatientHomePage";
import ProfilePage from "./pages/patient/ProfilePage";
import CareRemindersPage from "./pages/patient/CareRemindersPage";
import PhoneRequestPopup from "@/components/PhoneRequestPopup";
import ErrorBoundary from "./components/ErrorBoundary";
import ChatbotWidget from "./components/ChatbotWidget";
import FloatingAdmissionButton from "./components/FloatingAdmissionButton";
import BedStatusWatcher from "./components/BedStatusWatcher";
import LocationAlwaysPrompt from "./components/LocationAlwaysPrompt";
import { RouterProvider, useRouter } from "./router/RouterContext";
import { ownerOf, rememberNext, resolveAccess, takeNext } from "./router/routes";
import PrescriptionAlert from "./components/PrescriptionAlert";
import ReviewDialog from "./components/ReviewDialog";
import RecoveryCheckinDialog from "./components/RecoveryCheckinDialog";
import SelfCheckin from "./components/SelfCheckin";

function resolvePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  if (url.startsWith("http")) return url;
  const base = (import.meta.env.VITE_API_URL as string || "").replace(/\/api$/, "");
  return base ? `${base}${url}` : url;
}

const queryClient = new QueryClient();

// ── helpers ──────────────────────────────────────────────────────────────────

function parseCoords(str?: string): { lat: number; lng: number } | null {
  if (!str) return null;
  const m = str.match(/(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)/);
  if (!m) return null;
  const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
  if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90) return null;
  return { lat, lng };
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function MobileLanding() {
  const { navigate } = useRouter();
  const { hospitals, user } = useStore();
  const mapRef = useRef<HTMLDivElement>(null);
  const mapObj = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const [search, setSearch] = useMobileState("");
  const [mapReady, setMapReady] = useMobileState(false);
  const [mapHeight, setMapHeight] = useMobileState(220);
  const dragStartY = useRef<number>(0);
  const dragStartH = useRef<number>(220);
  const { state: nearState, locate, clear, sorted: sortedByDistance } = useNearMe(hospitals);
  const [timeGreeting, setTimeGreeting] = useMobileState(getTimeGreeting());

  const baseList = sortedByDistance ?? hospitals;
  const filtered = baseList.filter(h =>
    h.name.toLowerCase().includes(search.toLowerCase()) ||
    h.area.toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    loadGoogleMaps().then(() => {
      if (!mapRef.current || mapObj.current) return;
      const google = (window as any).google;
      const map = new google.maps.Map(mapRef.current, {
        center: { lat: 11.1271, lng: 78.6569 }, zoom: 7,
        mapTypeControl: false, streetViewControl: false, fullscreenControl: false, gestureHandling: "greedy",
        styles: [
          { elementType: "geometry", stylers: [{ color: "#f5f7f6" }] },
          { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
          { elementType: "labels.text.fill", stylers: [{ color: "#6b7280" }] },
          { elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }] },

          { featureType: "administrative", elementType: "geometry", stylers: [{ visibility: "off" }] },
          { featureType: "administrative.land_parcel", stylers: [{ visibility: "off" }] },
          { featureType: "administrative.neighborhood", stylers: [{ visibility: "off" }] },
          { featureType: "administrative.locality", elementType: "labels.text.fill", stylers: [{ color: "#374151" }] },

          { featureType: "poi", stylers: [{ visibility: "off" }] },

          { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
          { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#e5e7eb" }] },
          { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
          { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#9ca3af" }] },

          { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#ccebe6" }] },
          { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#99d8cd" }] },
          { featureType: "road.highway", elementType: "labels.text.fill", stylers: [{ color: "#0d9488" }] },
          { featureType: "road.highway.controlled_access", elementType: "geometry", stylers: [{ color: "#99d8cd" }] },
          { featureType: "road.local", elementType: "labels", stylers: [{ visibility: "off" }] },

          { featureType: "transit", stylers: [{ visibility: "off" }] },

          { featureType: "landscape", elementType: "geometry", stylers: [{ color: "#f5f7f6" }] },
          { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#eef2f1" }] },

          { featureType: "water", elementType: "geometry", stylers: [{ color: "#bfe8e2" }] },
          { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#0d9488" }] },
        ],
      });
      mapObj.current = map;
      setMapReady(true);
    }).catch(() => setMapReady(false));
  }, []);

  useEffect(() => {
    if (!mapReady || !mapObj.current) return;
    const google = (window as any).google;
    markersRef.current.forEach(m => m.setMap(null));
    markersRef.current = [];
    filtered.forEach(h => {
      const coords = parseCoords((h as any).address) || parseCoords(h.area);
      if (!coords) return;
      const marker = new google.maps.Marker({
        position: coords, map: mapObj.current, title: h.name,
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: "#14b8a6", fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2 },
      });
      const iw = new google.maps.InfoWindow({ content: `<div style="font-family:sans-serif;font-size:13px;font-weight:700">${escapeHtml(h.name)}</div><div style="font-size:11px;color:#6b7280">${escapeHtml(h.area)}</div>` });
      marker.addListener("click", () => iw.open(mapObj.current, marker));
      markersRef.current.push(marker);
    });
  }, [mapReady, filtered]);

  useEffect(() => {
    if (nearState.status === "done" && (nearState as any).lat && mapObj.current) {
      const google = (window as any).google;
      mapObj.current.panTo(new google.maps.LatLng((nearState as any).lat, (nearState as any).lng));
      mapObj.current.setZoom(13);
    }
  }, [nearState.status, mapReady]);

  // Ask for the patient's location once when the home page opens
  useEffect(() => {
    locate();
  }, []);

  // If location is unavailable, zoom out to show all hospitals
  useEffect(() => {
    if (!mapReady || !mapObj.current) return;
    const s = nearState.status;
    if (s !== "denied" && s !== "gps-off" && s !== "unsupported") return;
    const google = (window as any).google;
    const bounds = new google.maps.LatLngBounds();
    let n = 0;
    hospitals.forEach(h => {
      const c = parseCoords((h as any).address) || parseCoords(h.area);
      if (c) { bounds.extend(c); n++; }
    });
    if (n === 1) { mapObj.current.setCenter(bounds.getCenter()); mapObj.current.setZoom(12); }
    else if (n > 1) mapObj.current.fitBounds(bounds, 40);
  }, [nearState.status, mapReady, hospitals]);

  useEffect(() => {
    const id = setInterval(() => setTimeGreeting(getTimeGreeting()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Drag handle logic
  function onDragStart(clientY: number) {
    dragStartY.current = clientY;
    dragStartH.current = mapHeight;
  }
  function onDragMove(clientY: number) {
    const delta = clientY - dragStartY.current;
    const newH = Math.min(Math.max(dragStartH.current + delta, 160), window.innerHeight * 0.65);
    setMapHeight(newH);
  }
  function onDragEnd(clientY: number) {
    const delta = clientY - dragStartY.current;
    if (delta > 40) setMapHeight(Math.round(window.innerHeight * 0.6));
    else if (delta < -40) setMapHeight(220);
  }

  return (
    <div className="flex flex-col bg-gray-50" style={{ minHeight: "100dvh" }}>
      {/* Map — draggable height */}
      <div className="relative shrink-0 transition-all duration-200" style={{ height: mapHeight }}>
        <div ref={mapRef} className="w-full h-full" />
        {!mapReady && (
          <div className="absolute inset-0 bg-gray-100 flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-teal-500 animate-spin" />
          </div>
        )}
        {/* Search bar over map */}
        <div className="absolute bottom-5 left-3 right-3 z-10 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-500" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search hospitals, doctors or areas"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border-2 border-teal-600 bg-white text-sm font-medium shadow-xl focus:outline-none focus:ring-2 focus:ring-teal-400" />
          </div>
          {nearState.status === "done" ? (
            <button onClick={clear} className="flex items-center gap-1 bg-teal-700 text-white text-xs font-semibold px-3 py-2 rounded-xl shadow-md whitespace-nowrap">
              <XCircle className="w-3.5 h-3.5" /> Clear
            </button>
          ) : (
            <button onClick={locate} disabled={nearState.status === "loading"}
              className="flex items-center gap-1 bg-white border border-teal-300 text-teal-700 text-xs font-semibold px-3 py-2 rounded-xl shadow-md whitespace-nowrap disabled:opacity-60">
              {nearState.status === "loading" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
              Near me
            </button>
          )}
        </div>
      </div>

      {/* Drag handle — touch to resize map */}
      <div
        className="shrink-0 flex flex-col items-center justify-center bg-white z-10 cursor-row-resize"
        style={{ height: 26, borderRadius: "16px 16px 0 0", marginTop: -10, boxShadow: "0 -2px 8px rgba(0,0,0,0.08)" }}
        onMouseDown={e => { onDragStart(e.clientY); const mm = (ev: MouseEvent) => onDragMove(ev.clientY); const mu = (ev: MouseEvent) => { onDragEnd(ev.clientY); window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", mu); }; window.addEventListener("mousemove", mm); window.addEventListener("mouseup", mu); }}
        onTouchStart={e => { onDragStart(e.touches[0].clientY); const tm = (ev: TouchEvent) => onDragMove(ev.touches[0].clientY); const te = (ev: TouchEvent) => { onDragEnd(ev.changedTouches[0].clientY); window.removeEventListener("touchmove", tm); window.removeEventListener("touchend", te); }; window.addEventListener("touchmove", tm); window.addEventListener("touchend", te); }}
      >
        <div className="w-8 h-1 bg-gray-300 rounded-full" />
      </div>

      {/* Feature cards — replaces the hospital results list */}
      <div className="flex-1 overflow-y-auto bg-white">
        <div className="px-5 pt-12 pb-28">
          <div className="mb-6">
            <p style={{ fontSize: 28, lineHeight: 1.3 }} className="font-bold text-gray-900">
              {timeGreeting} <span role="img" aria-label="wave">👋</span>
            </p>
            <p className="text-gray-500 mt-1" style={{ fontSize: 15 }}>Your health matters. We're here to help.</p>
          </div>
          <button
            type="button"
            onClick={() => navigate({ path: "/patient/hospitals" })}
            className="relative w-full overflow-hidden bg-teal-700 rounded-3xl px-6 py-6 text-left mb-4 shadow-sm active:bg-teal-800 transition-colors"
          >
            <div className="absolute -right-6 -top-10 w-40 h-40 rounded-full bg-white/5" />
            <div className="absolute right-2 top-10 w-24 h-24 rounded-full bg-white/5" />
            <FileText className="absolute right-5 bottom-4 w-14 h-14 text-white/10" strokeWidth={1.5} />

            <div className="relative w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center mb-4">
              <Calendar className="w-5 h-5 text-white" />
            </div>
            <h2 className="relative font-bold text-white text-xl leading-snug mb-2">Book an<br/>appointment</h2>
            <p className="relative text-teal-50/80 text-sm mb-5">Find a hospital and get your token in minutes</p>
            <span className="relative inline-flex items-center gap-1.5 bg-white text-teal-800 font-semibold text-sm rounded-full px-5 py-2.5">
              Get Started <ChevronRight className="w-4 h-4" />
            </span>
          </button>

          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => navigate({ path: "/patient/tokens" })}
              className="flex flex-col items-start gap-3 bg-white border border-gray-100 rounded-2xl px-4 py-5 text-left shadow-sm active:bg-gray-50 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center">
                <Clock className="w-5 h-5 text-teal-700" />
              </div>
              <div>
                <h2 className="font-semibold text-gray-900 text-sm">Track your token</h2>
                <p className="text-gray-500 text-xs mt-1">See your exact position in the queue</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate(user ? { path: "/patient/prescriptions" } : { path: "/login", tab: "patient", patientMode: "login" })}
              className="flex flex-col items-start gap-3 bg-white border border-gray-100 rounded-2xl px-4 py-5 text-left shadow-sm active:bg-gray-50 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center">
                <FileText className="w-5 h-5 text-teal-700" />
              </div>
              <div>
                <h2 className="font-semibold text-gray-900 text-sm">Prescriptions</h2>
                <p className="text-gray-500 text-xs mt-1">View and download your records</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate({ path: "/labs" })}
              className="flex flex-col items-start gap-3 bg-white border border-gray-100 rounded-2xl px-4 py-5 text-left shadow-sm active:bg-gray-50 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center">
                <FlaskConical className="w-5 h-5 text-teal-700" />
              </div>
              <div>
                <h2 className="font-semibold text-gray-900 text-sm">Lab Tests</h2>
                <p className="text-gray-500 text-xs mt-1">Book a test with home sample collection</p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function LandingPage() {
  const { navigate } = useRouter();
  const { hospitals } = useStore();
  const quickLinks = [
    { title: "Find hospitals", sub: "Top clinics near you", route: { path: "/patient/hospitals" } as const, icon: Hospital },
    { title: "Pharmacies", sub: "Order medicines", route: { path: "/pharmacies" } as const, icon: Pill },
    { title: "Book ambulance", sub: "Emergency response", route: { path: "/ambulance" } as const, icon: Ambulance },
    { title: "My prescriptions", sub: "View your records", route: { path: "/login", tab: "patient", patientMode: "login" } as const, icon: FileText },
  ];
  return (
    <>
      <div className="md:hidden"><PatientHomePage /></div>
      <div className="hidden md:flex flex-col min-h-screen bg-gray-50 font-sans">
        <header className="bg-white border-b border-gray-200 sticky top-0 z-20">
          <div className="w-full flex items-center justify-between px-6 py-3">
            <div className="flex items-center gap-2 mr-10">
              <img src="/assets/Logo.jpg" alt="Logo" className="w-10 h-10 rounded-full object-contain"
                onError={e => { (e.target as HTMLImageElement).src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%2314b8a6'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='18' font-family='sans-serif'%3EDB%3C/text%3E%3C/svg%3E"; }} />
              <span className="text-xl font-bold text-gray-800" translate="no"><span className="text-gray-900">Doctor</span><span className="text-teal-500"> Booked</span></span>
            </div>
            <nav className="hidden lg:flex items-center gap-8 text-sm font-medium text-gray-700">
              <button onClick={() => navigate({ path: "/patient/hospitals" })} className="hover:text-teal-600 transition-colors">Find Hospitals</button>
              <button onClick={() => navigate({ path: "/patient/hospitals", q: "@doctors" })} className="hover:text-teal-600 transition-colors">Find Doctors</button>
              <button onClick={() => navigate({ path: "/directory" })} className="hover:text-teal-600 transition-colors">Directory</button>
              <button onClick={() => navigate({ path: "/patient/tokens" })} className="hover:text-teal-600 transition-colors">My Tokens</button>
              <button onClick={() => navigate({ path: "/patient/prescriptions" })} className="hover:text-teal-600 transition-colors">My Prescriptions</button>
            </nav>
            <div className="ml-auto flex items-center gap-3 pl-8"><LanguageSwitcher />
            <button type="button" onClick={() => navigate({ path: "/login", tab: "patient", patientMode: "login" })}
              className="flex items-center gap-2 border border-teal-600 text-teal-600 hover:bg-teal-50 px-4 py-1.5 rounded-full font-medium transition-colors">
              Login <User className="w-4 h-4" />
            </button>
            </div>
          </div>
        </header>
        <main className="flex-1 w-full max-w-7xl 2xl:max-w-[1600px] mx-auto px-4 py-6 lg:py-10">
          <div className="mb-8 lg:mb-10 rounded-2xl bg-gradient-to-br from-teal-50 to-white border border-teal-100 px-5 py-8 lg:px-8 lg:py-10">
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-gray-900 leading-tight mb-6">Save Time on Your<br /><span className="text-teal-600">Doctor Visits</span></h2>
            <button
              type="button"
              onClick={() => navigate({ path: "/patient/hospitals" })}
              className="w-full max-w-md flex items-center gap-2.5 bg-white border-2 border-teal-600 rounded-xl px-4 py-3 text-left shadow-md hover:shadow-lg transition-shadow"
            >
              <Search className="w-4 h-4 text-gray-500 shrink-0" />
              <span className="text-sm text-gray-500">Search hospitals, doctors or specialty</span>
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-10 lg:mb-12">
            {quickLinks.map((card, i) => (
              <div key={i} onClick={() => navigate(card.route)} className="bg-white border border-gray-200 rounded-xl px-4 py-4 flex items-center gap-3 cursor-pointer hover:border-teal-300 hover:shadow-sm transition-all">
                <div className="w-10 h-10 rounded-lg bg-teal-50 flex items-center justify-center shrink-0">
                  <card.icon className="w-5 h-5 text-teal-600" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm text-gray-900 truncate">{card.title}</h3>
                  <p className="text-xs text-gray-500 mt-0.5 truncate">{card.sub}</p>
                </div>
              </div>
            ))}
          </div>
          {(() => {
            const cityCounts = new Map<string, number>();
            for (const h of hospitals) { const c = (h.area || "").trim(); if (!c) continue; cityCounts.set(c, (cityCounts.get(c) ?? 0) + 1); }
            const cityList = Array.from(cityCounts.keys()).sort((a, b) => a.localeCompare(b));
            if (cityList.length === 0) return null;
            return (
              <div className="mb-10 lg:mb-14">
                <h2 className="text-sm font-semibold text-gray-500 mb-3 tracking-wide uppercase">Available Cities</h2>
                <div className="flex flex-wrap gap-2.5">
                  {cityList.map(city => (
                    <button key={city} type="button" onClick={() => navigate({ path: "/patient/hospitals", city })}
                      className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-medium px-4 py-2 rounded-lg transition-colors">
                      <MapPin className="w-3.5 h-3.5 text-gray-500" />{city}
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
          <div>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl lg:text-2xl font-bold text-gray-900">Popular hospitals</h2>
              <button type="button" onClick={() => navigate({ path: "/patient/hospitals" })} className="text-sm font-medium text-teal-600 hover:text-teal-700 transition-colors">
                View all hospitals
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8 gap-4">
              {hospitals.slice(0, 8).map(h => (
                <div key={h.id} className="cursor-pointer group" onClick={() => navigate({ path: "/patient/hospital", id: h.id })}>
                  <div className="bg-gray-50 rounded-2xl aspect-square mb-3 overflow-hidden border border-gray-100 flex items-center justify-center p-4 group-hover:border-teal-300 transition-colors">
                    {h.photoUrl ? <img src={(() => { const u = h.photoUrl; if (!u) return ""; if (u.startsWith("data:") || u.startsWith("http")) return u; const base = (import.meta.env.VITE_API_URL as string || "").replace(/\/api$/, ""); return base ? `${base}${u}` : u; })()} alt={h.name} className="w-full h-full object-cover rounded-xl" /> : <div className={`w-full h-full rounded-xl bg-gradient-to-br ${h.gradient}`} />}
                  </div>
                  <h3 className="font-semibold text-gray-900 text-sm text-center leading-tight">{h.name}</h3>
                  <p className="text-xs text-gray-500 text-center mt-1">{h.area}</p>
                </div>
              ))}
            </div>
          </div>
        </main>
        <footer className="border-t border-gray-200 mt-auto bg-white px-4 py-8 lg:py-10">
          <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-4 gap-8">
            <div><div className="flex items-center gap-2 mb-2"><span className="font-bold text-gray-900">Doctor</span><span className="font-bold text-teal-500"> Booked</span></div><p className="text-gray-500 text-sm">Skip the waiting room. Track your token live.</p><button onClick={() => navigate({ path: "/about" })} className="mt-3 text-sm font-medium text-gray-600 hover:text-teal-600 transition-colors">About Us</button></div>
            <div className="hidden lg:block">
              <h5 className="text-xs font-semibold text-gray-900 uppercase mb-3">For Patients</h5>
              <div className="flex flex-col gap-2 text-sm text-gray-500">
                <button onClick={() => navigate({ path: "/patient/hospitals" })} className="text-left hover:text-teal-600 transition-colors">Find Hospitals</button>
                <button onClick={() => navigate({ path: "/patient/tokens" })} className="text-left hover:text-teal-600 transition-colors">My Tokens</button>
                <button onClick={() => navigate({ path: "/patient/prescriptions" })} className="text-left hover:text-teal-600 transition-colors">My Prescriptions</button>
              </div>
            </div>
            <div className="hidden lg:block">
              <h5 className="text-xs font-semibold text-gray-900 uppercase mb-3">Company</h5>
              <div className="flex flex-col gap-2 text-sm text-gray-500">
                <button onClick={() => navigate({ path: "/terms" })} className="text-left hover:text-teal-600 transition-colors">Terms &amp; Conditions</button>
                <button onClick={() => navigate({ path: "/privacy" })} className="text-left hover:text-teal-600 transition-colors">Privacy Policy</button>
                <button onClick={() => navigate({ path: "/cookies" })} className="text-left hover:text-teal-600 transition-colors">Cookie Policy</button>
                <button onClick={() => navigate({ path: "/hospital-admin/login" })} className="text-left hover:text-teal-600 transition-colors">Hospital Admin Login</button>
                <button onClick={() => navigate({ path: "/pharmacy-owner/login" })} className="text-left hover:text-teal-600 transition-colors">Pharmacy Owner Login</button>
                <button onClick={() => navigate({ path: "/lab-admin/login" })} className="text-left hover:text-teal-600 transition-colors">Lab Staff Login</button>
              </div>
            </div>
            <div className="flex lg:items-start lg:justify-end"><p className="text-xs text-gray-500">Copyright &copy; 2026, DoctorBooked. All rights reserved.</p></div>
          </div>
        </footer>
      </div>
    </>
  );
}

function AppRoutes() {
  const { user, serverStatus, refreshFromStorage } = useStore();
  const { route, replace } = useRouter();
  const role = (user as { role?: string } | null)?.role ?? null;

  // Route guard. The URL must match who is signed in:
  //  - signed out on a staff/patient page  -> that area's login (and we remember the page)
  //  - signed in on another role's page    -> your own dashboard
  //  - signed in on a login screen         -> the page you asked for, else your dashboard
  // useLayoutEffect redirects before the browser paints, so the wrong page never flashes.
  const access = resolveAccess(route, role);
  useLayoutEffect(() => {
    if (access.ok) return;
    if (access.why === "login") rememberNext(route);
    const saved = access.why === "home" && ownerOf(route) === "entry" ? takeNext(role) : null;
    replace(saved ?? access.to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, role]);

  function renderPage() {
    const p = route.path;
    const r = route as any;

    // Pages for everyone
    if (p === "/mobile-preview") return <MobileDesign />;
    if (p === "/about") return <AboutUsPage />;
    if (p === "/terms") return <TermsPage />;
    if (p === "/privacy") return <PrivacyPage />;
    if (p === "/delete-account") return <DeleteAccountPage />;
    if (p === "/cookies") return <CookiePolicyPage />;

    // Signed out: landing, login screens and public browsing
    if (!user) {
      if (p === "/") return <LandingPage />;
      if (p === "/hospital-admin/login") return <HospitalAdminLogin />;
      if (p === "/lab-admin/login") return <LabLogin />;
      if (p === "/hospital-lab/login") return <HospitalLabLogin />;
      if (p === "/insurance-desk/login") return <InsuranceDeskLogin />;
      if (p === "/pharmacy/login") return <PharmacyLogin />;
      if (p === "/front-office/login") return <FrontOfficeLogin />;
      if (p === "/nurse/login") return <NurseLogin />;
      if (p === "/pharmacy-owner/login") return <PharmacyOwnerLogin />;
      if (p === "/pharmacy-owner/register") return <PharmacyOwnerRegister />;
      if (p === "/patient/hospitals") return <HospitalsPage city={r.city} q={r.q} />;
      if (p === "/patient/hospital") return <HospitalDoctorsPage id={r.id} specialty={r.specialty} />;
      if (p === "/pharmacies") return <ComingSoonPage title="Pharmacies" />; // was: <PharmaciesPage />
      if (p === "/pharmacy/detail") return <PharmacyDetailPage id={r.id} />;
      if (p === "/directory") return <DirectoryPage />;
      if (p === "/labs") return <LabsPage />;
      if (p === "/labs/detail") return <LabDetailPage id={r.id} />;
      if (p === "/labs/track") return <LabTrackingPage bookingId={r.bookingId} />;
      if (p === "/ambulance") return <ComingSoonPage title="Ambulance" />; // was: <AmbulancePage />
      const initialTab = r.tab ?? "patient";
      const initialPatientMode = r.patientMode ?? "login";
      return (
        <LoginPage
          key={`${initialTab}-${initialPatientMode}`}
          initialTab={initialTab}
          initialPatientMode={initialPatientMode}
        />
      );
    }

    // Signed in: each role has its own area (the guard above keeps the URL inside it).
    // Pages inside a dashboard are chosen by the URL, see each dashboard.
    const userRole = (user as any).role;
    if (userRole === "admin") return <AdminPanel />;
    if (userRole === "hospital_admin") return <HospitalAdminPanel />;
    if (userRole === "pharmacy") return <PharmacyDashboard />;
    if (userRole === "front_office") return <FrontOfficeDashboard />;
    if (userRole === "nurse") return <NurseDashboard />;
    if (userRole === "hospital_lab") return <HospitalLabDashboard />;
    if (userRole === "insurance_desk") return <InsuranceDeskDashboard />;
    if (userRole === "lab_admin") return <LabDashboard />;
    if (userRole === "doctor") return <DoctorDashboard />;
    if (userRole === "pharmacy_owner") return <PharmacyOwnerDashboard />;

    // Patient
    if (p === "/patient/hospitals") return <HospitalsPage city={r.city} q={r.q} />;
    if (p === "/patient/hospital") return <HospitalDoctorsPage id={r.id} specialty={r.specialty} />;
    if (p === "/pharmacies") return <ComingSoonPage title="Pharmacies" />; // was: <PharmaciesPage />
    if (p === "/pharmacy/detail") return <PharmacyDetailPage id={r.id} />;
    if (p === "/directory") return <DirectoryPage />;
    if (p === "/labs") return <LabsPage />;
    if (p === "/labs/detail") return <LabDetailPage id={r.id} />;
    if (p === "/labs/track") return <LabTrackingPage bookingId={r.bookingId} />;
    if (p === "/ambulance") return <ComingSoonPage title="Ambulance" />; // was: <AmbulancePage />
    if (p === "/patient/profile") return <ProfilePage />;
    if (p === "/patient/care") return <CareRemindersPage />;
    if (p === "/patient/tokens") return <MyTokensPage />;
    if (p === "/patient/admission") return <MyAdmissionPage />;
    if (p === "/patient/prescriptions") return <MyPrescriptionsPage />;
    if (p === "/patient/track") {
      return (
        <ErrorBoundary fallbackLabel="your queue tracker">
          <TokenTrackerPage sessionId={r.sessionId} tokenNumber={r.tokenNumber} />
        </ErrorBoundary>
      );
    }
    return <PatientHomePage />; // /patient/dashboard
  }

  const isAdmin = (user as any)?.role === "hospital_lab" || (user as any)?.role === "insurance_desk" || user?.role === "admin" || user?.role === "hospital_admin" || user?.role === "pharmacy" || user?.role === "pharmacy_owner" || (user as any)?.role === "nurse" || (user as any)?.role === "front_office";
  // Hide TopNav on login/terms screens (only when signed out) and on staff dashboards.
  const hideTopNav =
    route.path === "/mobile-preview" ||
    isAdmin ||
    user?.role === "doctor" ||
    route.path === "/about" ||
    (!user && (route.path === "/login" || route.path === "/terms" || route.path === "/privacy" || route.path === "/delete-account" || route.path === "/cookies" || route.path === "/hospital-admin/login" || route.path === "/pharmacy/login" || route.path === "/nurse/login" || route.path === "/front-office/login" || route.path === "/pharmacy-owner/login" || route.path === "/pharmacy-owner/register" || route.path === "/lab-admin/login")) ||
    (!!user && route.path === "/terms");

  if (!access.ok) return null; // the layout effect above is redirecting

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {!hideTopNav && <TopNav />}

      {/* Server status loader v2 - small corner spinner while the server wakes up or is unreachable */}
      {(serverStatus === "waking" || serverStatus === "offline") && (
        <div
          className="server-loader-corner fixed right-3 z-50 pointer-events-none flex items-center justify-center w-9 h-9 rounded-full bg-white/90 shadow-sm"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 12px)" }}
          role="status"
          aria-live="polite"
        >
          <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10" stroke="#0D9488" strokeOpacity="0.2" strokeWidth="3" />
            <path d="M22 12a10 10 0 00-10-10" stroke="#0D9488" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <span className="sr-only">Connecting to server</span>
        </div>
      )}
      <main className="flex-1 pb-24 md:pb-8">
        <PullToRefresh onRefresh={refreshFromStorage}>{renderPage()}</PullToRefresh>
      </main>
      <Toaster position="top-right" />
      <PhoneRequestPopup />
      {(!user || user.role === "patient") && route.path !== "/patient/care" && <ChatbotWidget />}
      {route.path !== "/patient/care" && <FloatingAdmissionButton />}
      <BedStatusWatcher />
      <LocationAlwaysPrompt enabled={user?.role === "patient"} />
      <PrescriptionAlert enabled={user?.role === "patient"} />
      <ReviewDialog enabled={user?.role === "patient"} />
      <RecoveryCheckinDialog enabled={user?.role === "patient"} />
      <SelfCheckin enabled={user?.role === "patient"} />
    </div>
  );
}

export default function App() {
  const [splashDone, setSplashDone] = useState(false);
  const [aboutDone, setAboutDone] = useState(() => {
    try {
      const publicPaths = ["/terms", "/privacy", "/delete-account", "/cookies", "/about"];
      if (publicPaths.includes(window.location.pathname)) return true;
      return !!localStorage.getItem("db_user") || !!localStorage.getItem("db_about_seen");
    } catch { return false; }
  });
  useEffect(() => {
    if (splashDone && !aboutDone) {
      try { localStorage.setItem("db_about_seen", "1"); } catch {}
    }
  }, [splashDone, aboutDone]);
  const finishAbout = () => {
    try { localStorage.setItem("db_about_seen", "1"); } catch {}
    setAboutDone(true);
  };
  return (
    <ErrorBoundary fallbackLabel="Doctor Booked">
      {!splashDone && <SplashScreen onDone={() => setSplashDone(true)} />}
      {splashDone && !aboutDone && <AboutPage onContinue={finishAbout} />}
      <QueryClientProvider client={queryClient}>
        <RouterProvider>
          <StoreProvider>
            <ProfileGate><AppRoutes /></ProfileGate>
          </StoreProvider>
        </RouterProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
