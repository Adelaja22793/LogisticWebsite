// The company's contact details shown across the website, invoices, waybills and reports.
// Staff edit them in the admin portal; everyone else loads them from the server on page load.
import { useEffect, useState } from "react";
import { projectId, publicAnonKey } from "../utils/supabase/info";

export type SiteContact = {
  phone: string;
  whatsapp: string;
  /** Optional second numbers, shown beside the first ones. */
  phone2: string;
  whatsapp2: string;
  email: string;
  address: string;
  hours: string;
  /** Bank account customers can pay into by transfer. Empty when not set. */
  bankName: string;
  accountName: string;
  accountNumber: string;
  /** Social media accounts: a full link or just the @handle. Empty ones are hidden. */
  facebook: string;
  instagram: string;
  x: string;
  tiktok: string;
  linkedin: string;
  youtube: string;
  /** From the server: false when Paystack isn't set up, so the website hides "Pay online". */
  payOnline?: boolean;
};

export const DEFAULT_CONTACT: SiteContact = {
  phone: "+234 800 HAMSY-G",
  whatsapp: "",
  phone2: "",
  whatsapp2: "",
  email: "info@hamsygglobal.com",
  address: "Lagos, Nigeria",
  hours: "Mon – Sat, 8am – 6pm WAT",
  bankName: "",
  accountName: "",
  accountNumber: "",
  facebook: "",
  instagram: "",
  x: "",
  tiktok: "",
  linkedin: "",
  youtube: "",
};

/** The company's phone numbers (first, then the optional second), without blanks. */
export const phoneList = (c: Pick<SiteContact, "phone" | "phone2">) => [c.phone, c.phone2].map((x) => (x ?? "").trim()).filter(Boolean);
/** The company's WhatsApp numbers (first, then the optional second), without blanks. */
export const whatsappList = (c: Pick<SiteContact, "whatsapp" | "whatsapp2">) => [c.whatsapp, c.whatsapp2].map((x) => (x ?? "").trim()).filter(Boolean);

export type SocialKey = "facebook" | "instagram" | "x" | "tiktok" | "linkedin" | "youtube";

export const SOCIALS: { key: SocialKey; label: string; base: string; placeholder: string }[] = [
  { key: "facebook", label: "Facebook", base: "https://facebook.com/", placeholder: "facebook.com/yourpage or yourpage" },
  { key: "instagram", label: "Instagram", base: "https://instagram.com/", placeholder: "@yourhandle" },
  { key: "x", label: "X (Twitter)", base: "https://x.com/", placeholder: "@yourhandle" },
  { key: "tiktok", label: "TikTok", base: "https://www.tiktok.com/@", placeholder: "@yourhandle" },
  { key: "linkedin", label: "LinkedIn", base: "https://www.linkedin.com/company/", placeholder: "linkedin.com/company/yourcompany" },
  { key: "youtube", label: "YouTube", base: "https://www.youtube.com/@", placeholder: "@yourchannel" },
];

/** Turns what staff typed (a link, a web address or an @handle) into a safe https link, or "" if it can't. */
export function socialUrl(key: SocialKey, value: string | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  const s = SOCIALS.find((x) => x.key === key)!;
  let url: URL;
  try {
    if (/^https?:\/\//i.test(v)) url = new URL(v);
    else if (/^(www\.)?[a-z0-9-]+\.[a-z]{2,}\//i.test(v)) url = new URL("https://" + v);
    else {
      const handle = v.replace(/^@/, "");
      if (!/^[\w.\-]{1,100}$/.test(handle)) return "";
      url = new URL(s.base + handle);
    }
  } catch { return ""; }
  return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
}

/** The accounts that are filled in, in display order. */
export const activeSocials = (c: SiteContact) =>
  SOCIALS.map((s) => ({ ...s, url: socialUrl(s.key, c[s.key]) })).filter((s) => s.url);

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
