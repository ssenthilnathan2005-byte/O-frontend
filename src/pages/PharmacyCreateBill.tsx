import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, Receipt, Trash2 } from "lucide-react";
import { getToken } from "@/api";
import { useStore } from "../context/StoreContext";
import StockSearchSelect from "@/components/StockSearchSelect";
import { showInvoicePopup } from "@/lib/printInvoice";
import RoundOffToggle from "@/components/RoundOffToggle";
import { roundToRupee } from "@/lib/roundOff";

// pharmacy-create-bill-v1: walk-in customers with an outside or old prescription
const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
const RS = "\u20b9";
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const inr = (n: number) => RS + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

interface StockItem { id: string; name: string; unit: string; quantity: number; pack_size: number; selling_price?: number | null; med_category?: string | null; pack_unit?: string | null }
interface Line { key: number; manual: boolean; itemId: string; name: string; qty: string; price: string }
interface RecentBill { id: string; billNo: number | null; customerName: string; total: number; paymentMode: string | null; at: string | null; notes: string }

// Same stock rules as the Prescriptions tab: tablets/capsules are sold per tablet, everything else per pack.
const LIQUID_RE = /bottle|vial|syrup|tonic|suspension|elixir|drops|liquid|ointment|cream|lotion/i;
const isPack = (st?: StockItem): boolean => {
  if (!st) return false;
  if (st.med_category) return st.med_category !== "Tablet" && st.med_category !== "Capsule";
  return LIQUID_RE.test([st.unit, st.name].filter(Boolean).join(" "));
};
const packOf = (st?: StockItem) => Number(st?.pack_size) || 1;
const PACK_BY_CAT: Record<string, string> = { "Ointment/Cream": "tube", Injection: "vial", Powder: "sachet", Others: "pack" };
const packName = (st?: StockItem): string => st?.pack_unit || (st?.med_category ? PACK_BY_CAT[st.med_category] : "") || "bottle";
const tabletsAvailable = (s: StockItem) => Math.round(Number(s.quantity) * (Number(s.pack_size) || 1));
const unitWord = (st?: StockItem) => (isPack(st) ? packName(st) : "tablet");
const availText = (s: StockItem) =>
  isPack(s) ? Math.floor(tabletsAvailable(s) / packOf(s)) + " " + packName(s) + "(s)" : tabletsAvailable(s) + " tablets";

const inputCls = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500";
const labelCls = "block text-xs font-medium text-gray-600 mb-1";

