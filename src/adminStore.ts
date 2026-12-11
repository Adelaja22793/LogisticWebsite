import { getInvoiceExtras, getVatPercent, DEFAULT_VAT, type ExtraDef } from "./invoiceExtras";
// Shared data layer — talks to the Supabase edge function (supabase/functions/server).
// Shipments and rates live in the database, so every device sees the same data.
// Staff actions send a signed session token; the admin password never ships to the browser.

import { projectId, publicAnonKey } from "../utils/supabase/info";

export type ShipmentStep = {
  label: string;
  done: boolean;
  date: string;
};

export type Shipment = {
  ref: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  origin: string;
  destination: string;
  service: ServiceType;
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
  /** VAT % already included in estimatedPrice (missing = 7.5, from before VAT was editable). */
  vatPercent?: number;
  /** No VAT is charged on this shipment, now or when it is paid (agents). */
  vatExempt?: boolean;
  /** Doorstep delivery charge (₦, before VAT) included in estimatedPrice. */
  doorCharge?: number;
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
  /** One entry per package/parcel type. Older shipments don't have this — use getPackages(). */
  packages?: ShipmentPackage[];
  payment?: ShipmentPayment;
  delivery?: ShipmentDelivery;
  /** What the shipment cost the business. Only sent to owners. */
  costs?: ShipmentCost[];
  /** Optional batch / container / airway bill number. */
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
};

export type ServiceType = "Air Freight" | "Sea Freight" | "Express Courier";
export const SERVICE_TYPES: ServiceType[] = ["Air Freight", "Sea Freight", "Express Courier"];
export const COURIERS = ["DHL", "FedEx", "UPS", "Aramex", "Other"];

/** The courier's own tracking page for a tracking number, or "" when we don't know the courier. */
export function courierTrackUrl(courier: string | undefined, num: string | undefined): string {
  const n = encodeURIComponent((num || "").trim());
  if (!n) return "";
  switch ((courier || "").toLowerCase()) {
    case "dhl": return `https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=${n}`;
    case "fedex": return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
    case "ups": return `https://www.ups.com/track?tracknum=${n}`;
    case "aramex": return `https://www.aramex.com/us/en/track/results?ShipmentNumber=${n}`;
    default: return "";
  }
}

export type CustomerType = "individual" | "corporate" | "agent";
export const CUSTOMER_TYPES: { id: CustomerType; label: string }[] = [
  { id: "individual", label: "Individual" },
  { id: "corporate", label: "Corporate" },
  { id: "agent", label: "Agent" },
];
export const customerTypeLabel = (t?: CustomerType) => CUSTOMER_TYPES.find((x) => x.id === (t || "individual"))!.label;

export type ShipmentReceiver = { name: string; phone: string; email?: string; address: string };
export type ShipmentCharge = { label: string; amount: number };
export const chargesTotal = (s: Pick<Shipment, "charges">) => (s.charges ?? []).reduce((n, c) => n + (c.amount || 0), 0);

export type ReceiveBy = "door" | "pickup";
export type AddOn = "packaging" | "warehousing";
export const RECEIVE_LABEL: Record<ReceiveBy, string> = { door: "Doorstep delivery", pickup: "Office pick-up" };
export const ADDON_LABEL: Record<AddOn, string> = { packaging: "Cargo packaging", warehousing: "Cargo warehousing" };
export const ADDONS: AddOn[] = ["packaging", "warehousing"];

export type ShipmentCost = { label: string; amount: number };

export const COST_PRESETS = [
  "Airline / shipping line freight", "Customs & duty", "Clearing agent", "Last-mile delivery",
  "Packaging", "Insurance", "Storage", "Other",
];

/** Money charged to the customer: what they paid, or the invoice estimate if unpaid. */
export const shipmentRevenue = (s: Shipment) => (s.payment?.status === "paid" ? s.payment.amount : s.estimatedPrice) || 0;
export const shipmentCost = (s: Shipment) => (s.costs ?? []).reduce((a, c) => a + (c.amount || 0), 0);
export const hasCosts = (s: Shipment) => (s.costs?.length ?? 0) > 0;

/** Proof of delivery. Photo and signature images are fetched separately (loadPod). */
export type ShipmentDelivery = {
  receivedBy: string;
  deliveredAt: string;
  note: string;
  hasPhoto: boolean;
  hasSignature: boolean;
  recordedBy?: string;
};

