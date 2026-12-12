// Hamsy-G backend — single-file version for the Supabase dashboard editor.
// Function name MUST be: make-server-c153323d

import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
// ─── Database (key-value table kv_store_c153323d) ────────────────────────────
import { createClient } from "jsr:@supabase/supabase-js@2.49.8";
const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const TABLE = "kv_store_c153323d";
const kv = {
  async get(key: string): Promise<any> {
    const { data, error } = await db().from(TABLE).select("value").eq("key", key).maybeSingle();
    if (error) throw new Error(error.message);
    return data?.value;
  },
  async set(key: string, value: any): Promise<void> {
    const { error } = await db().from(TABLE).upsert({ key, value });
    if (error) throw new Error(error.message);
  },
  async del(key: string): Promise<void> {
    const { error } = await db().from(TABLE).delete().eq("key", key);
    if (error) throw new Error(error.message);
  },
  /** Every value whose key starts with prefix. Reads in pages, because Supabase returns at most 1,000 rows per request. */
  async getByPrefix(prefix: string): Promise<any[]> {
    return (await kv.pages(prefix, "value")).map((d) => d.value);
  },
  /**
   * All rows under a prefix, page by page, selecting only `columns`
   * (e.g. "key, phone:value->>clientPhone" to read one field instead of the whole record).
   * `filter` can narrow the rows in the database before they are sent.
   */
  async pages(prefix: string, columns: string, filter?: (q: any) => any): Promise<any[]> {
    const out: any[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = db().from(TABLE).select(columns === "value" ? "key, value" : columns).like("key", prefix + "%");
      if (filter) q = filter(q);
      const { data, error } = await q.order("key").range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      out.push(...(data ?? []));
      if (!data || data.length < PAGE) return out;
    }
  },
  /** Several records by key (missing ones are skipped). */
  async getMany(keys: string[]): Promise<any[]> {
    const out: any[] = [];
    for (let i = 0; i < keys.length; i += 200) {
      const { data, error } = await db().from(TABLE).select("value").in("key", keys.slice(i, i + 200));
      if (error) throw new Error(error.message);
      out.push(...(data ?? []).map((d) => d.value));
    }
    return out;
  },
};
const PAGE = 1000;

/**
 * Counts attempts in the database, so limits hold even when Supabase restarts the function
 * (memory-only counters reset on every restart). Returns how many attempts are in the window,
 * including this one when `record` is true.
 */
async function attempts(bucket: string, id: string, windowMs: number, record = true): Promise<number> {
  const key = `ratelimit:${bucket}:${id.slice(0, 120)}`;
  const now = Date.now();
  let hits: number[] = [];
  try { hits = ((await kv.get(key)) ?? []).filter((t: number) => now - t < windowMs); } catch { /* count from zero */ }
  if (record) {
    hits.push(now);
    try { await kv.set(key, hits.slice(-200)); } catch (e) { console.log("rate limit save failed", e); }
  }
  return hits.length;
}
async function clearAttempts(bucket: string, id: string) {
  try { await kv.del(`ratelimit:${bucket}:${id.slice(0, 120)}`); } catch { /* ignore */ }
}

// ─── Setup ────────────────────────────────────────────────────────────────────
//
// Required Supabase secret (Dashboard → Edge Functions → Secrets):
//   ADMIN_PASSWORD      – master owner password. Sign in with username "admin" and this
//                         password to create individual staff accounts. Always works, so
//                         it doubles as the recovery login.
// Optional:
//   ADMIN_TOKEN_SECRET  – key used to sign staff session tokens.
//                         Falls back to SUPABASE_SERVICE_ROLE_KEY when unset.
//                         Changing it signs everyone out immediately.
//   RESEND_API_KEY      – enables email notifications for website enquiries (resend.com).
//   NOTIFY_EMAIL        – where enquiry emails go (default below).
//   PAYSTACK_SECRET_KEY – enables online invoice payment (dashboard.paystack.com → Settings → API Keys).
//                         Use the sk_test_… key while testing, then switch to sk_live_….
//   ANTHROPIC_API_KEY   – enables the website chat assistant (console.anthropic.com).
//   CHAT_MODEL          – optional model override (default: claude-haiku-4-5-20251001).
//   MAIL_FROM           – sender, e.g. "Hamsy-G Website <noreply@yourdomain.com>".
//                         Defaults to Resend's test sender, which can only deliver to the
//                         email address that owns the Resend account.
//
// Staff accounts are stored in the kv table under "staff:<username>". Passwords are
// never stored — only a salted PBKDF2-SHA256 hash.

const P = "/make-server-c153323d";
const app = new Hono<{ Variables: { session: Session; clientEmail: string } }>();

app.use("*", logger(console.log));
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization", "X-Admin-Token", "X-Client-Token"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// ─── Types & defaults ─────────────────────────────────────────────────────────

type ShipmentStep = { label: string; done: boolean; date: string };

type Shipment = {
  ref: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  origin: string;
  destination: string;
  service: "Air Freight" | "Sea Freight" | "Express Courier";
  /** Price category the customer was charged at (missing = individual). */
  customerType?: CustomerType;
  /** For Express Courier: the carrier, e.g. DHL. */
  courier?: string;
  /** For Express Courier: the carrier's own tracking (waybill) number. */
  courierTracking?: string;
  weight: number;
  quantity: number;
  dimensions: { l: number; w: number; h: number };
  cargoDesc: string;
  status: string;
  location: string;
  eta: string;
  createdAt: string;
  steps: ShipmentStep[];
  estimatedPrice: number;
  /** VAT % already included in estimatedPrice when it was worked out (missing = 7.5). */
  vatPercent?: number;
  /** No VAT is charged on this shipment, now or when it is paid (agents). */
  vatExempt?: boolean;
  /** Doorstep delivery charge (₦, before VAT) included in estimatedPrice; shown as its own invoice line. */
  doorCharge?: number;
  packages?: ShipmentPackage[];
  payment?: ShipmentPayment;
  delivery?: ShipmentDelivery;
  /** What the shipment cost us. Owner-only: stripped for staff and never sent to customers. */
  costs?: ShipmentCost[];
  /** Optional batch / container / airway bill number, used to find and update shipments together. */
  batch?: string;
  /** How the customer receives the cargo at the destination. */
  receiveBy?: ReceiveBy;
  /** Extra services booked with this shipment. */
  addOns?: AddOn[];
  /** Sender's address (the sender is clientName / clientPhone / clientEmail). */
  senderAddress?: string;
  /** Who receives the cargo at the destination. */
  receiver?: ShipmentReceiver;
  /** Packaging, insurance and other service charges (₦, before VAT), included in estimatedPrice. */
  charges?: ShipmentCharge[];
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
};

type ShipmentCost = { label: string; amount: number };
type ShipmentReceiver = { name: string; phone: string; email?: string; address: string };
type ShipmentCharge = { label: string; amount: number };

function sanitizeReceiver(v: any): ShipmentReceiver | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = { name: str(v.name, 120), phone: str(v.phone, 50), email: str(v.email, 200).toLowerCase(), address: str(v.address, 300) };
  if (!r.name && !r.phone && !r.address) return undefined;
  const { email, ...rest } = r;
  return email ? r : rest;
}

function sanitizeCharges(v: unknown): ShipmentCharge[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 20)
    .map((x: any) => ({ label: str(x?.label, 120), amount: Math.max(0, Math.round(num(x?.amount) * 100) / 100) }))
    .filter((x) => x.label && x.amount > 0);
}

// ─── Packaging & service fees (set by staff in admin → Rates & Add-ons) ───────
type ServiceFee = { id: string; label: string; amount: number };
// cartonPrice / cratePrice are the small sizes; the Big prices default to them until set.
type FeeSettings = { cartonPrice: number; cartonBigPrice: number; cratePrice: number; crateBigPrice: number; insurancePercent: number; insuranceMin: number; services: ServiceFee[] };
const FEES_KEY = "settings:fees";
const DEFAULT_FEES: FeeSettings = { cartonPrice: 2000, cartonBigPrice: 2000, cratePrice: 2000, crateBigPrice: 2000, insurancePercent: 2, insuranceMin: 0, services: [] };
async function getFees(): Promise<FeeSettings> {
  const v = (await kv.get(FEES_KEY)) as Partial<FeeSettings> | undefined;
  const f = { ...DEFAULT_FEES, ...(v ?? {}) };
  return { ...f, cartonBigPrice: v?.cartonBigPrice ?? f.cartonPrice, crateBigPrice: v?.crateBigPrice ?? f.cratePrice };
}

type ReceiveBy = "door" | "pickup";
type AddOn = "packaging" | "warehousing";
const RECEIVE_LABEL: Record<ReceiveBy, string> = { door: "Doorstep delivery", pickup: "Office pick-up" };
const ADDON_LABEL: Record<AddOn, string> = { packaging: "Cargo packaging", warehousing: "Cargo warehousing" };
const asReceiveBy = (v: unknown): ReceiveBy | undefined => (v === "door" || v === "pickup" ? v : undefined);
const asAddOns = (v: unknown): AddOn[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is AddOn => x === "packaging" || x === "warehousing"))] : [];

function sanitizeCosts(v: unknown): ShipmentCost[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 30)
    .map((x: any) => ({ label: str(x?.label, 80), amount: Math.max(0, Math.round(num(x?.amount))) }))
    .filter((x) => x.label && x.amount > 0);
}

/** Staff see shipments without costs; owners see everything. */
function staffView(c: any, s: Shipment): Shipment {
  const role = c.get("session")?.role;
  if (role === "owner" || role === "finance") return s; // finance needs costs for the profit figures
  const { costs: _costs, ...rest } = s;
  return rest;
}

/** Proof of delivery. The photo and signature images live separately under "pod:<REF>". */
type ShipmentDelivery = {
  receivedBy: string;
  deliveredAt: string;
  note: string;
  hasPhoto: boolean;
  hasSignature: boolean;
  recordedBy: string;
};
type PodImages = { photo?: string; signature?: string };

// Images arrive as data URLs, already shrunk in the browser. Cap each at ~600 KB.
const POD_IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const podImage = (v: unknown): string | undefined =>
  typeof v === "string" && v.length <= 800_000 && POD_IMAGE_RE.test(v) ? v : undefined;
const podKey = (ref: string) => `pod:${ref.trim().toUpperCase()}`;

// ─── Delivery photo storage ──────────────────────────────────────────────────
// Photos and signatures are kept in Supabase Storage (private bucket "pod-images"), not in the
// database, so they don't use up database space. The database only keeps where each file is.
// Older deliveries saved before this change still have the image inside the record; they are
// moved to storage the first time they are opened. If storage is unavailable, images are
// kept in the record as before so a delivery is never lost.
const POD_BUCKET = "pod-images";
type PodRecord = PodImages & { photoPath?: string; signaturePath?: string };
let bucketReady: Promise<boolean> | null = null;

function ensureBucket(): Promise<boolean> {
  bucketReady ??= (async () => {
    const st = db().storage;
    const { data } = await st.getBucket(POD_BUCKET);
    if (data) return true;
    const { error } = await st.createBucket(POD_BUCKET, { public: false });
    if (error && !/exist/i.test(error.message)) throw new Error(error.message);
    return true;
  })().catch((e) => { console.log("Photo storage unavailable:", e); bucketReady = null; return false; });
  return bucketReady;
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; type: string; ext: string } {
  const m = dataUrl.match(/^data:(image\/\w+);base64,(.*)$/);
  if (!m) throw new Error("Not an image");
  const [, type, b64] = m;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, type, ext: type.split("/")[1] === "jpeg" ? "jpg" : type.split("/")[1] };
}

function bytesToDataUrl(bytes: Uint8Array, type: string): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

/** Uploads one image; returns its storage path, or null when storage isn't available. */
async function storePodImage(ref: string, kind: "photo" | "signature", dataUrl: string): Promise<string | null> {
  if (!(await ensureBucket())) return null;
  const { bytes, type, ext } = dataUrlToBytes(dataUrl);
  const path = `${ref.trim().toUpperCase()}/${kind}-${Date.now()}.${ext}`;
  const { error } = await db().storage.from(POD_BUCKET).upload(path, bytes, { contentType: type, upsert: true });
  if (error) { console.log("Photo upload failed:", error.message); return null; }
  return path;
}

async function readPodImage(path: string): Promise<string | undefined> {
  const { data, error } = await db().storage.from(POD_BUCKET).download(path);
  if (error || !data) { console.log("Photo download failed:", path, error?.message); return undefined; }
  return bytesToDataUrl(new Uint8Array(await data.arrayBuffer()), data.type || (path.endsWith(".png") ? "image/png" : "image/jpeg"));
}

async function removePodFiles(paths: (string | undefined)[]) {
  const list = paths.filter((p): p is string => !!p);
  if (!list.length) return;
  const { error } = await db().storage.from(POD_BUCKET).remove(list);
  if (error) console.log("Photo delete failed:", error.message);
}

/**
 * Saves one image slot. `next` is a new data URL, null to remove, or undefined to keep what's there.
 * Returns the slot's new stored form.
 */
async function savePodSlot(ref: string, kind: "photo" | "signature", next: string | null | undefined, prev: PodRecord) {
  const pathKey = kind === "photo" ? "photoPath" : "signaturePath";
  if (next === undefined) return { inline: prev[kind], path: prev[pathKey] };
  await removePodFiles([prev[pathKey]]);
  if (next === null) return { inline: undefined, path: undefined };
  const path = await storePodImage(ref, kind, next);
  return path ? { inline: undefined, path } : { inline: next, path: undefined };
}

async function writePod(ref: string, photo: string | null | undefined, signature: string | null | undefined): Promise<{ hasPhoto: boolean; hasSignature: boolean }> {
  const prev: PodRecord = (await kv.get(podKey(ref))) ?? {};
  const p = await savePodSlot(ref, "photo", photo, prev);
  const sg = await savePodSlot(ref, "signature", signature, prev);
  const rec: PodRecord = {};
  if (p.inline) rec.photo = p.inline;
  if (p.path) rec.photoPath = p.path;
  if (sg.inline) rec.signature = sg.inline;
  if (sg.path) rec.signaturePath = sg.path;
  await kv.set(podKey(ref), rec);
  return { hasPhoto: !!(p.inline || p.path), hasSignature: !!(sg.inline || sg.path) };
}

/** The photo and signature as data URLs. Moves older in-record images into storage on the way. */
async function readPod(ref: string): Promise<PodImages> {
  const rec: PodRecord | undefined = await kv.get(podKey(ref));
  if (!rec) return {};
  if (rec.photo || rec.signature) {
    try {
      const moved: PodRecord = { ...rec };
      for (const kind of ["photo", "signature"] as const) {
        const inline = rec[kind];
        if (!inline) continue;
        const path = await storePodImage(ref, kind, inline);
        if (path) { delete moved[kind]; moved[kind === "photo" ? "photoPath" : "signaturePath"] = path; }
      }
      if (moved.photo !== rec.photo || moved.signature !== rec.signature) await kv.set(podKey(ref), moved);
    } catch (e) { console.log("Moving photo to storage failed:", e); }
  }
  const [photo, signature] = await Promise.all([
    rec.photo ?? (rec.photoPath ? readPodImage(rec.photoPath) : undefined),
    rec.signature ?? (rec.signaturePath ? readPodImage(rec.signaturePath) : undefined),
  ]);
  return { ...(photo && { photo }), ...(signature && { signature }) };
}

async function deletePod(ref: string) {
  const rec: PodRecord | undefined = await kv.get(podKey(ref));
  if (rec) await removePodFiles([rec.photoPath, rec.signaturePath]);
  await kv.del(podKey(ref));
}

type ShipmentPackage = { label: string; weight: number; quantity: number; boxes?: number; dimensions: { l: number; w: number; h: number }; weightIsTotal?: boolean };

function sanitizePackages(v: unknown): ShipmentPackage[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 50).map((p: any) => ({
    label: str(p?.label, 60),
    weight: num(p?.weight),
    quantity: Math.max(1, Math.round(num(p?.quantity)) || 1),
    ...(num(p?.boxes) > 0 && { boxes: Math.min(100000, Math.round(num(p.boxes))) }),
    dimensions: { l: num(p?.dimensions?.l), w: num(p?.dimensions?.w), h: num(p?.dimensions?.h) },
    ...(p?.weightIsTotal === true && { weightIsTotal: true }),
  })).filter((p) => p.weight > 0);
}

/** The id of an invoice add-on, e.g. "packaging", "insurance" or a staff-made one like "x-k3j9". */
type InvoiceExtra = string;
/** What each chosen add-on cost when the invoice was paid, so old receipts stay correct if prices change. */
type ExtraLine = { id: string; label: string; amount: number };

type ShipmentPayment = {
  status: "paid";
  method: "paystack" | "offline";
  amount: number; // naira
  extras: InvoiceExtra[];
  extraLines?: ExtraLine[];
  /** VAT % charged on this payment (missing = 7.5, the rate before VAT became editable). */
  vatPercent?: number;
  reference: string;
  paidAt: string;
  channel?: string; // card, bank_transfer, ussd… (Paystack)
  recordedBy?: string; // staff username for offline payments
};

type PaymentRecord = {
  reference: string;
  shipmentRef: string;
  email: string;
  amount: number; // naira
  amountKobo: number;
  extras: InvoiceExtra[];
  extraLines?: ExtraLine[];
  vatPercent?: number;
  status: "pending" | "paid" | "failed" | "abandoned" | "amount_mismatch";
  createdAt: string;
  paidAt?: string;
  channel?: string;
};

type Role = "owner" | "staff" | "finance";
const asRole = (v: unknown): Role => (v === "owner" ? "owner" : v === "finance" ? "finance" : "staff");

type StaffAccount = {
  username: string;
  name: string;
  role: Role;
  active: boolean;
  passwordHash: string;
  salt: string;
  tokenVersion: number; // bumped on password change / deactivation to end old sessions
  createdAt: string;
  createdBy: string;
  lastLoginAt?: string;
};

type Session = { username: string; name: string; role: Role };

type EnquiryType = "contact" | "enquiry" | "quote";

// A website form submission. Contact & Custom Quote are only emailed.
// Shipping Enquiries ("Make an Enquiry") are also saved as "enquiry:<id>" for the staff Enquiries tab.
type Enquiry = {
  id: string;
  type: EnquiryType;
  name: string;
  email: string;
  phone: string;
  details: Record<string, string>; // form-specific fields (service, route, weight, message…)
  createdAt: string;
  // Saved shipping enquiries only:
  packageList?: ShipmentPackage[];
  /** Receiver typed in a customer booking, so staff can register it without retyping. */
  receiverInfo?: ShipmentReceiver;
  status?: "new" | "handled";
  emailed?: boolean;
  handledBy?: string;
  handledAt?: string;
};

const enquiryKey = (id: string) => `enquiry:${id}`;

// door: extra ₦ per chargeable kg for doorstep delivery at the destination (0 = no charge).
type CustomerType = "individual" | "corporate" | "agent";
const asCustomerType = (v: unknown): CustomerType | undefined => (v === "corporate" || v === "agent" || v === "individual" ? v : undefined);
type TierPrices = { air?: number; sea?: number; express?: number };
/** air / sea / express are the Individual prices; tiers hold Corporate and Agent prices (missing = same as Individual). */
type ShippingRate = {
  id: string; route: string; air: number; sea: number; minKg: number; door?: number;
  express?: number;
  tiers?: { corporate?: TierPrices; agent?: TierPrices };
};
function sanitizeTier(v: any): TierPrices | undefined {
  if (!v || typeof v !== "object") return undefined;
  const t: TierPrices = {};
  for (const k of ["air", "sea", "express"] as const) if (num(v[k]) > 0) t[k] = num(v[k]);
  return Object.keys(t).length ? t : undefined;
}
/** Rates for the public website: Individual prices only. */
const publicRate = ({ tiers: _t, ...r }: ShippingRate) => r;

