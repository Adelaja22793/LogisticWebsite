// The company's contact details shown across the website, invoices, waybills and reports.
// Staff edit them in the admin portal; everyone else loads them from the server on page load.
import { useEffect, useState } from "react";
import { projectId, publicAnonKey } from "../utils/supabase/info";

export type SiteContact = {
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  hours: string;
  /** Bank account customers can pay into by transfer. Empty when not set. */
  bankName: string;
  accountName: string;
  accountNumber: string;
  /** From the server: false when Paystack isn't set up, so the website hides "Pay online". */
  payOnline?: boolean;
};

export const DEFAULT_CONTACT: SiteContact = {
  phone: "+234 800 HAMSY-G",
  whatsapp: "",
  email: "info@hamsygglobal.com",
  address: "Lagos, Nigeria",
  hours: "Mon – Sat, 8am – 6pm WAT",
  bankName: "",
  accountName: "",
  accountNumber: "",
};

const CACHE_KEY = "hgg_site_contact";
const BASE = `https://${projectId}.supabase.co/functions/v1/make-server-c153323d`;

function readCache(): SiteContact {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) return { ...DEFAULT_CONTACT, ...JSON.parse(raw) };
  } catch { /* storage blocked: use defaults */ }
  return DEFAULT_CONTACT;
}

let current: SiteContact = readCache();
const listeners = new Set<(c: SiteContact) => void>();
let loading: Promise<void> | null = null;

export function setSiteContact(c: SiteContact) {
  current = { ...DEFAULT_CONTACT, ...c };
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(current)); } catch { /* ignore */ }
  listeners.forEach((l) => l(current));
}

/** The latest known details, for code that builds printable HTML. */
export const getSiteContact = () => current;

export function refreshSiteContact(): Promise<void> {
  loading ??= fetch(`${BASE}/site-contact`, { headers: { Authorization: `Bearer ${publicAnonKey}` } })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d) return;
      const payOnline = typeof d.onlinePayments === "boolean" ? d.onlinePayments : undefined;
      if (d.contact || payOnline !== undefined) setSiteContact({ ...current, ...(d.contact ?? {}), payOnline });
    })
    .catch(() => { /* keep the cached or default details */ });
  return loading;
}

export function useSiteContact(): SiteContact {
  const [c, setC] = useState(current);
  useEffect(() => {
    listeners.add(setC);
    refreshSiteContact();
    return () => { listeners.delete(setC); };
  }, []);
  return c;
}

/** Digits (and leading +) for tel: links. Returns "" when the number has letters such as 800 HAMSY-G. */
export function telHref(phone: string): string {
  if (/[a-z]/i.test(phone)) return "";
  const d = phone.replace(/[^\d+]/g, "");
  return d.replace(/\D/g, "").length >= 7 ? `tel:${d}` : "";
}

// Load the saved details as soon as any page that shows them is opened.
if (typeof window !== "undefined") refreshSiteContact();
