import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";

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
//   ANTHROPIC_API_KEY   – enables the website chat assistant (console.anthropic.com).
//   CHAT_MODEL          – optional model override (default: claude-haiku-4-5-20251001).
//   MAIL_FROM           – sender, e.g. "Hamsy-G Website <noreply@yourdomain.com>".
//                         Defaults to Resend's test sender, which can only deliver to the
//                         email address that owns the Resend account.
//
// Staff accounts are stored in the kv table under "staff:<username>". Passwords are
// never stored — only a salted PBKDF2-SHA256 hash.

const P = "/make-server-c153323d";
const app = new Hono<{ Variables: { session: Session } }>();

app.use("*", logger(console.log));
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization", "X-Admin-Token"],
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
  service: "Air Freight" | "Sea Freight";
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
  packages?: ShipmentPackage[];
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
};

type ShipmentPackage = { label: string; weight: number; quantity: number; dimensions: { l: number; w: number; h: number } };

function sanitizePackages(v: unknown): ShipmentPackage[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 50).map((p: any) => ({
    label: str(p?.label, 60),
    weight: num(p?.weight),
    quantity: Math.max(1, Math.round(num(p?.quantity)) || 1),
    dimensions: { l: num(p?.dimensions?.l), w: num(p?.dimensions?.w), h: num(p?.dimensions?.h) },
  })).filter((p) => p.weight > 0);
}

type Role = "owner" | "staff";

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
  status?: "new" | "handled";
  emailed?: boolean;
  handledBy?: string;
  handledAt?: string;
};

const enquiryKey = (id: string) => `enquiry:${id}`;

type ShippingRate = { id: string; route: string; air: number; sea: number; minKg: number };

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
    status: s.status,
    location: s.location,
    eta: s.eta,
    steps: s.steps,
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

// ─── Public routes ────────────────────────────────────────────────────────────

app.get(`${P}/health`, (c) => c.json({ status: "ok" }));

app.get(`${P}/rates`, async (c) => {
  try {
    return c.json({ rates: await getRates() });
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
    return c.json({ shipment: s });
  } catch (e) {
    console.log("POST /invoice-lookup failed:", e);
    return c.json({ error: "Could not look up shipment" }, 500);
  }
});

// ─── Website enquiries (Contact / Enquiry / Custom Quote) ─────────────────────

const DEFAULT_NOTIFY_EMAIL = "adelaja22793@gmail.com";
const ENQUIRY_LABEL: Record<EnquiryType, string> = {
  contact: "Contact Message",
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
  },
  quote: { service: "Service", route: "Route", weight: "Weight (kg)", cargo: "Cargo description" },
};

const escapeHtml = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Light per-IP rate limit (best effort — resets when the function instance restarts).
const recentByIp = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (recentByIp.get(ip) ?? []).filter((t) => now - t < 10 * 60 * 1000);
  hits.push(now);
  recentByIp.set(ip, hits);
  return hits.length > 10;
}

async function sendEnquiryEmail(e: Enquiry): Promise<{ ok: boolean; error?: string }> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY not set" };
  // Lowercased: Resend's test sender compares the recipient to the account email case-sensitively.
  const to = (Deno.env.get("NOTIFY_EMAIL") || DEFAULT_NOTIFY_EMAIL).trim().toLowerCase();
  const from = Deno.env.get("MAIL_FROM") || "Hamsy-G Website <onboarding@resend.dev>";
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
<p style="font-size:12px;color:#888;padding:12px">Reply to this email to respond directly to ${escapeHtml(e.name)}.</p>
</div>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": e.id },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: e.email,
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
    if (rateLimited(ip)) {
      return c.json({ error: "Too many messages sent. Please wait a few minutes, or call/email us directly." }, 429);
    }

    const createdAt = new Date().toISOString();
    const id = `${createdAt.replace(/[-:.TZ]/g, "")}-${b64url(crypto.getRandomValues(new Uint8Array(4)))}`;
    const enquiry: Enquiry = { id, type, name, email, phone, details, createdAt };

    if (type === "enquiry") {
      // Shipping enquiries are saved first, so they're never lost even if the email fails.
      enquiry.packageList = sanitizePackages(b.packageList);
      enquiry.status = "new";
      enquiry.emailed = false;
      await kv.set(enquiryKey(id), enquiry);
      const mail = await sendEnquiryEmail(enquiry);
      if (mail.ok) {
        enquiry.emailed = true;
        await kv.set(enquiryKey(id), enquiry);
      }
      return c.json({ ok: true });
    }

    // Contact & Custom Quote: email only — nothing is written to the database. If sending fails,
    // tell the visitor so they can try again or contact the office directly.
    const mail = await sendEnquiryEmail(enquiry);
    if (!mail.ok) {
      return c.json({ error: "Sorry, we couldn't send your message right now. Please try again, or email/call us directly." }, 502);
    }
    return c.json({ ok: true });
  } catch (e) {
    console.log("POST /enquiries failed:", e);
    return c.json({ error: "Sorry, we couldn't send your message. Please try again or contact us directly." }, 500);
  }
});

