// Asks pharmacy staff for a missing HSN code / GST % on the bill popup and saves it to inventory.
import { getToken } from "../api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";
const norm = (s: unknown) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
const base = (s: unknown) => norm(s).replace(/\s*\(.*$/, "");

async function api(path: string, body?: unknown) {
  const res = await fetch(`${BASE}/pharmacy-module${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${getToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw data;
  return data;
}

export function missingTax(inv: any): any[] {
  if (inv.patientCopy || inv.gstType !== "registered" || inv.taxInvoiceNo || inv.status !== "Billed") return [];
  if ((Number(inv.cgstPct) || 0) + (Number(inv.sgstPct) || 0) > 0) return [];
  return inv.lines.filter((l: any) => !l.adjustment && !l.manual && (!l.hsn || l.gstPercent == null));
}

export function attachTaxForm(box: HTMLElement, inv: any, reload: (fresh: any) => void) {
  const names = Array.from(new Set<string>(missingTax(inv).map((l: any) => l.name)));
  if (!names.length || !inv.prescriptionId) return;
  const el = (tag: string, css: string, text = "") => {
    const n = document.createElement(tag);
    n.style.cssText = css;
    if (text) n.textContent = text;
    return n as any;
  };
  const field = "width:100%;box-sizing:border-box;padding:8px;border:1px solid #ccc;border-radius:8px;font-size:14px;background:#fff;color:#111";

  names.forEach((name) => {
    const form = el("form", "margin-top:12px;padding:10px;border:1px solid #ddd;border-radius:10px");
    form.append(el("div", "font-weight:bold;margin-bottom:6px", `Enter HSN and GST for ${name}`));
    const row = el("div", "display:flex;gap:8px");
    const hsn = el("input", field); hsn.placeholder = "HSN code"; hsn.inputMode = "numeric"; hsn.setAttribute("aria-label", `HSN code for ${name}`);
    const gst = el("input", field); gst.placeholder = "GST %"; gst.inputMode = "decimal"; gst.setAttribute("aria-label", `GST percent for ${name}`);
    const save = el("button", "padding:8px 14px;border:none;border-radius:8px;background:#0d9488;color:#fff;font-weight:bold;cursor:pointer", "Save");
    const reason = el("input", field + ";display:none;margin-top:8px"); reason.placeholder = "Reason for using a different GST %";
    const msg = el("div", "margin-top:6px;font-size:12px;color:#555");
    row.append(hsn, gst, save);
    form.append(row, reason, msg);
    box.append(form);

    // Suggest the standard rate for the HSN typed; staff can still change it.
    hsn.addEventListener("change", async () => {
      try {
        const rule = await api(`/gst/lookup?hsn=${encodeURIComponent(hsn.value.trim())}`);
        if (rule.status === "ok" && !gst.value) gst.value = String(rule.rate);
        msg.textContent = rule.message || "";
      } catch { /* suggestion only */ }
    });

    form.addEventListener("submit", async (e: Event) => {
      e.preventDefault();
      if (!hsn.value.trim() || !gst.value.trim()) { msg.textContent = "Enter both HSN code and GST %."; return; }
      save.disabled = true;
      try {
        const items: any[] = await api("/inventory");
        const item = items.find((i) => norm(i.name) === norm(name)) || items.find((i) => base(i.name) === base(name));
        if (!item) throw { error: `${name} is not in your stock list. Add it in Inventory first.` };
        if (item.sellingPrice == null) throw { error: `Set the selling price of ${name} in Inventory first.` };
        // Packing, price and stock are sent back unchanged; only HSN and GST % are new.
        await api(`/inventory/${encodeURIComponent(item.id)}/packing`, {
          tabletsPerStrip: item.packSize, stripsPerBox: item.stripsPerBox || 1, mrpStrip: item.sellingPrice,
          hsnCode: hsn.value.trim(), gstPercent: gst.value.trim(), gstReason: reason.value.trim(),
        });
        const fresh = await api(`/invoice/${encodeURIComponent(inv.prescriptionId)}`);
        fresh.lines = fresh.lines.map((l: any, i: number) => ({ ...l, note: l.note || inv.lines[i]?.note }));
        reload(fresh);
      } catch (err: any) {
        if (err?.needsReason) reason.style.display = "block";
        msg.textContent = err?.error || "Could not save. Try again.";
        save.disabled = false;
      }
    });
  });
}
