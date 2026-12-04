// Invoice add-ons customers can tick on their invoice (packaging, insurance, or ones staff add).
// Staff edit them in admin → Invoice Add-ons; the server uses the same list to work out the amount charged.
import { useEffect, useState } from "react";
import { projectId, publicAnonKey } from "../utils/supabase/info";

export type ExtraDef = { id: string; label: string; kind: "flat" | "percent"; amount: number; enabled: boolean; note?: string };

export const DEFAULT_EXTRAS: ExtraDef[] = [
  { id: "packaging", label: "Professional Packaging", kind: "flat", amount: 40000, enabled: true },
  { id: "insurance", label: "Cargo Insurance", kind: "percent", amount: 2, enabled: true },
];

const CACHE_KEY = "hgg_invoice_extras";
const BASE = `https://${projectId}.supabase.co/functions/v1/make-server-c153323d`;

function readCache(): ExtraDef[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) { const v = JSON.parse(raw); if (Array.isArray(v)) return v; }
  } catch { /* storage blocked */ }
  return DEFAULT_EXTRAS;
}

let current: ExtraDef[] = readCache();
const listeners = new Set<(x: ExtraDef[]) => void>();
let loading: Promise<void> | null = null;

export function setInvoiceExtras(x: ExtraDef[]) {
  current = x;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(x)); } catch { /* ignore */ }
  listeners.forEach((l) => l(current));
}

export const getInvoiceExtras = () => current;

export function refreshInvoiceExtras(): Promise<void> {
  loading ??= fetch(`${BASE}/invoice-extras`, { headers: { Authorization: `Bearer ${publicAnonKey}` } })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (Array.isArray(d?.extras)) setInvoiceExtras(d.extras); })
    .catch(() => { /* keep cached or default */ })
    .finally(() => { loading = null; });
  return loading;
}

export function useInvoiceExtras(): ExtraDef[] {
  const [x, setX] = useState(current);
  useEffect(() => {
    listeners.add(setX);
    refreshInvoiceExtras();
    return () => { listeners.delete(setX); };
  }, []);
  return x;
}

/** "₦40,000.00 flat" or "2% of freight". */
export const describeExtra = (d: ExtraDef) =>
  d.kind === "percent" ? `${d.amount}% of freight` : `₦${d.amount.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} flat`;