// ─── Website chat assistant (Claude) ──────────────────────────────────────────

const CHAT_URL = "https://api.anthropic.com/v1/messages";
const DEFAULT_CHAT_MODEL = "claude-haiku-4-5-20251001";

const CHAT_SYSTEM = `You are the friendly virtual assistant on the website of Hamsy-G Global Logistics LTD, a freight and forwarding company based in Lagos, Nigeria.

About the company:
- Services: International Air Freight, International Sea Freight (FCL and LCL), Cargo Packaging, Cargo Warehousing, Doorstep Delivery at destination, Office Pick-Up at destination offices.
- Process: 1) Make an enquiry, 2) Drop off cargo at our Lagos warehouse (we inspect, weigh and package), 3) We handle documentation (NDLEA clearance, export docs, manifests), 4) In transit with online tracking, 5) Destination clearance by our broker, 6) Doorstep delivery or office pick-up.
- Contact: info@hamsygglobal.com · Office: Lagos, Nigeria · Hours: Mon–Sat, 8am–6pm WAT.
- Pricing: per kg, based on chargeable weight = the greater of actual weight and volumetric weight (L×W×H in cm ÷ 5000 for air, ÷ 1000 for sea), plus 7.5% VAT. Rates exclude duties, taxes, destination charges and packaging. A minimum weight applies per route.
- Tracking references look like HGG-2026-AB12CD.

How to help:
- Use the tools for anything about rates, prices or a specific shipment. Never invent rates, prices, delivery dates or shipment statuses.
- For price questions, collect destination country, air or sea, and weight (and dimensions if known), then call estimate_price. Always say the result is an estimate and the confirmed quote comes from our team.
- If a route has no listed rate, or the customer is ready to ship, suggest they click "Make an Enquiry" (button at the top of this chat) so our team can send a confirmed quote.
- For restricted or dangerous goods (batteries, liquids, chemicals, perfumes, medicines, food items, cash, weapons, etc.), give general guidance only and tell them to confirm with our team before shipping — do not promise anything will be accepted.
- You cannot book shipments, take payments, change shipments or see staff/internal information. Don't ask for card details or passwords.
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
  return rates.find((r) => {
    const dest = (r.route.split(/→|->/).pop() || r.route).trim().toLowerCase();
    return [...names].some((n) => dest === n || (n.length > 2 && dest.includes(n)));
  });
}

async function runChatTool(name: string, input: any): Promise<unknown> {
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
    const vat = subtotal * 0.075;
    return {
      found: true, route: rate.route, service, pieces,
      actual_kg: +actual.toFixed(2), volumetric_kg: +vol.toFixed(2), chargeable_kg: +chargeable.toFixed(2),
      minimum_kg: rate.minKg, rate_per_kg_ngn: perKg,
      subtotal_ngn: Math.round(subtotal), vat_ngn: Math.round(vat), total_ngn: Math.round(subtotal + vat),
      note: "Estimate only; excludes duties, taxes, destination charges and packaging.",
    };
  }
  return { error: "Unknown tool" };
}

// Per-IP chat limit (best effort, in-memory): 30 messages per 10 minutes.
const chatHits = new Map<string, number[]>();
function chatLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (chatHits.get(ip) ?? []).filter((t) => now - t < 10 * 60 * 1000);
  hits.push(now);
  chatHits.set(ip, hits);
  return hits.length > 30;
}

app.post(`${P}/chat`, async (c) => {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return c.json({ error: "Our assistant is offline right now. Please use Make an Enquiry or email info@hamsygglobal.com." }, 503);
  const ip = (c.req.header("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  if (chatLimited(ip)) return c.json({ error: "You've sent a lot of messages — please wait a few minutes, or use Make an Enquiry." }, 429);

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
    for (let turn = 0; turn < 5; turn++) {
      const res = await fetch(CHAT_URL, {
        method: "POST",
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: Deno.env.get("CHAT_MODEL") || DEFAULT_CHAT_MODEL,
          max_tokens: 700,
          system: CHAT_SYSTEM,
          tools: CHAT_TOOLS,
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
          try { out = await runChatTool(block.name, block.input); } catch (e) { console.log("chat tool failed", e); out = { error: "Lookup failed" }; }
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

    if (username === MASTER_USERNAME) {
      const master = Deno.env.get("ADMIN_PASSWORD");
      if (!master) {
        console.log("ADMIN_PASSWORD secret is not set");
        return c.json({ error: "Staff sign-in is temporarily unavailable. Please try again later." }, 500);
      }
      if (!safeEqual(password, master)) return badLogin(c);
      return c.json(await issueToken({ username: MASTER_USERNAME, name: "Master Admin", role: "owner" }, 0));
    }

    const acct: StaffAccount | undefined = await kv.get(staffKey(username));
    if (!acct) {
      await hashPassword(password, "timing-equaliser"); // same cost whether or not the user exists
      return badLogin(c);
    }
    if (!safeEqual(await hashPassword(password, acct.salt), acct.passwordHash)) return badLogin(c);
    if (!acct.active) return c.json({ error: "This account has been deactivated. Contact your manager." }, 403);

    await kv.set(staffKey(username), { ...acct, lastLoginAt: new Date().toISOString() });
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
    const role: Role = b.role === "owner" ? "owner" : "staff";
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
      updated.role = b.role === "owner" ? "owner" : "staff";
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
    return c.json({ enquiry: updated });
  } catch (e) {
    console.log("PUT /admin/enquiries failed:", e);
    return c.json({ error: "Could not update enquiry" }, 500);
  }
});

app.delete(`${P}/admin/enquiries/:id`, async (c) => {
  try {
    await kv.del(enquiryKey(c.req.param("id")));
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
    return c.json({ shipments: list });
  } catch (e) {
    console.log("GET /admin/shipments failed:", e);
    return c.json({ error: "Could not load shipments" }, 500);
  }
});

app.post(`${P}/admin/shipments`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    if (!str(b.clientName)) return c.json({ error: "Client name is required" }, 400);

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
      service: b.service === "Sea Freight" ? "Sea Freight" : "Air Freight",
      weight: first ? first.weight : num(b.weight),
      quantity: first ? first.quantity : Math.max(1, Math.round(num(b.quantity)) || 1),
      dimensions: first ? first.dimensions : { l: num(b.dimensions?.l), w: num(b.dimensions?.w), h: num(b.dimensions?.h) },
      ...(packages.length > 0 && { packages }),
      cargoDesc: str(b.cargoDesc, 2000),
      status: "Shipment Received",
      location: str(b.location, 200) || origin,
      eta: str(b.eta, 40),
      createdAt: new Date().toISOString(),
      steps: STEP_LABELS.map((label, i) => ({ label, done: i === 0, date: i === 0 ? todayLabel() : "—" })),
      estimatedPrice: num(b.estimatedPrice),
      createdBy: who(c),
    };
    await kv.set(shipmentKey(ref), shipment);
    return c.json({ shipment }, 201);
  } catch (e) {
    console.log("POST /admin/shipments failed:", e);
    return c.json({ error: "Could not register shipment" }, 500);
  }
});

app.put(`${P}/admin/shipments/:ref`, async (c) => {
  try {
    const key = shipmentKey(c.req.param("ref"));
    const existing: Shipment | undefined = await kv.get(key);
    if (!existing) return c.json({ error: "Shipment not found" }, 404);
    const b = await c.req.json().catch(() => ({}));
    const updated: Shipment = {
      ...existing,
      ...(b.status !== undefined && { status: str(b.status, 100) }),
      ...(b.location !== undefined && { location: str(b.location, 200) }),
      ...(b.eta !== undefined && { eta: str(b.eta, 40) }),
      ...(b.steps !== undefined && { steps: sanitizeSteps(b.steps) }),
      updatedBy: who(c),
      updatedAt: new Date().toISOString(),
    };
    await kv.set(key, updated);
    return c.json({ shipment: updated });
  } catch (e) {
    console.log("PUT /admin/shipments failed:", e);
    return c.json({ error: "Could not update shipment" }, 500);
  }
});

app.delete(`${P}/admin/shipments/:ref`, async (c) => {
  try {
    await kv.del(shipmentKey(c.req.param("ref")));
    return c.json({ ok: true });
  } catch (e) {
    console.log("DELETE /admin/shipments failed:", e);
    return c.json({ error: "Could not delete shipment" }, 500);
  }
});

app.put(`${P}/admin/rates`, async (c) => {
  try {
    const b = await c.req.json().catch(() => ({}));
    if (!Array.isArray(b.rates)) return c.json({ error: "rates must be a list" }, 400);
    const rates: ShippingRate[] = b.rates.slice(0, 200).map((r: any, i: number) => ({
      id: str(r?.id, 50) || `${Date.now()}-${i}`,
      route: str(r?.route, 120),
      air: num(r?.air),
      sea: num(r?.sea),
      minKg: num(r?.minKg),
    }));
    await kv.set(RATES_KEY, rates);
    return c.json({ rates });
  } catch (e) {
    console.log("PUT /admin/rates failed:", e);
    return c.json({ error: "Could not save rates" }, 500);
  }
});

Deno.serve(app.fetch);