const DEFAULT_RATES: ShippingRate[] = [
  { id: "uk", route: "Nigeria → UK", air: 14000, sea: 3500, minKg: 5 },
  { id: "usa", route: "Nigeria → USA", air: 15000, sea: 4000, minKg: 5 },
  { id: "ca", route: "Nigeria → Canada", air: 16000, sea: 4200, minKg: 5 },
  { id: "de", route: "Nigeria → Germany", air: 13000, sea: 3300, minKg: 5 },
  { id: "cn", route: "Nigeria → China", air: 12000, sea: 3000, minKg: 10 },
  { id: "ae", route: "Nigeria → UAE", air: 10000, sea: 2600, minKg: 5 },
];

const STEP_LABELS = [
  "Shipment Received",
  "Packaged & Documented",
  "Customs Cleared (Origin)",
  "Departed Origin",
  "Arrived Destination Port",
  "Customs Cleared (Destination)",
  "Out for Delivery / Ready for Pickup",
];

const shipmentKey = (ref: string) => `shipment:${ref.trim().toUpperCase()}`;
const RATES_KEY = "rates";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

function todayLabel() {
  return new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

// Unambiguous alphabet (no 0/O, 1/I) — 6 chars ≈ 887M combinations, so refs can't be guessed.
const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomRef(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const tail = Array.from(bytes, (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("");
  return `HGG-${new Date().getFullYear()}-${tail}`;
}

function sanitizeSteps(v: unknown): ShipmentStep[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 20).map((s) => ({
    label: str(s?.label, 100),
    done: Boolean(s?.done),
    date: str(s?.date, 40) || "—",
  }));
}

/** Fields a member of the public may see when tracking by reference. */
function publicView(s: Shipment) {
  return {
    ref: s.ref,
    origin: s.origin,
    destination: s.destination,
    service: s.service,
    ...(s.courier && { courier: s.courier }),
    ...(s.courierTracking && { courierTracking: s.courierTracking }),
    status: s.status,
    location: s.location,
    eta: s.eta,
    steps: s.steps,
    ...(s.delivery && { delivery: { receivedBy: s.delivery.receivedBy, deliveredAt: s.delivery.deliveredAt } }),
    ...(s.receiveBy && { receiveBy: s.receiveBy }),
  };
}

async function getRates(): Promise<ShippingRate[]> {
  const stored = await kv.get(RATES_KEY);
  return Array.isArray(stored) ? stored : DEFAULT_RATES;
}

// ─── Passwords (PBKDF2-SHA256, 100k iterations, random salt) ──────────────────

const enc = new TextEncoder();
const MASTER_USERNAME = "admin";
const staffKey = (u: string) => `staff:${u.trim().toLowerCase()}`;

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100_000 },
    key,
    256,
  );
  return b64url(bits);
}

const newSalt = () => b64url(crypto.getRandomValues(new Uint8Array(16)));

function safeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < Math.max(ab.length, bb.length); i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

function validUsername(u: string) {
  return /^[a-z0-9._-]{3,32}$/.test(u) && u !== MASTER_USERNAME;
}

function passwordProblem(p: string): string | null {
  if (p.length < 8) return "Password must be at least 8 characters.";
  if (p.length > 128) return "Password is too long.";
  return null;
}

/** Account without secrets, safe to send to the browser. */
function publicStaff(a: StaffAccount) {
  const { passwordHash: _h, salt: _s, tokenVersion: _v, ...rest } = a;
  return rest;
}

// ─── Session tokens (HMAC-signed, 12h expiry) ─────────────────────────────────

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function tokenSecret(): string {
  const s = Deno.env.get("ADMIN_TOKEN_SECRET") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!s) throw new Error("No token secret configured");
  return s;
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(tokenSecret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

async function issueToken(session: Session, ver: number): Promise<{ token: string; expiresAt: number; user: Session }> {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const payload = b64url(enc.encode(JSON.stringify({ u: session.username, v: ver, exp: expiresAt })));
  return { token: `${payload}.${await hmac(payload)}`, expiresAt, user: session };
}

/** Checks signature + expiry, then confirms the account still exists, is active and the token isn't revoked. */
async function verifyToken(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !safeEqual(sig, await hmac(payload))) return null;
  let claims: { u?: string; v?: number; exp?: number };
  try {
    claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
  if (typeof claims.exp !== "number" || claims.exp <= Date.now() || typeof claims.u !== "string") return null;
  if (claims.u === MASTER_USERNAME) return { username: MASTER_USERNAME, name: "Master Admin", role: "owner" };
  const acct: StaffAccount | undefined = await kv.get(staffKey(claims.u));
  if (!acct || !acct.active || acct.tokenVersion !== claims.v) return null;
  return { username: acct.username, name: acct.name, role: acct.role };
}

// Every /admin/* route except login requires a valid session; the session is attached to the request.
app.use(`${P}/admin/*`, async (c, next) => {
  if (c.req.path === `${P}/admin/login`) return next();
  const session = await verifyToken(c.req.header("X-Admin-Token"));
  if (!session) return c.json({ error: "Your staff session has expired. Please sign in again." }, 401);
  c.set("session", session);
  // Finance accounts only see the finance dashboard: they may read shipments and manage their own password.
  if (session.role === "finance") {
    const path = c.req.path.slice(`${P}/admin`.length);
    // They may also update the bank accounts (the site-contact handler only takes the bank fields from them).
    const ok = (c.req.method === "GET" && (path === "/shipments" || path === "/me")) || path === "/me/password"
      || (c.req.method === "PUT" && path === "/site-contact");
    if (!ok) return c.json({ error: "Finance accounts can only view the finance dashboard and bank accounts." }, 403);
  }
  return next();
});

// Owner-only guard for staff management.
app.use(`${P}/admin/staff/*`, async (c, next) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can manage staff accounts." }, 403);
  return next();
});
app.use(`${P}/admin/staff`, async (c, next) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can manage staff accounts." }, 403);
  return next();
});

const who = (c: any) => c.get("session").username;

// ─── Activity log ─────────────────────────────────────────────────────────────
// One kv row per event under "log:<area>:<target>:<time>", so a shipment's history is a prefix query.

type LogArea = "shipment" | "enquiry" | "staff" | "rates" | "account" | "settings" | "customer";
type ActivityEntry = {
  at: string; by: string; byName: string; area: LogArea; target: string;
  action: string; details: string[]; ownerOnly?: boolean;
};
const logPrefix = (area: LogArea, target: string) => `log:${area}:${target.trim().toUpperCase()}:`;

async function logEvent(e: Omit<ActivityEntry, "at"> & { at?: string }): Promise<void> {
  try {
    const at = e.at || new Date().toISOString();
    const rand = crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
    await kv.set(`${logPrefix(e.area, e.target)}${at}:${rand}`, { ...e, at });
  } catch (err) {
    console.log("activity log write failed:", err); // never block the real action
  }
}

/** Log an action by the signed-in staff member. */
function logBy(c: any, area: LogArea, target: string, action: string, details: string[] = [], ownerOnly = false) {
  const s = c.get("session") as Session;
  return logEvent({ by: s.username, byName: s.name, area, target, action, details, ...(ownerOnly && { ownerOnly }) });
}

const fmtNaira = (n: number) => "₦" + Math.round(n || 0).toLocaleString("en-NG");
const changeLine = (label: string, a: string, b: string) => `${label}: ${a || "—"} → ${b || "—"}`;

// ─── Public routes ────────────────────────────────────────────────────────────

app.get(`${P}/health`, (c) => c.json({ status: "ok" }));

// Company contact details shown on the website, invoices and waybills. Only owners can change them.
const CONTACT_KEY = "settings:contact";
type SiteContact = {
  phone: string; whatsapp: string; email: string; address: string; hours: string;
  // Optional second numbers.
  phone2: string; whatsapp2: string;
  // Bank account customers can pay into by transfer (all optional).
  bankName: string; accountName: string; accountNumber: string;
  // Company dollar (USD) account for customers paying from abroad (all optional).
  usdBankName: string; usdAccountName: string; usdAccountNumber: string; usdSwift: string; usdNote: string;
  // Social media accounts: a link or an @handle (all optional).
  facebook: string; instagram: string; x: string; tiktok: string; linkedin: string; youtube: string;
};
const CONTACT_LABELS: Record<keyof SiteContact, string> = {
  phone: "Phone", whatsapp: "WhatsApp", phone2: "Second phone", whatsapp2: "Second WhatsApp", email: "Email", address: "Address", hours: "Opening hours",
  bankName: "Bank", accountName: "Account name", accountNumber: "Account number",
  usdBankName: "Dollar account bank", usdAccountName: "Dollar account name", usdAccountNumber: "Dollar account number", usdSwift: "Dollar account SWIFT code", usdNote: "Dollar account other details",
  facebook: "Facebook", instagram: "Instagram", x: "X (Twitter)", tiktok: "TikTok", linkedin: "LinkedIn", youtube: "YouTube",
};

app.get(`${P}/site-contact`, async (c) => {
  try {
    // onlinePayments tells the website whether to offer Paystack (it needs PAYSTACK_SECRET_KEY).
    return c.json({ contact: (await kv.get(CONTACT_KEY)) ?? null, onlinePayments: !!Deno.env.get("PAYSTACK_SECRET_KEY") });
  } catch (e) {
    console.log("GET /site-contact failed:", e);
    return c.json({ error: "Could not load contact details" }, 500);
  }
});

// Invoice add-ons customers can tick (packaging, insurance…). Switched-off ones are sent too, so old receipts can show them.
app.get(`${P}/invoice-extras`, async (c) => {
  try {
    return c.json({ extras: await getExtras(), vatPercent: await getVatPercent() });
  } catch (e) {
    console.log("GET /invoice-extras failed:", e);
    return c.json({ error: "Could not load add-ons" }, 500);
  }
});

// Packaging, insurance and service prices, so the website booking form can include them in its estimate.
app.get(`${P}/fees`, async (c) => {
  try {
    return c.json({ fees: await getFees() });
  } catch (e) {
    console.log("GET /fees failed:", e);
    return c.json({ error: "Could not load fees" }, 500);
  }
});

app.get(`${P}/rates`, async (c) => {
  try {
    return c.json({ rates: (await getRates()).map(publicRate) });
  } catch (e) {
    console.log("GET /rates failed:", e);
    return c.json({ error: "Could not load rates" }, 500);
  }
});

// Customer tracking — returns only non-personal fields.
app.get(`${P}/track/:ref`, async (c) => {
  try {
    const s: Shipment | undefined = await kv.get(shipmentKey(c.req.param("ref")));
    if (!s) return c.json({ error: "Not found" }, 404);
    return c.json({ shipment: publicView(s) });
  } catch (e) {
    console.log("GET /track failed:", e);
    return c.json({ error: "Could not look up shipment" }, 500);
  }
});

// Customer invoice — needs the reference AND the email on file, since it returns contact details and pricing.
app.post(`${P}/invoice-lookup`, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const ref = str(body.ref, 40);
    const email = str(body.email, 200).toLowerCase();
    const s: Shipment | undefined = ref ? await kv.get(shipmentKey(ref)) : undefined;
    if (!s || !email || !s.clientEmail || s.clientEmail.trim().toLowerCase() !== email) {
      return c.json({ error: "Not found" }, 404);
    }
    return c.json({ shipment: clientShipmentView(s) });
  } catch (e) {
    console.log("POST /invoice-lookup failed:", e);
    return c.json({ error: "Could not look up shipment" }, 500);
  }
});

// ─── Website enquiries (Contact / Enquiry / Custom Quote) ─────────────────────

const DEFAULT_NOTIFY_EMAIL = "adelaja22793@gmail.com";
const ENQUIRY_LABEL: Record<EnquiryType, string> = {
  contact: "Quote / Contact Request",
  enquiry: "Shipping Enquiry",
  quote: "Custom Quote Request",
};
// Which extra fields each form may send, with the label used in the email.
const ENQUIRY_FIELDS: Record<EnquiryType, Record<string, string>> = {
  contact: { service: "Service interest", message: "Message" },
  enquiry: {
    service: "Service", origin: "Origin", destination: "Destination", shipDate: "Preferred shipping date",
    packages: "Packages", totals: "Totals",
    chargeableWeight: "Chargeable weight", estimate: "Website estimate", cargo: "Cargo description", notes: "Additional notes",
    receiveBy: "Delivery option", addOns: "Extra services", receiver: "Receiver",
    courier: "Courier", pickup: "Collection", cartons: "Small cartons", cartonsBig: "Big cartons", crates: "Small crates", cratesBig: "Big crates",
    declaredValue: "Value of goods", insurance: "Insurance", extraServices: "Other services", agreed: "Prohibited items",
  },
  quote: { service: "Service", route: "Route", weight: "Weight (kg)", cargo: "Cargo description" },
};

const escapeHtml = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Per-IP limit on website forms: 10 per 10 minutes.
const rateLimited = async (ip: string) => (await attempts("form", ip, 10 * 60 * 1000)) > 10;

// Emails to customers (sign-in codes, shipment updates) are switched off for now.
// Set to true to turn them back on (the website has the same switch in src/emailSettings.ts).
const EMAIL_SENDING_ENABLED = false;
// Shipment status emails to customers (registered / status changed), sent from the verified Resend domain.
const SHIPMENT_EMAILS_ENABLED = true;
// Password reset codes and online payment receipts to customers.
const ACCOUNT_EMAILS_ENABLED = true;

/** Sends one customer email through Resend from the company domain. Replies go to the company Gmail. */
async function sendCustomerEmail(
  m: { to: string; subject: string; html: string; text: string; idempotencyKey?: string },
): Promise<{ ok: boolean; error?: string }> {
  if (!ACCOUNT_EMAILS_ENABLED) return { ok: false, error: EMAIL_OFF };
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY not set" };
  const from = Deno.env.get("MAIL_FROM") || "Hamsy-G Global Logistics <noreply@hamsygglobal.com>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json",
        ...(m.idempotencyKey && { "Idempotency-Key": m.idempotencyKey }),
      },
      body: JSON.stringify({ from, to: [m.to], reply_to: await companyEmail(), subject: m.subject, html: m.html, text: m.text }),
    });
    if (!res.ok) {
      console.log("Resend error", m.subject, res.status, await res.text().catch(() => ""));
      return { ok: false, error: `Email service returned ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.log("Resend request failed:", err);
    return { ok: false, error: String(err).slice(0, 200) };
  }
}

const emailShell = (title: string, body: string) => `<div style="font-family:Arial,sans-serif;max-width:600px">
<div style="background:#0B1929;color:#C9A84C;padding:16px 20px;font-size:13px;letter-spacing:2px;text-transform:uppercase">Hamsy-G Global Logistics · ${escapeHtml(title)}</div>
${body}
<p style="font-size:12px;color:#888;padding:0 20px 16px">Questions? Simply reply to this email and our team will help.</p>
</div>`;
// Emails to the company: every enquiry, quote request and contact message is emailed to the company Gmail (via Resend).
const COMPANY_EMAILS_ENABLED = true;
const EMAIL_OFF = "Email sending is turned off";

// Private address website enquiries are emailed to (e.g. the company Gmail). Never shown on the website.
const NOTIFY_KEY = "settings:notify-email";

/** Where enquiry emails go: the private enquiry email, else the public company email, else the NOTIFY_EMAIL secret. */
async function companyEmail(): Promise<string> {
  const priv = ((await kv.get(NOTIFY_KEY)) as { email?: string } | undefined)?.email;
  if (priv && EMAIL_RE.test(priv)) return priv.trim().toLowerCase();
  const saved = ((await kv.get(CONTACT_KEY)) as Partial<SiteContact> | undefined)?.email;
  return (saved && EMAIL_RE.test(saved) ? saved : Deno.env.get("NOTIFY_EMAIL") || DEFAULT_NOTIFY_EMAIL).trim().toLowerCase();
}

async function sendEnquiryEmail(e: Enquiry): Promise<{ ok: boolean; error?: string }> {
  if (!COMPANY_EMAILS_ENABLED) return { ok: false, error: EMAIL_OFF };
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY not set" };
  // Lowercased: Resend's test sender compares the recipient to the account email case-sensitively.
  const to = await companyEmail();
  const adminLink = (Deno.env.get("SITE_URL") || "https://hamsygglobal.com/").trim().replace(/\/?$/, "/") + "?admin";
  const from = Deno.env.get("MAIL_FROM") || "Hamsy-G Global Logistics <noreply@hamsygglobal.com>";
  const label = ENQUIRY_LABEL[e.type];

  const rows: [string, string][] = [
    ["Name", e.name],
    ["Email", e.email],
    ["Phone", e.phone || "—"],
    ...Object.entries(ENQUIRY_FIELDS[e.type])
      .filter(([k]) => e.details[k])
      .map(([k, l]) => [l, e.details[k]] as [string, string]),
    ["Received", new Date(e.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }) + " WAT"],
  ];
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px">
<div style="background:#0B1929;color:#C9A84C;padding:16px 20px;font-size:13px;letter-spacing:2px;text-transform:uppercase">Hamsy-G Global Logistics · ${escapeHtml(label)}</div>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${rows.map(([k, v]) => `<tr><td style="padding:10px 12px;border-bottom:1px solid #eee;color:#4a5568;width:160px;vertical-align:top">${escapeHtml(k)}</td><td style="padding:10px 12px;border-bottom:1px solid #eee;color:#0B1929;white-space:pre-wrap">${escapeHtml(v)}</td></tr>`).join("\n")}
</table>
<p style="padding:16px 12px 4px"><a href="${escapeHtml(adminLink)}" style="background:#C9A84C;color:#0B1929;text-decoration:none;padding:10px 18px;font-size:14px;font-weight:bold;display:inline-block">Open in the admin portal</a></p>
<p style="font-size:12px;color:#888;padding:12px">Reply to this email to respond directly to ${escapeHtml(e.name)}. It is also saved under Enquiries in the admin portal.</p>
</div>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": e.id },
      body: JSON.stringify({
        from,
        to: [to],
        ...(e.email && { reply_to: e.email }),
        subject: `New ${label} from ${e.name}`,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.log("Resend error", res.status, detail);
      return { ok: false, error: `Email service returned ${res.status}: ${detail.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (err) {
    console.log("Resend request failed:", err);
    return { ok: false, error: String(err).slice(0, 200) };
  }
}

app.post(`${P}/enquiries`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    // Honeypot: real visitors never see or fill the "website" field; bots do.
    if (str(b.website)) return c.json({ ok: true });

    const type: EnquiryType = b.type === "enquiry" || b.type === "quote" ? b.type : "contact";
    const name = str(b.name, 120);
    const email = str(b.email, 200);
    const phone = str(b.phone, 50);
    if (!name) return c.json({ error: "Please enter your name." }, 400);
    if (!EMAIL_RE.test(email)) return c.json({ error: "Please enter a valid email address." }, 400);

    const details: Record<string, string> = {};
    for (const k of Object.keys(ENQUIRY_FIELDS[type])) {
      const v = str(b[k], k === "message" || k === "cargo" || k === "notes" || k === "packages" ? 3000 : 300);
      if (v) details[k] = v;
    }
    if (type === "contact" && !details.message) return c.json({ error: "Please enter a message." }, 400);

    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    if (await rateLimited(ip)) {
      return c.json({ error: "Too many messages sent. Please wait a few minutes, or call/email us directly." }, 429);
    }

    const createdAt = new Date().toISOString();
    const id = `${createdAt.replace(/[-:.TZ]/g, "")}-${b64url(crypto.getRandomValues(new Uint8Array(4)))}`;
    const enquiry: Enquiry = { id, type, name, email, phone, details, createdAt };

    // Every message is saved to the admin Enquiries inbox first, so nothing is lost if the email fails,
    // then a copy is emailed to the company email.
    if (type === "enquiry") enquiry.packageList = sanitizePackages(b.packageList);
    enquiry.status = "new";
    enquiry.emailed = false;
    await kv.set(enquiryKey(id), enquiry);
    const mailJob = sendEnquiryEmail(enquiry).then(async (mail) => {
      if (mail.ok) {
        enquiry.emailed = true;
        await kv.set(enquiryKey(id), enquiry);
      } else {
        console.log("Enquiry email not sent:", mail.error);
      }
    }).catch((err) => console.log("Enquiry email failed:", err));
    // Email in the background so the customer sees "sent" straight away.
    const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(mailJob);
    else await mailJob;
    return c.json({ ok: true });
  } catch (e) {
    console.log("POST /enquiries failed:", e);
    return c.json({ error: "Sorry, we couldn't send your message. Please try again or contact us directly." }, 500);
  }
});