export type PodImages = { photo?: string; signature?: string };

/** What staff send to record proof of delivery. undefined image = keep the existing one, null = remove it. */
export type DeliveryInput = { receivedBy: string; note: string; photo?: string | null; signature?: string | null };

/** The id of an invoice add-on (see invoiceExtras.ts). */
export type InvoiceExtra = string;
/** What each add-on cost when the invoice was paid. */
export type ExtraLine = { id: string; label: string; amount: number };

export type ShipmentPayment = {
  status: "paid";
  method: "paystack" | "offline";
  amount: number;
  extras: InvoiceExtra[];
  extraLines?: ExtraLine[];
  /** VAT % charged (missing = 7.5). */
  vatPercent?: number;
  reference: string;
  paidAt: string;
  channel?: string;
  recordedBy?: string;
};

/** Invoice maths — must match invoiceTotals() on the server, which decides the amount actually charged. */
// estimatedPrice already includes VAT at includedVat %: take it off to get the freight, add the add-ons,
// then charge VAT at today's rate.
export function invoiceTotals(estimatedPrice: number, extras: InvoiceExtra[], defs: ExtraDef[] = getInvoiceExtras(), includedVat: number = DEFAULT_VAT, vatPercent: number = getVatPercent()) {
  const freight = estimatedPrice / (1 + includedVat / 100);
  const lines: ExtraLine[] = defs
    .filter((d) => extras.includes(d.id))
    .map((d) => ({ id: d.id, label: d.kind === "percent" ? `${d.label} (${d.amount}%)` : d.label, amount: Math.round((d.kind === "percent" ? freight * d.amount / 100 : d.amount) * 100) / 100 }));
  const extrasSum = lines.reduce((n, l) => n + l.amount, 0);
  const vat = (freight + extrasSum) * vatPercent / 100;
  const total = Math.round((freight + extrasSum + vat) * 100) / 100;
  return { freight, lines, vat, total, vatPercent };
}

/** The VAT % to charge on a shipment today: 0 for VAT-free (agent) shipments. */
export const shipmentVatToday = (s: Pick<Shipment, "vatExempt"> | null | undefined, todayPct: number = getVatPercent()) => (s?.vatExempt ? 0 : todayPct);

export async function saveInvoiceExtras(extras: ExtraDef[], vatPercent: number): Promise<{ extras: ExtraDef[]; vatPercent: number }> {
  return request<{ extras: ExtraDef[]; vatPercent: number }>("/admin/invoice-extras", { method: "PUT", body: JSON.stringify({ extras, vatPercent }) }, true);
}

export type ShipmentPackage = {
  label: string;
  /** kg per item, or the package's total kg when weightIsTotal is set. */
  weight: number;
  /** Number of items (pieces). */
  quantity: number;
  /** Number of boxes the pieces came in (counted on its own; older records have none). */
  boxes?: number;
  /** The weight and dimensions are for the whole package; pieces are only counted, not multiplied. */
  weightIsTotal?: boolean;
  dimensions: { l: number; w: number; h: number }; // cm per item
};

/** Packages for a shipment, falling back to the single weight/quantity/dimensions on older records. */
export function getPackages(s: Pick<Shipment, "packages" | "weight" | "quantity" | "dimensions">): ShipmentPackage[] {
  if (s.packages && s.packages.length) return s.packages;
  return [{ label: "", weight: s.weight || 0, quantity: s.quantity || 1, dimensions: s.dimensions || { l: 0, w: 0, h: 0 } }];
}

/** Totals across packages. Air divisor 5000, sea 1000; chargeable = max(total actual, total volumetric). */
export function packageTotals(packages: ShipmentPackage[], service: string) {
  const divisor = service === "Sea Freight" ? 1000 : 5000;
  let pieces = 0, boxes = 0, actualKg = 0, volKg = 0;
  for (const p of packages) {
    const q = Math.max(1, p.quantity || 1);
    boxes += p.boxes || 0;
    const times = p.weightIsTotal ? 1 : q;
    pieces += q;
    actualKg += (p.weight || 0) * times;
    const d = p.dimensions || { l: 0, w: 0, h: 0 };
    volKg += ((d.l * d.w * d.h) / divisor) * times;
  }
  return { pieces, boxes, actualKg, volKg, chargeableKg: Math.max(actualKg, volKg) };
}