// Name box for medicines that are not in inventory: suggests names from the medicine catalog, any typed name is still allowed.
function MedicineNameInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<string[]>([]);
  const [hi, setHi] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    const q = value.trim();
    if (!open || q.length < 2) { setOpts([]); return; }
    const my = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE}/pharmacy/medicines?q=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${getToken()}` } });
        const data = await res.json();
        if (my !== seq.current || !Array.isArray(data)) return;
        const lc = q.toLowerCase();
        const names: string[] = Array.from(new Set<string>(data.filter((m: any) => m && m.name && !m.in_inventory).map((m: any) => String(m.name))));
        names.sort((a, b) => Number(!a.toLowerCase().startsWith(lc)) - Number(!b.toLowerCase().startsWith(lc)) || a.localeCompare(b));
        setOpts(names.slice(0, 12));
        setHi(0);
      } catch { setOpts([]); }
    }, 250);
    return () => clearTimeout(timer);
  }, [value, open]);

  const choose = (n: string) => { onChange(n); setOpen(false); setOpts([]); };

  return (
    <div className="relative">
      <input
        className={inputCls}
        value={value}
        autoComplete="off"
        placeholder="Type medicine name (not in inventory, no stock deducted)"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={e => { onChange(e.target.value); setOpen(true); }}
        onKeyDown={e => {
          if (!open || opts.length === 0) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setHi(h => Math.min(h + 1, opts.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); choose(opts[hi] ?? opts[0]); }
          else if (e.key === "Escape") { setOpen(false); }
        }}
      />
      {open && opts.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full max-h-60 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {opts.map((n, i) => (
            <li key={n}>
              <button type="button" onMouseDown={e => { e.preventDefault(); choose(n); }}
                className={"w-full text-left px-3 py-2 text-sm " + (i === hi ? "bg-teal-50" : "hover:bg-gray-50")}>{n}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Draft kept in this browser tab while staff check Inventory and come back (cleared on save / Clear / after 8 hours).
interface Draft { buyerGstin: string; customer: string; phone: string; source: "outside" | "old"; doctor: string; note: string; disc: string; payMode: string; lines: Line[] }
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const DRAFT_MAX_AGE = 8 * 60 * 60 * 1000;
function readDraft(key: string): Draft | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object" || Date.now() - Number(d.at || 0) > DRAFT_MAX_AGE) { sessionStorage.removeItem(key); return null; }
    const lines: Line[] = Array.isArray(d.lines)
      ? d.lines.filter((l: any) => l && typeof l.key === "number").map((l: any) => ({ key: l.key, manual: !!l.manual, itemId: String(l.itemId || ""), name: String(l.name || ""), qty: String(l.qty ?? ""), price: String(l.price ?? "") }))
      : [];
    return {
      buyerGstin: String(d.buyerGstin || "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 15), customer: String(d.customer || ""), phone: String(d.phone || "").replace(/\D/g, "").slice(0, 10),
      source: d.source === "old" ? "old" : "outside", doctor: String(d.doctor || ""), note: String(d.note || ""), disc: String(d.disc || ""),
      payMode: ["cash", "upi", "insurance"].includes(d.payMode) ? d.payMode : "", lines,
    };
  } catch { return null; }
}

export default function PharmacyCreateBill() {
  const { user } = useStore();
  const hospitalId = (user as any)?.hospitalId ?? "";
  const auth = () => ({ Authorization: `Bearer ${getToken()}` });
  const draftKey = "pharmacy-create-bill-draft:" + String((user as any)?.id ?? "") + ":" + String(hospitalId);
  const draft0 = useRef<Draft | null>(readDraft(draftKey)).current;
  const keyRef = useRef(draft0 ? Math.max(1, ...draft0.lines.map(l => l.key + 1)) : 1);
  const newLine = (manual: boolean): Line => ({ key: keyRef.current++, manual, itemId: "", name: "", qty: "", price: "" });

  const [stock, setStock] = useState<StockItem[]>([]);
  const [lines, setLines] = useState<Line[]>(() => (draft0 && draft0.lines.length ? draft0.lines : [newLine(false)]));
  const [customer, setCustomer] = useState(draft0?.customer ?? "");
  const [phone, setPhone] = useState(draft0?.phone ?? "");
  const [source, setSource] = useState<"outside" | "old">(draft0?.source ?? "outside");
  const [doctor, setDoctor] = useState(draft0?.doctor ?? "");
  const [note, setNote] = useState(draft0?.note ?? "");
  const [disc, setDisc] = useState(draft0?.disc ?? "");
  const [payMode, setPayMode] = useState(draft0?.payMode ?? "");
  const [buyerGstin, setBuyerGstin] = useState(draft0?.buyerGstin ?? "");
  const [gstInfo, setGstInfo] = useState<Record<string, { gst: number | null; hsn: string | null }> | null>(null);
  const [gstType, setGstType] = useState("");
  const [sellerGstin, setSellerGstin] = useState("");
  const [busy, setBusy] = useState(false);
  const [roundOn, setRoundOn] = useState(false); // Round Off is off by default
  const [recent, setRecent] = useState<RecentBill[]>([]);

  // Keep the draft up to date so it is still here after visiting another page (pharmacy-create-bill-draft).
  useEffect(() => {
    const empty = !customer.trim() && !phone && !buyerGstin && !doctor.trim() && !note.trim() && !disc && !payMode
      && lines.every(l => !l.itemId && !l.name.trim() && !l.qty && !l.price);
    try {
      if (empty) sessionStorage.removeItem(draftKey);
      else sessionStorage.setItem(draftKey, JSON.stringify({ at: Date.now(), buyerGstin, customer, phone, source, doctor, note, disc, payMode, lines }));
    } catch { /* storage blocked or full: the draft just is not kept */ }
  }, [buyerGstin, customer, phone, source, doctor, note, disc, payMode, lines, draftKey]);

  const loadStock = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/pharmacy/stock?hospitalId=${hospitalId}`, { headers: auth() });
      const data = await res.json();
      setStock(Array.isArray(data) ? data : []);
    } catch { /* stock list is optional, manual lines still work */ }
  }, [hospitalId]);

  const loadRecent = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/pharmacy/walk-in-bills?hospitalId=${hospitalId}`, { headers: auth() });
      const data = await res.json();
      setRecent(Array.isArray(data) ? data : []);
    } catch { /* ignore */ }
  }, [hospitalId]);

  const loadGst = useCallback(async () => {
    try {
      const [ri, rp] = await Promise.all([
        fetch(`${BASE}/pharmacy-module/inventory`, { headers: auth() }),
        fetch(`${BASE}/pharmacy-module/gst-profile`, { headers: auth() }),
      ]);
      const inv = await ri.json();
      const prof = await rp.json();
      if (ri.ok && Array.isArray(inv)) {
        const m: Record<string, { gst: number | null; hsn: string | null }> = {};
        for (const r of inv) m[String(r.id)] = { gst: r.gstPercent == null ? null : Number(r.gstPercent), hsn: r.hsnCode ? String(r.hsnCode) : null };
        setGstInfo(m);
      }
      if (rp.ok && prof) { setGstType(String(prof.gstType || "")); setSellerGstin(String(prof.gstin || "").toUpperCase()); }
    } catch { /* GST lines are optional: the bill still saves, the backend works out the tax invoice */ }
  }, []);

  useEffect(() => { loadStock(); loadRecent(); loadGst(); }, [loadStock, loadRecent, loadGst]);

  const stockOf = (l: Line) => stock.find(s => s.id === l.itemId);
  const setLine = (key: number, patch: Partial<Line>) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)));
  const pick = (key: number, id: string) => {
    const st = stock.find(s => s.id === id);
    setLine(key, { itemId: id, name: st?.name || "", price: st && st.selling_price != null ? String(Number(st.selling_price)) : "" });
  };
  const lineAmount = (l: Line) => round2((Number(l.qty) || 0) * (Number(l.price) || 0));
  const subtotal = round2(lines.reduce((s, l) => s + lineAmount(l), 0));
  const discPct = Number(disc) || 0;
  const discAmt = round2((subtotal * (discPct >= 0 && discPct <= 100 ? discPct : 0)) / 100);
  const total = round2(subtotal - discAmt);
  // GST on screen (pharmacy-create-bill-gst). Prices include GST. Same maths as the printed tax invoice:
  // 5% = CGST 2.5% + SGST 2.5% for a sale in the same state, or IGST 5% for a buyer GSTIN from another state.
  const gstOn = gstType === "registered";
  const buyerOk = GSTIN_RE.test(buyerGstin);
  const interState = gstOn && buyerOk && sellerGstin.length >= 2 && buyerGstin.slice(0, 2) !== sellerGstin.slice(0, 2);
  const rateOf = (l: Line): number => (!l.manual && l.itemId && gstInfo ? Number(gstInfo[l.itemId]?.gst) || 0 : 0);
  // pharmacy-create-bill-gst-extra: the typed price is BEFORE GST. GST is added on top (100 + 5% = 105).
  const inclOf = (l: Line) => round2(lineAmount(l) * (1 + (gstOn ? rateOf(l) : 0) / 100));
  const subIncl = round2(lines.reduce((s, l) => s + inclOf(l), 0));
  const grandTotal = gstOn ? round2(subIncl - round2((subIncl * (discPct >= 0 && discPct <= 100 ? discPct : 0)) / 100)) : total;
  const kGst = subIncl > 0 ? grandTotal / subIncl : 1;
  // Round Off (optional): final bill to the nearest whole rupee. When off, nothing below changes.
  const roundCalc = roundToRupee(grandTotal);
  const roundOffAmt = roundOn ? roundCalc.adjustment : 0;
  const payable = roundOn ? roundCalc.rounded : grandTotal;
  const taxRows = lines.map(l => {
    const rate = rateOf(l);
    const gross = round2(inclOf(l) * kGst);
    const g = (gross * rate) / (100 + rate);
    return { rate, gross, ig: interState ? round2(g) : 0, cg: interState ? 0 : round2(g / 2), sg: interState ? 0 : round2(g / 2) };
  });
  const sumTax = (f: (x: typeof taxRows[number]) => number) => round2(taxRows.reduce((s, x) => s + f(x), 0));
  const cgstTotal = sumTax(x => x.cg), sgstTotal = sumTax(x => x.sg), igstTotal = sumTax(x => x.ig);
  const taxableTotal = sumTax(x => x.gross - x.cg - x.sg - x.ig);
  const taxRates = Array.from(new Set(taxRows.filter(x => x.rate > 0).map(x => x.rate)));
  const rateTag = (div: number) => (taxRates.length === 1 ? " (" + taxRates[0] / div + "%)" : "");


  function reset() {
    setLines([newLine(false)]); setCustomer(""); setPhone(""); setSource("outside"); setDoctor(""); setNote(""); setDisc(""); setPayMode(""); setBuyerGstin(""); setRoundOn(false);
  }

  async function openInvoice(id: string, buyer = "") {
    try {
      const res = await fetch(`${BASE}/pharmacy-module/invoice/${encodeURIComponent(id)}${buyer ? "?buyerGstin=" + encodeURIComponent(buyer) : ""}`, { headers: auth() });
      const inv = await res.json();
      if (!res.ok) return toast.error(inv.error || "Could not load invoice");
      showInvoicePopup(inv);
    } catch { toast.error("Could not load invoice"); }
  }

  async function save() {
    if (busy) return;
    if (!customer.trim()) return toast.error("Enter the customer name");
    if (phone && phone.length !== 10) return toast.error("Phone number must be 10 digits (or leave it empty)");
    if (buyerGstin && !buyerOk) return toast.error("Buyer GSTIN must be 15 characters (or leave it empty)");
    if (gstOn && !gstInfo) return toast.error("GST rates have not loaded yet. Refresh the page and try again.");
    if (!(discPct >= 0 && discPct <= 100)) return toast.error("Discount must be between 0 and 100");
    if (!payMode) return toast.error("Select the payment mode collected at the counter");
    const items: any[] = [];
    for (const l of lines) {
      const untouched = !l.itemId && !l.name.trim() && !l.qty && !l.price;
      if (untouched) continue;
      const qty = Number(l.qty);
      if (l.manual) {
        if (!l.name.trim()) return toast.error("Enter the medicine name for every line");
        if (!(qty > 0)) return toast.error(`Enter a quantity for ${l.name}`);
        if (l.price.trim() === "" || !(Number(l.price) >= 0)) return toast.error(`Enter the rate for ${l.name}`);
        items.push({ name: l.name.trim(), quantity: qty, unitPrice: Number(l.price) });
      } else {
        const st = stockOf(l);
        if (!st) return toast.error("Choose a medicine from stock, or use Add other item");
        if (!(qty > 0) || !Number.isInteger(qty)) return toast.error(`Enter a whole number of ${unitWord(st)}s for ${st.name}`);
        if (l.price.trim() === "" || !(Number(l.price) >= 0)) return toast.error(`Enter the rate for ${st.name}`);
        const pk = isPack(st) ? packOf(st) : 1;
        if (qty * pk > tabletsAvailable(st)) return toast.error(`Only ${availText(st)} available for ${st.name}`);
        const price = Math.round(Number(l.price) * (gstOn ? 1 + rateOf(l) / 100 : 1) * 1e6) / 1e6; // saved with GST added
        items.push({ inventoryItemId: st.id, name: st.name, quantity: pk === 1 ? qty : Math.round(qty * pk), unitPrice: pk === 1 ? price : Math.round((price / pk) * 1e6) / 1e6 });
      }
    }
    if (!items.length) return toast.error("Add at least one medicine");
    setBusy(true);
    try {
      const res = await fetch(`${BASE}/pharmacy/walk-in-bill`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth() },
        body: JSON.stringify({ customerName: customer.trim(), customerPhone: phone, source, doctorName: doctor.trim(), note: note.trim(), discountPct: discPct, paymentMode: payMode, roundOff: roundOn, items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save the bill");
      toast.success(`Bill ${data.billNo ?? ""} saved`);
      reset();
      loadStock(); loadRecent();
      openInvoice(data.id, buyerOk ? buyerGstin : "");
    } catch (e: any) {
      toast.error(e?.message || "Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0"><Receipt className="w-5 h-5" /></div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Create Bill</h1>
          <p className="text-sm text-gray-500">Bill a walk-in customer with an outside or old prescription. Medicines picked from stock reduce inventory automatically. Your entries are kept if you open another page and come back.</p>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
        <p className="text-sm font-semibold text-gray-800">Customer</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Customer name *</label>
            <input className={inputCls} value={customer} onChange={e => setCustomer(e.target.value)} placeholder="Name" />
          </div>
          <div>
            <label className={labelCls}>Phone (optional)</label>
            <input className={inputCls} inputMode="numeric" value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10 digit mobile number" />
          </div>
          <div>
            <label className={labelCls}>Prescription type</label>
            <div className="flex gap-2">
              {([["outside", "Outside prescription"], ["old", "Old prescription"]] as const).map(([k, label]) => (
                <button key={k} type="button" onClick={() => setSource(k)}
                  className={"flex-1 px-3 py-2 rounded-lg text-sm border " + (source === k ? "bg-teal-700 text-white border-teal-700" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>{label}</button>
              ))}
            </div>
          </div>
          <div>
            <label className={labelCls}>Prescribed by (doctor / hospital, optional)</label>
            <input className={inputCls} value={doctor} onChange={e => setDoctor(e.target.value)} placeholder="e.g. Dr. Kumar, City Clinic" />
          </div>
          <div>
            <label className={labelCls}>Buyer GSTIN (optional, only for a business customer)</label>
            <input className={inputCls} value={buyerGstin} onChange={e => setBuyerGstin(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 15))} placeholder="15 character GSTIN" />
            {buyerGstin && !buyerOk && <p className="mt-1 text-xs text-red-600">GSTIN must be 15 characters, like 33ABCDE1234F1Z5.</p>}
            {gstOn && interState && <p className="mt-1 text-xs text-gray-500">Buyer is in another state: IGST is charged.</p>}
          </div>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-sm font-semibold text-gray-800">Medicines</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setLines(ls => [...ls, newLine(false)])} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm bg-teal-700 text-white hover:bg-teal-800"><Plus className="w-4 h-4" />Add from stock</button>
            <button type="button" onClick={() => setLines(ls => [...ls, newLine(true)])} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm border border-gray-200 text-gray-700 hover:bg-gray-50"><Plus className="w-4 h-4" />Add other item</button>
          </div>
        </div>
        {lines.map((l, idx) => {
          const st = stockOf(l);
          const unit = l.manual ? "unit" : unitWord(st);
          const pk = st && isPack(st) ? packOf(st) : 1;
          const over = !l.manual && st && Number(l.qty) > 0 && Number(l.qty) * pk > tabletsAvailable(st);
          return (
            <div key={l.key} className="rounded-lg border border-gray-200 p-3 space-y-2">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  {l.manual ? (
                    <MedicineNameInput value={l.name} onChange={v => setLine(l.key, { name: v })} />
                  ) : (
                    <StockSearchSelect
                      value={l.itemId}
                      onChange={id => pick(l.key, id)}
                      placeholder="Search medicine in stock..."
                      options={stock.map(s => ({ id: s.id, label: `${s.name} (${availText(s)} in stock)`, outOfStock: tabletsAvailable(s) <= 0 }))}
                    />
                  )}
                </div>
                <button type="button" aria-label="Remove line" onClick={() => setLines(ls => (ls.length > 1 ? ls.filter(x => x.key !== l.key) : [newLine(false)]))} className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
              </div>
              <div className="grid grid-cols-3 gap-2 items-end">
                <div>
                  <label className={labelCls}>Quantity ({unit}s)</label>
                  <input className={inputCls} type="number" min={0} value={l.qty} onChange={e => setLine(l.key, { qty: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Price per {unit} ({RS})</label>
                  <input className={inputCls} type="number" min={0} step="0.01" value={l.price} onChange={e => setLine(l.key, { price: e.target.value })} />
                </div>
                <div className="text-right">
                  <p className={labelCls}>Amount</p>
                  <p className="text-sm font-semibold text-gray-900 py-2">{inr(lineAmount(l))}</p>
                </div>
              </div>
              {gstOn && !l.manual && l.itemId && gstInfo && (() => {
                const g = gstInfo[l.itemId]?.gst;
                return g == null
                  ? <p className="text-xs text-red-600">GST % is missing for this medicine. Add it in Inventory Management, or this bill will not print as a tax invoice.</p>
                  : <p className="text-xs text-gray-500">GST {g}% added on top: {interState ? "IGST " + g + "%" : "CGST " + g / 2 + "% + SGST " + g / 2 + "%"}</p>;
              })()}
              {gstOn && l.manual && <p className="text-xs text-amber-600">Other item: no GST % known. Add the medicine in Inventory Management (with HSN and GST %) to get it on the tax invoice.</p>}
              {over && <p className="text-xs text-red-600">Not enough stock: only {availText(st!)} available.</p>}
              {l.manual && idx >= 0 && <p className="text-xs text-gray-500">Not linked to inventory: stock is not reduced for this line.</p>}
            </div>
          );
        })}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Discount % (optional)</label>
            <input className={inputCls} type="number" min={0} max={100} value={disc} onChange={e => setDisc(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label className={labelCls}>Note (optional)</label>
            <input className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. prescription dated 12 Nov" />
          </div>
        </div>
        <div>
          <label className={labelCls}>Payment collected at the counter *</label>
          <div className="flex gap-2 flex-wrap">
            {([["cash", "Cash"], ["upi", "UPI"], ["insurance", "Insurance"]] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setPayMode(k)}
                className={"px-4 py-2 rounded-lg text-sm border " + (payMode === k ? "bg-teal-700 text-white border-teal-700" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>{label}</button>
            ))}
          </div>
        </div>
        <RoundOffToggle checked={roundOn} onChange={setRoundOn} />
        <div className="border-t border-gray-100 pt-3 space-y-1 text-sm">
          <div className="flex justify-between text-gray-600"><span>{gstOn ? "Subtotal (before GST)" : "Subtotal"}</span><span>{inr(subtotal)}</span></div>
          {discAmt > 0 && <div className="flex justify-between text-gray-600"><span>Discount ({discPct}%)</span><span>- {inr(discAmt)}</span></div>}
          {gstOn && (
            <>
              <div className="flex justify-between text-gray-600"><span>Taxable value</span><span>{inr(taxableTotal)}</span></div>
              {interState
                ? <div className="flex justify-between text-gray-600"><span>IGST{rateTag(1)}</span><span>{inr(igstTotal)}</span></div>
                : <>
                    <div className="flex justify-between text-gray-600"><span>CGST{rateTag(2)}</span><span>{inr(cgstTotal)}</span></div>
                    <div className="flex justify-between text-gray-600"><span>SGST{rateTag(2)}</span><span>{inr(sgstTotal)}</span></div>
                  </>}
              <p className="text-xs text-gray-500">GST is added on top of the price.</p>
            </>
          )}
          {roundOn && (
            <div className="flex justify-between text-gray-600"><span>Round Off</span><span className={roundOffAmt < 0 ? "text-red-600" : "text-emerald-700"}>{roundOffAmt < 0 ? "- " : "+ "}{inr(Math.abs(roundOffAmt))}</span></div>
          )}
          <div className="flex justify-between text-base font-bold text-gray-900"><span>Total</span><span>{inr(payable)}</span></div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={reset} disabled={busy} className="px-4 py-2 rounded-lg text-sm border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-50">Clear</button>
          <button type="button" onClick={save} disabled={busy} className="px-5 py-2 rounded-lg text-sm font-medium bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50">{busy ? "Saving..." : "Save & Print Bill"}</button>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4">
        <p className="text-sm font-semibold text-gray-800 mb-2">Recent walk-in bills</p>
        {recent.length === 0 ? (
          <p className="text-sm text-gray-500 py-4 text-center">No walk-in bills yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                {["Bill no", "Customer", "Date", "Payment", "Total", ""].map(h => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}
              </tr></thead>
              <tbody>
                {recent.map(r => (
                  <tr key={r.id} className="border-b border-gray-50">
                    <td className="py-2 pr-3 font-medium">{r.billNo ?? "-"}</td>
                    <td className="py-2 pr-3">{r.customerName}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{r.at ? new Date(r.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-"}</td>
                    <td className="py-2 pr-3 capitalize">{r.paymentMode || "-"}</td>
                    <td className="py-2 pr-3">{inr(r.total)}</td>
                    <td className="py-2 text-right"><button type="button" onClick={() => openInvoice(r.id)} className="text-teal-700 hover:underline">Invoice</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