// ─── Invoice totals & Paystack payments ───────────────────────────────────────

// VAT % added to invoices. Staff change it in admin → Rates & Add-ons; 0 means VAT is off.
const VAT_KEY = "settings:vat";
const DEFAULT_VAT = 7.5;
async function getVatPercent(): Promise<number> {
  const v = (await kv.get(VAT_KEY)) as { percent?: number } | undefined;
  return typeof v?.percent === "number" ? v.percent : DEFAULT_VAT;
}
const asVat = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : undefined;
};

// ─── Invoice add-ons (staff set them in admin → Invoice Add-ons) ─────────────
type ExtraDef = { id: string; label: string; kind: "flat" | "percent"; amount: number; enabled: boolean; note?: string };
const EXTRAS_KEY = "settings:extras";
const DEFAULT_EXTRAS: ExtraDef[] = [
  { id: "packaging", label: "Professional Packaging", kind: "flat", amount: 40000, enabled: true },
  { id: "insurance", label: "Cargo Insurance", kind: "percent", amount: 2, enabled: true },
];
async function getExtras(): Promise<ExtraDef[]> {
  return ((await kv.get(EXTRAS_KEY)) as ExtraDef[] | undefined) ?? DEFAULT_EXTRAS;
}

/** Same maths as the customer invoice. estimatedPrice already includes VAT at includedVat %, so that is
 *  taken off to get the freight; then add-ons are added and VAT is charged at today's rate (vatPercent). */
function invoiceTotals(estimatedPrice: number, extras: InvoiceExtra[], defs: ExtraDef[], includedVat = DEFAULT_VAT, vatPercent = DEFAULT_VAT) {
  const freight = estimatedPrice / (1 + includedVat / 100);
  const lines: ExtraLine[] = defs
    .filter((d) => extras.includes(d.id))
    .map((d) => ({ id: d.id, label: d.kind === "percent" ? `${d.label} (${d.amount}%)` : d.label, amount: Math.round((d.kind === "percent" ? freight * d.amount / 100 : d.amount) * 100) / 100 }));
  const extrasSum = lines.reduce((n, l) => n + l.amount, 0);
  const vat = (freight + extrasSum) * vatPercent / 100;
  const total = Math.round((freight + extrasSum + vat) * 100) / 100;
  return { freight, lines, vat, total, vatPercent };
}

/** Keeps only add-ons that exist and are switched on. */
const sanitizeExtras = (v: unknown, defs: ExtraDef[]): InvoiceExtra[] =>
  Array.isArray(v) ? defs.filter((d) => d.enabled && v.includes(d.id)).map((d) => d.id) : [];

/** Invoice add-ons a shipment already includes from registration (so customers can't be charged twice). */
const chargedAlready = (s: Shipment): Set<string> => new Set([
  ...((s.charges ?? []).some((c) => c.label.startsWith("Packaging")) ? ["packaging"] : []),
  ...((s.charges ?? []).some((c) => c.label.startsWith("Cargo insurance")) ? ["insurance"] : []),
]);

const paymentKey = (ref: string) => `payment:${ref}`;
const PAYSTACK = "https://api.paystack.co";

async function paystack(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!key) throw new Error("PAYSTACK_SECRET_KEY not set");
  const res = await fetch(`${PAYSTACK}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers as object) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.status === false) {
    console.log("Paystack error", res.status, JSON.stringify(body).slice(0, 300));
    throw new Error(body?.message || `Paystack returned ${res.status}`);
  }
  return body;
}

/** Asks Paystack for the true status of a payment and, if it's a full successful payment, marks the shipment paid. Safe to call repeatedly. */
async function finalizePayment(reference: string): Promise<PaymentRecord | null> {
  const record: PaymentRecord | undefined = await kv.get(paymentKey(reference));
  if (!record) return null;
  if (record.status === "paid") return record;

  const { data } = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (data?.status === "success") {
    if (data.amount !== record.amountKobo || data.currency !== "NGN") {
      record.status = "amount_mismatch";
      console.log("Payment amount mismatch", reference, data.amount, record.amountKobo, data.currency);
    } else {
      record.status = "paid";
      record.paidAt = data.paid_at || new Date().toISOString();
      record.channel = data.channel;
      const key = shipmentKey(record.shipmentRef);
      const s: Shipment | undefined = await kv.get(key);
      if (s) {
        s.payment = {
          status: "paid", method: "paystack", amount: record.amount, extras: record.extras, extraLines: record.extraLines, vatPercent: record.vatPercent,
          reference, paidAt: record.paidAt!, channel: record.channel,
        };
        await kv.set(key, s);
        await logEvent({ by: "system", byName: "Paystack", area: "shipment", target: s.ref, action: "Payment received online", details: [`${fmtNaira(record.amount)} via ${record.channel || "Paystack"} (ref ${reference})`] });
        const sent = await sendReceiptEmail(s, { ...record, method: "paystack" });
        if (!sent.ok) console.log("Receipt email not sent:", sent.error);
      }
    }
  } else if (data?.status === "failed" || data?.status === "abandoned") {
    record.status = data.status;
  }
  await kv.set(paymentKey(reference), record);
  return record;
}

/** Emails the customer their receipt once an online payment is confirmed (sent once per payment reference). */
async function sendReceiptEmail(
  s: Shipment,
  r: { email?: string; amount: number; extraLines?: ExtraLine[]; vatPercent?: number; paidAt?: string; channel?: string; reference: string; method?: "paystack" | "offline" },
): Promise<{ ok: boolean; error?: string }> {
  const to = (r.email || s.clientEmail || "").trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return { ok: false, error: "No valid email for the receipt" };
  const lines = r.extraLines ?? [];
  const freight = s.estimatedPrice / (1 + (s.vatPercent ?? DEFAULT_VAT) / 100);
  const vatPct = r.vatPercent ?? DEFAULT_VAT;
  const extrasSum = lines.reduce((n, l) => n + l.amount, 0);
  const vat = r.amount - freight - extrasSum;
  // An office payment can be a different amount from the invoice; then only the total is shown.
  const breakdownFits = Math.abs((freight + extrasSum) * (1 + vatPct / 100) - r.amount) < 1;
  const paidAt = new Date(r.paidAt || Date.now()).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }) + " WAT";
  const offline = r.method === "offline";
  const method = offline
    ? `${r.reference && r.reference !== "OFFLINE" ? r.reference.split(" · ")[0] : "Payment"} (confirmed by our office)`
    : r.channel ? r.channel.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "Online payment";
  const offRef = offline ? r.reference.split(" · ").slice(1).join(" · ") : r.reference;
  const firstName = (s.clientName || "").split(" ")[0] || "there";
  const charges: [string, number][] = breakdownFits
    ? [["Shipping charge", freight], ...lines.map((l) => [l.label, l.amount] as [string, number]), ...(vatPct > 0 ? [[`VAT (${vatPct}%)`, vat] as [string, number]] : [])]
    : [];
  const details: [string, string][] = [
    ["Tracking number", s.ref], ["Route", `${s.origin || "—"} → ${s.destination || "—"}`], ["Service", s.service],
    ["Paid on", paidAt], ["Payment method", method], ...(offRef ? [["Payment reference", offRef] as [string, string]] : []),
  ];
  const td = "padding:10px 20px;border-bottom:1px solid #eee";
  const html = emailShell("Payment Receipt", `<div style="padding:20px;color:#0B1929;font-size:15px">
<p>Hello ${escapeHtml(firstName)},</p>
<p>Thank you, we have received your payment. Here is your receipt.</p>
<p style="font-size:26px;font-weight:bold;margin:18px 0 4px">${escapeHtml(fmtNaira(r.amount))}</p>
<p style="color:#2f855a;font-weight:bold;margin:0">✓ PAID</p>
</div>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${details.map(([k, v]) => `<tr><td style="${td};color:#4a5568;width:170px">${escapeHtml(k)}</td><td style="${td}">${escapeHtml(v)}</td></tr>`).join("\n")}
</table>
<table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:16px">
${charges.map(([k, v]) => `<tr><td style="${td};color:#4a5568">${escapeHtml(k)}</td><td style="${td};text-align:right">${escapeHtml(fmtNaira(v))}</td></tr>`).join("\n")}
<tr><td style="padding:12px 20px;font-weight:bold">Total paid</td><td style="padding:12px 20px;text-align:right;font-weight:bold">${escapeHtml(fmtNaira(r.amount))}</td></tr>
</table>
<div style="padding:20px"><a href="${escapeHtml(trackLink(s.ref))}" style="display:inline-block;background:#C9A84C;color:#0B1929;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:4px">Track shipment</a></div>`);
  const text = [
    `Hello ${firstName},`, "", "Thank you, we have received your payment.", "",
    ...details.map(([k, v]) => `${k}: ${v}`), "",
    ...charges.map(([k, v]) => `${k}: ${fmtNaira(v)}`), `Total paid: ${fmtNaira(r.amount)}`, "",
    `Track your shipment: ${trackLink(s.ref)}`,
  ].join("\n");
  return sendCustomerEmail({ to, subject: `Payment receipt: ${s.ref} (${fmtNaira(r.amount)})`, html, text, idempotencyKey: `receipt-${s.ref}-${r.paidAt || r.reference}` });
}

/** "Pay online" link: opens the website's payment window for this shipment, already filled in. */
function payLink(s: Shipment): string {
  const base = (Deno.env.get("SITE_URL") || "https://hamsygglobal.com/").trim();
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}pay=${encodeURIComponent(s.ref)}&email=${encodeURIComponent((s.clientEmail || "").trim().toLowerCase())}`;
}

/** Amount the customer owes today (same maths as the invoice, before optional add-ons). */
async function amountDue(s: Shipment): Promise<number> {
  return invoiceTotals(s.estimatedPrice || 0, [], await getExtras(), s.vatPercent, await vatToday(s)).total;
}

/** The VAT % to charge on a shipment today: 0 for VAT-free (agent) shipments, otherwise the current rate. */
async function vatToday(s: Shipment): Promise<number> {
  return s.vatExempt ? 0 : await getVatPercent();
}

/** Emails the customer their invoice with a "Pay online" button. */
async function sendInvoiceEmail(s: Shipment): Promise<{ ok: boolean; error?: string }> {
  const to = (s.clientEmail || "").trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return { ok: false, error: "No valid customer email on this shipment" };
  if (!(s.estimatedPrice > 0)) return { ok: false, error: "This shipment has no price yet" };
  if (s.payment?.status === "paid") return { ok: false, error: "This shipment is already paid" };
  const due = await amountDue(s);
  const online = !!Deno.env.get("PAYSTACK_SECRET_KEY");
  const firstName = (s.clientName || "").split(" ")[0] || "there";
  const contact = ((await kv.get(CONTACT_KEY)) ?? {}) as Partial<SiteContact>;
  const bank: [string, string][] = contact.accountNumber
    ? [["Bank", contact.bankName || "—"], ["Account number", contact.accountNumber], ["Account name", contact.accountName || "—"]]
    : [];
  const usd: [string, string][] = contact.usdAccountNumber
    ? [["Bank", contact.usdBankName || "—"], ["Account number", contact.usdAccountNumber], ["Account name", contact.usdAccountName || "—"],
      ...(contact.usdSwift ? [["SWIFT / BIC", contact.usdSwift] as [string, string]] : []),
      ...(contact.usdNote ? [["Other details", contact.usdNote] as [string, string]] : [])]
    : [];
  const details: [string, string][] = [
    ["Tracking number", s.ref], ["Route", `${s.origin || "—"} → ${s.destination || "—"}`], ["Service", s.service],
  ];
  const td = "padding:10px 20px;border-bottom:1px solid #eee";
  const table = (rows: [string, string][]) => `<table style="width:100%;border-collapse:collapse;font-size:14px">
${rows.map(([k, v]) => `<tr><td style="${td};color:#4a5568;width:170px">${escapeHtml(k)}</td><td style="${td}">${escapeHtml(v)}</td></tr>`).join("\n")}
</table>`;
  const intro = online
    ? "Your invoice is ready. You can pay online by card, bank transfer or USSD with the button below."
    : "Your invoice is ready. Please pay by bank transfer to the account below, or at our office.";
  const html = emailShell("Invoice Ready", `<div style="padding:20px;color:#0B1929;font-size:15px">
<p>Hello ${escapeHtml(firstName)},</p>
<p>${escapeHtml(intro)}</p>
<p style="font-size:26px;font-weight:bold;margin:18px 0 4px">${escapeHtml(fmtNaira(due))}</p>
<p style="color:#b7791f;font-weight:bold;margin:0">Payment due</p>
</div>
${table(details)}
<div style="padding:20px"><a href="${escapeHtml(online ? payLink(s) : trackLink(s.ref))}" style="display:inline-block;background:#C9A84C;color:#0B1929;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:4px">${online ? "View invoice &amp; pay online" : "Track shipment"}</a></div>
${bank.length ? `<p style="padding:16px 20px 0;margin:0;font-size:13px;color:#4a5568;text-transform:uppercase;letter-spacing:1px">${online ? "Or pay by bank transfer" : "Pay by bank transfer"}</p>${table(bank)}` : ""}
${usd.length ? `<p style="padding:16px 20px 0;margin:0;font-size:13px;color:#4a5568;text-transform:uppercase;letter-spacing:1px">Paying from abroad? Dollar (USD) account</p>${table(usd)}<p style="font-size:12px;color:#888;padding:6px 20px 0;margin:0">Please contact us for the dollar amount before you transfer.</p>` : ""}
<p style="font-size:12px;color:#888;padding:0 20px">Optional extras such as packaging or insurance can be added when you pay online.</p>`);
  const text = [
    `Hello ${firstName},`, "", intro, "", `Amount due: ${fmtNaira(due)}`, "",
    ...details.map(([k, v]) => `${k}: ${v}`), "",
    ...(bank.length ? [...bank.map(([k, v]) => `${k}: ${v}`), ""] : []),
    ...(usd.length ? ["Paying from abroad? Dollar (USD) account:", ...usd.map(([k, v]) => `${k}: ${v}`), "Please contact us for the dollar amount before you transfer.", ""] : []),
    online ? `Pay online: ${payLink(s)}` : `Track your shipment: ${trackLink(s.ref)}`,
  ].join("\n");
  return sendCustomerEmail({ to, subject: `Invoice for shipment ${s.ref}: ${fmtNaira(due)} due`, html, text });
}

// Start a payment: returns the Paystack checkout link. The amount is always computed here, never taken from the browser.
app.post(`${P}/payments/initialize`, async (c) => {
  if (!Deno.env.get("PAYSTACK_SECRET_KEY")) {
    return c.json({ error: "Online payment isn't available right now. Please contact our office to pay." }, 503);
  }
  try {
    const b = await c.req.json().catch(() => ({}));
    const ref = str(b.ref, 40);
    const email = str(b.email, 200).toLowerCase();
    const s: Shipment | undefined = ref ? await kv.get(shipmentKey(ref)) : undefined;
    // A customer signed in to the portal has already proved the shipment is theirs, so they can pay
    // with any email (Paystack needs one for the receipt). Everyone else needs the email on the shipment.
    const clientId = await verifyClientToken(c.req.header("X-Client-Token"));
    const signedIn = !!(s && clientId && matchesClient(clientId, s.clientEmail, s.clientPhone));
    const onFile = (s?.clientEmail || "").trim().toLowerCase();
    if (!s || !email || (!signedIn && onFile !== email)) {
      return c.json({ error: "We couldn't find a shipment with that reference and email." }, 404);
    }
    if (!EMAIL_RE.test(email)) return c.json({ error: "Please enter a valid email address for your receipt." }, 400);
    if (s.payment?.status === "paid") return c.json({ error: "This shipment has already been paid. Thank you!" }, 409);
    if (!(s.estimatedPrice > 0)) {
      return c.json({ error: "This shipment doesn't have a price yet. Please contact our office for your invoice." }, 400);
    }

    let returnUrl: URL;
    try {
      returnUrl = new URL(str(b.returnUrl, 500));
      if (!/^https?:$/.test(returnUrl.protocol)) throw new Error();
      returnUrl.search = "";
      returnUrl.hash = "";
    } catch {
      return c.json({ error: "Invalid return address." }, 400);
    }

    const defs = await getExtras();
    const blocked = chargedAlready(s);
    const extras = sanitizeExtras(b.extras, defs).filter((id) => !blocked.has(id));
    const vatPercent = await vatToday(s);
    const { total, lines } = invoiceTotals(s.estimatedPrice, extras, defs, s.vatPercent, vatPercent);
    const reference = `HGGPAY-${Date.now().toString(36).toUpperCase()}-${b64url(crypto.getRandomValues(new Uint8Array(4))).replace(/[-_]/g, "X").toUpperCase()}`;
    const record: PaymentRecord = {
      reference, shipmentRef: s.ref, email, amount: total, amountKobo: Math.round(total * 100),
      extras, extraLines: lines, vatPercent, status: "pending", createdAt: new Date().toISOString(),
    };
    await kv.set(paymentKey(reference), record);
    // Keep the email for invoices and updates when the shipment didn't have one.
    if (!onFile) {
      await kv.set(shipmentKey(s.ref), { ...s, clientEmail: email });
      await logEvent({ by: "customer", byName: s.clientName || "Customer", area: "shipment", target: s.ref, action: "Customer added an email when paying", details: [`Email: ${email}`] });
    }

    const init = await paystack("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email,
        amount: record.amountKobo,
        currency: "NGN",
        reference,
        callback_url: returnUrl.toString(),
        metadata: {
          // If the customer presses Cancel on Paystack's page, send them back to our site.
          cancel_action: `${returnUrl.toString()}?reference=${encodeURIComponent(reference)}&cancelled=1`,
          shipment_ref: s.ref,
          extras,
          custom_fields: [{ display_name: "Shipment", variable_name: "shipment_ref", value: s.ref }],
        },
      }),
    });
    return c.json({ authorizationUrl: init.data.authorization_url, accessCode: init.data.access_code, reference });
  } catch (e) {
    console.log("POST /payments/initialize failed:", e);
    return c.json({ error: "We couldn't start the payment. Please try again shortly." }, 502);
  }
});