/** Short human text, e.g. "Carton: 2 × 10kg (50×40×30cm)". */
export function describePackage(p: ShipmentPackage, i: number): string {
  const d = p.dimensions;
  const body = (p.boxes ? `${p.boxes} box${p.boxes > 1 ? "es" : ""}, ` : "") + (p.weightIsTotal ? `${p.quantity} pcs, ${p.weight}kg` : `${p.quantity} × ${p.weight}kg`);
  return `${p.label || `Package ${i + 1}`}: ${body}` + (d && d.l && d.w && d.h ? ` (${d.l}×${d.w}×${d.h}cm)` : "");
}

/** owner: everything; staff (shown as Admin): day-to-day work; finance: only the Reports (finance) page. */
export type Role = "owner" | "staff" | "finance";

/** The signed-in user. */
export type StaffUser = { username: string; name: string; role: Role };

/** A staff account as listed in the Staff tab (no password data ever leaves the server). */
export type StaffAccount = StaffUser & {
  active: boolean;
  createdAt: string;
  createdBy: string;
  lastLoginAt?: string;
};

/** What the public tracking endpoint returns (no client contact details or pricing). */
export type TrackedShipment = Pick<
  Shipment,
  "ref" | "origin" | "destination" | "service" | "courier" | "courierTracking" | "status" | "location" | "eta" | "steps"
> & { delivery?: Pick<ShipmentDelivery, "receivedBy" | "deliveredAt">; receiveBy?: ReceiveBy };

export type TierPrices = { air?: number; sea?: number; express?: number };
const serviceKey = (service: string): keyof TierPrices => (service === "Sea Freight" ? "sea" : service === "Express Courier" ? "express" : "air");

/** Price per kg for a route, service and customer category. Corporate and Agent fall back to the Individual price. */
export function ratePerKg(r: ShippingRate | undefined, service: string, type: CustomerType = "individual"): number {
  if (!r) return 0;
  const k = serviceKey(service);
  const own = type !== "individual" ? r.tiers?.[type]?.[k] : undefined;
  return own && own > 0 ? own : (r[k] ?? 0);
}

export type NewShipmentInput = Omit<Shipment, "ref" | "createdAt" | "steps" | "status">;

export type ShippingRate = {
  id: string;
  route: string;
  air: number; // price per kg NGN
  sea: number; // price per kg NGN
  minKg: number;
  /** Extra ₦ per chargeable kg for doorstep delivery (0 or missing = free). */
  door?: number;
  /** Individual price per kg for express courier (DHL and others). 0 or missing = not offered. */
  express?: number;
  /** Corporate and Agent prices per kg. A missing price means the same as Individual. Staff only. */
  tiers?: Partial<Record<"corporate" | "agent", TierPrices>>;
};

// ─── HTTP plumbing ────────────────────────────────────────────────────────────

const BASE = `https://${projectId}.supabase.co/functions/v1/make-server-c153323d`;
const TOKEN_KEY = "hgg_admin_token";

export class ApiError extends Error {
  status: number;
  /** The server's whole error reply, for flags like needsRef. */
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

type StoredSession = { token: string; expiresAt: number; user: StaffUser };

function getSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    if (typeof s.expiresAt === "number" && s.expiresAt > Date.now() && s.user) return s;
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
  return null;
}

function storeSession(s: StoredSession) {
  try {
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable — session lasts until reload */
  }
}

const getToken = () => getSession()?.token ?? null;

