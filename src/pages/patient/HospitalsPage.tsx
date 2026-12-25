import { Input } from "@/components/ui/input";
import { ChevronLeft, MapPin, Search, Users, Navigation, Loader2, XCircle, HeartPulse, Baby, Bone, Brain, Eye, Ear, Smile, Stethoscope, BriefcaseMedical, Sparkles, Flower2, Droplets, Droplet, Activity, Wind, Ribbon, Scan, Microscope, Scissors, Syringe, Dumbbell, Salad, Moon, Siren, Bug, ShieldPlus, Hand, Footprints, Accessibility, Star } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Fragment, useState } from "react";
import { useStore } from "../../context/StoreContext";
import { useRouter } from "../../router/RouterContext";
import HospitalMapModal from "../../components/hospital/HospitalMapModal";
import SmartFinder from "../../components/SmartFinder";
import DirectorySection from "../../components/DirectorySection";
import { matchSymptom } from "../../lib/symptomFinder";
import { useNearMe } from "../../hooks/useNearMe";

function resolvePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  if (url.startsWith("http")) return url;
  const base = (import.meta.env.VITE_API_URL as string || "").replace(/\/api$/, "");
  return base ? `${base}${url}` : url;
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

function norm(s: string | null | undefined): string { return (s || "").trim().toLowerCase(); }

// Average of real patient reviews (backend: reviewRating). Null when the hospital has no reviews yet.
const ratingOf = (h: object): number | null => {
  const v = (h as { reviewRating?: number | null }).reviewRating;
  return v != null && Number(v) > 0 ? Number(v) : null;
};
const TYPE_LABELS: Record<string, string> = { general: "General Hospital", eye: "Eye Hospital", ent: "ENT Hospital", dental: "Dental Clinic", pediatrics: "Children's Hospital", gynecology: "Women's Hospital", orthopedics: "Orthopedic Hospital", dermatology: "Skin Clinic", cardiology: "Heart Hospital", diabetology: "Diabetes Centre", clinic: "Clinic" };
const typeOf = (h: any): string => h?.hospitalType || "general";

// To give a NEW specialty its own icon, add one line to SPEC_ICONS (keywords are lowercase, any part of the name).
// Specialties not listed still appear automatically with a stethoscope and their own colour.
const SPEC_ICONS: Array<[RegExp, any, string, string]> = [
  [/ortho|bone|joint|spine/, Bone, "bg-blue-100", "text-blue-600"],
  [/cardi|heart/, HeartPulse, "bg-red-100", "text-red-500"],
  [/neuro|brain|psychiat|psycholog|mental/, Brain, "bg-purple-100", "text-purple-600"],
  [/pediat|paediat|child|neonat/, Baby, "bg-teal-100", "text-teal-600"],
  [/ophthal|eye|optom/, Eye, "bg-cyan-100", "text-cyan-600"],
  [/\bent\b|otolaryn|\bear\b|nose|throat/, Ear, "bg-indigo-100", "text-indigo-600"],
  [/dent|oral|maxillo/, Smile, "bg-sky-100", "text-sky-600"],
  [/derma|skin|cosmet|trichol|hair/, Sparkles, "bg-orange-100", "text-orange-500"],
  [/gyn|obst|maternity|women|fertil/, Flower2, "bg-rose-100", "text-rose-500"],
  [/urolog|nephro|kidney/, Droplets, "bg-emerald-100", "text-emerald-600"],
  [/gastro|hepat|liver|digest|colorect/, Activity, "bg-amber-100", "text-amber-600"],
  [/pulmon|chest|respir|asthma|lung/, Wind, "bg-sky-100", "text-sky-600"],
  [/onco|cancer/, Ribbon, "bg-pink-100", "text-pink-600"],
  [/radiolog|imaging|x-ray|scan/, Scan, "bg-slate-100", "text-slate-600"],
  [/patholog|microbio/, Microscope, "bg-violet-100", "text-violet-600"],
  [/endocrin|diabet|thyroid/, Droplet, "bg-blue-100", "text-blue-600"],
  [/vascular|hemat|blood/, Droplet, "bg-red-100", "text-red-600"],
  [/surg/, Scissors, "bg-rose-100", "text-rose-600"],
  [/anesth|anaesth|pain/, Syringe, "bg-lime-100", "text-lime-700"],
  [/physio|rehab|sports/, Dumbbell, "bg-lime-100", "text-lime-700"],
  [/nutrition|dietic|diet/, Salad, "bg-green-100", "text-green-600"],
  [/sleep/, Moon, "bg-indigo-100", "text-indigo-600"],
  [/emergency|critical|icu|trauma/, Siren, "bg-red-100", "text-red-600"],
  [/infect|fever|virolog/, Bug, "bg-orange-100", "text-orange-600"],
  [/allerg|immun/, ShieldPlus, "bg-teal-100", "text-teal-600"],
  [/rheum|arthr/, Hand, "bg-amber-100", "text-amber-600"],
  [/podiat|foot/, Footprints, "bg-stone-100", "text-stone-600"],
  [/geriat|elder/, Accessibility, "bg-slate-100", "text-slate-600"],
  [/general medicine|physician|internal/, BriefcaseMedical, "bg-teal-100", "text-teal-700"],
  [/general practi|family|\bgp\b/, Stethoscope, "bg-emerald-100", "text-emerald-700"],
];
const FALLBACK_COLORS: Array<[string, string]> = [
  ["bg-teal-100", "text-teal-700"], ["bg-blue-100", "text-blue-600"], ["bg-purple-100", "text-purple-600"],
  ["bg-rose-100", "text-rose-600"], ["bg-amber-100", "text-amber-600"], ["bg-emerald-100", "text-emerald-600"],
  ["bg-cyan-100", "text-cyan-600"], ["bg-indigo-100", "text-indigo-600"],
];
function specIcon(sp: string) {
  const x = sp.toLowerCase();
  for (const [re, Icon, tile, color] of SPEC_ICONS) if (re.test(x)) return { Icon, tile, color };
  let h = 0;
  for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) >>> 0;
  const [tile, color] = FALLBACK_COLORS[h % FALLBACK_COLORS.length];
  return { Icon: Stethoscope, tile, color };
}