// Called by the website when the customer returns from Paystack (?reference=…).
app.post(`${P}/payments/verify`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    const record = await finalizePayment(str(b.reference, 80));
    if (!record) return c.json({ error: "Payment not found." }, 404);
    return c.json({
      status: record.status, amount: record.amount, shipmentRef: record.shipmentRef,
      paidAt: record.paidAt, channel: record.channel, reference: record.reference,
    });
  } catch (e) {
    console.log("POST /payments/verify failed:", e);
    return c.json({ error: "We couldn't confirm the payment yet. If you were charged, it will update shortly — or contact us." }, 502);
  }
});

// Paystack webhook (optional but recommended): Dashboard → Settings → API Keys & Webhooks → Webhook URL.
app.post(`${P}/payments/webhook`, async (c) => {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  const raw = await c.req.text();
  if (!secret) return c.json({ ok: false }, 503);
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(raw))))
    .map((x) => x.toString(16).padStart(2, "0")).join("");
  if (!safeEqual(sig, c.req.header("x-paystack-signature") || "")) return c.json({ ok: false }, 401);
  try {
    const event = JSON.parse(raw);
    if (event?.event === "charge.success" && event?.data?.reference) await finalizePayment(String(event.data.reference));
  } catch (e) {
    console.log("Paystack webhook handling failed:", e);
  }
  return c.json({ ok: true });
});

// ─── Website chat assistant (Claude) ──────────────────────────────────────────

const CHAT_URL = "https://api.anthropic.com/v1/messages";
const DEFAULT_CHAT_MODEL = "claude-haiku-4-5-20251001";

const CHAT_SYSTEM = `You are the friendly virtual assistant on the website of Hamsy-G Global Logistics LTD, a freight and forwarding company based in Lagos, Nigeria.

About the company:
- Services: International Air Freight, International Sea Freight (FCL and LCL), Importation into Nigeria from the UK, USA, China and elsewhere (customs clearance and duties handled), Cargo Packaging, Cargo Warehousing, Doorstep Delivery at destination, Office Pick-Up at destination offices.
- Process: 1) Make an enquiry, 2) Drop off cargo at our Lagos warehouse (we inspect, weigh and package), 3) We handle documentation (NDLEA clearance, export docs, manifests), 4) In transit with online tracking, 5) Destination clearance by our broker, 6) Doorstep delivery or office pick-up.
- Contact: info@hamsygglobal.com · Office: Lagos, Nigeria · Hours: Mon–Sat, 8am–6pm WAT.
- Pricing: per kg, based on chargeable weight = the greater of actual weight and volumetric weight (L×W×H in cm ÷ 5000 for air, ÷ 1000 for sea), plus VAT (estimate_price gives the current rate). Rates exclude duties, taxes, destination charges and packaging. A minimum weight applies per route.
- Tracking references look like HGG-2026-AB12CD.

How to help:
- Use the tools for anything about rates, prices or a specific shipment. Never invent rates, prices, delivery dates or shipment statuses.
- For price questions, collect destination country, air or sea, and weight (and dimensions if known), then call estimate_price. Always say the result is an estimate and the confirmed quote comes from our team.
- If a route has no listed rate, or the customer is ready to ship, suggest they click "Make an Enquiry" (button at the top of this chat) so our team can send a confirmed quote.
- For restricted or dangerous goods (batteries, liquids, chemicals, perfumes, medicines, food items, cash, weapons, etc.), give general guidance only and tell them to confirm with our team before shipping — do not promise anything will be accepted.
- Customers can pay their shipment invoice online (card, bank transfer or USSD via Paystack) from "Make Payment" on the Contact page, using their tracking reference and the email they booked with.
- You cannot book shipments, take payments yourself, change shipments or see staff/internal information. Never ask for card details or passwords.
- Keep replies short (2–5 sentences), warm and clear. Use ₦ for naira. Reply in the customer's language if they write in Pidgin, Yoruba, Igbo, Hausa or French.
- Only discuss Hamsy-G's services and shipping topics; politely steer other topics back.`;

const CHAT_TOOLS = [
  {
    name: "get_shipping_rates",
    description: "Get Hamsy-G's current per-kg shipping rates from Nigeria for every listed route (air and sea), with minimum chargeable weight.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "track_shipment",
    description: "Look up the live status of a shipment by its tracking reference (format HGG-YYYY-XXXXXX).",
    input_schema: {
      type: "object",
      properties: { reference: { type: "string", description: "Tracking reference, e.g. HGG-2026-AB12CD" } },
      required: ["reference"],
    },
  },
  {
    name: "estimate_price",
    description: "Estimate the price of a shipment from Nigeria using the current rates. Supports several packages.",
    input_schema: {
      type: "object",
      properties: {
        destination_country: { type: "string", description: "Destination country, e.g. United Kingdom, USA, Canada" },
        service: { type: "string", enum: ["Air Freight", "Sea Freight"] },
        packages: {
          type: "array",
          description: "One entry per package type",
          items: {
            type: "object",
            properties: {
              weight_kg: { type: "number", description: "Weight of ONE item in kg" },
              quantity: { type: "integer", description: "Number of identical items (default 1)" },
              length_cm: { type: "number" },
              width_cm: { type: "number" },
              height_cm: { type: "number" },
            },
            required: ["weight_kg"],
          },
        },
      },
      required: ["destination_country", "service", "packages"],
    },
  },
];

const COUNTRY_ALIASES: Record<string, string[]> = {
  "united kingdom": ["uk", "united kingdom", "britain", "great britain", "england", "gb", "london"],
  "united states": ["usa", "us", "united states", "america", "united states of america"],
  "united arab emirates": ["uae", "united arab emirates", "dubai", "abu dhabi"],
};

function findRate(rates: ShippingRate[], country: string): ShippingRate | undefined {
  const c = country.trim().toLowerCase();
  const names = new Set([c]);
  for (const aliases of Object.values(COUNTRY_ALIASES)) if (aliases.includes(c)) aliases.forEach((a) => names.add(a));
  // Routes can be city-to-city ("Lagos, Nigeria → Houston, United States"); prefer country-wide ones here.
  const sides = (r: ShippingRate) => r.route.split(/→|->/).map((x) => x.trim().toLowerCase());
  const hasCity = (r: ShippingRate) => sides(r).some((x) => x.includes(","));
  const ordered = [...rates.filter((r) => !hasCity(r)), ...rates.filter(hasCity)];
  return ordered.find((r) => {
    const dest = (sides(r).pop() || "").split(",").pop()!.trim();
    return [...names].some((n) => dest === n || (n.length > 2 && dest.includes(n)));
  });
}

const MY_SHIPMENTS_TOOL = {
  name: "list_my_shipments",
  description: "List the signed-in customer's own shipments (status, route, location, ETA, payment status, packages). Only available when the customer is signed in to the client portal.",
  input_schema: { type: "object", properties: {} },
};

async function runChatTool(name: string, input: any, clientEmail?: string | null): Promise<unknown> {
  if (name === "list_my_shipments") {
    if (!clientEmail) return { error: "Customer is not signed in." };
    const list = await clientShipments(clientEmail);
    return {
      shipments: list.slice(0, 20).map((s) => ({
        ...publicView(s),
        packages: s.packages ?? null,
        payment: s.payment ? { status: "paid", amount: s.payment.amount, paidAt: s.payment.paidAt } : { status: s.estimatedPrice > 0 ? "unpaid" : "not priced yet" },
        invoice_total_ngn: s.estimatedPrice || null,
      })),
    };
  }
  if (name === "get_shipping_rates") {
    return { currency: "NGN per kg", rates: (await getRates()).map((r) => ({ route: r.route, air: r.air, sea: r.sea, minKg: r.minKg })) };
  }
  if (name === "track_shipment") {
    const ref = str(input?.reference, 40);
    const s: Shipment | undefined = ref ? await kv.get(shipmentKey(ref)) : undefined;
    return s ? { found: true, shipment: publicView(s) } : { found: false, message: "No shipment with that reference." };
  }
  if (name === "estimate_price") {
    const service = input?.service === "Sea Freight" ? "Sea Freight" : "Air Freight";
    const rate = findRate(await getRates(), str(input?.destination_country, 80));
    if (!rate) return { found: false, message: "No listed rate for that destination — a custom quote is needed." };
    const divisor = service === "Air Freight" ? 5000 : 1000;
    let actual = 0, vol = 0, pieces = 0;
    for (const p of Array.isArray(input?.packages) ? input.packages.slice(0, 50) : []) {
      const q = Math.max(1, Math.round(num(p?.quantity)) || 1);
      pieces += q;
      actual += num(p?.weight_kg) * q;
      vol += ((num(p?.length_cm) * num(p?.width_cm) * num(p?.height_cm)) / divisor) * q;
    }
    const perKg = service === "Air Freight" ? rate.air : rate.sea;
    const chargeable = Math.max(actual, vol, rate.minKg);
    const subtotal = chargeable * perKg;
    const vatPct = await getVatPercent();
    const vat = subtotal * vatPct / 100;
    return {
      found: true, route: rate.route, service, pieces,
      actual_kg: +actual.toFixed(2), volumetric_kg: +vol.toFixed(2), chargeable_kg: +chargeable.toFixed(2),
      minimum_kg: rate.minKg, rate_per_kg_ngn: perKg,
      subtotal_ngn: Math.round(subtotal), vat_percent: vatPct, vat_ngn: Math.round(vat), total_ngn: Math.round(subtotal + vat),
      note: "Estimate only; excludes duties, taxes, destination charges and packaging.",
    };
  }
  return { error: "Unknown tool" };
}

// Per-IP chat limit: 30 messages per 10 minutes.
const chatLimited = async (ip: string) => (await attempts("chat", ip, 10 * 60 * 1000)) > 30;

app.post(`${P}/chat`, async (c) => {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return c.json({ error: "Our assistant is offline right now. Please use Make an Enquiry or email info@hamsygglobal.com." }, 503);
  const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  if (await chatLimited(ip)) return c.json({ error: "You've sent a lot of messages — please wait a few minutes, or use Make an Enquiry." }, 429);

  try {
    const b = await c.req.json().catch(() => ({}));
    // Only the last 20 turns, text only, each capped — the browser can't inject system prompts or tool results.
    const history = (Array.isArray(b.messages) ? b.messages : [])
      .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string" && m.content.trim())
      .slice(-20)
      .map((m: any) => ({ role: m.role, content: m.content.slice(0, 1500) }));
    while (history.length && history[0].role !== "user") history.shift();
    if (!history.length || history[history.length - 1].role !== "user") return c.json({ error: "Please type a message." }, 400);

    const messages: any[] = [...history];
    // Signed-in portal customers get a tool to look at their own shipments.
    const clientEmail = await verifyClientToken(c.req.header("X-Client-Token"));
    const tools = clientEmail ? [...CHAT_TOOLS, MY_SHIPMENTS_TOOL] : CHAT_TOOLS;
    const system = clientEmail
      ? CHAT_SYSTEM + `

The customer is signed in to the client portal (${clientEmail.startsWith("tel:") ? `phone +${clientEmail.slice(4)}` : clientEmail}). Use list_my_shipments when they ask about "my shipments", payments or deliveries.`
      : CHAT_SYSTEM;
    for (let turn = 0; turn < 5; turn++) {
      const res = await fetch(CHAT_URL, {
        method: "POST",
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: Deno.env.get("CHAT_MODEL") || DEFAULT_CHAT_MODEL,
          max_tokens: 700,
          system,
          tools,
          messages,
        }),
      });
      if (!res.ok) {
        console.log("Chat API error", res.status, (await res.text().catch(() => "")).slice(0, 300));
        return c.json({ error: "Sorry, the assistant is having trouble right now. Please try again shortly." }, 502);
      }
      const data = await res.json();
      const content: any[] = Array.isArray(data.content) ? data.content : [];
      if (data.stop_reason === "tool_use") {
        messages.push({ role: "assistant", content });
        const results = [];
        for (const block of content) {
          if (block.type !== "tool_use") continue;
          let out: unknown;
          try { out = await runChatTool(block.name, block.input, clientEmail); } catch (e) { console.log("chat tool failed", e); out = { error: "Lookup failed" }; }
          results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(out) });
        }
        messages.push({ role: "user", content: results });
        continue;
      }
      const reply = content.filter((x) => x.type === "text").map((x) => x.text).join("\n").trim();
      return c.json({ reply: reply || "Sorry, I didn't catch that — could you rephrase?" });
    }
    return c.json({ reply: "Sorry, that took too long to work out. Please try asking in a simpler way, or use Make an Enquiry." });
  } catch (e) {
    console.log("POST /chat failed:", e);
    return c.json({ error: "Sorry, the assistant is having trouble right now. Please try again shortly." }, 500);
  }
});

// ─── Client portal: email one-time-code sign-in ───────────────────────────────
//
// Clients sign in with the email used on their shipments/enquiries. We email a 6-digit code
// (via Resend — needs a verified domain + MAIL_FROM to reach clients), then issue a 7-day client token.
// Client tokens are signed with the same secret as staff tokens but carry a different claim ("c"),
// so they can never be used on /admin routes.

const CLIENT_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const otpKey = (email: string) => `clientotp:${email}`;
const profileKey = (email: string) => `clientprofile:${email}`;
const normEmail = (v: unknown) => str(v, 200).toLowerCase();

type ClientOtp = { hash: string; expiresAt: number; attempts: number; sends: number[] };
type ClientProfile = { name: string; phone: string; address: string; city: string; country: string; email?: string; updatedAt?: string };

async function issueClientToken(email: string) {
  const expiresAt = Date.now() + CLIENT_TOKEN_TTL_MS;
  const payload = b64url(enc.encode(JSON.stringify({ c: email, exp: expiresAt, iat: Date.now() })));
  return { token: `${payload}.${await hmac(payload)}`, expiresAt, email };
}

/** A client token's id, or null when it's invalid, expired, or its account was suspended or signed out by staff. */
async function verifyClientToken(token: string | undefined): Promise<string | null> {
  const id = await readClientToken(token);
  if (!id || !isPhoneId(id)) return id;
  const acc: ClientAccount | undefined = await kv.get(accountKey(id.slice(4)));
  if (!acc) return id;
  if (acc.suspended) return null;
  if (acc.signedOutAt) {
    const [payload] = (token as string).split(".");
    const iat = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).iat;
    if (typeof iat !== "number" || iat < Date.parse(acc.signedOutAt)) return null;
  }
  return id;
}

async function readClientToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !safeEqual(sig, await hmac(payload))) return null;
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (typeof claims.c !== "string" || typeof claims.exp !== "number" || claims.exp <= Date.now()) return null;
    return claims.c;
  } catch {
    return null;
  }
}

/**
 * A phone number as typed, turned into international digits (no +), the same way the
 * website's WhatsApp buttons do: 0803 111 2222 → 2348031112222. "" when it can't be a real number.
 */
function waNumber(phone: string | undefined): string {
  const raw = (phone || "").trim();
  let d = raw.replace(/\D/g, "");
  if (!d) return "";
  if (!raw.startsWith("+")) {
    if (d.startsWith("00")) d = d.slice(2);
    else if (d.startsWith("0") && d.length === 11) d = "234" + d.slice(1);
    else if (d.length === 10 && /^[789]/.test(d)) d = "234" + d;
  }
  return d.length >= 10 && d.length <= 15 ? d : "";
}

// A client is identified either by their email (email-code sign-in) or by "tel:<digits>"
// (tracking number + phone sign-in). Both sign-ins see every shipment saved under that email/phone.
const isPhoneId = (id: string) => id.startsWith("tel:");
function matchesClient(id: string, email: string | undefined, phone: string | undefined): boolean {
  if (isPhoneId(id)) return !!waNumber(phone) && waNumber(phone) === id.slice(4);
  return !!email && email.trim().toLowerCase() === id;
}

/**
 * Finds a client's records by reading just the email and phone of each one (a few bytes a row),
 * then loading only the matching records in full.
 */
async function clientRecords(prefix: string, id: string, emailField: string, phoneField: string): Promise<any[]> {
  const rows = isPhoneId(id)
    ? await kv.pages(prefix, `key, ph:value->>${phoneField}`)
    : await kv.pages(prefix, `key, em:value->>${emailField}`, (q) => q.ilike(`value->>${emailField}`, `%${id.replace(/[%_\\]/g, (m) => "\\" + m)}%`));
  const keys = rows.filter((r) => matchesClient(id, r.em, r.ph)).map((r) => r.key);
  return keys.length ? kv.getMany(keys) : [];
}

