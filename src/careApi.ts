import { getToken } from "./api";

const BASE = (import.meta.env.VITE_API_URL as string) || "http://localhost:4000/api";

export type CareItem = {
  id: number;
  condition: string;
  medicine: string;
  frequency: "daily" | "weekly" | "monthly" | "none";
  lastCheck: string | null;
  checkGapDays: number | null;
  takenThisPeriod: boolean | null;
  last4: { taken: number; total: number } | null;
  checkStatus: "overdue" | "due_soon" | "ok" | null;
  daysToCheck: number | null;
};

export type CareState = { consented: boolean; items: CareItem[] };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) throw new Error((data && data.error) || "Something went wrong");
  return data as T;
}

export const careApi = {
  mine: () => call<CareState>("GET", "/care/mine"),
  consent: () => call<{ ok: boolean }>("POST", "/care/consent"),
  withdraw: () => call<{ ok: boolean }>("DELETE", "/care/consent"),
  saveItem: (b: {
    condition: string;
    medicine: string;
    frequency: string;
    lastCheck: string | null;
    checkGapDays: number | null;
  }) => call<{ ok: boolean }>("PUT", "/care/items", b),
  deleteItem: (id: number) => call<{ ok: boolean }>("DELETE", "/care/items/" + id),
  checkin: (id: number, taken: boolean) =>
    call<{ ok: boolean }>("POST", "/care/items/" + id + "/checkin", { taken }),
};
