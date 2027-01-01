import AbdmAdminPanel from "../../components/AbdmAdminPanel";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge }   from "@/components/ui/badge";
import { Button }  from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input }   from "@/components/ui/input";
import { Label }   from "@/components/ui/label";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Building2, CheckCircle2, Edit2, ImageIcon, KeyRound, Loader2, Plus, RefreshCw, Trash2, UploadCloud } from "lucide-react";
import { Fragment, useState } from "react";
import { toast }  from "sonner";
import { useStore } from "../../context/StoreContext";
import * as api from "../../api";
import type { Hospital } from "../../api";

// Resolve photo URL — base64 data URLs work as-is; relative paths need Railway prefix
function resolvePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("data:") || url.startsWith("http")) return url;
  const base = (import.meta.env.VITE_API_URL as string || "").replace(/\/api$/, "");
  return base ? `${base}${url}` : url;
}

type EditHospitalForm = { name: string; area: string; address: string; phone: string; };

export default function AdminHospitals() {
  const { hospitals, doctors, addHospital, deleteHospital, deleteDoctor, updateHospitalPhoto, updateHospital } = useStore();
  const [selectedArea, setSelectedArea] = useState<string | null>(null);
  const [addOpen, setAddOpen]             = useState(false);
  const [photoDialogId, setPhotoDialogId] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview]   = useState<string>("");   // what we show in preview
  const [pendingFile, setPendingFile]     = useState<File | null>(null); // file waiting to save
  const [isDragOver, setIsDragOver]       = useState(false);
  const [uploading, setUploading]         = useState(false);
  const [uploaded, setUploaded]           = useState(false);        // confirms save succeeded
  const [form, setForm] = useState({ name: "", area: "", address: "", phone: "", loginId: "", plan: "premium" as "basic" | "premium" });
  const [editHospital, setEditHospital]   = useState<Hospital | null>(null);
  const [editForm, setEditForm]           = useState<EditHospitalForm>({ name: "", area: "", address: "", phone: "" });
  const [loginDialogHospital, setLoginDialogHospital] = useState<Hospital | null>(null);
  const [loginInfo, setLoginInfo] = useState<{ loginId: string | null; hasAdminAccount: boolean; firstLogin: boolean } | null>(null);
  const [loginInfoLoading, setLoginInfoLoading] = useState(false);
  const [newLoginIdInput, setNewLoginIdInput] = useState("");
  const [resetting, setResetting] = useState(false);
  const [setupCode, setSetupCode] = useState("");

  const existingLocations = Array.from(new Set(hospitals.map((x) => (x.area || "").trim()).filter(Boolean))).sort((x, y) => x.localeCompare(y));

  const groupedHospitals: [string, Hospital[]][] = (() => {
    const m = new Map<string, Hospital[]>();
    for (const h of hospitals) {
      const k = (h.area || "").trim() || "No location";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(h);
    }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  })();

  function getDoctorCount(id: string) {
    return doctors.filter(d => d.hospitalId === id).length;
  }

  // ── Add hospital ────────────────────────────────────────────────────────────
  async function handleAdd() {
    if (!form.name || !form.area) { toast.error("Name and location are required"); return; }
    try {
      await addHospital({
        id: `h_${Date.now()}`, name: form.name.trim(), area: form.area.trim(),
        address: form.address, phone: form.phone,
        loginId: form.plan === "basic" ? undefined : (form.loginId.trim() || undefined),
        plan: form.plan,
        doctorCount: 0, rating: 4.0, gradient: "from-slate-400 to-slate-600",
      } as any);
    } catch (err: any) {
      toast.error(err.message || "Failed to add hospital");
      return;
    }
    toast.success(
      form.loginId.trim()
        ? `Hospital "${form.name}" added — share login ID "${form.loginId.trim()}" with their staff`
        : `Hospital "${form.name}" added`
    );
    setForm({ name: "", area: "", address: "", phone: "", loginId: "", plan: "premium" });
    setAddOpen(false);
  }

  // ── Hospital admin login (view / create / reset) ────────────────────────────
  async function openLoginDialog(hospital: Hospital) {
    setLoginDialogHospital(hospital);
    setLoginInfo(null); setSetupCode("");
    setNewLoginIdInput("");
    setLoginInfoLoading(true);
    try {
      const info = await api.hospitals.getAdminInfo(hospital.id);
      setLoginInfo(info);
    } catch (err: any) {
      toast.error(err.message || "Failed to load login info");
    } finally {
      setLoginInfoLoading(false);
    }
  }

  async function handleResetLogin() {
    if (!loginDialogHospital) return;
    setResetting(true);
    try {
      const res = await api.hospitals.resetLogin(loginDialogHospital.id, newLoginIdInput.trim() || undefined);
      setLoginInfo({ loginId: res.loginId, hasAdminAccount: res.hasAdminAccount, firstLogin: true });
      setSetupCode(res.setupCode || "");
      setNewLoginIdInput("");
      toast.success("Hospital staff will need to set a new password on next login");
    } catch (err: any) {
      toast.error(err.message || "Failed to reset login");
    } finally {
      setResetting(false);
    }
  }

  // ── Delete hospital ─────────────────────────────────────────────────────────
  async function handleDelete(id: string) {
    const hospital = hospitals.find(h => h.id === id);
    const isBasic = (hospital?.plan ?? "premium") === "basic";
    const hospitalDoctors = doctors.filter(d => d.hospitalId === id);
    // Premium: doctors are managed from the hospital's own admin login.
    if (!isBasic && hospitalDoctors.length > 0) {
      toast.error("This is a Premium hospital. Its doctors are managed from its own admin login: remove them there first, or switch the plan to Basic.");
      return;
    }
    try {
      // Basic: remove the doctors first, then the hospital.
      if (isBasic) {
        for (const d of hospitalDoctors) await deleteDoctor(d.id);
      }
      await deleteHospital(id, doctors);
      toast.success(
        isBasic && hospitalDoctors.length > 0
          ? `Hospital and its ${hospitalDoctors.length} doctor(s) deleted`
          : "Hospital deleted successfully"
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to delete hospital. Please try again.");
    }
  }

  // ── Open photo dialog ───────────────────────────────────────────────────────
  function openPhotoDialog(hospital: Hospital) {
    setPhotoDialogId(hospital.id);
    // Show existing photo if any
    setPhotoPreview(resolvePhotoUrl(hospital.photoUrl) || "");
    setPendingFile(null);
    setUploaded(false);
  }

  // ── File selected (drag or click) ───────────────────────────────────────────
  function handleFileSelected(file: File) {
    if (!file.type.startsWith("image/")) { toast.error("Please select an image file"); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error("Image must be under 5MB"); return; }
    setPendingFile(file);
    setUploaded(false);
    // Show local preview immediately
    const reader = new FileReader();
    reader.onload = (e) => setPhotoPreview((e.target?.result as string) || "");
    reader.readAsDataURL(file);
  }

  function handleFileDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault(); setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelected(file);
  }

  // ── Save photo — uploads base64 to DB (persistent, survives redeploys) ──────
  async function handleSavePhoto() {
    if (!photoDialogId) return;
    if (!pendingFile && !photoPreview) { toast.error("Please select a photo first"); return; }

    setUploading(true);
    try {
      if (pendingFile) {
        // Convert to base64 and save directly to DB
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload  = (e) => resolve(e.target?.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(pendingFile);
        });
        await updateHospitalPhoto(photoDialogId, base64);
        setUploaded(true);
        toast.success("Photo saved permanently ✓");
        // Close after brief confirmation
        setTimeout(() => {
          setPhotoDialogId(null);
          setPhotoPreview("");
          setPendingFile(null);
          setUploaded(false);
        }, 1200);
      } else {
        // No new file — just close
        setPhotoDialogId(null);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to save photo");
    } finally {
      setUploading(false);
    }
  }

  // ── Edit hospital ───────────────────────────────────────────────────────────
  function openEditHospital(hospital: Hospital) {
    setEditHospital(hospital);
    setEditForm({ name: hospital.name, area: hospital.area, address: hospital.address ?? "", phone: hospital.phone ?? "" });
  }

  async function handleEditHospital() {
    if (!editHospital) return;
    if (!editForm.name || !editForm.area) { toast.error("Name and location are required"); return; }
    await updateHospital(editHospital.id, editForm);
    toast.success("Hospital updated");
    setEditHospital(null);
  }

  // ── Set hospital mode (paid or free) ────────────────────────────────────
  async function handleSetHospitalMode(hospital: Hospital, isFree: boolean) {
    try {
      await updateHospital(hospital.id, { isFree });
      toast.success(`Hospital mode changed to ${isFree ? "Free" : "Paid"}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to update hospital mode");
    }
  }

  return (
    <div className="p-8">
      <AbdmAdminPanel />
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold">Hospital Management</h1>
          <p className="text-muted-foreground mt-1">{hospitals.length} hospitals registered</p>
        </div>
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogTrigger asChild>
            <Button className="flex items-center gap-2" data-ocid="admin.open_modal_button">
              <Plus className="w-4 h-4" /> Add Hospital
            </Button>
          </DialogTrigger>
          <DialogContent data-ocid="admin.dialog">
            <DialogHeader><DialogTitle>Add New Hospital</DialogTitle></DialogHeader>
            <div className="space-y-4 py-2">
              {[
                { label: "Hospital Name *", key: "name", placeholder: "e.g. City General Hospital" },
                { label: "Location / Area *", key: "area", placeholder: "e.g. Downtown" },
                { label: "Full Address", key: "address", placeholder: "e.g. 45 Central Avenue" },
                { label: "Phone", key: "phone", placeholder: "e.g. +91 22 4567 8900" },
              ].map(({ label, key, placeholder }) => (
                <div key={key} className="space-y-1.5">
                  <Label>{label}</Label>{key === "area" && (<datalist id="hospital-locations">{existingLocations.map((l) => (<option key={l} value={l} />))}</datalist>)}
                  <Input placeholder={placeholder} list={key === "area" ? "hospital-locations" : undefined} value={(form as any)[key]}
                    onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                    data-ocid="admin.input" />
                </div>
              ))}
              <div className="space-y-1.5">
                <Label>Plan</Label>
                <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden">
                  <button type="button" onClick={() => setForm(f => ({ ...f, plan: "basic", loginId: "" }))}
                    className={`px-3 py-1.5 text-xs font-medium ${form.plan === "basic" ? "bg-gray-900 text-white" : "bg-white text-gray-500 hover:bg-gray-50"}`}>
                    Basic · ₹8/token
                  </button>
                  <button type="button" onClick={() => setForm(f => ({ ...f, plan: "premium" }))}
                    className={`px-3 py-1.5 text-xs font-medium ${form.plan === "premium" ? "bg-teal-700 text-white" : "bg-white text-gray-500 hover:bg-gray-50"}`}>
                    Premium · ₹15/token
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Basic: Doctor, Front office and Pharmacy logins only (no Hospital Admin login). Premium: also gets the Hospital Admin login. The plan also sets the per-token rate on the Billing page.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label>Hospital Staff Login ID (optional)</Label>
                <Input placeholder="e.g. apollo-chennai" disabled={form.plan === "basic"} value={form.loginId}
                  onChange={e => setForm(f => ({ ...f, loginId: e.target.value }))}
                  data-ocid="admin.input" />
                <p className="text-xs text-muted-foreground">
                  If set, this hospital's staff can log in and manage their own doctors. You can also add this later.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAddOpen(false)} data-ocid="admin.cancel_button">Cancel</Button>
              <Button onClick={handleAdd} data-ocid="admin.submit_button">Add Hospital</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex items-center gap-2 px-1 py-2 text-sm text-muted-foreground bg-muted/30 rounded-lg border border-border/50 mb-4">
        <span>✏️</span>
        <span>Click the edit icon in the Actions column to modify hospital details. Changes are saved immediately. The key icon is the Hospital Admin login (Premium hospitals only).</span>
      </div>

      {/* Table */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <button type="button" onClick={() => setSelectedArea(null)}
          className={`text-left rounded-xl border p-4 bg-card transition ${!selectedArea ? "border-teal-500 ring-1 ring-teal-500" : "border-border hover:border-teal-300"}`}>
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Building2 className="w-4 h-4" /> All locations</div>
          <p className="text-2xl font-bold mt-2">{hospitals.length}</p>
          <p className="text-xs text-muted-foreground">hospitals</p>
        </button>
        {groupedHospitals.map(([area, list]) => (
          <button key={area} type="button" onClick={() => setSelectedArea(area)}
            className={`text-left rounded-xl border p-4 bg-card transition ${selectedArea === area ? "border-teal-500 ring-1 ring-teal-500" : "border-border hover:border-teal-300"}`}>
            <div className="flex items-center gap-2 text-sm text-muted-foreground truncate"><Building2 className="w-4 h-4 shrink-0" /> {area}</div>
            <p className="text-2xl font-bold mt-2">{list.length}</p>
            <p className="text-xs text-muted-foreground">{list.length === 1 ? "hospital" : "hospitals"}</p>
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-border overflow-hidden bg-card" data-ocid="admin.table">
        <Table className="min-w-[1180px]">
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Hospital</TableHead>
              <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground w-[110px]">Location</TableHead>
              <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground w-[220px]">Address</TableHead>
              <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground w-[130px]">Phone</TableHead>
              <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground w-[80px] text-center">Doctors</TableHead>
              <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground w-[210px] text-center">Plan</TableHead>
              <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground w-[130px] text-center">Mode</TableHead>
              <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground w-[200px] text-right"><div>Actions</div><div className="text-[10px] font-normal normal-case tracking-normal text-muted-foreground"><KeyRound className="inline w-3 h-3" /> = Hospital Admin login</div></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groupedHospitals.filter(([area]) => !selectedArea || area === selectedArea).map(([area, list]) => (
              <Fragment key={area}>
                {list.map((hospital, idx) => (
              <TableRow key={hospital.id} className="hover:bg-muted/30" data-ocid={`admin.item.${idx + 1}`}>
                <TableCell className="px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Show actual photo thumbnail if available */}
                    {resolvePhotoUrl(hospital.photoUrl) ? (
                      <img
                        src={resolvePhotoUrl(hospital.photoUrl)!}
                        alt={hospital.name}
                        className="w-8 h-8 rounded-lg object-cover shrink-0"
                        onError={e => {
                          (e.target as HTMLImageElement).style.display = "none";
                          (e.target as HTMLImageElement).nextElementSibling?.removeAttribute("style");
                        }}
                      />
                    ) : null}
                    <div
                      className={`w-8 h-8 rounded-lg bg-gradient-to-br ${hospital.gradient} flex items-center justify-center shrink-0`}
                      style={{ display: resolvePhotoUrl(hospital.photoUrl) ? "none" : "" }}
                    >
                      <Building2 className="w-4 h-4 text-white" />
                    </div>
                    <span className="font-medium truncate max-w-[220px]" title={hospital.name}>{hospital.name}</span>
                  </div>
                </TableCell>
                <TableCell className="px-4 py-3 text-muted-foreground whitespace-nowrap">{hospital.area}</TableCell>
                <TableCell className="px-4 py-3 text-muted-foreground text-sm"><div className="max-w-[200px] truncate" title={hospital.address ?? ""}>{hospital.address || "—"}</div></TableCell>
                <TableCell className="px-4 py-3 text-muted-foreground text-sm whitespace-nowrap tabular-nums">{hospital.phone || "—"}</TableCell>
                <TableCell className="px-4 py-3 text-center">
                  <Badge variant="secondary">{getDoctorCount(hospital.id)}</Badge>
                </TableCell>
                <TableCell className="px-4 py-3 text-center">
                  <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden">
                    <button type="button"
                      onClick={() => { if (hospital.plan === "basic") return; updateHospital(hospital.id, { plan: "basic" }).then(() => toast.success("Plan changed to Basic ₹8")).catch((e: any) => toast.error(e.message || "Failed to change plan")); }}
                      className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap min-w-[76px] transition-colors ${(hospital.plan ?? "premium") === "basic" ? "bg-gray-900 text-white" : "bg-white text-gray-500 hover:bg-gray-50"}`}>
                      Basic ₹8
                    </button>
                    <button type="button"
                      onClick={() => { if (hospital.plan === "premium") return; updateHospital(hospital.id, { plan: "premium" }).then(() => toast.success("Plan changed to Premium ₹15")).catch((e: any) => toast.error(e.message || "Failed to change plan")); }}
                      className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap min-w-[96px] transition-colors ${(hospital.plan ?? "premium") === "premium" ? "bg-teal-700 text-white" : "bg-white text-gray-500 hover:bg-gray-50"}`}>
                      Premium ₹15
                    </button>
                  </div>
                </TableCell>
                <TableCell className="px-4 py-3 text-center">
                  <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden" data-ocid="admin.hospital_mode_toggle">
                    <button
                      type="button"
                      onClick={() => handleSetHospitalMode(hospital, false)}
                      className={`px-3 py-1.5 text-xs font-medium min-w-[52px] transition-colors ${
                        !hospital.isFree
                          ? "bg-gray-900 text-white"
                          : "bg-white text-gray-500 hover:bg-gray-50"
                      }`}
                    >
                      Paid
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetHospitalMode(hospital, true)}
                      className={`px-3 py-1.5 text-xs font-medium min-w-[52px] transition-colors ${
                        hospital.isFree
                          ? "bg-teal-700 text-white"
                          : "bg-white text-gray-500 hover:bg-gray-50"
                      }`}
                    >
                      Free
                    </button>
                  </div>
                </TableCell>
                <TableCell className="px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <Button variant="ghost" size="icon" className="size-8" title="Edit hospital" aria-label="Edit hospital" onClick={() => openEditHospital(hospital)} data-ocid="admin.edit_button">
                      <Edit2 className="w-4 h-4" />
                    </Button>
                    {/* hide Login for Basic: Basic hospitals are not provided with a Hospital Admin account.
                        An empty slot keeps the remaining icons aligned across rows. */}
                    {(hospital.plan ?? "premium") !== "basic" ? (
                      <Button variant="ghost" size="icon" className="size-8" title="Hospital Admin login" aria-label="Hospital Admin login" onClick={() => openLoginDialog(hospital)} data-ocid="admin.button">
                        <KeyRound className="w-4 h-4" />
                      </Button>
                    ) : (
                      <span className="size-8 shrink-0" aria-hidden="true" />
                    )}
                    <Button variant="ghost" size="icon" className="size-8" title={resolvePhotoUrl(hospital.photoUrl) ? "Change photo" : "Add photo"} aria-label={resolvePhotoUrl(hospital.photoUrl) ? "Change photo" : "Add photo"} onClick={() => openPhotoDialog(hospital)} data-ocid="admin.button">
                      <ImageIcon className="w-4 h-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-8 text-destructive hover:text-destructive" title="Delete hospital" aria-label="Delete hospital" data-ocid="admin.delete_button">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent data-ocid="admin.dialog">
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete Hospital</AlertDialogTitle>
                          <AlertDialogDescription>
                            Are you sure you want to delete <strong>{hospital.name}</strong>?
                            {(hospital.plan ?? "premium") === "basic" && getDoctorCount(hospital.id) > 0
                              ? ` This will also delete its ${getDoctorCount(hospital.id)} doctor(s) and their bookings.`
                              : ""}{" "}
                            This action cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel data-ocid="admin.cancel_button">Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(hospital.id)}
                            className="bg-destructive hover:bg-destructive/90" data-ocid="admin.confirm_button">
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editHospital} onOpenChange={open => !open && setEditHospital(null)}>
        <DialogContent data-ocid="admin.dialog">
          <DialogHeader><DialogTitle>Edit Hospital: {editHospital?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            {[
              { label: "Hospital Name *", key: "name", placeholder: "e.g. City General Hospital" },
              { label: "Location / Area *", key: "area", placeholder: "e.g. Downtown" },
              { label: "Full Address", key: "address", placeholder: "e.g. 45 Central Avenue" },
              { label: "Phone", key: "phone", placeholder: "e.g. +91 22 4567 8900" },
            ].map(({ label, key, placeholder }) => (
              <div key={key} className="space-y-1.5">
                <Label>{label}</Label>{key === "area" && (<datalist id="hospital-locations">{existingLocations.map((l) => (<option key={l} value={l} />))}</datalist>)}
                <Input placeholder={placeholder} list={key === "area" ? "hospital-locations" : undefined} value={(editForm as any)[key]}
                  onChange={e => setEditForm(f => ({ ...f, [key]: e.target.value }))}
                  data-ocid="admin.input" />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditHospital(null)} data-ocid="admin.cancel_button">Cancel</Button>
            <Button onClick={handleEditHospital} data-ocid="admin.save_button">Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Photo Dialog */}
      <Dialog open={!!photoDialogId} onOpenChange={open => { if (!open) { setPhotoDialogId(null); setPhotoPreview(""); setPendingFile(null); setUploaded(false); } }}>
        <DialogContent data-ocid="admin.dialog">
          <DialogHeader><DialogTitle>Manage Hospital Photo</DialogTitle></DialogHeader>
          <div className="space-y-4">

            {/* Preview — shows existing OR newly selected photo */}
            {photoPreview ? (
              <div className="relative">
                <img
                  src={photoPreview}
                  alt="Hospital preview"
                  className="w-full h-44 object-cover rounded-xl border border-border"
                  onError={() => setPhotoPreview("")}
                />
                {uploaded && (
                  <div className="absolute top-2 right-2 bg-green-500 text-white text-xs font-semibold px-2 py-1 rounded-full flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Saved
                  </div>
                )}
                {pendingFile && !uploaded && (
                  <div className="absolute top-2 right-2 bg-amber-500 text-white text-xs font-semibold px-2 py-1 rounded-full">
                    New — not saved yet
                  </div>
                )}
              </div>
            ) : (
              <div className="w-full h-20 rounded-xl border border-dashed border-border bg-muted/20 flex items-center justify-center text-muted-foreground text-sm">
                No photo uploaded yet
              </div>
            )}

            {/* Drop zone */}
            <label
              htmlFor="hospital-photo-upload"
              onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleFileDrop}
              data-ocid="admin.dropzone"
              className={`flex flex-col items-center justify-center gap-2 w-full rounded-lg border-2 border-dashed cursor-pointer transition-colors py-6 px-4 ${
                isDragOver
                  ? "border-primary bg-primary/10"
                  : "border-muted-foreground/30 bg-muted/30 hover:border-primary/60 hover:bg-muted/50"
              }`}
            >
              <UploadCloud className={`w-7 h-7 ${isDragOver ? "text-primary" : "text-muted-foreground"}`} />
              {pendingFile ? (
                <p className="text-sm font-medium text-foreground text-center break-all">{pendingFile.name}</p>
              ) : (
                <>
                  <p className="text-sm font-medium text-foreground">Drop image here</p>
                  <p className="text-xs text-muted-foreground">or click to browse · Max 5MB</p>
                </>
              )}
              <input id="hospital-photo-upload" type="file" accept="image/*" className="sr-only"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleFileSelected(f); }} />
            </label>

            <p className="text-xs text-teal-600 bg-teal-50 rounded-lg px-3 py-2 border border-teal-100">
              📌 Photo is stored permanently in the database — it will not disappear after server restarts or redeploys.
            </p>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setPhotoDialogId(null); setPhotoPreview(""); setPendingFile(null); setUploaded(false); }}
              data-ocid="admin.cancel_button">
              Cancel
            </Button>
            <Button onClick={handleSavePhoto} disabled={uploading || !pendingFile} data-ocid="admin.save_button"
              className="bg-teal-700 hover:bg-teal-800 text-white">
              {uploading
                ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving...</>
                : uploaded
                  ? <><CheckCircle2 className="w-4 h-4 mr-2" />Saved!</>
                  : "Save Photo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Hospital Staff Login Dialog */}
      <Dialog open={!!loginDialogHospital} onOpenChange={open => { if (!open) { setLoginDialogHospital(null); setLoginInfo(null); setSetupCode(""); setNewLoginIdInput(""); } }}>
        <DialogContent data-ocid="admin.dialog">
          <DialogHeader><DialogTitle>Hospital Admin Login: {loginDialogHospital?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            {loginInfoLoading ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading...
              </div>
            ) : loginInfo?.loginId ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-teal-200 bg-teal-50 p-3">
                  <p className="text-xs font-semibold text-teal-600 mb-1">Login ID</p>
                  <code className="text-sm font-bold text-teal-700">{loginInfo.loginId}</code>
                  <p className="text-xs text-teal-700 mt-2">
                    {loginInfo.firstLogin
                      ? "This hospital hasn't set a password yet — share this login ID with them; they'll set their own password on first login."
                      : "This hospital's staff have already set their password."}
                  </p>
                </div>
                {setupCode && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
                    <p className="text-xs font-semibold text-amber-700 mb-1">Setup code (shown once, valid 3 days)</p>
                    <code className="text-lg font-bold text-amber-800 select-all">{setupCode}</code>
                  </div>
                )}
                <div className="space-y-1.5 pt-2 border-t border-border">
                  <Label>Reset login (forces a new password to be set)</Label>
                  <Input placeholder="New login ID (optional — leave blank to keep current)"
                    value={newLoginIdInput} onChange={e => setNewLoginIdInput(e.target.value)} />
                  <Button variant="outline" size="sm" className="mt-1" onClick={handleResetLogin} disabled={resetting}>
                    {resetting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                    Reset Login
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  No staff login set up for this hospital yet. Create one below.
                </p>
                <div className="space-y-1.5">
                  <Label>Login ID</Label>
                  <Input placeholder="e.g. apollo-chennai" value={newLoginIdInput}
                    onChange={e => setNewLoginIdInput(e.target.value)} />
                </div>
                <Button onClick={handleResetLogin} disabled={resetting || !newLoginIdInput.trim()}>
                  {resetting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Create Login
                </Button>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLoginDialogHospital(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