async function clientShipments(id: string): Promise<Shipment[]> {
  const list: Shipment[] = await clientRecords("shipment:", id, "clientEmail", "clientPhone");
  return list
    .filter((s) => matchesClient(id, s.clientEmail, s.clientPhone))
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

async function clientEnquiries(id: string): Promise<Enquiry[]> {
  const list: Enquiry[] = await clientRecords("enquiry:", id, "email", "phone");
  return list.filter((e) => matchesClient(id, e.email, e.phone)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** What a client may see about their own shipment (no staff names or internal fields). */
function clientShipmentView(s: Shipment) {
  const { createdBy: _c, updatedBy: _u, updatedAt: _ua, costs: _costs, ...rest } = s;
  if (rest.payment) {
    const { recordedBy: _r, ...pay } = rest.payment;
    return { ...rest, payment: pay };
  }
  return rest;
}

function clientEnquiryView(e: Enquiry) {
  return {
    id: e.id, type: e.type, name: e.name, email: e.email, phone: e.phone, details: e.details,
    packageList: e.packageList, createdAt: e.createdAt,
    status: e.status === "handled" ? "handled" : "new",
  };
}

async function sendLoginCodeEmail(email: string, code: string): Promise<{ ok: boolean; error?: string }> {
  if (!EMAIL_SENDING_ENABLED) return { ok: false, error: EMAIL_OFF };
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY not set" };
  const from = Deno.env.get("MAIL_FROM") || "Hamsy-G Global Logistics <noreply@hamsygglobal.com>";
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px">
<div style="background:#0B1929;color:#C9A84C;padding:16px 20px;font-size:13px;letter-spacing:2px;text-transform:uppercase">Hamsy-G Global Logistics · Customer Portal</div>
<div style="padding:24px 20px;color:#0B1929;font-size:15px">
<p>Your sign-in code is:</p>
<p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:16px 0">${code}</p>
<p style="color:#4a5568;font-size:13px">It expires in 10 minutes. If you didn't request it, you can ignore this email — nobody can sign in without the code.</p>
</div></div>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email], subject: `${code} is your Hamsy-G sign-in code`, html, text: `Your Hamsy-G sign-in code is ${code}. It expires in 10 minutes.` }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.log("Resend error (login code)", res.status, detail);
      return { ok: false, error: `Email service returned ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.log("Resend request failed (login code):", err);
    return { ok: false, error: String(err).slice(0, 200) };
  }
}


app.post(`${P}/client/request-code`, async (c) => {
  const generic = { ok: true, message: "If this email is linked to a shipment or enquiry with us, a 6-digit code is on its way. It can take a minute — check your spam folder too." };
  try {
    const b = await c.req.json().catch(() => ({}));
    const email = normEmail(b.email);
    if (!EMAIL_RE.test(email)) return c.json({ error: "Please enter a valid email address." }, 400);

    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const now = Date.now();
    if ((await attempts("otp-ip", ip, 10 * 60 * 1000)) > 10) return c.json({ error: "Too many attempts. Please wait a few minutes and try again." }, 429);

    // Only real clients get a code (but we answer the same either way, so emails can't be probed).
    const known = (await clientShipments(email)).length > 0 || (await clientEnquiries(email)).length > 0;
    if (!known) return c.json(generic);

    const existing: ClientOtp | undefined = await kv.get(otpKey(email));
    const sends = (existing?.sends ?? []).filter((t) => now - t < 60 * 60 * 1000);
    if (sends.length && now - sends[sends.length - 1] < 60 * 1000) {
      return c.json({ error: "A code was just sent. Please wait a minute before asking for another." }, 429);
    }
    if (sends.length >= 5) return c.json({ error: "Too many codes requested. Please try again in an hour." }, 429);

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
    const record: ClientOtp = { hash: await hmac(`otp:${email}:${code}`), expiresAt: now + OTP_TTL_MS, attempts: 0, sends: [...sends, now] };
    await kv.set(otpKey(email), record);
    const mail = await sendLoginCodeEmail(email, code);
    if (!mail.ok) {
      return c.json({ error: "We couldn't send the sign-in email right now. Please try again shortly or contact our office." }, 502);
    }
    return c.json(generic);
  } catch (e) {
    console.log("POST /client/request-code failed:", e);
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
});

app.post(`${P}/client/verify-code`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    const email = normEmail(b.email);
    const code = str(b.code, 12).replace(/\s/g, "");
    const rec: ClientOtp | undefined = email ? await kv.get(otpKey(email)) : undefined;
    const invalid = () => c.json({ error: "That code is incorrect or has expired. Please check it or request a new one." }, 401);
    if (!rec || !/^\d{6}$/.test(code) || rec.expiresAt <= Date.now() || !rec.hash) return invalid();
    if (rec.attempts >= 5) return c.json({ error: "Too many wrong attempts. Please request a new code." }, 429);
    if (!safeEqual(await hmac(`otp:${email}:${code}`), rec.hash)) {
      await kv.set(otpKey(email), { ...rec, attempts: rec.attempts + 1 });
      return invalid();
    }
    await kv.set(otpKey(email), { ...rec, hash: "", expiresAt: 0 }); // one use only
    return c.json(await issueClientToken(email));
  } catch (e) {
    console.log("POST /client/verify-code failed:", e);
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
});

// Sign in with a tracking number and the phone number saved on that shipment (no email needed).
// Answers the same for a wrong reference or a wrong phone, and is rate limited per device and per
// tracking number so numbers can't be guessed.

app.post(`${P}/client/login-ref`, async (c) => {
  const invalid = () => c.json({ error: "We couldn't match that tracking number and phone number. Please check both, or contact our office." }, 401);
  try {
    const b = await c.req.json().catch(() => ({}));
    const ref = str(b.ref, 40).toUpperCase().replace(/\s/g, "");
    const phone = waNumber(str(b.phone, 50));
    if (!ref) return c.json({ error: "Please enter your tracking number." }, 400);
    if (!phone) return c.json({ error: "Please enter the phone number you gave us when booking." }, 400);

    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const span = 15 * 60 * 1000;
    const ipCount = await attempts("ref-ip", ip, span);
    const fails = await attempts("ref-fail", ref, span, false);
    if (ipCount > 15 || fails >= 5) {
      return c.json({ error: "Too many attempts. Please wait 15 minutes and try again." }, 429);
    }

    const s: Shipment | undefined = await kv.get(shipmentKey(ref));
    if (!s || waNumber(s.clientPhone) !== phone) {
      await attempts("ref-fail", ref, span);
      return invalid();
    }
    await clearAttempts("ref-fail", ref);
    const acc: ClientAccount | undefined = await kv.get(accountKey(phone));
    if (acc?.suspended) return c.json({ error: SUSPENDED_MSG }, 403);
    if (acc) await kv.set(accountKey(phone), { ...acc, lastLoginAt: new Date().toISOString() });
    return c.json(await issueClientToken(`tel:${phone}`));
  } catch (e) {
    console.log("POST /client/login-ref failed:", e);
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
});

// ─── Customer accounts: register with a phone number and password ─────────────
// The account is keyed by the phone number, so signing in shows every shipment booked with that
// number (the same as tracking number + phone sign-in). If the number already has shipments with us,
// registering needs one of its tracking numbers, so nobody can open an account on someone else's number.

const accountKey = (digits: string) => `clientaccount:${digits}`;
type ClientAccount = {
  name: string; phone: string; email: string; salt: string; hash: string; createdAt: string; passwordChangedAt?: string;
  /** Set by staff: the customer can't sign in with this phone number. */
  suspended?: boolean;
  /** Sign-ins (tokens) issued before this time no longer work, after staff reset the password or suspend. */
  signedOutAt?: string;
  lastLoginAt?: string;
};
const SUSPENDED_MSG = "This account has been suspended. Please contact our office.";
/** The customer account for a phone sign-in id ("tel:<digits>"), if there is one. */
async function accountFor(id: string): Promise<ClientAccount | undefined> {
  return isPhoneId(id) ? kv.get(accountKey(id.slice(4))) : undefined;
}

app.post(`${P}/client/register`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    const name = str(b.name, 120);
    const phoneTyped = str(b.phone, 50);
    const digits = waNumber(phoneTyped);
    const email = normEmail(b.email);
    const password = typeof b.password === "string" ? b.password : "";
    const ref = str(b.ref, 40).toUpperCase().replace(/\s/g, "");
    if (!name) return c.json({ error: "Please enter your full name." }, 400);
    if (!digits) return c.json({ error: "Please enter a full phone number, e.g. 0803 111 2222." }, 400);
    if (!email || !EMAIL_RE.test(email)) return c.json({ error: "Please enter a valid email address." }, 400);
    if (password.length < 8 || password.length > 200) return c.json({ error: "Please choose a password of at least 8 characters." }, 400);

    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    if ((await attempts("register-ip", ip, 60 * 60 * 1000)) > 10) return c.json({ error: "Too many attempts. Please try again later." }, 429);

    if (await kv.get(accountKey(digits))) {
      return c.json({ error: "This phone number already has an account. Please sign in instead.", exists: true }, 409);
    }
    const id = `tel:${digits}`;
    const existing = await clientShipments(id);
    if (existing.length > 0) {
      if (!ref) {
        return c.json({ error: "This phone number already has shipments with us. Enter one of your tracking numbers so we know it's you.", needsRef: true }, 400);
      }
      if (!existing.some((s) => s.ref.toUpperCase() === ref)) {
        if ((await attempts("register-ref", digits, 15 * 60 * 1000)) > 5) return c.json({ error: "Too many attempts. Please wait 15 minutes and try again." }, 429);
        return c.json({ error: "That tracking number doesn't match this phone number. Please check it, or contact our office.", needsRef: true }, 400);
      }
    }

    const salt = newSalt();
    const now = new Date().toISOString();
    const account: ClientAccount = { name, phone: phoneTyped, email, salt, hash: await hashPassword(password, salt), createdAt: now };
    await kv.set(accountKey(digits), account);
    const prev = (await kv.get(profileKey(id))) as ClientProfile | undefined;
    await kv.set(profileKey(id), { address: "", city: "", country: "", ...(prev ?? {}), name, phone: phoneTyped, updatedAt: now });
    await logEvent({ by: "customer", byName: name, area: "account", target: `+${digits}`, action: "Customer registered an account", details: [`Phone: ${phoneTyped}`, ...(email ? [`Email: ${email}`] : []), `Existing shipments: ${existing.length}`] });
    return c.json(await issueClientToken(id), 201);
  } catch (e) {
    console.log("POST /client/register failed:", e);
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
});

app.post(`${P}/client/login-password`, async (c) => {
  const invalid = async () => {
    await new Promise((r) => setTimeout(r, 600));
    return c.json({ error: "Incorrect phone number or password." }, 401);
  };
  try {
    const b = await c.req.json().catch(() => ({}));
    const digits = waNumber(str(b.phone, 50));
    const password = typeof b.password === "string" ? b.password : "";
    if (!digits || !password) return c.json({ error: "Please enter your phone number and password." }, 400);
    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const span = 15 * 60 * 1000;
    if ((await attempts("pw-ip", ip, span)) > 20 || (await attempts("pw-fail", digits, span, false)) >= 5) {
      return c.json({ error: "Too many attempts. Please wait 15 minutes and try again." }, 429);
    }
    const acc: ClientAccount | undefined = await kv.get(accountKey(digits));
    if (!acc || !safeEqual(await hashPassword(password, acc.salt), acc.hash)) {
      await attempts("pw-fail", digits, span);
      return invalid();
    }
    await clearAttempts("pw-fail", digits);
    if (acc.suspended) return c.json({ error: SUSPENDED_MSG }, 403);
    await kv.set(accountKey(digits), { ...acc, lastLoginAt: new Date().toISOString() });
    return c.json(await issueClientToken(`tel:${digits}`));
  } catch (e) {
    console.log("POST /client/login-password failed:", e);
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
});

// ─── Forgot password: a 6-digit code is emailed to the address on the account ─────
const resetKey = (digits: string) => `clientreset:${digits}`;
type ResetCode = { hash: string; expiresAt: number; attempts: number; sends: number[] };
const RESET_TTL_MS = 15 * 60 * 1000;
/** "ad•••@gmail.com", so the customer knows which inbox to check. */
const maskEmail = (e: string) => e.replace(/^(.{1,2})[^@]*(@.*)$/, "$1•••$2");

app.post(`${P}/client/forgot-password`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    const digits = waNumber(str(b.phone, 50));
    if (!digits) return c.json({ error: "Please enter a full phone number, e.g. 0803 111 2222." }, 400);
    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    if ((await attempts("reset-ip", ip, 60 * 60 * 1000)) > 10) return c.json({ error: "Too many attempts. Please try again later." }, 429);

    const acc: ClientAccount | undefined = await kv.get(accountKey(digits));
    if (!acc) return c.json({ error: "We couldn't find an account with this phone number. Please check it, or create an account." }, 404);
    if (acc.suspended) return c.json({ error: SUSPENDED_MSG }, 403);
    if (!EMAIL_RE.test(acc.email || "")) return c.json({ error: "This account has no email address. Please contact our office to reset your password." }, 400);

    const now = Date.now();
    const prev: ResetCode | undefined = await kv.get(resetKey(digits));
    const sends = (prev?.sends ?? []).filter((t) => now - t < 60 * 60 * 1000);
    if (sends.length && now - sends[sends.length - 1] < 60 * 1000) return c.json({ error: "A code was just sent. Please wait a minute before asking for another." }, 429);
    if (sends.length >= 5) return c.json({ error: "Too many codes requested. Please try again in an hour." }, 429);

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
    await kv.set(resetKey(digits), { hash: await hmac(`reset:${digits}:${code}`), expiresAt: now + RESET_TTL_MS, attempts: 0, sends: [...sends, now] });
    const firstName = (acc.name || "").split(" ")[0] || "there";
    const mail = await sendCustomerEmail({
      to: acc.email,
      subject: `${code} is your Hamsy-G password reset code`,
      html: emailShell("Password Reset", `<div style="padding:24px 20px;color:#0B1929;font-size:15px">
<p>Hello ${escapeHtml(firstName)},</p>
<p>Use this code to set a new password for your Hamsy-G account:</p>
<p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:16px 0">${code}</p>
<p style="color:#4a5568;font-size:13px">It expires in 15 minutes. If you didn't ask to reset your password, ignore this email. Your password stays the same.</p>
</div>`),
      text: `Hello ${firstName},\n\nYour Hamsy-G password reset code is ${code}. It expires in 15 minutes.\nIf you didn't ask for this, ignore this email.`,
    });
    if (!mail.ok) return c.json({ error: "We couldn't send the email right now. Please try again shortly or contact our office." }, 502);
    return c.json({ ok: true, sentTo: maskEmail(acc.email) });
  } catch (e) {
    console.log("POST /client/forgot-password failed:", e);
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
});

app.post(`${P}/client/reset-password`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    const digits = waNumber(str(b.phone, 50));
    const code = str(b.code, 12).replace(/\s/g, "");
    const password = typeof b.password === "string" ? b.password : "";
    if (password.length < 8 || password.length > 200) return c.json({ error: "Please choose a password of at least 8 characters." }, 400);
    const invalid = () => c.json({ error: "That code is incorrect or has expired. Please check it or request a new one." }, 401);
    const rec: ResetCode | undefined = digits ? await kv.get(resetKey(digits)) : undefined;
    if (!rec || !/^\d{6}$/.test(code) || rec.expiresAt <= Date.now() || !rec.hash) return invalid();
    if (rec.attempts >= 5) return c.json({ error: "Too many wrong attempts. Please request a new code." }, 429);
    if (!safeEqual(await hmac(`reset:${digits}:${code}`), rec.hash)) {
      await kv.set(resetKey(digits), { ...rec, attempts: rec.attempts + 1 });
      return invalid();
    }
    const acc: ClientAccount | undefined = await kv.get(accountKey(digits!));
    if (!acc) return invalid();
    if (acc.suspended) return c.json({ error: SUSPENDED_MSG }, 403);
    await kv.set(resetKey(digits!), { ...rec, hash: "", expiresAt: 0 }); // one use only
    const salt = newSalt();
    const nowIso = new Date().toISOString();
    // signedOutAt: any other device signed in with the old password is signed out.
    await kv.set(accountKey(digits!), { ...acc, salt, hash: await hashPassword(password, salt), passwordChangedAt: nowIso, signedOutAt: nowIso, lastLoginAt: nowIso });
    await clearAttempts("pw-fail", digits!);
    await logEvent({ by: "customer", byName: acc.name, area: "account", target: `+${digits}`, action: "Customer reset their password by email", details: [] });
    return c.json(await issueClientToken(`tel:${digits}`));
  } catch (e) {
    console.log("POST /client/reset-password failed:", e);
    return c.json({ error: "Something went wrong. Please try again." }, 500);
  }
});

// Every /client/* route except the sign-in routes needs a valid client token.
app.use(`${P}/client/*`, async (c, next) => {
  if ([`${P}/client/request-code`, `${P}/client/verify-code`, `${P}/client/login-ref`, `${P}/client/register`, `${P}/client/login-password`, `${P}/client/forgot-password`, `${P}/client/reset-password`].includes(c.req.path)) return next();
  const email = await verifyClientToken(c.req.header("X-Client-Token"));
  if (!email) return c.json({ error: "Your session has expired. Please sign in again." }, 401);
  c.set("clientEmail", email);
  return next();
});

// ─── Saved receivers (the customer's address book for bookings) ──────────────
const receiversKey = (id: string) => `clientreceivers:${id}`;
const receiverId = (r: ShipmentReceiver) => `${r.name.toLowerCase().replace(/\s+/g, " ").trim()}|${waNumber(r.phone) || r.phone}`;
async function saveReceiver(clientId: string, r: ShipmentReceiver) {
  const list = ((await kv.get(receiversKey(clientId))) as ShipmentReceiver[] | undefined) ?? [];
  const next = [r, ...list.filter((x) => receiverId(x) !== receiverId(r))].slice(0, 30);
  await kv.set(receiversKey(clientId), next);
}

// Saved receivers first, then anyone the customer has shipped to before (from shipments staff registered).
app.get(`${P}/client/receivers`, async (c) => {
  try {
    const id = c.get("clientEmail") as string;
    const saved = ((await kv.get(receiversKey(id))) as ShipmentReceiver[] | undefined) ?? [];
    const seen = new Set(saved.map(receiverId));
    const past: ShipmentReceiver[] = [];
    for (const s of await clientShipments(id)) {
      if (s.receiver?.name && !seen.has(receiverId(s.receiver))) { seen.add(receiverId(s.receiver)); past.push(s.receiver); }
    }
    return c.json({ saved, past: past.slice(0, 20) });
  } catch (e) {
    console.log("GET /client/receivers failed:", e);
    return c.json({ error: "Could not load saved receivers" }, 500);
  }
});

app.post(`${P}/client/receivers`, async (c) => {
  try {
    const id = c.get("clientEmail") as string;
    const b = await c.req.json().catch(() => ({}));
    const r = sanitizeReceiver(b);
    if (!r?.name || !r.phone) return c.json({ error: "Please enter the receiver's name and phone number." }, 400);
    await saveReceiver(id, r);
    return c.json({ saved: await kv.get(receiversKey(id)) });
  } catch (e) {
    console.log("POST /client/receivers failed:", e);
    return c.json({ error: "Could not save the receiver" }, 500);
  }
});

app.post(`${P}/client/receivers/remove`, async (c) => {
  try {
    const id = c.get("clientEmail") as string;
    const b = await c.req.json().catch(() => ({}));
    const r = sanitizeReceiver(b);
    const list = ((await kv.get(receiversKey(id))) as ShipmentReceiver[] | undefined) ?? [];
    const next = r ? list.filter((x) => receiverId(x) !== receiverId(r)) : list;
    await kv.set(receiversKey(id), next);
    return c.json({ saved: next });
  } catch (e) {
    console.log("POST /client/receivers/remove failed:", e);
    return c.json({ error: "Could not remove the receiver" }, 500);
  }
});

app.get(`${P}/client/overview`, async (c) => {
  try {
    const email = c.get("clientEmail") as string;
    const [shipments, enquiries, profile] = await Promise.all([
      clientShipments(email), clientEnquiries(email), kv.get(profileKey(email)) as Promise<ClientProfile | undefined>,
    ]);
    // Fall back to the name/phone on their latest shipment or enquiry
    const latest = shipments[0];
    const latestEnq = enquiries[0];
    const fallback: ClientProfile = {
      name: latest?.clientName || latestEnq?.name || "",
      phone: latest?.clientPhone || latestEnq?.phone || "",
      address: "", city: "", country: "",
    };
    const byPhone = isPhoneId(email);
    const account: ClientAccount | undefined = byPhone ? await kv.get(accountKey(email.slice(4))) : undefined;
    return c.json({
      hasPassword: !!account,
      // For a phone sign-in, show the email on their latest shipment (if any) and the phone they signed in with.
      email: byPhone ? (account?.email || profile?.email || shipments.find((s) => s.clientEmail)?.clientEmail || "").trim().toLowerCase() : email,
      phone: byPhone ? `+${email.slice(4)}` : "",
      signedInWith: byPhone ? "phone" : "email",
      profile: { ...fallback, ...(profile ?? {}) },
      shipments: shipments.map(clientShipmentView),
      enquiries: enquiries.map(clientEnquiryView),
    });
  } catch (e) {
    console.log("GET /client/overview failed:", e);
    return c.json({ error: "Could not load your account." }, 500);
  }
});

// Customers can see the proof of delivery for their own shipments only.
app.get(`${P}/client/shipments/:ref/pod`, async (c) => {
  try {
    const email = c.get("clientEmail") as string;
    const s: Shipment | undefined = await kv.get(shipmentKey(c.req.param("ref")));
    if (!s || !matchesClient(email, s.clientEmail, s.clientPhone)) return c.json({ error: "Shipment not found" }, 404);
    const images = await readPod(s.ref);
    return c.json({ delivery: s.delivery ?? null, ...images });
  } catch (e) {
    console.log("GET /client/shipments/:ref/pod failed:", e);
    return c.json({ error: "Could not load proof of delivery." }, 500);
  }
});

app.put(`${P}/client/profile`, async (c) => {
  try {
    const email = c.get("clientEmail") as string;
    const b = await c.req.json().catch(() => ({}));
    const profile: ClientProfile = {
      name: str(b.name, 120), phone: str(b.phone, 50), address: str(b.address, 300),
      city: str(b.city, 100), country: str(b.country, 100), updatedAt: new Date().toISOString(),
    };
    // Phone sign-ins can add or change their email (used for receipts, invoices and password resets).
    if (isPhoneId(email) && b.email !== undefined) {
      const newEmail = normEmail(b.email);
      if (newEmail && !EMAIL_RE.test(newEmail)) return c.json({ error: "Please enter a valid email address, or leave it empty." }, 400);
      profile.email = newEmail;
      const acc = (await kv.get(accountKey(email.slice(4)))) as ClientAccount | undefined;
      if (acc && (acc.email || "") !== newEmail) {
        await kv.set(accountKey(email.slice(4)), { ...acc, email: newEmail });
        await logEvent({ by: "customer", byName: acc.name, area: "customer", target: email.slice(4), action: "Customer changed their email", details: [changeLine("Email", acc.email || "—", newEmail || "—")] });
      }
    }
    await kv.set(profileKey(email), profile);
    return c.json({ profile });
  } catch (e) {
    console.log("PUT /client/profile failed:", e);
    return c.json({ error: "Could not save your profile." }, 500);
  }
});