async function request<T>(path: string, init: RequestInit = {}, admin = false, client = false): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${publicAnonKey}`,
    "Content-Type": "application/json",
  };
  if (admin) {
    const t = getToken();
    if (t) headers["X-Admin-Token"] = t;
  }
  if (client) {
    const ct = getClientSession()?.token;
    if (ct) headers["X-Client-Token"] = ct;
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers: { ...headers, ...(init.headers as object) } });
  } catch {
    throw new ApiError("Can't reach the server. Check your internet connection and try again.", 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && admin) logout();
    if (res.status === 401 && client && path.startsWith("/client/")) clientLogout();
    throw new ApiError(body?.error || `Request failed (${res.status})`, res.status, body ?? {});
  }
  return body as T;
}

// ─── Staff session ────────────────────────────────────────────────────────────

export async function login(username: string, password: string): Promise<StaffUser> {
  const s = await request<StoredSession>("/admin/login", {
    method: "POST",
    body: JSON.stringify({ username: username.trim().toLowerCase(), password }),
  });
  storeSession(s);
  return s.user;
}

export function currentUser(): StaffUser | null {
  return getSession()?.user ?? null;
}

export async function changeMyPassword(currentPassword: string, newPassword: string): Promise<void> {
  const s = await request<StoredSession>(
    "/admin/me/password",
    { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) },
    true
  );
  storeSession(s); // server revoked old sessions and issued a fresh one
}

export function logout(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export function isLoggedIn(): boolean {
  return getToken() !== null;
}

// ─── Public ───────────────────────────────────────────────────────────────────

/** Staff only: every price list, including Corporate and Agent. */
export async function loadAdminRates(): Promise<ShippingRate[]> {
  return (await request<{ rates: ShippingRate[] }>("/admin/rates", {}, true)).rates;
}

export async function loadRates(): Promise<ShippingRate[]> {
  return (await request<{ rates: ShippingRate[] }>("/rates")).rates;
}

/** Public tracking lookup. Returns null when the reference doesn't exist. */
export async function trackShipment(ref: string): Promise<TrackedShipment | null> {
  try {
    return (await request<{ shipment: TrackedShipment }>(`/track/${encodeURIComponent(ref.trim().toUpperCase())}`)).shipment;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** Invoice lookup — requires the email on file so contact details and pricing stay private. */
export async function lookupInvoice(ref: string, email: string): Promise<Shipment | null> {
  try {
    return (
      await request<{ shipment: Shipment }>("/invoice-lookup", {
        method: "POST",
        body: JSON.stringify({ ref: ref.trim().toUpperCase(), email: email.trim() }),
      })
    ).shipment;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

// ─── Staff only ───────────────────────────────────────────────────────────────

export async function loadShipments(): Promise<Shipment[]> {
  return (await request<{ shipments: Shipment[] }>("/admin/shipments", {}, true)).shipments;
}

/** Result of the automatic customer email: null when no email was attempted. */
export type NotifyResult = { ok: boolean; error?: string } | null;

export async function createShipment(
  data: NewShipmentInput,
  notifyClient = true
): Promise<{ shipment: Shipment; notified: NotifyResult }> {
  const r = await request<{ shipment: Shipment; notified?: NotifyResult }>(
    "/admin/shipments",
    { method: "POST", body: JSON.stringify({ ...data, notifyClient }) },
    true
  );
  return { shipment: r.shipment, notified: r.notified ?? null };
}

export async function updateShipment(
  ref: string,
  updates: Partial<Pick<Shipment, "steps" | "status" | "location" | "eta" | "costs" | "batch" | "addOns" | "courier" | "courierTracking">> & {
    delivery?: DeliveryInput | null; bulk?: boolean;
    /** The shipment's updatedAt when the editor opened it. The server refuses the save if someone changed it since. */
    expectedUpdatedAt?: string;
    /** null clears it. */
    receiveBy?: ReceiveBy | null;
  },
  notifyClient = true
): Promise<{ shipment: Shipment; notified: NotifyResult }> {
  const r = await request<{ shipment: Shipment; notified?: NotifyResult }>(
    `/admin/shipments/${encodeURIComponent(ref)}`,
    { method: "PUT", body: JSON.stringify({ ...updates, notifyClient }) },
    true
  );
  return { shipment: r.shipment, notified: r.notified ?? null };
}

export async function loadPod(ref: string): Promise<PodImages> {
  return request<PodImages>(`/admin/shipments/${encodeURIComponent(ref)}/pod`, {}, true);
}

export type ActivityEntry = {
  at: string;
  by: string;
  byName: string;
  area: "shipment" | "enquiry" | "staff" | "rates" | "account" | "settings" | "customer";
  target: string;
  action: string;
  details: string[];
  ownerOnly?: boolean;
};

export async function loadShipmentHistory(ref: string): Promise<ActivityEntry[]> {
  return (await request<{ entries: ActivityEntry[] }>(`/admin/shipments/${encodeURIComponent(ref)}/history`, {}, true)).entries;
}

/** Owners only. days = 0 loads everything. */
export async function loadActivity(days: number): Promise<ActivityEntry[]> {
  return (await request<{ entries: ActivityEntry[] }>(`/admin/activity?days=${days}`, {}, true)).entries;
}

// ─── Backups (owners only) ───────────────────────────────────────────────────

export type BackupInfo = { at: string; by: string; counts: Record<string, number> };

export async function loadBackupStatus(): Promise<BackupInfo | null> {
  return (await request<{ last: BackupInfo | null }>("/admin/backup/status", {}, true)).last;
}

/** Fetches every record and saves it to the device as one .json file. */
export async function downloadBackup(): Promise<{ fileName: string; counts: Record<string, number> }> {
  const data = await request<{ createdAt: string; counts: Record<string, number> }>("/admin/backup", {}, true);
  const fileName = `hamsy-g-backup-${data.createdAt.slice(0, 10)}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { fileName, counts: data.counts };
}