export default function HospitalsPage({ city, q }: { city?: string; q?: string }) {
  const [mode, setMode] = useState<"hospitals" | "specialty">(q === "@doctors" ? "specialty" : "hospitals");
  const [search, setSearch] = useState(q === "@doctors" ? "" : (q ?? ""));
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const { navigate, goBack } = useRouter();
  const { hospitals, doctors } = useStore();
  const [mapHospital, setMapHospital] = useState<(typeof hospitals)[0] | null>(null);

  const { state: nearState, locate, clear, sorted: sortedByDistance } = useNearMe(hospitals);

  const baseList = sortedByDistance ?? hospitals;
  const cityScoped0 = city ? baseList.filter((h) => norm(h.area) === norm(city)) : baseList;
  const typeList = Array.from(new Set(cityScoped0.map((h) => typeOf(h))));
  const cityScoped = typeFilter === "all" ? cityScoped0 : cityScoped0.filter((h) => typeOf(h) === typeFilter);

  const hasSpec = (hid: string) => (doctors as any[]).some((d) => d.hospitalId === hid && norm(d.specialty).includes(norm(search)));
  const matchCount = (hid: string) => (doctors as any[]).filter((d) => d.hospitalId === hid && norm(d.specialty).includes(norm(search))).length;
  const filtered = cityScoped.filter(
    (h) =>
      mode === "specialty" ? hasSpec(h.id) : h.name.toLowerCase().includes(search.toLowerCase()) ||
      h.area.toLowerCase().includes(search.toLowerCase()),
  );

  const isNearMeActive = nearState.status === "done";
  // One search box: hospital names and areas work as before; other words are treated as a health problem.
  const typed = search.trim();
  const match = matchSymptom(typed);
  // Typing the start of a hospital or area name keeps the normal hospital list.
  const nameHit = filtered.some((h) => `${h.name} ${h.area}`.toLowerCase().split(/\s+/).some((w) => w.startsWith(typed.toLowerCase())));
  const finderOn = mode === "hospitals" && typed.length >= 3 && !nameHit && (match.known || filtered.length === 0);
  const showSpecGrid = mode === "specialty" && !search.trim();

  const keyOf = (h: { area: string }) => norm(h.area) || "other";
  const groupLabel = new Map<string, string>();
  const groupCount = new Map<string, number>();
  for (const h of filtered) {
    const k = keyOf(h);
    if (!groupLabel.has(k)) groupLabel.set(k, (h.area || "").trim() || "Other");
    groupCount.set(k, (groupCount.get(k) ?? 0) + 1);
  }
  const ordered = isNearMeActive
    ? filtered
    : [...filtered].sort((x, y) => (groupLabel.get(keyOf(x)) as string).localeCompare(groupLabel.get(keyOf(y)) as string));

  return (
    <div className="max-w-7xl mx-auto px-4 pt-4 pb-28 md:pb-8">

      {mapHospital && (
        <HospitalMapModal
          hospital={{ name: mapHospital.name, area: mapHospital.area, address: (mapHospital as any).address }}
          onClose={() => setMapHospital(null)}
        />
      )}

      {/* Header band (matches the patient home page) */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-teal-800 via-teal-700 to-teal-600 px-4 pt-4 pb-5 text-white shadow-sm">
        <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-teal-300/10 pointer-events-none" />
        <button type="button" onClick={goBack} className="relative flex items-center gap-1 text-sm font-medium text-teal-50 hover:text-white transition-colors -ml-1 mb-3" data-ocid="hospitals.back_button">
          <ChevronLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="relative text-2xl font-extrabold leading-tight">
          {city ? `Hospitals in ${city}` : "Find a Hospital"}
        </h1>
        <p className="relative text-sm text-teal-50 mt-1">
          {isNearMeActive
            ? "Showing hospitals within 10 km of your location"
            : city
            ? `${cityScoped.length} hospital${cityScoped.length === 1 ? "" : "s"} available for booking`
            : "Search and book appointments at top hospitals near you"}
        </p>

        <div className="relative flex gap-2 mt-4">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
            <Input className="h-11 pl-10 pr-9 rounded-xl bg-white border-0 text-base text-gray-900 shadow-md placeholder:text-gray-400" placeholder={mode === "specialty" ? "Search specialty, e.g. Cardiology..." : "Hospital, city or symptom"} value={search} onChange={(e) => setSearch(e.target.value)} data-ocid="hospitals.search_input" />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-gray-600">
                <XCircle className="w-4 h-4" />
              </button>
            )}
          </div>

          {isNearMeActive ? (
            <button type="button" onClick={clear} className="shrink-0 h-11 flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-white text-teal-800 text-sm font-semibold shadow-md active:scale-95 transition-transform whitespace-nowrap" data-ocid="hospitals.near_me_clear">
              <XCircle className="w-4 h-4" />
              <span className="sm:hidden">Clear</span>
              <span className="hidden sm:inline">Clear Near Me</span>
            </button>
          ) : (
            <button type="button" onClick={locate} disabled={nearState.status === "loading"} className="shrink-0 h-11 flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-white/15 border border-white/30 text-white text-sm font-semibold hover:bg-white/25 active:scale-95 transition-all whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed" data-ocid="hospitals.near_me_button">
              {nearState.status === "loading" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
              <span className="sm:hidden">{nearState.status === "loading" ? "Locating…" : "Near me"}</span>
              <span className="hidden sm:inline">{nearState.status === "loading" ? "Locating…" : "Hospitals Near Me"}</span>
            </button>
          )}
        </div>

        <AnimatePresence>
          {nearState.status === "denied" && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="relative mt-3 px-4 py-2.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-600 flex items-center gap-2">
              <XCircle className="w-4 h-4 flex-shrink-0" />
              Location access was denied. Please allow location in your browser and try again.
            </motion.div>
          )}
          {nearState.status === "unsupported" && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="relative mt-3 px-4 py-2.5 bg-yellow-50 border border-yellow-200 rounded-xl text-sm text-yellow-700 flex items-center gap-2">
              <XCircle className="w-4 h-4 flex-shrink-0" />
              Your browser doesn't support location. Try Chrome or Safari.
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-5 inline-flex rounded-full border border-gray-200 bg-white p-1 text-sm font-medium">
        <button type="button" onClick={() => { setMode("hospitals"); setSearch(""); }} className={"px-4 py-1.5 rounded-full " + (mode === "hospitals" ? "bg-teal-700 text-white" : "text-gray-600")}>Hospitals</button>
        <button type="button" onClick={() => { setMode("specialty"); setSearch(""); }} className={"px-4 py-1.5 rounded-full " + (mode === "specialty" ? "bg-teal-700 text-white" : "text-gray-600")}>Doctors by specialty</button>
      </div>

      <button type="button" onClick={() => navigate({ path: "/patient/directory" })} className="mt-3 block text-sm font-semibold text-teal-700 underline">
        See all hospitals in Tamil Nadu
      </button>

      {finderOn && <SmartFinder query={typed} hospitals={cityScoped} />}

      {showSpecGrid && (() => {
        const spCounts = new Map<string, number>();
        for (const d of doctors as any[]) {
          const sp = (d.specialty || "").trim();
          if (sp) spCounts.set(sp, (spCounts.get(sp) ?? 0) + 1);
        }
        const spList = Array.from(spCounts.keys()).sort((a, b) => a.localeCompare(b));
        return (
          <div className="mt-5">
            <h2 className="text-lg font-bold text-gray-900 mb-3">Doctor Specialities</h2>
            {spList.length === 0 ? (
              <p className="text-sm text-gray-500 py-8 text-center">No specialities available yet</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {spList.map((sp) => {
                  const { Icon, tile, color } = specIcon(sp);
                  return (
                    <button key={sp} type="button" onClick={() => setSearch(sp)} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col items-center gap-3 hover:shadow-md active:scale-[0.98] transition-all" data-ocid={`hospitals.specialty.${sp}`}>
                      <div className={"w-16 h-16 rounded-2xl flex items-center justify-center " + tile}>
                        <Icon className={"w-8 h-8 " + color} />
                      </div>
                      <span className="text-sm font-medium text-gray-800 text-center leading-tight">{sp}</span>
                      <span className="text-xs text-gray-500">{spCounts.get(sp)} {spCounts.get(sp) === 1 ? "doctor" : "doctors"}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {mode === "hospitals" && !city && !isNearMeActive && !finderOn && (() => {
        const cityCounts = new Map<string, number>();
        for (const h of hospitals) {
          const c = (h.area || "").trim();
          if (!c) continue;
          cityCounts.set(c, (cityCounts.get(c) ?? 0) + 1);
        }
        const cityList = Array.from(cityCounts.keys()).sort((a, b) => a.localeCompare(b));
        if (cityList.length === 0) return null;
        return (
          <div className="mt-5">
            <h2 className="text-xs font-semibold text-gray-500 mb-2 tracking-wide uppercase">Available Cities</h2>
            <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {cityList.map((c) => {
                const active = norm(search) === norm(c);
                return (
                  <button key={c} type="button" onClick={() => navigate({ path: "/patient/hospitals", city: c })} className={"shrink-0 flex items-center gap-1.5 text-sm font-medium px-3.5 py-2 rounded-full border transition-colors " + (active ? "bg-teal-700 text-white border-teal-700" : "bg-white text-gray-700 border-gray-200 hover:border-teal-300")} data-ocid={`hospitals.city_chip.${c}`}>
                    <MapPin className={"w-3.5 h-3.5 " + (active ? "text-teal-100" : "text-gray-500")} />
                    {c}
                    <span className={"text-xs " + (active ? "text-teal-100" : "text-gray-500")}>{cityCounts.get(c)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {!showSpecGrid && !finderOn && typeList.length > 1 && (
        <div className="mt-4 flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {["all", ...typeList].map((tp) => (
            <button key={tp} type="button" onClick={() => setTypeFilter(tp)} className={"shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors " + (typeFilter === tp ? "bg-teal-700 text-white border-teal-700" : "bg-white text-gray-600 border-gray-200")}>
              {tp === "all" ? "All" : TYPE_LABELS[tp] || tp}
            </button>
          ))}
        </div>
      )}

      {mode === "specialty" && !showSpecGrid && (
        <button type="button" onClick={() => setSearch("")} className="mt-5 flex items-center gap-1 text-sm font-semibold text-teal-700 hover:text-teal-800">
          <ChevronLeft className="w-4 h-4" />
          All specialties
        </button>
      )}
      {!showSpecGrid && !finderOn && <p className="mt-3 mb-3 text-sm text-gray-500" aria-live="polite">
        <span className="font-semibold text-gray-800">{filtered.length}</span> hospital{filtered.length === 1 ? "" : "s"} found{search.trim() ? ` for "${search.trim()}"` : ""}
      </p>}

      {showSpecGrid || finderOn ? null : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-500" data-ocid="hospitals.empty_state">
          <Search className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-lg font-medium">No hospitals found</p>
          <p className="text-sm">
            {isNearMeActive ? "No hospitals found within 10 km of your location" : city ? "No hospitals are currently available in this area. Try a nearby city or search by name." : "Try a different name or area"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ordered.map((hospital, idx) => {
            const docCount = doctors.filter((d) => d.hospitalId === hospital.id).length;
            const photoUrl = resolvePhotoUrl(hospital.photoUrl);
            const distKm = (hospital as any).distanceKm as number | null | undefined;
            const showHead = !isNearMeActive && (idx === 0 || keyOf(ordered[idx - 1]) !== keyOf(hospital));
            const openHospital = () => navigate({ path: "/patient/hospital", id: hospital.id });

            return (
              <Fragment key={hospital.id}>
                {showHead && (
                  <div className="col-span-full flex items-center gap-2 pt-1">
                    <MapPin className="w-4 h-4 text-teal-600" />
                    <h2 className="text-base font-semibold text-gray-800">{groupLabel.get(keyOf(hospital))}</h2>
                    <span className="text-xs text-gray-500">({groupCount.get(keyOf(hospital))})</span>
                  </div>
                )}
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(idx, 8) * 0.04 }} data-ocid={`hospitals.item.${idx + 1}`}>
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 hover:shadow-md transition-shadow">
                    <div className="flex gap-3 cursor-pointer" onClick={openHospital}>
                      {photoUrl ? (
                        <div className="w-20 h-20 shrink-0 rounded-xl bg-cover bg-center border border-gray-100" style={{ backgroundImage: `url(${photoUrl})` }} />
                      ) : (
                        <div className={`w-20 h-20 shrink-0 rounded-xl bg-gradient-to-br ${hospital.gradient} flex items-center justify-center text-white text-2xl font-bold`}>
                          {(hospital.name || "H").trim().charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="font-semibold text-gray-900 text-[15px] leading-snug truncate">{hospital.name}</p>
                          {ratingOf(hospital) !== null && (
                            <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-xs font-semibold text-amber-700">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                              {ratingOf(hospital)!.toFixed(1)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5 truncate">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{hospital.area}</span>
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          <span className="flex items-center gap-1 bg-teal-50 text-teal-700 text-xs font-medium px-2 py-0.5 rounded-full">
                            <Users className="w-3 h-3" />
                            {mode === "specialty" && search.trim() ? `${matchCount(hospital.id)} ${search.trim()}` : `${docCount} Doctors`}
                          </span>
                          {typeOf(hospital) !== "general" && (
                            <span className="bg-gray-100 text-gray-600 text-[11px] font-medium px-2 py-0.5 rounded-full">{TYPE_LABELS[typeOf(hospital)] || typeOf(hospital)}</span>
                          )}
                          {isNearMeActive && (
                            <span className={`flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${distKm != null ? "bg-teal-700 text-white" : "bg-gray-100 text-gray-500"}`}>
                              <Navigation className="w-3 h-3" />
                              {distKm != null ? formatDistance(distKm) : "No GPS"}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {mode === "specialty" && search.trim() && (
                      <div className="mt-3 space-y-1.5">
                        {(doctors as any[]).filter((d) => d.hospitalId === hospital.id && norm(d.specialty).includes(norm(search))).slice(0, 4).map((d) => (
                          <button key={d.id} type="button" onClick={openHospital} className="w-full flex items-center justify-between text-left text-sm bg-gray-50 hover:bg-teal-50 rounded-lg px-3 py-1.5 transition-colors">
                            <span className="truncate text-gray-800 font-medium">{d.name}</span>
                            <span className="text-xs text-teal-700 shrink-0 ml-2">{d.specialty}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2 mt-3">
                      <button type="button" title="View on map" onClick={(e) => { e.stopPropagation(); setMapHospital(hospital); }} className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 text-teal-700 text-sm font-semibold py-2 hover:bg-teal-50 active:scale-[0.98] transition-all">
                        <MapPin className="w-4 h-4" />
                        Map
                      </button>
                      <button type="button" onClick={openHospital} className="flex-1 rounded-xl bg-teal-700 text-white text-sm font-semibold py-2 hover:bg-teal-800 active:scale-[0.98] transition-all">
                        View doctors
                      </button>
                    </div>
                  </div>
                </motion.div>
              </Fragment>
            );
          })}
        </div>
      )}

      {mode === "hospitals" && !(finderOn && match.known) && (
        <DirectorySection query={isNearMeActive ? "" : typed || city || ""} coords={isNearMeActive ? { lat: (nearState as any).lat, lng: (nearState as any).lng } : null} />
      )}
    </div>
  );
}