// Signed-in customers book a shipment from the Price Estimate. It's saved as a shipping enquiry
// (admin → Enquiries, ready to register as a shipment) under the customer's own name and phone, so it
// also shows in their account.
app.post(`${P}/client/book`, async (c) => {
  try {
    const id = c.get("clientEmail") as string;
    const b = await c.req.json().catch(() => ({}));
    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    if (await rateLimited(ip)) return c.json({ error: "Too many requests. Please wait a few minutes, or call us." }, 429);

    const byPhone = isPhoneId(id);
    const account: ClientAccount | undefined = byPhone ? await kv.get(accountKey(id.slice(4))) : undefined;
    const profile = (await kv.get(profileKey(id))) as ClientProfile | undefined;
    const latest = (await clientShipments(id))[0];
    const name = profile?.name || account?.name || latest?.clientName || "";
    const phone = byPhone ? (account?.phone || profile?.phone || `+${id.slice(4)}`) : (profile?.phone || latest?.clientPhone || "");
    const email = byPhone ? (account?.email || (latest?.clientEmail || "").trim().toLowerCase()) : id;
    if (!name) return c.json({ error: "Please add your name under Profile first." }, 400);

    const details: Record<string, string> = {};
    for (const k of Object.keys(ENQUIRY_FIELDS.enquiry)) {
      const v = str(b[k], k === "cargo" || k === "notes" || k === "packages" ? 3000 : 300);
      if (v) details[k] = v;
    }
    if (!details.destination || !details.cargo) return c.json({ error: "Please fill in the destination and cargo description." }, 400);
    details.notes = ["BOOKING from a registered customer.", details.notes].filter(Boolean).join("\n");
    // Receiver picked or typed in the booking form; saved to the customer's address book when asked.
    const receiver = sanitizeReceiver(b.receiverInfo);
    if (receiver) {
      details.receiver = [receiver.name, receiver.phone, receiver.email, receiver.address].filter(Boolean).join(" · ");
      if (b.saveReceiver === true) await saveReceiver(id, receiver);
    }

    const createdAt = new Date().toISOString();
    const eid = `${createdAt.replace(/[-:.TZ]/g, "")}-${b64url(crypto.getRandomValues(new Uint8Array(4)))}`;
    const enquiry: Enquiry = {
      id: eid, type: "enquiry", name, email, phone, details, createdAt,
      packageList: sanitizePackages(b.packageList), ...(receiver && { receiverInfo: receiver }), status: "new", emailed: false,
    };
    await kv.set(enquiryKey(eid), enquiry);
    const mail = await sendEnquiryEmail(enquiry);
    if (mail.ok) await kv.set(enquiryKey(eid), { ...enquiry, emailed: true });
    await logEvent({ by: "customer", byName: name, area: "enquiry", target: eid, action: "Customer booked a shipment", details: [`${details.origin || ""} → ${details.destination}`, ...(details.estimate ? [`Estimate: ${details.estimate}`] : [])] });
    return c.json({ ok: true, name, phone, email }, 201);
  } catch (e) {
    console.log("POST /client/book failed:", e);
    return c.json({ error: "Sorry, we couldn't send your booking. Please try again or call us." }, 500);
  }
});

// Set or change the account password. Anyone signed in with their phone (password, or tracking
// number + phone) can set a new one, which is also how a forgotten password is reset.
app.put(`${P}/client/password`, async (c) => {
  try {
    const id = c.get("clientEmail") as string;
    if (!isPhoneId(id)) return c.json({ error: "Passwords are for phone-number accounts." }, 400);
    const b = await c.req.json().catch(() => ({}));
    const password = typeof b.password === "string" ? b.password : "";
    if (password.length < 8 || password.length > 200) return c.json({ error: "Please choose a password of at least 8 characters." }, 400);
    const digits = id.slice(4);
    const now = new Date().toISOString();
    const acc: ClientAccount | undefined = await kv.get(accountKey(digits));
    const profile = (await kv.get(profileKey(id))) as ClientProfile | undefined;
    const latest = acc ? undefined : (await clientShipments(id))[0];
    const salt = newSalt();
    const next: ClientAccount = {
      ...(acc ?? {}),
      name: acc?.name || profile?.name || latest?.clientName || "",
      phone: acc?.phone || profile?.phone || latest?.clientPhone || `+${digits}`,
      email: acc?.email || (latest?.clientEmail || "").trim().toLowerCase(),
      createdAt: acc?.createdAt || now,
      salt, hash: await hashPassword(password, salt), passwordChangedAt: now,
    };
    await kv.set(accountKey(digits), next);
    await logEvent({ by: "customer", byName: next.name || "Customer", area: "account", target: `+${digits}`, action: acc ? "Customer changed their password" : "Customer set a password", details: [] });
    return c.json({ ok: true });
  } catch (e) {
    console.log("PUT /client/password failed:", e);
    return c.json({ error: "Could not save your password." }, 500);
  }
});

// ─── Customer accounts, managed by owners in admin ────────────────────────────

app.use(`${P}/admin/customers/*`, async (c, next) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can manage customer accounts." }, 403);
  return next();
});
app.use(`${P}/admin/customers`, async (c, next) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can manage customer accounts." }, 403);
  return next();
});

function publicCustomer(digits: string, a: ClientAccount, shipments = 0) {
  return {
    id: digits, name: a.name, phone: a.phone || `+${digits}`, email: a.email || "", createdAt: a.createdAt,
    passwordChangedAt: a.passwordChangedAt, lastLoginAt: a.lastLoginAt, suspended: !!a.suspended, shipments,
  };
}

// Any staff member: find a customer's online account while registering a walk-in shipment.
// Matches phone digits, name or email; returns only what the Register Shipment form needs.
app.get(`${P}/admin/customer-lookup`, async (c) => {
  try {
    const q = str(c.req.query("q"), 100).toLowerCase();
    const qDigits = waNumber(q) || q.replace(/\D/g, "");
    if (q.length < 2) return c.json({ customers: [] });
    const rows = await kv.pages("clientaccount:", "key, value");
    const hits = rows
      .map((r: any) => ({ digits: String(r.key).slice("clientaccount:".length), acc: r.value as ClientAccount }))
      .filter(({ digits, acc }) =>
        (qDigits.length >= 4 && digits.includes(qDigits.replace(/^0/, ""))) ||
        (/[a-z@]/.test(q) && (acc.name.toLowerCase().includes(q) || (acc.email || "").toLowerCase().includes(q))))
      .slice(0, 8);
    const customers = await Promise.all(hits.map(async ({ digits, acc }) => {
      const prof = (await kv.get(profileKey(`tel:${digits}`))) as ClientProfile | undefined;
      const address = [prof?.address, prof?.city].filter(Boolean).join(", ");
      return { phone: acc.phone, digits, name: acc.name, email: acc.email || "", address, suspended: !!acc.suspended };
    }));
    return c.json({ customers });
  } catch (e) {
    console.log("GET /admin/customer-lookup failed:", e);
    return c.json({ error: "Could not search customer accounts" }, 500);
  }
});

app.get(`${P}/admin/customers`, async (c) => {
  try {
    const [accounts, phones] = await Promise.all([
      kv.pages("clientaccount:", "value"),
      kv.pages("shipment:", "key, ph:value->>clientPhone"),
    ]);
    const counts = new Map<string, number>();
    for (const r of phones) {
      const d = waNumber(r.ph);
      if (d) counts.set(d, (counts.get(d) || 0) + 1);
    }
    const list = accounts
      .map((r: any) => { const d = String(r.key).slice("clientaccount:".length); return publicCustomer(d, r.value, counts.get(d) || 0); })
      .sort((a: any, b: any) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return c.json({ customers: list });
  } catch (e) {
    console.log("GET /admin/customers failed:", e);
    return c.json({ error: "Could not load customer accounts" }, 500);
  }
});

app.put(`${P}/admin/customers/:id`, async (c) => {
  try {
    const digits = c.req.param("id").replace(/\D/g, "");
    const acc: ClientAccount | undefined = await kv.get(accountKey(digits));
    if (!acc) return c.json({ error: "Customer account not found." }, 404);
    const b = await c.req.json().catch(() => ({}));
    const next: ClientAccount = { ...acc };
    const now = new Date().toISOString();
    const changes: string[] = [];
    if (b.name !== undefined) {
      const name = str(b.name, 120);
      if (!name) return c.json({ error: "Full name is required." }, 400);
      if (name !== acc.name) changes.push(changeLine("Name", acc.name, name));
      next.name = name;
    }
    if (b.email !== undefined) {
      const email = normEmail(b.email);
      if (email && !EMAIL_RE.test(email)) return c.json({ error: "Please enter a valid email address, or leave it empty." }, 400);
      if (email !== (acc.email || "")) changes.push(changeLine("Email", acc.email || "—", email || "—"));
      next.email = email;
    }
    if (b.suspended !== undefined) {
      next.suspended = Boolean(b.suspended);
      if (next.suspended !== !!acc.suspended) changes.push(next.suspended ? "Suspended" : "Reactivated");
      if (next.suspended) next.signedOutAt = now;
    }
    if (b.password !== undefined) {
      const password = typeof b.password === "string" ? b.password : "";
      if (password.length < 8 || password.length > 200) return c.json({ error: "Please choose a password of at least 8 characters." }, 400);
      next.salt = newSalt();
      next.hash = await hashPassword(password, next.salt);
      next.passwordChangedAt = now;
      next.signedOutAt = now; // signs them out everywhere
      changes.push("Password reset by staff");
    }
    await kv.set(accountKey(digits), next);
    if (b.name !== undefined) {
      const id = `tel:${digits}`;
      const prev = (await kv.get(profileKey(id))) as ClientProfile | undefined;
      if (prev) await kv.set(profileKey(id), { ...prev, name: next.name, updatedAt: now });
    }
    if (changes.length) await logBy(c, "customer", `+${digits}`, "Updated customer account", [`Customer: ${next.name}`, ...changes], true);
    return c.json({ customer: publicCustomer(digits, next) });
  } catch (e) {
    console.log("PUT /admin/customers failed:", e);
    return c.json({ error: "Could not update customer account" }, 500);
  }
});

// Deletes the sign-in account only. Their shipments and enquiries stay; they can register again later.
app.delete(`${P}/admin/customers/:id`, async (c) => {
  try {
    const digits = c.req.param("id").replace(/\D/g, "");
    const acc: ClientAccount | undefined = await kv.get(accountKey(digits));
    if (!acc) return c.json({ error: "Customer account not found." }, 404);
    await kv.del(accountKey(digits));
    await logBy(c, "customer", `+${digits}`, "Deleted customer account", [`Customer: ${acc.name}`, "Shipments and enquiries were kept"], true);
    return c.json({ ok: true });
  } catch (e) {
    console.log("DELETE /admin/customers failed:", e);
    return c.json({ error: "Could not delete customer account" }, 500);
  }
});

// ─── Staff sign-in & own account ──────────────────────────────────────────────

const badLogin = async (c: any) => {
  await new Promise((r) => setTimeout(r, 800)); // slow down guessing
  return c.json({ error: "Incorrect username or password." }, 401);
};

app.post(`${P}/admin/login`, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const username = str(body.username, 64).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!username || !password) return badLogin(c);
    const LOCK_MS = 15 * 60 * 1000;
    if ((await attempts("staff-fail", username, LOCK_MS, false)) >= 8) {
      return c.json({ error: "Too many wrong passwords for this account. Please wait 15 minutes and try again." }, 429);
    }
    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    if ((await attempts("staff-ip", ip, LOCK_MS)) > 30) {
      return c.json({ error: "Too many sign-in attempts. Please wait 15 minutes and try again." }, 429);
    }
    const fail = async () => { await attempts("staff-fail", username, LOCK_MS); return badLogin(c); };

    if (username === MASTER_USERNAME) {
      const master = Deno.env.get("ADMIN_PASSWORD");
      if (!master) {
        console.log("ADMIN_PASSWORD secret is not set");
        return c.json({ error: "Staff sign-in is temporarily unavailable. Please try again later." }, 500);
      }
      if (!safeEqual(password, master)) return fail();
      await clearAttempts("staff-fail", username);
      await logEvent({ by: MASTER_USERNAME, byName: "Master Admin", area: "account", target: MASTER_USERNAME, action: "Signed in", details: [] });
      return c.json(await issueToken({ username: MASTER_USERNAME, name: "Master Admin", role: "owner" }, 0));
    }

    const acct: StaffAccount | undefined = await kv.get(staffKey(username));
    if (!acct) {
      await hashPassword(password, "timing-equaliser"); // same cost whether or not the user exists
      return fail();
    }
    if (!safeEqual(await hashPassword(password, acct.salt), acct.passwordHash)) return fail();
    await clearAttempts("staff-fail", username);
    if (!acct.active) return c.json({ error: "This account has been deactivated. Contact your manager." }, 403);

    await kv.set(staffKey(username), { ...acct, lastLoginAt: new Date().toISOString() });
    await logEvent({ by: acct.username, byName: acct.name, area: "account", target: acct.username, action: "Signed in", details: [] });
    return c.json(await issueToken({ username: acct.username, name: acct.name, role: acct.role }, acct.tokenVersion));
  } catch (e) {
    console.log("POST /admin/login failed:", e);
    return c.json({ error: "Sign-in failed. Please try again." }, 500);
  }
});

app.get(`${P}/admin/me`, (c) => c.json({ user: c.get("session") }));

app.post(`${P}/admin/me/password`, async (c) => {
  try {
    const session = c.get("session") as Session;
    if (session.username === MASTER_USERNAME) {
      return c.json({ error: "This account's password can't be changed here." }, 400);
    }
    const b = await c.req.json().catch(() => ({}));
    const current = typeof b.currentPassword === "string" ? b.currentPassword : "";
    const next = typeof b.newPassword === "string" ? b.newPassword : "";
    const acct: StaffAccount | undefined = await kv.get(staffKey(session.username));
    if (!acct || !safeEqual(await hashPassword(current, acct.salt), acct.passwordHash)) {
      return c.json({ error: "Your current password is incorrect." }, 400);
    }
    const problem = passwordProblem(next);
    if (problem) return c.json({ error: problem }, 400);
    const salt = newSalt();
    const updated = { ...acct, salt, passwordHash: await hashPassword(next, salt), tokenVersion: acct.tokenVersion + 1 };
    await kv.set(staffKey(acct.username), updated);
    await logBy(c, "account", acct.username, "Changed own password");
    // Old sessions are revoked; hand back a fresh one so this user stays signed in.
    return c.json(await issueToken({ username: acct.username, name: acct.name, role: acct.role }, updated.tokenVersion));
  } catch (e) {
    console.log("POST /admin/me/password failed:", e);
    return c.json({ error: "Could not change password" }, 500);
  }
});

// ─── Staff account management (owners only) ───────────────────────────────────

app.get(`${P}/admin/staff`, async (c) => {
  try {
    const list: StaffAccount[] = await kv.getByPrefix("staff:");
    list.sort((a, b) => a.username.localeCompare(b.username));
    return c.json({ staff: list.map(publicStaff) });
  } catch (e) {
    console.log("GET /admin/staff failed:", e);
    return c.json({ error: "Could not load staff accounts" }, 500);
  }
});

app.post(`${P}/admin/staff`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    const username = str(b.username, 64).toLowerCase();
    const name = str(b.name, 100);
    const password = typeof b.password === "string" ? b.password : "";
    const role: Role = asRole(b.role);
    if (!validUsername(username)) {
      return c.json({ error: "Username must be 3–32 characters: lowercase letters, numbers, dot, dash or underscore (and not \"admin\")." }, 400);
    }
    if (!name) return c.json({ error: "Full name is required." }, 400);
    const problem = passwordProblem(password);
    if (problem) return c.json({ error: problem }, 400);
    if (await kv.get(staffKey(username))) return c.json({ error: "That username is already taken." }, 409);

    const salt = newSalt();
    const acct: StaffAccount = {
      username, name, role, active: true, salt,
      passwordHash: await hashPassword(password, salt),
      tokenVersion: 1,
      createdAt: new Date().toISOString(),
      createdBy: who(c),
    };
    await kv.set(staffKey(username), acct);
    await logBy(c, "staff", username, "Created staff account", [`Name: ${name}`, `Role: ${role}`], true);
    return c.json({ staff: publicStaff(acct) }, 201);
  } catch (e) {
    console.log("POST /admin/staff failed:", e);
    return c.json({ error: "Could not create staff account" }, 500);
  }
});

app.put(`${P}/admin/staff/:username`, async (c) => {
  try {
    const username = c.req.param("username").toLowerCase();
    const acct: StaffAccount | undefined = await kv.get(staffKey(username));
    if (!acct) return c.json({ error: "Staff account not found." }, 404);
    const b = await c.req.json().catch(() => ({}));
    const isSelf = username === who(c);
    const updated: StaffAccount = { ...acct };
    let revoke = false;

    if (b.name !== undefined) {
      const name = str(b.name, 100);
      if (!name) return c.json({ error: "Full name is required." }, 400);
      updated.name = name;
    }
    if (b.role !== undefined) {
      if (isSelf) return c.json({ error: "You can't change your own role." }, 400);
      updated.role = asRole(b.role);
      revoke = revoke || updated.role !== acct.role;
    }
    if (b.active !== undefined) {
      if (isSelf) return c.json({ error: "You can't deactivate your own account." }, 400);
      updated.active = Boolean(b.active);
      revoke = revoke || !updated.active;
    }
    if (b.password !== undefined) {
      const password = typeof b.password === "string" ? b.password : "";
      const problem = passwordProblem(password);
      if (problem) return c.json({ error: problem }, 400);
      updated.salt = newSalt();
      updated.passwordHash = await hashPassword(password, updated.salt);
      revoke = true;
    }
    if (revoke) updated.tokenVersion = acct.tokenVersion + 1; // signs that person out everywhere
    await kv.set(staffKey(username), updated);
    const staffChanges = [
      ...(updated.name !== acct.name ? [changeLine("Name", acct.name, updated.name)] : []),
      ...(updated.role !== acct.role ? [changeLine("Role", acct.role, updated.role)] : []),
      ...(updated.active !== acct.active ? [updated.active ? "Reactivated" : "Deactivated"] : []),
      ...(b.password !== undefined ? ["Password reset"] : []),
    ];
    if (staffChanges.length) await logBy(c, "staff", username, "Updated staff account", staffChanges, true);
    return c.json({ staff: publicStaff(updated) });
  } catch (e) {
    console.log("PUT /admin/staff failed:", e);
    return c.json({ error: "Could not update staff account" }, 500);
  }
});

app.delete(`${P}/admin/staff/:username`, async (c) => {
  try {
    const username = c.req.param("username").toLowerCase();
    if (username === who(c)) return c.json({ error: "You can't delete your own account." }, 400);
    await kv.del(staffKey(username));
    await logBy(c, "staff", username, "Deleted staff account", [], true);
    return c.json({ ok: true });
  } catch (e) {
    console.log("DELETE /admin/staff failed:", e);
    return c.json({ error: "Could not delete staff account" }, 500);
  }
});

