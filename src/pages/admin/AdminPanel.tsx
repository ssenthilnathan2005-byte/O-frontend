import ThemeToggle from "@/components/ThemeToggle";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";
import {
  Ambulance,
  BookOpen,
  Building2,
  CalendarCheck,
  Inbox,
  ClipboardList,
  IndianRupee,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  UserCog,
  Users,
  KeyRound,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { enquiries, accessRequests } from "../../api";
import { useStore } from "../../context/StoreContext";
import { useRouter } from "../../router/RouterContext";
import AdminBookings from "./AdminBookings";
import AdminAmbulance from "./AdminAmbulance";
import AdminDashboard from "./AdminDashboard";
import AdminEnquiries from "./AdminEnquiries";
import AdminDeletionRequests from "./AdminDeletionRequests";
import AdminAccessRequests from "./AdminAccessRequests";
import AdminDoctors from "./AdminDoctors";
import AdminHospitals from "./AdminHospitals";
import AdminLabs from "./AdminLabs";
import AdminLabBookings from "./AdminLabBookings";
import AdminBilling from "./AdminBilling";
import AdminPatients from "./AdminPatients";
import AdminPharmacies from "./AdminPharmacies";
import AdminReviews from "./AdminReviews";
import { Star } from "lucide-react";

const NAV_ITEMS = [
  { path: "/super-admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/super-admin/hospitals", label: "Hospitals", icon: Building2 },
  { path: "/super-admin/doctors", label: "Doctors", icon: UserCog },
  { path: "/super-admin/patients", label: "Patients", icon: Users },
  { path: "/super-admin/bookings", label: "Bookings", icon: BookOpen },
  { path: "/super-admin/reviews", label: "Ratings", icon: Star },
  { path: "/super-admin/lab-bookings", label: "Lab Bookings", icon: ClipboardList },
  { path: "/super-admin/billing", label: "Billing", icon: IndianRupee },
  { path: "/super-admin/pharmacies", label: "Pharmacies", icon: Pill },
  { path: "/super-admin/ambulance", label: "Ambulance", icon: Ambulance },
  { path: "/super-admin/labs", label: "Labs", icon: FlaskConical },
  { path: "/super-admin/enquiries", label: "Enquiries", icon: Inbox },
    { path: "/super-admin/deletion-requests", label: "Deletion Requests", icon: Inbox },
  { path: "/super-admin/access-requests", label: "Access Requests", icon: KeyRound },
] as const;

export default function AdminPanel() {
  const { logout } = useStore();
  const { route, navigate } = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  useBodyScrollLock(drawerOpen);

  const [newEnq, setNewEnq] = useState(0);
  useEffect(() => {
    let alive = true;
    const poll = () =>
      enquiries.list("new").then((r) => { if (alive) setNewEnq(r?.counts?.new || 0); }).catch(() => {});
    poll();
    const id = window.setInterval(poll, 60000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  const [newAr, setNewAr] = useState(0);
  useEffect(() => {
    let alive = true;
    const poll = () =>
      accessRequests.list("new").then((r) => { if (alive) setNewAr(r?.counts?.new || 0); }).catch(() => {});
    poll();
    const id = window.setInterval(poll, 60000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  const badge = (path: string) => {
    const n = path === "/super-admin/enquiries" ? newEnq : path === "/super-admin/access-requests" ? newAr : 0;
    return n > 0 ? (
      <span className="ml-auto rounded-full bg-teal-400 px-2 py-0.5 text-[10px] font-bold text-gray-900">{n}</span>
    ) : null;
  };

  function renderContent() {
    switch (route.path) {
      case "/super-admin/reviews":
        return <AdminReviews />;
      case "/super-admin/hospitals":
        return <AdminHospitals />;
      case "/super-admin/doctors":
        return <AdminDoctors />;
      case "/super-admin/patients":
        return <AdminPatients />;
      case "/super-admin/bookings":
        return <AdminBookings />;
      case "/super-admin/lab-bookings":
        return <AdminLabBookings />;
      case "/super-admin/billing":
        return <AdminBilling />;
      case "/super-admin/pharmacies":
        return <AdminPharmacies />;
      case "/super-admin/ambulance":
        return <AdminAmbulance />;
      case "/super-admin/labs":
        return <AdminLabs />;
      case "/super-admin/enquiries":
        return <AdminEnquiries />;
      case "/super-admin/deletion-requests":
        return <AdminDeletionRequests />;
      case "/super-admin/access-requests":
        return <AdminAccessRequests />;
      default:
        return <AdminDashboard />;
    }
  }

  const activeItem =
    NAV_ITEMS.find((item) => item.path === route.path) ?? NAV_ITEMS[0];

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 bg-admin-sidebar text-admin-sidebar-fg flex-col shrink-0">
        <div className="px-6 py-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <img
              src="/assets/Logo.jpg"
              alt="Doctor Booked Logo"
              className="w-9 h-9 rounded-full object-cover bg-white" onError={(e)=>{(e.target as HTMLImageElement).src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%2314b8a6'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='18' font-family='sans-serif'%3EDB%3C/text%3E%3C/svg%3E"; }}
            />
            <div>
              <p className="font-bold text-white text-sm">Doctor Booked</p>
              <p className="text-[10px] text-white/50 uppercase tracking-wider">
                Admin Console
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" data-ocid="admin.panel">
          {NAV_ITEMS.map(({ path, label, icon: Icon }) => {
            const isActive = route.path === path;
            return (
              <button
                key={path}
                type="button"
                onClick={() =>
                  navigate({ path } as Parameters<typeof navigate>[0])
                }
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-white/15 text-white border-l-2 border-teal-400"
                    : "text-white/60 hover:bg-white/8 hover:text-white/90"
                }`}
                data-ocid="admin.link"
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
                {badge(path)}
              </button>
            );
          })}
        </nav>

        <div className="px-3 py-4 border-t border-white/10">
          <ThemeToggle className="w-full mb-2" />
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/60 hover:bg-white/8 hover:text-white transition-colors"
            data-ocid="admin.button"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 bg-admin-sidebar text-white flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <img
            src="/assets/Logo.jpg"
            alt="Doctor Booked Logo"
            className="w-7 h-7 rounded-full object-cover bg-white" onError={(e)=>{(e.target as HTMLImageElement).src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%2314b8a6'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='18' font-family='sans-serif'%3EDB%3C/text%3E%3C/svg%3E"; }}
          />
          <span className="font-bold text-sm">Doctor Booked</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-white/60">{activeItem.label}</span>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="p-2 rounded-lg hover:bg-white/10 transition-colors"
            data-ocid="admin.open_modal_button"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <>
          {/* Backdrop */}
          <button
            type="button"
            aria-label="Close menu"
            className="md:hidden fixed inset-0 z-50 bg-black/50 cursor-default"
            onClick={() => setDrawerOpen(false)}
          />
          {/* Drawer panel */}
          <div className="md:hidden fixed left-0 top-0 bottom-0 w-72 z-50 bg-admin-sidebar flex flex-col overflow-hidden" style={{ height: "100dvh" }}>
            <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/Logo.jpg"
                  alt="Doctor Booked Logo"
                  className="w-9 h-9 rounded-full object-cover bg-white" onError={(e)=>{(e.target as HTMLImageElement).src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%2314b8a6'/%3E%3Ctext x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='18' font-family='sans-serif'%3EDB%3C/text%3E%3C/svg%3E"; }}
                />
                <div>
                  <p className="font-bold text-white text-sm">Doctor Booked</p>
                  <p className="text-[10px] text-white/50 uppercase tracking-wider">
                    Admin Console
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10"
                data-ocid="admin.close_button"
              >
                <X className="w-5 h-5 text-white/70" />
              </button>
            </div>

            <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-3 py-4 space-y-1" data-ocid="admin.panel">
              {NAV_ITEMS.map(({ path, label, icon: Icon }) => {
                const isActive = route.path === path;
                return (
                  <button
                    key={path}
                    type="button"
                    onClick={() => {
                      navigate({ path } as Parameters<typeof navigate>[0]);
                      setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-white/15 text-white border-l-2 border-teal-400"
                        : "text-white/60 hover:bg-white/8 hover:text-white/90"
                    }`}
                    data-ocid="admin.link"
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {label}
                    {badge(path)}
                  </button>
                );
              })}
            </nav>

            <div className="px-3 py-4 border-t border-white/10">
              <ThemeToggle className="w-full mb-2" />
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium text-white/60 hover:bg-white/8 hover:text-white transition-colors"
                data-ocid="admin.button"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            </div>
          </div>
        </>
      )}

      {/* Main content */}
      <main className="flex-1 overflow-auto md:pt-0 pt-14">
        {renderContent()}
      </main>
    </div>
  );
}