export async function deleteShipment(ref: string): Promise<void> {
  await request(`/admin/shipments/${encodeURIComponent(ref)}`, { method: "DELETE" }, true);
}

export async function saveRates(rates: ShippingRate[]): Promise<ShippingRate[]> {
  return (await request<{ rates: ShippingRate[] }>("/admin/rates", { method: "PUT", body: JSON.stringify({ rates }) }, true))
    .rates;
}

// ─── Packaging & service fees ─────────────────────────────────────────────────

export type ServiceFee = { id: string; label: string; amount: number };
/** cartonPrice / cratePrice are the small sizes. */
export type FeeSettings = { cartonPrice: number; cartonBigPrice: number; cratePrice: number; crateBigPrice: number; insurancePercent: number; insuranceMin: number; services: ServiceFee[] };
export const DEFAULT_FEES: FeeSettings = { cartonPrice: 2000, cartonBigPrice: 2000, cratePrice: 2000, crateBigPrice: 2000, insurancePercent: 2, insuranceMin: 0, services: [] };

/** The same prices for the public booking form (no sign-in needed). */
/** Big carton/crate prices fall back to the small ones until the owner sets them. */
function withFeeDefaults(v: Partial<FeeSettings> | undefined): FeeSettings {
  const f = { ...DEFAULT_FEES, ...(v ?? {}) };
  return { ...f, cartonBigPrice: v?.cartonBigPrice ?? f.cartonPrice, crateBigPrice: v?.crateBigPrice ?? f.cratePrice };
}

export async function loadPublicFees(): Promise<FeeSettings> {
  return withFeeDefaults((await request<{ fees: Partial<FeeSettings> }>("/fees")).fees);
}

export async function loadFees(): Promise<FeeSettings> {
  return withFeeDefaults((await request<{ fees: Partial<FeeSettings> }>("/admin/fees", {}, true)).fees);
}

export async function saveFees(fees: FeeSettings): Promise<FeeSettings> {
  return (await request<{ fees: FeeSettings }>("/admin/fees", { method: "PUT", body: JSON.stringify({ fees }) }, true)).fees;
}

// ─── Staff accounts (owners only) ─────────────────────────────────────────────

export async function loadStaff(): Promise<StaffAccount[]> {
  return (await request<{ staff: StaffAccount[] }>("/admin/staff", {}, true)).staff;
}

export async function createStaff(data: { username: string; name: string; password: string; role: Role }): Promise<StaffAccount> {
  return (await request<{ staff: StaffAccount }>("/admin/staff", { method: "POST", body: JSON.stringify(data) }, true)).staff;
}

export async function updateStaff(
  username: string,
  updates: Partial<{ name: string; role: Role; active: boolean; password: string }>
): Promise<StaffAccount> {
  return (
    await request<{ staff: StaffAccount }>(
      `/admin/staff/${encodeURIComponent(username)}`,
      { method: "PUT", body: JSON.stringify(updates) },
      true
    )
  ).staff;
}

export async function deleteStaff(username: string): Promise<void> {
  await request(`/admin/staff/${encodeURIComponent(username)}`, { method: "DELETE" }, true);
}

// ─── Customer accounts (owners only) ──────────────────────────────────────────

export type CustomerAccount = {
  id: string; name: string; phone: string; email: string; createdAt: string;
  passwordChangedAt?: string; lastLoginAt?: string; suspended: boolean; shipments: number;
};