// ─── Shipping enquiries inbox (any signed-in staff) ──────────────────────────

app.get(`${P}/admin/enquiries`, async (c) => {
  try {
    const list: Enquiry[] = await kv.getByPrefix("enquiry:");
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return c.json({ enquiries: list });
  } catch (e) {
    console.log("GET /admin/enquiries failed:", e);
    return c.json({ error: "Could not load enquiries" }, 500);
  }
});

app.put(`${P}/admin/enquiries/:id`, async (c) => {
  try {
    const key = enquiryKey(c.req.param("id"));
    const existing: Enquiry | undefined = await kv.get(key);
    if (!existing) return c.json({ error: "Enquiry not found" }, 404);
    const b = await c.req.json().catch(() => ({}));
    const handled = b.status === "handled";
    const updated: Enquiry = {
      ...existing,
      status: handled ? "handled" : "new",
      handledBy: handled ? who(c) : undefined,
      handledAt: handled ? new Date().toISOString() : undefined,
    };
    await kv.set(key, updated);
    if (updated.status !== existing.status) {
      await logBy(c, "enquiry", existing.id, handled ? "Marked enquiry handled" : "Reopened enquiry", [`From: ${existing.name}`]);
    }
    return c.json({ enquiry: updated });
  } catch (e) {
    console.log("PUT /admin/enquiries failed:", e);
    return c.json({ error: "Could not update enquiry" }, 500);
  }
});

app.delete(`${P}/admin/enquiries/:id`, async (c) => {
  try {
    const gone: Enquiry | undefined = await kv.get(enquiryKey(c.req.param("id")));
    await kv.del(enquiryKey(c.req.param("id")));
    await logBy(c, "enquiry", c.req.param("id"), "Deleted enquiry", gone ? [`From: ${gone.name} (${gone.email})`] : []);
    return c.json({ ok: true });
  } catch (e) {
    console.log("DELETE /admin/enquiries failed:", e);
    return c.json({ error: "Could not delete enquiry" }, 500);
  }
});

// ─── Shipments & rates (any signed-in staff) ──────────────────────────────────

app.get(`${P}/admin/shipments`, async (c) => {
  try {
    const list: Shipment[] = await kv.getByPrefix("shipment:");
    list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return c.json({ shipments: list.map((s) => staffView(c, s)) });
  } catch (e) {
    console.log("GET /admin/shipments failed:", e);
    return c.json({ error: "Could not load shipments" }, 500);
  }
});

// ─── Customer shipment-update emails ─────────────────────────────────────────

function trackLink(ref: string): string {
  const base = (Deno.env.get("SITE_URL") || "https://adelaja22793.github.io/LogisticWebsite/").trim();
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}track=${encodeURIComponent(ref)}`;
}

async function sendShipmentUpdateEmail(
  s: Shipment,
  kind: "registered" | "update",
): Promise<{ ok: boolean; error?: string }> {
  const to = (s.clientEmail || "").trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return { ok: false, error: "No valid customer email on this shipment" };
  if (!SHIPMENT_EMAILS_ENABLED) return { ok: false, error: EMAIL_OFF };
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY not set" };
  const from = Deno.env.get("MAIL_FROM") || "Hamsy-G Global Logistics <noreply@hamsygglobal.com>";
  // Customer replies go to the company Gmail set in Website Details.
  const replyTo = await companyEmail();
  const link = trackLink(s.ref);
  const firstName = (s.clientName || "").split(" ")[0] || "there";
  const intro = kind === "registered"
    ? "We have received your shipment and it is now in our system. You can follow its progress at any time with the link below."
    : "There is an update on your shipment.";
  const rows: [string, string][] = [
    ["Tracking number", s.ref],
    ["Status", s.status || "—"],
    ["Current location", s.location || "—"],
    ["Estimated arrival", s.eta || "—"],
    ["Route", `${s.origin || "—"} → ${s.destination || "—"}`],
    ["Service", s.service],
    ...(s.receiveBy ? [["Delivery option", RECEIVE_LABEL[s.receiveBy]] as [string, string]] : []),
    ...(s.delivery?.receivedBy ? [["Received by", s.delivery.receivedBy] as [string, string]] : []),
  ];
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px">
<div style="background:#0B1929;color:#C9A84C;padding:16px 20px;font-size:13px;letter-spacing:2px;text-transform:uppercase">Hamsy-G Global Logistics · Shipment ${kind === "registered" ? "Received" : "Update"}</div>
<div style="padding:20px;color:#0B1929;font-size:15px">
<p>Hello ${escapeHtml(firstName)},</p>
<p>${escapeHtml(intro)}</p>
<p style="font-size:20px;font-weight:bold;margin:18px 0">${escapeHtml(s.status || "")}</p>
</div>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${rows.map(([k, v]) => `<tr><td style="padding:10px 20px;border-bottom:1px solid #eee;color:#4a5568;width:170px">${escapeHtml(k)}</td><td style="padding:10px 12px;border-bottom:1px solid #eee;color:#0B1929">${escapeHtml(v)}</td></tr>`).join("\n")}
</table>
<div style="padding:24px 20px">
<a href="${escapeHtml(link)}" style="display:inline-block;background:#C9A84C;color:#0B1929;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:4px">Track shipment</a>
</div>
<p style="font-size:12px;color:#888;padding:0 20px 16px">Questions? Simply reply to this email and our team will help.</p>
</div>`;
  const text = [
    `Hello ${firstName},`, "", intro, "",
    ...rows.map(([k, v]) => `${k}: ${v}`), "",
    `Track your shipment: ${link}`,
  ].join("\n");
  const subject = kind === "registered"
    ? `Shipment ${s.ref} received — Hamsy-G Global Logistics`
    : `Shipment ${s.ref}: ${s.status}`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], reply_to: replyTo, subject, html, text }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.log("Resend error (shipment update)", res.status, detail);
      return { ok: false, error: `Email service returned ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.log("Resend request failed (shipment update):", err);
    return { ok: false, error: String(err).slice(0, 200) };
  }
}

// Owners: the private address website enquiries are emailed to.
app.get(`${P}/admin/notify-email`, async (c) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can see this." }, 403);
  try {
    return c.json({ email: ((await kv.get(NOTIFY_KEY)) as { email?: string } | undefined)?.email ?? "" });
  } catch (e) {
    console.log("GET /admin/notify-email failed:", e);
    return c.json({ error: "Could not load the enquiry email" }, 500);
  }
});

app.put(`${P}/admin/notify-email`, async (c) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can change this." }, 403);
  try {
    const b = await c.req.json().catch(() => ({}));
    const email = str(b.email, 200).trim();
    if (email && !EMAIL_RE.test(email)) return c.json({ error: "Please enter a valid email address, or leave it empty." }, 400);
    const prev = ((await kv.get(NOTIFY_KEY)) as { email?: string } | undefined)?.email ?? "";
    await kv.set(NOTIFY_KEY, { email });
    if (prev !== email) await logBy(c, "settings", "contact", "Changed where website enquiries are emailed", [changeLine("Enquiry email", prev, email)]);
    return c.json({ email });
  } catch (e) {
    console.log("PUT /admin/notify-email failed:", e);
    return c.json({ error: "Could not save the enquiry email" }, 500);
  }
});

app.put(`${P}/admin/site-contact`, async (c) => {
  const role = c.get("session")?.role;
  if (role !== "owner" && role !== "finance") return c.json({ error: "Only owners can change the website details." }, 403);
  // Finance accounts can change only the bank accounts; everything else is kept as saved.
  const bankOnly = role === "finance";
  const BANK_KEYS = ["bankName", "accountName", "accountNumber", "usdBankName", "usdAccountName", "usdAccountNumber", "usdSwift", "usdNote"] as const;
  try {
    const body = await c.req.json().catch(() => ({}));
    const saved: Partial<SiteContact> = (await kv.get(CONTACT_KEY)) ?? {};
    const b: any = bankOnly ? { ...saved, ...Object.fromEntries(BANK_KEYS.map((k) => [k, body?.[k]])) } : body;
    const next: SiteContact = {
      phone: str(b.phone, 60),
      whatsapp: str(b.whatsapp, 60),
      phone2: str(b.phone2, 60),
      whatsapp2: str(b.whatsapp2, 60),
      email: str(b.email, 200),
      address: str(b.address, 300),
      hours: str(b.hours, 120),
      bankName: str(b.bankName, 80),
      accountName: str(b.accountName, 120),
      accountNumber: str(b.accountNumber, 20).replace(/\s/g, ""),
      usdBankName: str(b.usdBankName, 80),
      usdAccountName: str(b.usdAccountName, 120),
      usdAccountNumber: str(b.usdAccountNumber, 40).replace(/\s/g, "").toUpperCase(),
      usdSwift: str(b.usdSwift, 20).replace(/\s/g, "").toUpperCase(),
      usdNote: str(b.usdNote, 300),
      facebook: str(b.facebook, 200),
      instagram: str(b.instagram, 200),
      x: str(b.x, 200),
      tiktok: str(b.tiktok, 200),
      linkedin: str(b.linkedin, 200),
      youtube: str(b.youtube, 200),
    };
    for (const k of ["facebook", "instagram", "x", "tiktok", "linkedin", "youtube"] as const) {
      const v = next[k];
      if (!bankOnly && v && (/\s/.test(v) || (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^https?:\/\//i.test(v)))) {
        return c.json({ error: `The ${CONTACT_LABELS[k]} link doesn't look right. Paste the full page link or just the @handle.` }, 400);
      }
    }
    const anyBank = next.bankName || next.accountName || next.accountNumber;
    if (anyBank && !(next.bankName && next.accountName && next.accountNumber)) {
      return c.json({ error: "Please fill in the bank name, account name and account number, or leave all three empty" }, 400);
    }
    if (next.accountNumber && !/^\d{10}$/.test(next.accountNumber)) return c.json({ error: "The account number should be 10 digits" }, 400);
    const anyUsd = next.usdBankName || next.usdAccountName || next.usdAccountNumber || next.usdSwift || next.usdNote;
    if (anyUsd && !(next.usdBankName && next.usdAccountName && next.usdAccountNumber)) {
      return c.json({ error: "For the dollar account, please fill in the bank, account name and account number, or leave it all empty" }, 400);
    }
    if (next.usdAccountNumber && !/^[A-Z0-9]{6,34}$/.test(next.usdAccountNumber)) return c.json({ error: "The dollar account number should be 6 to 34 letters or digits" }, 400);
    if (next.usdSwift && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(next.usdSwift)) return c.json({ error: "The SWIFT code should be 8 or 11 characters, like GTBINGLA" }, 400);
    if (!bankOnly) {
      if (!next.email || !EMAIL_RE.test(next.email)) return c.json({ error: "Please enter a valid email address" }, 400);
      if (!next.phone) return c.json({ error: "Please enter a phone number" }, 400);
      if (!next.address) return c.json({ error: "Please enter the office address" }, 400);
    }
    const prev = saved;
    await kv.set(CONTACT_KEY, next);
    const details = (Object.keys(CONTACT_LABELS) as (keyof SiteContact)[])
      .filter((k) => (prev[k] ?? "") !== next[k])
      .map((k) => changeLine(CONTACT_LABELS[k], prev[k] ?? "", next[k]));
    const bankChange = (Object.keys(CONTACT_LABELS) as (keyof SiteContact)[]).filter((k) => (prev[k] ?? "") !== next[k]).every((k) => (BANK_KEYS as readonly string[]).includes(k));
    if (details.length) await logBy(c, "settings", "contact", bankChange ? "Updated bank accounts" : "Updated website contact details", details);
    return c.json({ contact: next });
  } catch (e) {
    console.log("PUT /admin/site-contact failed:", e);
    return c.json({ error: "Could not save contact details" }, 500);
  }
});

app.post(`${P}/admin/shipments`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    if (!str(b.clientName)) return c.json({ error: "Customer name is required" }, 400);

    let ref = randomRef();
    for (let i = 0; i < 5 && (await kv.get(shipmentKey(ref))); i++) ref = randomRef();

    const origin = str(b.origin, 200);
    const packages = sanitizePackages(b.packages);
    // Legacy single-package fields: keep the first package there so older screens still show something sensible.
    const first = packages[0];
    const shipment: Shipment = {
      ref,
      clientName: str(b.clientName, 200),
      clientEmail: str(b.clientEmail, 200),
      clientPhone: str(b.clientPhone, 50),
      origin,
      destination: str(b.destination, 200),
      service: b.service === "Sea Freight" ? "Sea Freight" : b.service === "Express Courier" ? "Express Courier" : "Air Freight",
      ...(asCustomerType(b.customerType) && asCustomerType(b.customerType) !== "individual" && { customerType: asCustomerType(b.customerType) }),
      ...(b.service === "Express Courier" && str(b.courier, 40) && { courier: str(b.courier, 40) }),
      ...(b.service === "Express Courier" && str(b.courierTracking, 60) && { courierTracking: str(b.courierTracking, 60) }),
      weight: first ? first.weight : num(b.weight),
      quantity: first ? first.quantity : Math.max(1, Math.round(num(b.quantity)) || 1),
      dimensions: first ? first.dimensions : { l: num(b.dimensions?.l), w: num(b.dimensions?.w), h: num(b.dimensions?.h) },
      ...(packages.length > 0 && { packages }),
      cargoDesc: str(b.cargoDesc, 2000),
      ...(str(b.batch, 60) && { batch: str(b.batch, 60) }),
      ...(asReceiveBy(b.receiveBy) && { receiveBy: asReceiveBy(b.receiveBy) }),
      ...(asAddOns(b.addOns).length > 0 && { addOns: asAddOns(b.addOns) }),
      status: "Shipment Received",
      location: str(b.location, 200) || origin,
      eta: str(b.eta, 40),
      createdAt: new Date().toISOString(),
      steps: STEP_LABELS.map((label, i) => ({ label, done: i === 0, date: i === 0 ? todayLabel() : "—" })),
      estimatedPrice: num(b.estimatedPrice),
      // Agents don't pay VAT, and staff can mark any other shipment as VAT exempted.
      ...(asCustomerType(b.customerType) === "agent" || b.vatExempt === true
        ? { vatPercent: 0, vatExempt: true }
        : { vatPercent: asVat(b.vatPercent) ?? await getVatPercent() }),
      ...(num(b.doorCharge) > 0 && { doorCharge: Math.round(num(b.doorCharge) * 100) / 100 }),
      ...(str(b.senderAddress, 300) && { senderAddress: str(b.senderAddress, 300) }),
      ...(sanitizeReceiver(b.receiver) && { receiver: sanitizeReceiver(b.receiver) }),
      ...(sanitizeCharges(b.charges).length > 0 && { charges: sanitizeCharges(b.charges) }),
      createdBy: who(c),
    };
    await kv.set(shipmentKey(ref), shipment);
    // Email the customer unless staff ticked it off.
    const notified = b.notifyClient === false ? null : await sendShipmentUpdateEmail(shipment, "registered");
    // Priced at registration: also send the invoice with a "Pay online" button.
    const invoiced = b.notifyClient === false || !(shipment.estimatedPrice > 0) || !notified?.ok ? null : await sendInvoiceEmail(shipment);
    await logBy(c, "shipment", ref, "Registered shipment", [
      `Customer: ${shipment.clientName}`, `Route: ${shipment.origin} → ${shipment.destination}`,
      `Service: ${shipment.service}`, `Price: ${fmtNaira(shipment.estimatedPrice)}`,
      ...(shipment.receiveBy ? [`Delivery option: ${RECEIVE_LABEL[shipment.receiveBy]}`] : []),
      ...(shipment.addOns?.length ? [`Extra services: ${shipment.addOns.map((a) => ADDON_LABEL[a]).join(", ")}`] : []),
      ...(shipment.receiver ? [`Receiver: ${shipment.receiver.name}${shipment.receiver.phone ? `, ${shipment.receiver.phone}` : ""}`] : []),
      ...(shipment.charges ?? []).map((x) => `${x.label}: ${fmtNaira(x.amount)}`),
      ...(notified?.ok ? ["Customer emailed"] : []),
      ...(invoiced?.ok ? ["Invoice emailed"] : []),
    ]);
    return c.json({ shipment: staffView(c, shipment), notified }, 201);
  } catch (e) {
    console.log("POST /admin/shipments failed:", e);
    return c.json({ error: "Could not register shipment" }, 500);
  }
});

// Staff: email the customer their invoice (again) with a "Pay online" button.
app.post(`${P}/admin/shipments/:ref/send-invoice`, async (c) => {
  try {
    const s: Shipment | undefined = await kv.get(shipmentKey(c.req.param("ref")));
    if (!s) return c.json({ error: "Shipment not found" }, 404);
    const sent = await sendInvoiceEmail(s);
    if (!sent.ok) return c.json({ error: sent.error || "The invoice email could not be sent." }, 400);
    await logBy(c, "shipment", s.ref, "Emailed invoice to customer", [`To: ${s.clientEmail}`, `Amount due: ${fmtNaira(await amountDue(s))}`]);
    return c.json({ ok: true, sentTo: s.clientEmail });
  } catch (e) {
    console.log("POST /admin/shipments/:ref/send-invoice failed:", e);
    return c.json({ error: "Could not send the invoice" }, 500);
  }
});

