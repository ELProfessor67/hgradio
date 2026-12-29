/* eslint-disable @typescript-eslint/no-explicit-any */

/* Talking to our backend, and the small formatters the analytics pages share. */

export const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL;

export const api = async <T = any>(url: string, token: string | undefined, init: { method?: string; body?: unknown } = {}): Promise<T> => {
  const res = await fetch(url, {
    method: init.method || "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = await res.json().catch(() => ({}));
  // The reply rides along on the error, for callers that need its fields
  if (!res.ok || data.success === false)
    throw Object.assign(new Error(data.message || `Request failed (${res.status})`), { data, status: res.status });
  return data as T;
};

export const money = (n?: number | null) => (n == null ? "—" : `$${Number(n).toFixed(2)}`);
// A bad or empty date never throws (toISOString does on an invalid date)
const validIso = (t: number) => (Number.isFinite(t) ? new Date(t).toISOString() : null);
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const addDaysIso = (day: string, n: number) => (validIso(Date.parse(`${day}T00:00:00Z`) + n * 86400000) || "").slice(0, 10);

let regionNames: Intl.DisplayNames | null = null;
export const countryName = (code: string) => {
  if (code === "unknown") return "Unknown";
  try {
    regionNames = regionNames || new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
};