export async function loadCustomers(): Promise<CustomerAccount[]> {
  return (await request<{ customers: CustomerAccount[] }>("/admin/customers", {}, true)).customers;
}

export async function updateCustomer(
  id: string,
  updates: Partial<{ name: string; email: string; suspended: boolean; password: string }>
): Promise<void> {
  await request(`/admin/customers/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(updates) }, true);
}

export async function deleteCustomer(id: string): Promise<void> {
  await request(`/admin/customers/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
}

// ─── Website enquiries ────────────────────────────────────────────────────────

export type EnquiryType = "contact" | "enquiry" | "quote";

/** Public: emails a Contact / Enquiry / Quote form to the office (nothing is stored). `website` is a hidden spam trap and must stay empty. */
export async function submitEnquiry(
  type: EnquiryType,
  data: { name: string; email: string; phone?: string; website?: string } & Record<string, unknown>
): Promise<void> {
  await request("/enquiries", { method: "POST", body: JSON.stringify({ ...data, type }) });
}

// ─── Saved shipping enquiries (staff) ─────────────────────────────────────────

export type SavedEnquiry = {
  id: string;
  type: EnquiryType;
  name: string;
  email: string;
  phone: string;
  details: Record<string, string>;
  packageList?: ShipmentPackage[];
  receiverInfo?: ShipmentReceiver;
  status?: "new" | "handled";
  emailed?: boolean;
  createdAt: string;
  handledBy?: string;
  handledAt?: string;
};

export async function loadEnquiries(): Promise<SavedEnquiry[]> {
  return (await request<{ enquiries: SavedEnquiry[] }>("/admin/enquiries", {}, true)).enquiries;
}

export async function setEnquiryStatus(id: string, status: "new" | "handled"): Promise<SavedEnquiry> {
  return (
    await request<{ enquiry: SavedEnquiry }>(`/admin/enquiries/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ status }) }, true)
  ).enquiry;
}

export async function deleteEnquiry(id: string): Promise<void> {
  await request(`/admin/enquiries/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
}

// ─── Website chat assistant ───────────────────────────────────────────────────

export type ChatMessage = { role: "user" | "assistant"; content: string };

/** Sends the conversation so far; returns the assistant's reply. */
export async function sendChat(messages: ChatMessage[]): Promise<string> {
  // If the visitor is signed in to the client portal, the assistant can see their own shipments.
  return (await request<{ reply: string }>("/chat", { method: "POST", body: JSON.stringify({ messages }) }, false, true)).reply;
}

// ─── Payments (Paystack) ──────────────────────────────────────────────────────

export type PaymentStart = { authorizationUrl: string; accessCode: string; reference: string };

/** Starts a Paystack payment for a shipment invoice. The amount is decided by the server. */
export async function startPayment(ref: string, email: string, extras: InvoiceExtra[]): Promise<PaymentStart> {
  const returnUrl = window.location.origin + window.location.pathname;
  return request<PaymentStart>("/payments/initialize", {
    method: "POST",
    body: JSON.stringify({ ref: ref.trim().toUpperCase(), email: email.trim(), extras, returnUrl }),
  }, false, true); // sends the portal sign-in, if any, so signed-in customers can pay without an email on file
}

export type PaymentResult = {
  status: "pending" | "paid" | "failed" | "abandoned" | "amount_mismatch";
  amount: number;
  shipmentRef: string;
  paidAt?: string;
  channel?: string;
  reference: string;
};

export async function verifyPayment(reference: string): Promise<PaymentResult> {
  return request<PaymentResult>("/payments/verify", { method: "POST", body: JSON.stringify({ reference }) });
}

/** Staff: record a payment made outside the website (cash, bank transfer…), or undo it. */
export async function markShipmentPaidOffline(ref: string, opts: { amount?: number; reference?: string; extras?: InvoiceExtra[]; emailReceipt?: boolean }): Promise<{ shipment: Shipment; receipt?: NotifyResult }> {
  return request<{ shipment: Shipment; receipt?: NotifyResult }>(
    `/admin/shipments/${encodeURIComponent(ref)}`,
    { method: "PUT", body: JSON.stringify({ markPaidOffline: opts }) },
    true
  );
}

/** Staff: email the customer their invoice with a "Pay online" button. */
export async function sendShipmentInvoice(ref: string): Promise<string> {
  return (await request<{ sentTo: string }>(`/admin/shipments/${encodeURIComponent(ref)}/send-invoice`, { method: "POST" }, true)).sentTo;
}

export async function clearShipmentPayment(ref: string): Promise<Shipment> {
  return (
    await request<{ shipment: Shipment }>(`/admin/shipments/${encodeURIComponent(ref)}`, { method: "PUT", body: JSON.stringify({ clearPayment: true }) }, true)
  ).shipment;
}

// ─── Client portal ────────────────────────────────────────────────────────────

const CLIENT_KEY = "hgg_client_session";
type ClientSession = { token: string; expiresAt: number; email: string };

// ─── Sign out after inactivity ───
/** Customers are signed out after this long with no clicks, typing, scrolling or taps. */
export const CLIENT_IDLE_MS = 15 * 60 * 1000;
const ACTIVE_KEY = "hgg_client_last_active";
const IDLE_NOTICE_KEY = "hgg_client_idle_signed_out";

/** Records activity now (shared across the customer's open tabs). */
export function markClientActive(): void {
  try { localStorage.setItem(ACTIVE_KEY, String(Date.now())); } catch { /* ignore */ }
}
export function clientLastActive(): number {
  try { return Number(localStorage.getItem(ACTIVE_KEY)) || 0; } catch { return 0; }
}
/** Signs the customer out because they were inactive; the login screen then says why. */
export function clientIdleSignOut(): void {
  clientLogout();
  try { sessionStorage.setItem(IDLE_NOTICE_KEY, "1"); } catch { /* ignore */ }
}
/** True once, right after an inactivity sign-out (for the login screen's notice). */
export function takeIdleNotice(): boolean {
  try {
    const v = sessionStorage.getItem(IDLE_NOTICE_KEY) === "1";
    sessionStorage.removeItem(IDLE_NOTICE_KEY);
    return v;
  } catch { return false; }
}

function storeClientSession(s: ClientSession) {
  try { localStorage.setItem(CLIENT_KEY, JSON.stringify(s)); } catch { /* session lasts until reload */ }
  markClientActive();
}

export function getClientSession(): ClientSession | null {
  try {
    const raw = localStorage.getItem(CLIENT_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as ClientSession;
    // Came back after being away too long (e.g. closed the tab while signed in): sign out.
    const last = clientLastActive();
    if (last && Date.now() - last > CLIENT_IDLE_MS) { clientIdleSignOut(); return null; }
    if (s.expiresAt > Date.now() && s.token) return s;
    localStorage.removeItem(CLIENT_KEY);
  } catch {
    /* storage unavailable */
  }
  return null;
}

export function clientLogout(): void {
  try { localStorage.removeItem(CLIENT_KEY); localStorage.removeItem(ACTIVE_KEY); } catch { /* ignore */ }
}

export async function requestClientCode(email: string): Promise<string> {
  return (await request<{ message: string }>("/client/request-code", { method: "POST", body: JSON.stringify({ email: email.trim() }) })).message;
}

export async function verifyClientCode(email: string, code: string): Promise<ClientSession> {
  const s = await request<ClientSession>("/client/verify-code", { method: "POST", body: JSON.stringify({ email: email.trim(), code: code.trim() }) });
  storeClientSession(s);
  return s;
}

export type ClientProfile = { name: string; phone: string; address: string; city: string; country: string; updatedAt?: string };
export type ClientEnquiry = {
  id: string; type: string; name: string; email: string; phone: string;
  details: Record<string, string>; packageList?: ShipmentPackage[]; createdAt: string; status: "new" | "handled";
};
export type ClientOverview = { hasPassword?: boolean; email: string; phone?: string; signedInWith?: "email" | "phone"; profile: ClientProfile; shipments: Shipment[]; enquiries: ClientEnquiry[] };

export async function loadClientPod(ref: string): Promise<PodImages & { delivery: ShipmentDelivery | null }> {
  return request(`/client/shipments/${encodeURIComponent(ref)}/pod`, {}, false, true);
}

export async function loadClientOverview(): Promise<ClientOverview> {
  return request<ClientOverview>("/client/overview", {}, false, true);
}

export async function saveClientProfile(p: Omit<ClientProfile, "updatedAt"> & { email?: string }): Promise<ClientProfile> {
  return (await request<{ profile: ClientProfile }>("/client/profile", { method: "PUT", body: JSON.stringify(p) }, false, true)).profile;
}
/** Sign in with a tracking number and the phone number saved on that shipment (no email needed). */
export async function loginClientByRef(ref: string, phone: string): Promise<ClientSession> {
  const s = await request<ClientSession>("/client/login-ref", { method: "POST", body: JSON.stringify({ ref: ref.trim(), phone: phone.trim() }) });
  storeClientSession(s);
  return s;
}

/** Create a customer account (phone + password). ref is needed when the phone already has shipments. */
export async function registerClient(a: { name: string; phone: string; email: string; password: string; ref?: string }): Promise<ClientSession> {
  const s = await request<ClientSession>("/client/register", { method: "POST", body: JSON.stringify(a) });
  storeClientSession(s);
  return s;
}

/** Forgot password: emails a 6-digit code to the address on the account. Returns the masked address. */
export async function requestPasswordReset(phone: string): Promise<string> {
  return (await request<{ sentTo: string }>("/client/forgot-password", { method: "POST", body: JSON.stringify({ phone: phone.trim() }) })).sentTo;
}

/** Sets a new password with the emailed code, and signs the customer in. */
export async function resetPasswordWithCode(phone: string, code: string, password: string): Promise<ClientSession> {
  const s = await request<ClientSession>("/client/reset-password", { method: "POST", body: JSON.stringify({ phone: phone.trim(), code: code.trim(), password }) });
  storeClientSession(s);
  return s;
}

export async function loginClientByPassword(phone: string, password: string): Promise<ClientSession> {
  const s = await request<ClientSession>("/client/login-password", { method: "POST", body: JSON.stringify({ phone: phone.trim(), password }) });
  storeClientSession(s);
  return s;
}

/** Signed-in customers: their saved receivers, plus people they've shipped to before. */
export async function loadReceivers(): Promise<{ saved: ShipmentReceiver[]; past: ShipmentReceiver[] }> {
  return request("/client/receivers", {}, false, true);
}
export async function addReceiver(r: ShipmentReceiver): Promise<ShipmentReceiver[]> {
  return (await request<{ saved: ShipmentReceiver[] }>("/client/receivers", { method: "POST", body: JSON.stringify(r) }, false, true)).saved;
}
export async function removeReceiver(r: ShipmentReceiver): Promise<ShipmentReceiver[]> {
  return (await request<{ saved: ShipmentReceiver[] }>("/client/receivers/remove", { method: "POST", body: JSON.stringify(r) }, false, true)).saved;
}

/** Signed-in customers only: send a booking from the Price Estimate. */
export async function bookShipment(data: Record<string, unknown>): Promise<{ name: string; phone: string; email: string }> {
  return request("/client/book", { method: "POST", body: JSON.stringify(data) }, false, true);
}

export async function setClientPassword(password: string): Promise<void> {
  await request("/client/password", { method: "PUT", body: JSON.stringify({ password }) }, false, true);
}

// ─── Website contact details ─────────────────────────────────────────────────

export async function saveSiteContact(contact: import("./siteContact").SiteContact): Promise<import("./siteContact").SiteContact> {
  return (await request<{ contact: import("./siteContact").SiteContact }>("/admin/site-contact", { method: "PUT", body: JSON.stringify(contact) }, true)).contact;
}

/** A customer's online account, as found from Register Shipment (any staff member). */
export type CustomerMatch = { phone: string; digits: string; name: string; email: string; address: string; suspended: boolean };

export async function lookupCustomers(q: string): Promise<CustomerMatch[]> {
  return (await request<{ customers: CustomerMatch[] }>(`/admin/customer-lookup?q=${encodeURIComponent(q)}`, {}, true)).customers;
}

/** Owners: the private address website enquiries are emailed to ("" = the public company email). */
export async function loadNotifyEmail(): Promise<string> {
  return (await request<{ email: string }>("/admin/notify-email", {}, true)).email;
}
export async function saveNotifyEmail(email: string): Promise<string> {
  return (await request<{ email: string }>("/admin/notify-email", { method: "PUT", body: JSON.stringify({ email }) }, true)).email;
}