app.put(`${P}/admin/shipments/:ref`, async (c) => {
  try {
    const key = shipmentKey(c.req.param("ref"));
    const existing: Shipment | undefined = await kv.get(key);
    if (!existing) return c.json({ error: "Shipment not found" }, 404);
    const b = await c.req.json().catch(() => ({}));
    // Someone else saved this shipment after this person opened it: don't overwrite their change.
    if (typeof b.expectedUpdatedAt === "string" && (existing.updatedAt || "") !== b.expectedUpdatedAt) {
      const when = existing.updatedAt ? new Date(existing.updatedAt).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" }) : "";
      return c.json({
        error: `${existing.updatedBy || "Someone"} updated this shipment${when ? ` at ${when}` : ""} while you had it open. Close it and open it again to see their changes, then redo yours.`,
        conflict: true, shipment: staffView(c, existing),
      }, 409);
    }
    const updated: Shipment = {
      ...existing,
      ...(b.status !== undefined && { status: str(b.status, 100) }),
      ...(b.location !== undefined && { location: str(b.location, 200) }),
      ...(b.eta !== undefined && { eta: str(b.eta, 40) }),
      ...(b.batch !== undefined && { batch: str(b.batch, 60) }),
      ...(b.courier !== undefined && existing.service === "Express Courier" && str(b.courier, 40) && { courier: str(b.courier, 40) }),
      ...(b.courierTracking !== undefined && { courierTracking: str(b.courierTracking, 60) }),
      ...((b.receiveBy === null || asReceiveBy(b.receiveBy)) && { receiveBy: asReceiveBy(b.receiveBy) }),
      ...(b.addOns !== undefined && { addOns: asAddOns(b.addOns) }),
      ...(b.steps !== undefined && { steps: sanitizeSteps(b.steps) }),
      updatedBy: who(c),
      updatedAt: new Date().toISOString(),
    };
    if (b.markPaidOffline) {
      const defs = await getExtras();
      const extras = sanitizeExtras(b.markPaidOffline.extras, defs);
      const t = invoiceTotals(existing.estimatedPrice || 0, extras, defs, existing.vatPercent, await vatToday(existing));
      const amount = num(b.markPaidOffline.amount) || t.total;
      updated.payment = {
        status: "paid", method: "offline", amount, extras, extraLines: t.lines, vatPercent: t.vatPercent,
        reference: str(b.markPaidOffline.reference, 80) || "OFFLINE",
        paidAt: new Date().toISOString(), recordedBy: who(c),
      };
    }
    if (b.clearPayment === true) delete updated.payment;
    if (b.costs !== undefined) {
      if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can record shipment costs." }, 403);
      const costs = sanitizeCosts(b.costs);
      if (costs.length) updated.costs = costs; else delete updated.costs;
    }
    // Proof of delivery: { receivedBy, note, photo?, signature? } to record, null to remove.
    if (b.delivery === null) {
      delete updated.delivery;
      await deletePod(existing.ref);
    } else if (b.delivery && typeof b.delivery === "object") {
      if (b.delivery.photo && !podImage(b.delivery.photo)) return c.json({ error: "The delivery photo is too large or not an image." }, 400);
      if (b.delivery.signature && !podImage(b.delivery.signature)) return c.json({ error: "The signature image is not valid." }, 400);
      const slot = (v: unknown) => (v === null ? null : podImage(v));
      const has = await writePod(existing.ref, slot(b.delivery.photo), slot(b.delivery.signature));
      updated.delivery = {
        receivedBy: str(b.delivery.receivedBy, 120),
        note: str(b.delivery.note, 500),
        deliveredAt: existing.delivery?.deliveredAt || new Date().toISOString(),
        hasPhoto: has.hasPhoto,
        hasSignature: has.hasSignature,
        recordedBy: who(c),
      };
    }
    await kv.set(key, updated);
    // Email the customer when the status, location or ETA changed, unless staff ticked it off.
    const changed = updated.status !== existing.status || updated.location !== existing.location || updated.eta !== existing.eta
      || (!!updated.delivery && !existing.delivery);
    const notified = changed && b.notifyClient !== false ? await sendShipmentUpdateEmail(updated, "update") : null;
    const receipt = b.markPaidOffline && b.markPaidOffline.emailReceipt !== false && updated.payment
      ? await sendReceiptEmail(updated, updated.payment)
      : null;

    const details: string[] = [];
    if (updated.status !== existing.status) details.push(changeLine("Status", existing.status, updated.status));
    if (updated.location !== existing.location) details.push(changeLine("Location", existing.location, updated.location));
    if (updated.eta !== existing.eta) details.push(changeLine("ETA", existing.eta, updated.eta));
    if ((updated.receiveBy || "") !== (existing.receiveBy || "")) {
      details.push(changeLine("Delivery option", existing.receiveBy ? RECEIVE_LABEL[existing.receiveBy] : "", updated.receiveBy ? RECEIVE_LABEL[updated.receiveBy] : ""));
    }
    if ((updated.addOns ?? []).join() !== (existing.addOns ?? []).join()) {
      details.push(changeLine("Extra services", (existing.addOns ?? []).map((a) => ADDON_LABEL[a]).join(", "), (updated.addOns ?? []).map((a) => ADDON_LABEL[a]).join(", ")));
    }
    if ((updated.batch || "") !== (existing.batch || "")) details.push(changeLine("Batch / container", existing.batch || "", updated.batch || ""));
    if ((updated.courier || "") !== (existing.courier || "")) details.push(changeLine("Courier", existing.courier || "", updated.courier || ""));
    if ((updated.courierTracking || "") !== (existing.courierTracking || "")) details.push(changeLine("Courier tracking number", existing.courierTracking || "", updated.courierTracking || ""));
    if (b.bulk === true && details.length) details.push("Part of a bulk update");
    if (b.steps !== undefined) {
      const was = new Map((existing.steps ?? []).map((st) => [st.label, st.done]));
      for (const st of updated.steps ?? []) {
        if (st.done && !was.get(st.label)) details.push(`Step ticked: ${st.label}`);
        if (!st.done && was.get(st.label)) details.push(`Step unticked: ${st.label}`);
      }
    }
    if (b.markPaidOffline && updated.payment) details.push(`Marked paid offline: ${fmtNaira(updated.payment.amount)} (ref ${updated.payment.reference})`);
    if (receipt?.ok) details.push("Receipt emailed to customer");
    if (b.clearPayment === true && existing.payment) details.push("Payment record cleared");
    if (b.delivery === null && existing.delivery) details.push("Proof of delivery removed");
    else if (b.delivery && updated.delivery) {
      details.push(`${existing.delivery ? "Proof of delivery updated" : "Proof of delivery recorded"}${updated.delivery.receivedBy ? `: received by ${updated.delivery.receivedBy}` : ""}`
        + [updated.delivery.hasPhoto && "photo", updated.delivery.hasSignature && "signature"].filter(Boolean).map((x) => ` + ${x}`).join(""));
    }
    if (notified?.ok) details.push("Customer emailed");
    else if (notified && !notified.ok && !String(notified.error).startsWith("No valid customer email")) details.push(`Customer email failed: ${notified.error ?? "unknown"}`);
    if (details.length) await logBy(c, "shipment", existing.ref, "Updated shipment", details);
    if (b.costs !== undefined && JSON.stringify(existing.costs ?? []) !== JSON.stringify(updated.costs ?? [])) {
      const total = (updated.costs ?? []).reduce((a, x) => a + x.amount, 0);
      await logBy(c, "shipment", existing.ref, "Updated costs",
        [(updated.costs ?? []).map((x) => `${x.label} ${fmtNaira(x.amount)}`).join(", ") || "All costs removed", `Total: ${fmtNaira(total)}`], true);
    }
    return c.json({ shipment: staffView(c, updated), notified, ...(receipt && { receipt }) });
  } catch (e) {
    console.log("PUT /admin/shipments failed:", e);
    return c.json({ error: "Could not update shipment" }, 500);
  }
});

app.get(`${P}/admin/shipments/:ref/pod`, async (c) => {
  try {
    return c.json(await readPod(c.req.param("ref")));
  } catch (e) {
    console.log("GET /admin/shipments/:ref/pod failed:", e);
    return c.json({ error: "Could not load proof of delivery" }, 500);
  }
});

// One shipment's history, newest first. Staff don't see owner-only entries such as costs.
app.get(`${P}/admin/shipments/:ref/history`, async (c) => {
  try {
    const owner = c.get("session")?.role === "owner";
    const list: ActivityEntry[] = await kv.getByPrefix(logPrefix("shipment", c.req.param("ref")));
    return c.json({ entries: list.filter((e) => owner || !e.ownerOnly).sort((a, b) => b.at.localeCompare(a.at)) });
  } catch (e) {
    console.log("GET /admin/shipments/:ref/history failed:", e);
    return c.json({ error: "Could not load history" }, 500);
  }
});

// Full activity log (owners only), newest first. ?days=30 (0 = everything).
app.get(`${P}/admin/activity`, async (c) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can view the activity log." }, 403);
  try {
    const days = Math.max(0, Math.round(num(c.req.query("days") ?? 30)));
    const since = days ? new Date(Date.now() - days * 86400000).toISOString() : "";
    const list: ActivityEntry[] = (await kv.pages("log:", "value", (q) => (since ? q.gte("value->>at", since) : q))).map((r) => r.value);
    const entries = list.filter((e) => !since || e.at >= since).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 2000);
    return c.json({ entries });
  } catch (e) {
    console.log("GET /admin/activity failed:", e);
    return c.json({ error: "Could not load the activity log" }, 500);
  }
});

// ─── Backup (owners only) ────────────────────────────────────────────────────
// One JSON file with every saved record: shipments, enquiries, customers, staff, rates,
// settings and the activity log. Delivery photos are not included (they live in photo storage);
// the file lists which shipments have them. Sign-in attempt counters and one-time codes are left out.
const BACKUP_SKIP = ["ratelimit:", "clientotp:"];
const LAST_BACKUP_KEY = "settings:lastBackup";

app.get(`${P}/admin/backup`, async (c) => {
  // Backups are for the developer only: the master "admin" sign-in (ADMIN_PASSWORD).
  if (c.get("session")?.username !== MASTER_USERNAME) return c.json({ error: "Only the developer can download a backup." }, 403);
  try {
    const rows: { key: string; value: unknown }[] = (await kv.pages("", "value"))
      .filter((r) => !BACKUP_SKIP.some((p) => r.key.startsWith(p)) && r.key !== LAST_BACKUP_KEY);
    const count = (p: string) => rows.filter((r) => r.key.startsWith(p)).length;
    const at = new Date().toISOString();
    const counts = {
      shipments: count("shipment:"), enquiries: count("enquiry:"), customerProfiles: count("clientprofile:"), customerAccounts: count("clientaccount:"),
      staff: count("staff:"), activityEntries: count("log:"), deliveriesWithPhotos: count("pod:"),
    };
    await kv.set(LAST_BACKUP_KEY, { at, by: who(c), counts });
    await logBy(c, "settings", "backup", "Downloaded a backup", [`${counts.shipments} shipments, ${counts.enquiries} enquiries, ${rows.length} records in total`]);
    return c.json({ app: "hamsy-g-backup", version: 1, createdAt: at, createdBy: who(c), counts, records: rows });
  } catch (e) {
    console.log("GET /admin/backup failed:", e);
    return c.json({ error: "Could not create the backup. Please try again." }, 500);
  }
});

app.get(`${P}/admin/backup/status`, async (c) => {
  if (c.get("session")?.username !== MASTER_USERNAME) return c.json({ error: "Only the developer can see backups." }, 403);
  try {
    return c.json({ last: (await kv.get(LAST_BACKUP_KEY)) ?? null });
  } catch (e) {
    console.log("GET /admin/backup/status failed:", e);
    return c.json({ error: "Could not check backups." }, 500);
  }
});

app.delete(`${P}/admin/shipments/:ref`, async (c) => {
  try {
    const gone: Shipment | undefined = await kv.get(shipmentKey(c.req.param("ref")));
    await kv.del(shipmentKey(c.req.param("ref")));
    await deletePod(c.req.param("ref"));
    await logBy(c, "shipment", c.req.param("ref"), "Deleted shipment", gone ? [`Customer: ${gone.clientName}`, `Status was: ${gone.status}`] : []);
    return c.json({ ok: true });
  } catch (e) {
    console.log("DELETE /admin/shipments failed:", e);
    return c.json({ error: "Could not delete shipment" }, 500);
  }
});

app.put(`${P}/admin/invoice-extras`, async (c) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can change rates and add-ons." }, 403);
  try {
    const b = await c.req.json().catch(() => ({}));
    if (!Array.isArray(b.extras)) return c.json({ error: "extras must be a list" }, 400);
    const seen = new Set<string>();
    const next: ExtraDef[] = [];
    for (const x of b.extras.slice(0, 12)) {
      const label = str(x?.label, 60);
      const kind = x?.kind === "percent" ? "percent" : "flat";
      const amount = Math.round(num(x?.amount) * 100) / 100;
      let id = str(x?.id, 30).replace(/[^a-z0-9-]/gi, "").toLowerCase() || `x-${Date.now().toString(36)}${next.length}`;
      if (seen.has(id)) id = `${id}-${next.length}`;
      seen.add(id);
      if (!label) return c.json({ error: "Every add-on needs a name" }, 400);
      if (!(amount > 0)) return c.json({ error: `Enter a price for "${label}"` }, 400);
      if (kind === "percent" && amount > 100) return c.json({ error: `"${label}" can't be more than 100%` }, 400);
      next.push({ id, label, kind, amount, enabled: x?.enabled !== false, ...(str(x?.note, 140) && { note: str(x?.note, 140) }) });
    }
    const vatNext = b.vatPercent === undefined ? undefined : asVat(b.vatPercent);
    if (b.vatPercent !== undefined && vatNext === undefined) return c.json({ error: "VAT must be between 0 and 100%" }, 400);
    const before = await getExtras();
    const vatBefore = await getVatPercent();
    await kv.set(EXTRAS_KEY, next);
    if (vatNext !== undefined && vatNext !== vatBefore) {
      await kv.set(VAT_KEY, { percent: vatNext });
      await logBy(c, "rates", "VAT", "Changed VAT", [`${vatBefore ? `${vatBefore}%` : "Off"} → ${vatNext ? `${vatNext}%` : "Off"}`]);
    }
    const show = (d: ExtraDef) => `${d.label}: ${d.kind === "percent" ? `${d.amount}% of freight` : fmtNaira(d.amount)}${d.enabled ? "" : " (off)"}`;
    const prev = new Map(before.map((d) => [d.id, d]));
    const changes: string[] = [];
    for (const d of next) {
      const o = prev.get(d.id);
      if (!o) changes.push(`Added ${show(d)}`);
      else if (show(o) !== show(d)) changes.push(`${show(o)} → ${show(d)}`);
      prev.delete(d.id);
    }
    for (const o of prev.values()) changes.push(`Removed ${o.label}`);
    if (changes.length) await logBy(c, "rates", "EXTRAS", "Changed invoice add-ons", changes);
    return c.json({ extras: next, vatPercent: vatNext ?? vatBefore });
  } catch (e) {
    console.log("PUT /admin/invoice-extras failed:", e);
    return c.json({ error: "Could not save add-ons" }, 500);
  }
});

// Full rates for staff, including Corporate and Agent prices (the public /rates leaves those out).
app.get(`${P}/admin/rates`, async (c) => {
  try {
    return c.json({ rates: await getRates() });
  } catch (e) {
    console.log("GET /admin/rates failed:", e);
    return c.json({ error: "Could not load rates" }, 500);
  }
});

app.get(`${P}/admin/fees`, async (c) => {
  try {
    return c.json({ fees: await getFees() });
  } catch (e) {
    console.log("GET /admin/fees failed:", e);
    return c.json({ error: "Could not load fees" }, 500);
  }
});

app.put(`${P}/admin/fees`, async (c) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can change rates and add-ons." }, 403);
  try {
    const b = await c.req.json().catch(() => ({}));
    const f = b.fees ?? {};
    const money = (v: unknown) => Math.max(0, Math.round(num(v) * 100) / 100);
    const pct = num(f.insurancePercent);
    if (pct < 0 || pct > 100) return c.json({ error: "Insurance must be between 0 and 100%." }, 400);
    const services: ServiceFee[] = (Array.isArray(f.services) ? f.services : []).slice(0, 30)
      .map((x: any, i: number) => ({ id: str(x?.id, 40) || `s-${Date.now().toString(36)}-${i}`, label: str(x?.label, 80), amount: money(x?.amount) }))
      .filter((x: ServiceFee) => x.label);
    const before = await getFees();
    const next: FeeSettings = { cartonPrice: money(f.cartonPrice), cartonBigPrice: money(f.cartonBigPrice ?? f.cartonPrice), cratePrice: money(f.cratePrice), crateBigPrice: money(f.crateBigPrice ?? f.cratePrice), insurancePercent: Math.round(pct * 100) / 100, insuranceMin: money(f.insuranceMin), services };
    await kv.set(FEES_KEY, next);
    const changes = [
      ...(before.cartonPrice !== next.cartonPrice ? [changeLine("Small carton", fmtNaira(before.cartonPrice), fmtNaira(next.cartonPrice))] : []),
      ...(before.cartonBigPrice !== next.cartonBigPrice ? [changeLine("Big carton", fmtNaira(before.cartonBigPrice), fmtNaira(next.cartonBigPrice))] : []),
      ...(before.cratePrice !== next.cratePrice ? [changeLine("Small crate", fmtNaira(before.cratePrice), fmtNaira(next.cratePrice))] : []),
      ...(before.crateBigPrice !== next.crateBigPrice ? [changeLine("Big crate", fmtNaira(before.crateBigPrice), fmtNaira(next.crateBigPrice))] : []),
      ...(before.insurancePercent !== next.insurancePercent ? [changeLine("Insurance", `${before.insurancePercent}%`, `${next.insurancePercent}%`)] : []),
      ...(before.insuranceMin !== next.insuranceMin ? [changeLine("Minimum insurance", fmtNaira(before.insuranceMin), fmtNaira(next.insuranceMin))] : []),
      ...(JSON.stringify(before.services) !== JSON.stringify(next.services) ? [`Other services: ${next.services.map((x) => `${x.label} ${fmtNaira(x.amount)}`).join(", ") || "none"}`] : []),
    ];
    if (changes.length) await logBy(c, "rates", "fees", "Updated packaging & service fees", changes);
    return c.json({ fees: next });
  } catch (e) {
    console.log("PUT /admin/fees failed:", e);
    return c.json({ error: "Could not save fees" }, 500);
  }
});

app.put(`${P}/admin/rates`, async (c) => {
  if (c.get("session")?.role !== "owner") return c.json({ error: "Only owners can change rates and add-ons." }, 403);
  try {
    const b = await c.req.json().catch(() => ({}));
    if (!Array.isArray(b.rates)) return c.json({ error: "rates must be a list" }, 400);
    const rates: ShippingRate[] = b.rates.slice(0, 200).map((r: any, i: number) => ({
      id: str(r?.id, 50) || `${Date.now()}-${i}`,
      route: str(r?.route, 120),
      air: num(r?.air),
      sea: num(r?.sea),
      minKg: num(r?.minKg),
      door: num(r?.door),
      ...(num(r?.express) > 0 && { express: num(r?.express) }),
      ...((sanitizeTier(r?.tiers?.corporate) || sanitizeTier(r?.tiers?.agent)) && {
        tiers: {
          ...(sanitizeTier(r?.tiers?.corporate) && { corporate: sanitizeTier(r?.tiers?.corporate) }),
          ...(sanitizeTier(r?.tiers?.agent) && { agent: sanitizeTier(r?.tiers?.agent) }),
        },
      }),
    }));
    const before: ShippingRate[] = await getRates();
    await kv.set(RATES_KEY, rates);
    const rateChanges: string[] = [];
    const prev = new Map(before.map((r) => [r.id, r]));
    for (const r of rates) {
      const o = prev.get(r.id);
      if (!o) rateChanges.push(`Added ${r.route}: air ${fmtNaira(r.air)}/kg, sea ${fmtNaira(r.sea)}/kg`);
      else if (o.air !== r.air || o.sea !== r.sea || o.minKg !== r.minKg || o.route !== r.route) {
        rateChanges.push(`${r.route}: air ${fmtNaira(o.air)} → ${fmtNaira(r.air)}, sea ${fmtNaira(o.sea)} → ${fmtNaira(r.sea)}, min ${o.minKg} → ${r.minKg} kg`);
      }
      if (o && (o.door || 0) !== (r.door || 0)) rateChanges.push(`${r.route}: doorstep ${fmtNaira(o.door || 0)}/kg → ${fmtNaira(r.door || 0)}/kg`);
      if (o && (o.express || 0) !== (r.express || 0)) rateChanges.push(`${r.route}: express ${fmtNaira(o?.express || 0)}/kg → ${fmtNaira(r.express || 0)}/kg`);
      for (const t of ["corporate", "agent"] as const) {
        const a = JSON.stringify(o?.tiers?.[t] ?? {}), z = JSON.stringify(r.tiers?.[t] ?? {});
        if (a !== z && (o || z !== "{}")) {
          const f = (x?: TierPrices) => (["air", "sea", "express"] as const).map((k) => `${k} ${x?.[k] ? fmtNaira(x[k]!) : "same as individual"}`).join(", ");
          rateChanges.push(`${r.route} (${t}): ${f(o?.tiers?.[t])} → ${f(r.tiers?.[t])}`);
        }
      }
      prev.delete(r.id);
    }
    for (const o of prev.values()) rateChanges.push(`Removed ${o.route}`);
    if (rateChanges.length) await logBy(c, "rates", "RATES", "Changed shipping rates", rateChanges);
    return c.json({ rates });
  } catch (e) {
    console.log("PUT /admin/rates failed:", e);
    return c.json({ error: "Could not save rates" }, 500);
  }
});

Deno.serve(app.fetch);
