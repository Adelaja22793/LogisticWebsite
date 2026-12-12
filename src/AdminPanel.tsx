import { useState, useEffect, useCallback, useRef } from "react";
import BrandLogo from "./BrandLogo";
import { shrinkImage, SignaturePad, PodViewer, podDate } from "./ProofOfDelivery";
import { buildWaybillHtml, buildLabelsHtml, buildManyLabelsHtml, type Receiver } from "./waybill";
import {
  saveSiteContact,
  loadShipments,
  createShipment,
  updateShipment,
  type NotifyResult,
  type PodImages,
  type DeliveryInput,
  loadPod,
  type ShipmentCost,
  COST_PRESETS,
  shipmentRevenue,
  shipmentCost,
  hasCosts,
  type ReceiveBy,
  type AddOn,
  RECEIVE_LABEL,
  ADDON_LABEL,
  ADDONS,
  type ActivityEntry,
  loadShipmentHistory,
  loadActivity,
  deleteShipment,
  markShipmentPaidOffline,
  sendShipmentInvoice,
  clearShipmentPayment,
  invoiceTotals,
  Shipment,
  ShipmentStep,
  loadAdminRates,
  ratePerKg,
  lookupCustomers,
  loadNotifyEmail,
  saveNotifyEmail,
  type CustomerMatch,
  SERVICE_TYPES,
  COURIERS,
  courierTrackUrl,
  shipmentVatToday,
  CUSTOMER_TYPES,
  customerTypeLabel,
  type CustomerType,
  type TierPrices,
  saveRates,
  loadFees,
  DEFAULT_FEES,
  type FeeSettings,
  type ShipmentCharge,
  ShippingRate,
  login,
  logout,
  isLoggedIn,
  currentUser,
  changeMyPassword,
  loadStaff,
  createStaff,
  updateStaff,
  deleteStaff,
  StaffAccount,
  StaffUser,
  Role,
  ShipmentPackage,
  getPackages,
  packageTotals,
  describePackage,
  SavedEnquiry,
  loadEnquiries,
  setEnquiryStatus,
  deleteEnquiry,
} from "./adminStore";
import DataTable, { type Column } from "./DataTable";
import BackupPanel, { BackupReminder } from "./BackupPanel";
import ExtrasManager from "./ExtrasManager";
import { EMAIL_SENDING_ENABLED } from "./emailSettings";
import CustomersManager from "./CustomersManager";
import FeesManager from "./FeesManager";
import CityInput from "./CityInput";
import RoutePicker from "./RoutePicker";
import { useVatPercent, vatLabel, DEFAULT_VAT } from "./invoiceExtras";
import AdminShell, { type IconName, type ShellNavItem } from "./AdminShell";
import { useSiteContact, setSiteContact, getSiteContact, SOCIALS, socialUrl, activeSocials, phoneList, whatsappList, splitNumbers, type SiteContact } from "./siteContact";
import SocialLinks from "./SocialLinks";
import { waNumber, whatsAppLink, whatsAppText } from "./whatsapp";
import { COUNTRIES, DEFAULT_ORIGIN_COUNTRY, countryName, getCitiesForCountry, parsePlace } from "./shippingData";
import { findRateFor } from "./routeFormat";
import CustomerFinder from "./CustomerFinder";

const STEP_LABELS = [
  "Shipment Received",
  "Packaged & Documented",
  "Customs Cleared (Origin)",
  "Departed Origin",
  "Arrived Destination Port",
  "Customs Cleared (Destination)",
  "Out for Delivery / Ready for Pickup",
];

const STATUS_OPTIONS = [
  "Shipment Received",
  "Packaged & Documented",
  "Customs Cleared (Origin)",
  "In Transit",
  "Arrived at Destination",
  "Awaiting Customs Clearance",
  "Customs Cleared (Destination)",
  "Out for Delivery",
  "Awaiting Pickup",
  "Delivered",
  "On Hold",
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return `₦${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function calcPrice(
  packages: ShipmentPackage[],
  service: Shipment["service"],
  rateRow: ShippingRate | undefined,
  vatPercent: number,
  door = false,
  extraCharges = 0,
  customerType: CustomerType = "individual"
) {
  const perKg = ratePerKg(rateRow, service, customerType);
  const t = packageTotals(packages, service);
  const freight = t.chargeableKg * perKg;
  const doorPerKg = door ? rateRow?.door || 0 : 0;
  const doorCharge = Math.round(t.chargeableKg * doorPerKg * 100) / 100;
  const subtotal = freight + doorCharge + extraCharges;
  const vat = subtotal * vatPercent / 100;
  return {
    vatPercent,
    freight,
    doorPerKg,
    doorCharge,
    pieces: t.pieces,
    boxes: t.boxes,
    actualKg: parseFloat(t.actualKg.toFixed(2)),
    volKg: parseFloat(t.volKg.toFixed(2)),
    chargeableKg: parseFloat(t.chargeableKg.toFixed(2)),
    unitPrice: perKg,
    subtotal,
    vat,
    total: subtotal + vat,
  };
}

// A package row: its total weight and size, and how many pieces (items) are in it. Pieces are only
// counted, never multiplied by the weight. Rows copied from a website estimate keep "per item" maths.
type PkgRow = { id: number; label: string; weight: string; boxes: string; quantity: string; l: string; w: string; h: string; perItem?: boolean };
const newPkgRow = (id: number): PkgRow => ({ id, label: "", weight: "", boxes: "1", quantity: "1", l: "", w: "", h: "" });
const toPackage = (r: PkgRow): ShipmentPackage => ({
  label: r.label.trim(),
  weight: parseFloat(r.weight) || 0,
  quantity: Math.max(1, parseInt(r.quantity) || 1),
  boxes: Math.max(1, parseInt(r.boxes) || 1),
  dimensions: { l: parseFloat(r.l) || 0, w: parseFloat(r.w) || 0, h: parseFloat(r.h) || 0 },
  ...(!r.perItem && { weightIsTotal: true }),
});

// ─── Login ────────────────────────────────────────────────────────────────────

function Login({ onLogin }: { onLogin: () => void }) {
  const [username, setUsername] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const attempt = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await login(username, pw);
      onLogin();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1929] flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white p-8">
        <div className="flex items-center gap-3 mb-8">
          <BrandLogo size={48} />
          <div>
            <div className="text-[#0B1929] font-semibold text-sm">Hamsy-G Admin</div>
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase">Staff Portal</div>
          </div>
        </div>
        <h2 className="serif text-2xl text-[#0B1929] mb-1">Sign In</h2>
        <p className="text-[#4a5568] text-sm mb-6">Restricted to authorised staff only.</p>
        <form onSubmit={attempt} className="space-y-4">
          <input
            required
            autoComplete="username"
            autoCapitalize="none"
            value={username}
            onChange={(e) => { setUsername(e.target.value); setErr(""); }}
            className="w-full px-4 py-3 border border-[#d4cbbf] text-sm rounded-sm"
            placeholder="Username"
          />
          <div className="relative">
            <input
              type={show ? "text" : "password"}
              required
              value={pw}
              onChange={(e) => { setPw(e.target.value); setErr(""); }}
              className="w-full px-4 py-3 border border-[#d4cbbf] text-sm rounded-sm"
              autoComplete="current-password"
              placeholder="Password"
            />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4a5568] text-xs">
              {show ? "Hide" : "Show"}
            </button>
          </div>
          {err && <p className="text-red-500 text-xs">{err}</p>}
          <button type="submit" disabled={busy} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">{busy ? "Signing in…" : "Sign In"}</button>
        </form>
        <p className="text-[#4a5568] text-xs mt-6 text-center">This portal is for Hamsy-G staff only. Unauthorised access is prohibited.</p>
      </div>
    </div>
  );
}

// ─── New Shipment Form ────────────────────────────────────────────────────────

// ─── Delivery option & extra services ────────────────────────────────────────

function ServiceOptions({ receiveBy, addOns, onChange, hideAddOns }: {
  receiveBy: ReceiveBy | undefined; addOns: AddOn[];
  onChange: (v: { receiveBy: ReceiveBy | undefined; addOns: AddOn[] }) => void;
  hideAddOns?: boolean;
}) {
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div>
        <div className="text-xs text-[#4a5568] uppercase tracking-wide mb-2">Delivery option at destination</div>
        <div className="flex flex-wrap gap-2">
          {([["door", "🏠 Doorstep delivery"], ["pickup", "🏢 Office pick-up"], [undefined, "Not decided"]] as [ReceiveBy | undefined, string][]).map(([v, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => onChange({ receiveBy: v, addOns })}
              aria-pressed={receiveBy === v}
              className={`px-3 py-2 text-sm border rounded-sm ${receiveBy === v ? "bg-[#0B1929] text-white border-[#0B1929]" : "border-[#d4cbbf] text-[#0B1929] bg-white hover:border-[#C9A84C]"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {!hideAddOns && <div>
        <div className="text-xs text-[#4a5568] uppercase tracking-wide mb-2">Extra services</div>
        <div className="flex flex-wrap gap-4 pt-2">
          {ADDONS.map((a) => (
            <label key={a} className="flex items-center gap-2 text-sm text-[#0B1929] cursor-pointer">
              <input
                type="checkbox"
                className="w-4 h-4 accent-[#C9A84C]"
                checked={addOns.includes(a)}
                onChange={(e) => onChange({ receiveBy, addOns: e.target.checked ? [...addOns, a] : addOns.filter((x) => x !== a) })}
              />
              {a === "packaging" ? "📦" : "🏭"} {ADDON_LABEL[a]}
            </label>
          ))}
        </div>
      </div>}
    </div>
  );
}

/** Small tags for the shipment list. */
function ServiceTags({ s }: { s: Shipment }) {
  if (!s.receiveBy && !s.addOns?.length) return null;
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {s.receiveBy && <span className="text-[10px] px-1.5 py-0.5 bg-[#0B1929] text-white whitespace-nowrap">{s.receiveBy === "door" ? "🏠 Door" : "🏢 Pick-up"}</span>}
      {s.addOns?.map((a) => <span key={a} className="text-[10px] px-1.5 py-0.5 bg-[#F5F0E8] border border-[#d4cbbf] whitespace-nowrap">{a === "packaging" ? "📦 Packaging" : "🏭 Warehousing"}</span>)}
    </div>
  );
}

/** Reads the enquiry's "Delivery option" / "Extra services" text back into values. */
function servicesFromEnquiry(e: SavedEnquiry): { receiveBy?: ReceiveBy; addOns: AddOn[] } {
  const r = (e.details.receiveBy || "").toLowerCase();
  const x = (e.details.addOns || "").toLowerCase();
  return {
    receiveBy: r.includes("pick") ? "pickup" : r.includes("door") ? "door" : undefined,
    addOns: ADDONS.filter((a) => x.includes(a)),
  };
}

/** Fills the Register Shipment form from a website enquiry. */
function formFromEnquiry(e: SavedEnquiry) {
  const from = parsePlace(e.details.origin);
  const to = parsePlace(e.details.destination);
  const notes = [e.details.cargo, e.details.notes && `Notes: ${e.details.notes}`].filter(Boolean).join("\n");
  return {
    clientName: e.name, clientEmail: e.email, clientPhone: e.phone,
    ...(from && { originCountry: from.countryCode, originCity: from.city }),
    ...(to && { destinationCountry: to.countryCode, destinationCity: to.city }),
    service: (e.details.service === "Sea Freight" ? "Sea Freight" : (e.details.service || "").startsWith("Express Courier") ? "Express Courier" : "Air Freight") as Shipment["service"],
    ...(e.details.courier && COURIERS.includes(e.details.courier) && { courier: e.details.courier }),
    cargoDesc: notes,
    ...servicesFromEnquiry(e),
    // From a customer booking: pick-up address, receiver, packaging and insurance.
    ...(e.details.pickup?.startsWith("Please collect from: ") && { senderAddress: e.details.pickup.slice(21) }),
    ...(e.receiverInfo && { rName: e.receiverInfo.name, rPhone: e.receiverInfo.phone, rEmail: e.receiverInfo.email || "", rAddress: e.receiverInfo.address }),
    ...(e.details.cartons && { cartons: e.details.cartons }),
    ...(e.details.crates && { crates: e.details.crates }),
    ...(e.details.cartonsBig && { cartonsBig: e.details.cartonsBig }),
    ...(e.details.cratesBig && { cratesBig: e.details.cratesBig }),
    ...(e.details.declaredValue && { declaredValue: e.details.declaredValue.replace(/[^\d.]/g, "") }),
    ...(e.details.insurance && { insure: true }),
  };
}

function pkgRowsFromEnquiry(e: SavedEnquiry): PkgRow[] {
  const list = e.packageList ?? [];
  if (!list.length) return [newPkgRow(1)];
  return list.map((p, i) => ({
    id: i + 1, label: p.label || "", weight: p.weight ? String(p.weight) : "", boxes: String(p.boxes || 1), quantity: String(p.quantity || 1),
    l: p.dimensions?.l ? String(p.dimensions.l) : "", w: p.dimensions?.w ? String(p.dimensions.w) : "", h: p.dimensions?.h ? String(p.dimensions.h) : "",
    perItem: !p.weightIsTotal && (p.quantity || 1) > 1,
  }));
}

function NewShipmentForm({ onCreated, fromEnquiry, onClearEnquiry }: {
  onCreated: (s: Shipment) => void;
  fromEnquiry?: SavedEnquiry | null;
  onClearEnquiry?: () => void;
}) {
  const [rates, setRates] = useState<ShippingRate[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState("");

  useEffect(() => {
    loadAdminRates()
      .then((r) => {
        setRates(r);
      })
      .catch((e) => setSubmitErr(e instanceof Error ? e.message : "Could not load rates."));
    loadFees().then(setFees).catch(() => { /* defaults */ });
  }, []);
  const [fees, setFees] = useState<FeeSettings>(DEFAULT_FEES);

  const blank = {
    clientName: "", clientEmail: "", clientPhone: "",
    originCountry: DEFAULT_ORIGIN_COUNTRY, originCity: "Ikeja",
    destinationCountry: "GB", destinationCity: "",
    origin: "Lagos, Nigeria", destination: "",
    service: "Air Freight" as Shipment["service"],
    customerType: "individual" as CustomerType,
    courier: "DHL",
    courierTracking: "",
    cargoDesc: "",
    etaRaw: "",   // YYYY-MM-DD for the input
    eta: "",      // formatted display string
    location: "HGG Warehouse, Lagos",
    batch: "",
    receiveBy: undefined as ReceiveBy | undefined,
    addOns: [] as AddOn[],
    estimatedPrice: 0,
    rateId: "",
    senderAddress: "",
    rName: "", rPhone: "", rEmail: "", rAddress: "",
    cartons: "", cartonsBig: "", crates: "", cratesBig: "",
    insure: false, declaredValue: "",
    services: [] as string[],
    foodPrep: "", foodPrepNote: "",
    otherCharges: [] as { label: string; amount: string }[],
    vatExempt: false,
  };

  const [form, setForm] = useState(() => (fromEnquiry ? { ...blank, ...formFromEnquiry(fromEnquiry) } : blank));
  const [done, setDone] = useState<Shipment | null>(null);
  const [notifyClient, setNotifyClient] = useState(EMAIL_SENDING_ENABLED);
  const [notified, setNotified] = useState<NotifyResult>(null);
  // The customer's online account for the sender phone: undefined = not checked, null = none.
  const [account, setAccount] = useState<CustomerMatch | null | undefined>(undefined);
  useEffect(() => {
    const digits = waNumber(form.clientPhone);
    if (!digits) { setAccount(undefined); return; }
    if (account && account.digits === digits) return;
    let live = true;
    const t = setTimeout(() => {
      lookupCustomers(digits)
        .then((list) => { if (live) setAccount(list.find((c) => c.digits === digits) ?? null); })
        .catch(() => { if (live) setAccount(undefined); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.clientPhone]);
  const [printDoc, setPrintDoc] = useState<"waybill" | "labels" | null>(null);
  const [pkgs, setPkgs] = useState<PkgRow[]>(() => (fromEnquiry ? pkgRowsFromEnquiry(fromEnquiry) : [newPkgRow(1)]));
  const updatePkg = (id: number, patch: Partial<PkgRow>) => setPkgs((l) => l.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const addPkg = () => setPkgs((l) => (l.length >= 50 ? l : [...l, newPkgRow(Math.max(...l.map((p) => p.id)) + 1)]));
  const removePkg = (id: number) => setPkgs((l) => (l.length > 1 ? l.filter((p) => p.id !== id) : l));
  const packages = pkgs.map(toPackage);

  // The route's price list is picked automatically: a city-to-city route if there is one, else the country route.
  // No match means there is no listed price for this route (it is never borrowed from another route).
  const selectedRate = findRateFor(rates, { fromCode: form.originCountry, fromCity: form.originCity, toCode: form.destinationCountry, toCity: form.destinationCity });
  const originCities = getCitiesForCountry(form.originCountry);
  const destinationCities = getCitiesForCountry(form.destinationCountry);
  const vatNow = useVatPercent();
  const count = (v: string) => Math.max(0, parseInt(v) || 0);
  const packing = [
    { n: count(form.cartons), one: "small carton", price: fees.cartonPrice },
    { n: count(form.cartonsBig), one: "big carton", price: fees.cartonBigPrice },
    { n: count(form.crates), one: "small crate", price: fees.cratePrice },
    { n: count(form.cratesBig), one: "big crate", price: fees.crateBigPrice },
  ];
  const declared = Math.max(0, parseFloat(form.declaredValue) || 0);
  const insuranceAmount = form.insure && declared > 0 ? Math.round(Math.max(declared * fees.insurancePercent / 100, fees.insuranceMin) * 100) / 100 : 0;
  const naira0 = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
  const money = (v: string) => Math.max(0, Math.round((parseFloat(v) || 0) * 100) / 100);
  const setOther = (i: number, patch: Partial<{ label: string; amount: string }>) =>
    setForm((f) => ({ ...f, otherCharges: f.otherCharges.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const charges: ShipmentCharge[] = [
    ...packing.filter((x) => x.n > 0).map((x) => ({ label: `Packaging: ${x.n} ${x.one}${x.n > 1 ? "s" : ""} × ${naira0(x.price)}`, amount: x.n * x.price })),
    ...(insuranceAmount > 0 ? [{ label: `Cargo insurance (${fees.insurancePercent}% of ${naira0(declared)})`, amount: insuranceAmount }] : []),
    ...fees.services.filter((x) => form.services.includes(x.id)).map((x) => ({ label: x.label, amount: x.amount })),
    { label: `Food drying / grinding${form.foodPrepNote.trim() ? ` (${form.foodPrepNote.trim()})` : ""}`, amount: money(form.foodPrep) },
    ...form.otherCharges.map((x) => ({ label: x.label.trim() || "Other charge", amount: money(x.amount) })),
  ].filter((c) => c.amount > 0);
  const extraTotal = charges.reduce((n, c) => n + c.amount, 0);
  // Agents don't pay VAT.
  const pricing = calcPrice(packages, form.service, selectedRate, form.vatExempt ? 0 : vatNow, form.receiveBy === "door", extraTotal, form.customerType);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitErr("");
    try {
    const { shipment: s, notified: mail } = await createShipment({
      clientName: form.clientName,
      clientEmail: form.clientEmail,
      clientPhone: form.clientPhone,
      origin: `${form.originCity}, ${countryName(form.originCountry)}`,
      destination: `${form.destinationCity}, ${countryName(form.destinationCountry)}`,
      service: form.service,
      ...(form.customerType !== "individual" && { customerType: form.customerType }),
      ...(form.service === "Express Courier" && { courier: form.courier, ...(form.courierTracking.trim() && { courierTracking: form.courierTracking.trim() }) }),
      weight: packages[0].weight,
      quantity: packages[0].quantity,
      dimensions: packages[0].dimensions,
      packages,
      cargoDesc: form.cargoDesc,
      ...(form.batch.trim() && { batch: form.batch.trim() }),
      ...(form.receiveBy && { receiveBy: form.receiveBy }),
      ...(form.addOns.length > 0 && { addOns: form.addOns }),
      eta: form.eta,
      location: form.location,
      estimatedPrice: pricing.total,
      vatPercent: pricing.vatPercent,
      ...(form.vatExempt && { vatExempt: true }),
      ...(pricing.doorCharge > 0 && { doorCharge: pricing.doorCharge }),
      ...(form.senderAddress.trim() && { senderAddress: form.senderAddress.trim() }),
      receiver: { name: form.rName.trim(), phone: form.rPhone.trim(), ...(form.rEmail.trim() && { email: form.rEmail.trim() }), address: form.rAddress.trim() },
      ...(charges.length > 0 && { charges }),
    }, notifyClient);
    setNotified(mail);
    if (fromEnquiry && fromEnquiry.status !== "handled") {
      await setEnquiryStatus(fromEnquiry.id, "handled").catch(() => { /* the shipment is saved; this is a nicety */ });
    }
    setDone(s);
    onCreated(s);
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : "Could not register shipment.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) return (
    <div className="text-center py-10">
      <div className="w-14 h-14 bg-[#C9A84C] flex items-center justify-center text-[#0B1929] text-3xl mx-auto mb-4">✓</div>
      <h3 className="serif text-xl text-[#0B1929] mb-1">Shipment Registered</h3>
      <p className="text-[#4a5568] text-sm mb-4">Share this reference number with the customer.</p>
      <div className="inline-block bg-[#0B1929] px-6 py-3 mb-5">
        <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-1">Tracking Reference</div>
        <div className="mono text-white text-xl font-bold tracking-wider">{done.ref}</div>
      </div>
      <div className="bg-[#F5F0E8] border border-[#d4cbbf] p-4 text-left max-w-xs mx-auto text-sm space-y-1.5 mb-6">
        <div className="flex justify-between"><span className="text-[#4a5568]">Customer</span><span className="text-[#0B1929] font-medium">{done.clientName}</span></div>
        <div className="flex justify-between gap-4"><span className="text-[#4a5568]">Route</span><span className="text-[#0B1929] text-right">{done.origin} → {done.destination}</span></div>
        <div className="flex justify-between"><span className="text-[#4a5568]">Total Est.</span><span className="text-[#C9A84C] font-bold">{fmt(done.estimatedPrice)}</span></div>
      </div>
      <div className="max-w-md mx-auto mb-4 text-left"><AccountNote account={account} phone={done.clientPhone} done /></div>
      <NotifyNote notified={notified} email={done.clientEmail} />
      <div className="flex justify-center mb-5"><WhatsAppButton shipment={done} kind="registered" /></div>
      <div className="flex justify-center gap-3 mb-4">
        <button onClick={() => setPrintDoc("waybill")} className="border border-[#C9A84C] text-[#0B1929] px-5 py-2.5 text-sm rounded-sm hover:bg-[#F5F0E8]">🖨 Print Waybill</button>
        <button onClick={() => setPrintDoc("labels")} className="border border-[#C9A84C] text-[#0B1929] px-5 py-2.5 text-sm rounded-sm hover:bg-[#F5F0E8]">🏷 Print Labels</button>
      </div>
      {printDoc && <PrintDocsDialog shipment={done} initial={printDoc} onClose={() => setPrintDoc(null)} />}
      {fromEnquiry && <p className="text-xs text-[#4a5568] mb-4">The enquiry from {fromEnquiry.name} has been marked as handled.</p>}
      <button onClick={() => { setDone(null); setAccount(undefined); onClearEnquiry?.(); setForm(blank); setPkgs([newPkgRow(1)]); }} className="btn-gold px-6 py-2.5 text-sm rounded-sm">
        Register Another
      </button>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {fromEnquiry && (
        <div className="bg-[#C9A84C]/10 border border-[#C9A84C] px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3">
          <span className="text-[#0B1929]">
            Filled in from <strong>{fromEnquiry.name}</strong>'s enquiry of {fmtDateTime(fromEnquiry.createdAt)}. Check the details, choose the rate and register.
            {fromEnquiry.details.estimate && <span className="block text-xs text-[#4a5568] mt-0.5">Estimate the customer saw: {fromEnquiry.details.estimate}</span>}
          </span>
          {onClearEnquiry && <button type="button" onClick={onClearEnquiry} className="text-xs text-[#4a5568] hover:underline">Start blank instead</button>}
        </div>
      )}
      {/* Client */}
      <div>
        <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3">Customer Category</div>
        <div className="flex flex-wrap gap-2 mb-2" role="radiogroup" aria-label="Customer category">
          {CUSTOMER_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={form.customerType === t.id}
              onClick={() => setForm({ ...form, customerType: t.id, vatExempt: t.id === "agent" })}
              className={`px-4 py-2 text-sm border rounded-sm transition-colors ${form.customerType === t.id ? "bg-[#0B1929] text-white border-[#0B1929]" : "bg-white text-[#0B1929] border-[#d4cbbf] hover:border-[#C9A84C]"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-[#4a5568] mb-6">The price per kg comes from this category's price list in Rates &amp; Add-ons.</p>
        <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3">Sender Details</div>
        <div className="mb-4 max-w-xl">
          <CustomerFinder
            onPick={(c) => {
              setForm((f) => ({ ...f, clientName: c.name, clientPhone: c.phone, clientEmail: c.email || f.clientEmail, senderAddress: c.address || f.senderAddress }));
              setAccount(c);
            }}
          />
          <p className="text-xs text-[#4a5568] mt-1">For a customer who already has an online account. Otherwise just fill in the details below.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Full Name *</label>
            <input required value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="Customer full name" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Email *</label>
            <input required type="email" value={form.clientEmail} onChange={(e) => setForm({ ...form, clientEmail: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="customer@email.com" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Phone *</label>
            <input required value={form.clientPhone} onChange={(e) => setForm({ ...form, clientPhone: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="+234 ..." />
          </div>
          <div className="md:col-span-3">
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Address *</label>
            <input required value={form.senderAddress} onChange={(e) => setForm({ ...form, senderAddress: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="House number, street, area, city" />
          </div>
        </div>
        <AccountNote account={account} phone={form.clientPhone} />
      </div>

      {/* Recipient */}
      <div>
        <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3">Recipient Details</div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Full Name *</label>
            <input required value={form.rName} onChange={(e) => setForm({ ...form, rName: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="Recipient full name" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Email</label>
            <input type="email" value={form.rEmail} onChange={(e) => setForm({ ...form, rEmail: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="recipient@email.com" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Phone *</label>
            <input required value={form.rPhone} onChange={(e) => setForm({ ...form, rPhone: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="+44 ..." />
          </div>
          <div className="md:col-span-3">
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Delivery Address *</label>
            <input required value={form.rAddress} onChange={(e) => setForm({ ...form, rAddress: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="House number, street, city, postcode / ZIP" />
          </div>
        </div>
      </div>

      {/* Route & Service */}
      <div>
        <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3">Shipment Route</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Origin Country *</label>
            <select
              value={form.originCountry}
              onChange={(e) => setForm({ ...form, originCountry: e.target.value, originCity: "" })}
              className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white"
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Origin City *</label>
            <CityInput required ariaLabel="Origin city" value={form.originCity} cities={originCities} onChange={(v) => setForm((f) => ({ ...f, originCity: v }))} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="Type 2 letters, e.g. Ik…" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Destination Country *</label>
            <select
              value={form.destinationCountry}
              onChange={(e) => setForm({ ...form, destinationCountry: e.target.value, destinationCity: "" })}
              className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white"
            >
              <option value="" disabled>Select country</option>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Destination City *</label>
            <CityInput required ariaLabel="Destination city" value={form.destinationCity} cities={destinationCities} onChange={(v) => setForm((f) => ({ ...f, destinationCity: v }))} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="Type 2 letters, e.g. Ho…" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Service *</label>
            <select value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value as Shipment["service"] })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white">
              {SERVICE_TYPES.map((t) => <option key={t} value={t}>{t === "Express Courier" ? "Express Courier (DHL & others)" : t}</option>)}
            </select>
            {form.service === "Express Courier" && (
              <div className="mt-2">
                <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Courier</label>
                <select value={form.courier} onChange={(e) => setForm({ ...form, courier: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" aria-label="Courier">
                  {COURIERS.map((c) => <option key={c}>{c}</option>)}
                </select>
                <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1 mt-2">{form.courier === "Other" ? "Courier" : form.courier} tracking number</label>
                <input value={form.courierTracking} onChange={(e) => setForm({ ...form, courierTracking: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white mono" placeholder="Optional. You can add it later." aria-label="Courier tracking number" />
              </div>
            )}
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Price used</label>
            {selectedRate ? (
              <div className="w-full px-3 py-2 border border-[#d4cbbf] text-sm rounded-sm bg-[#faf7f1] leading-tight" aria-label="Price used">
                <div className="text-[#0B1929] truncate">{selectedRate.route}</div>
                <div className="text-xs text-[#4a5568]">
                  {ratePerKg(selectedRate, form.service, form.customerType)
                    ? <>₦{ratePerKg(selectedRate, form.service, form.customerType).toLocaleString()}/kg · {form.service}</>
                    : <span className="text-red-600">No {form.service} price on this route</span>}
                </div>
              </div>
            ) : (
              <div className="w-full px-3 py-2 border border-red-200 text-sm rounded-sm bg-red-50 leading-tight" aria-label="Price used">
                <div className="text-red-700">No price for this route</div>
                <div className="text-xs text-[#4a5568]">Add it in Rates &amp; Add-ons</div>
              </div>
            )}
          </div>
          <div>
            {/* ── ETA fix: store raw YYYY-MM-DD in etaRaw, format separately ── */}
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Est. Arrival (ETA)</label>
            <input
              type="date"
              value={form.etaRaw}
              onChange={(e) => {
                const raw = e.target.value; // "2026-09-20"
                const formatted = raw
                  ? new Date(raw + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                  : "";
                setForm({ ...form, etaRaw: raw, eta: formatted });
              }}
              min={new Date().toISOString().split("T")[0]}
              className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white"
            />
            {form.eta && <div className="text-[#C9A84C] text-xs mt-1 mono">{form.eta}</div>}
          </div>
        </div>
      </div>

      {/* Cargo */}
      <div>
        <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3">Packages / Parcels</div>
        <div className="space-y-3 mb-4">
          {pkgs.map((p, i) => (
            <div key={p.id} className="border border-[#d4cbbf] bg-[#F5F0E8]/60 p-4">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="mono text-xs text-[#C9A84C] font-bold flex-shrink-0">#{i + 1}</span>
                  <input
                    value={p.label}
                    onChange={(e) => updatePkg(p.id, { label: e.target.value })}
                    className="flex-1 min-w-0 px-2 py-1 border border-transparent hover:border-[#d4cbbf] focus:border-[#d4cbbf] bg-transparent text-sm text-[#0B1929]"
                    placeholder="Package name (optional, e.g. Carton, Pallet)"
                    aria-label={`Package ${i + 1} name`}
                  />
                </div>
                {pkgs.length > 1 && (
                  <button type="button" onClick={() => removePkg(p.id)} className="text-xs text-red-500 hover:underline flex-shrink-0">Remove</button>
                )}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 items-end">
                <div>
                  <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Number of boxes *</label>
                  <input required type="number" min="1" value={p.boxes} onChange={(e) => updatePkg(p.id, { boxes: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" aria-label={`Package ${i + 1} number of boxes`} />
                </div>
                <div>
                  <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Number of pieces *</label>
                  <input required type="number" min="1" aria-label={`Package ${i + 1} number of pieces`} value={p.quantity} onChange={(e) => updatePkg(p.id, { quantity: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" />
                </div>
                <div>
                  <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">{p.perItem ? "Weight per piece (kg) *" : "Total weight (kg) *"}</label>
                  <input required type="number" min="0.1" step="0.01" value={p.weight} onChange={(e) => updatePkg(p.id, { weight: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="0.00" />
                </div>
                <div className="md:col-span-2 col-span-2">
                  <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">{p.perItem ? "Size of each piece — L × W × H (cm)" : "Package size — L × W × H (cm)"}</label>
                  <div className="flex gap-2">
                    {(["l", "w", "h"] as const).map((k) => (
                      <input key={k} type="number" min="0" step="0.1" value={p[k]} onChange={(e) => updatePkg(p.id, { [k]: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder={k.toUpperCase()} aria-label={`Package ${i + 1} ${k.toUpperCase()}`} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <button type="button" onClick={addPkg} disabled={pkgs.length >= 50} className="text-sm px-4 py-2 border border-dashed border-[#C9A84C] text-[#0B1929] hover:bg-[#C9A84C]/10 disabled:opacity-40">
              + Add another package
            </button>
            <span className="text-xs text-[#4a5568] mono">
              {pkgs.length} package{pkgs.length > 1 ? "s" : ""} · {pricing.boxes} box{pricing.boxes > 1 ? "es" : ""} · {pricing.pieces} piece{pricing.pieces > 1 ? "s" : ""} · {pricing.actualKg} kg
            </span>
          </div>
        </div>
        <div className="mb-4">
          <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Cargo Description *</label>
          <textarea
            required
            rows={3}
            value={form.cargoDesc}
            onChange={(e) => setForm({ ...form, cargoDesc: e.target.value })}
            className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm resize-none"
            placeholder="Contents, packaging type, hazardous material declarations..."
          />
        </div>
        <div className="mb-4 border border-[#d4cbbf] bg-[#faf7f1] p-4">
          <ServiceOptions receiveBy={form.receiveBy} addOns={form.addOns} onChange={(v) => setForm({ ...form, ...v })} hideAddOns />
        </div>
        <div className="mb-4 border border-[#d4cbbf] bg-[#faf7f1] p-4 space-y-4">
          <div className="text-xs text-[#4a5568] uppercase tracking-wide">Charges</div>
          <div>
            <div className="text-xs text-[#4a5568] mb-1">Freight fee</div>
            <div className="text-sm text-[#0B1929]">{selectedRate ? <><strong className="mono">{fmt(pricing.freight)}</strong> <span className="text-[#4a5568]">({pricing.chargeableKg} kg × {fmt(pricing.unitPrice)}/kg, from the route price)</span></> : <span className="text-[#4a5568]">Worked out from the route price once the route and weight are filled in.</span>}</div>
          </div>
          <div>
            <div className="text-xs text-[#4a5568] mb-1">VAT</div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="VAT">
              {([[false, `Charged (${vatNow}%)`], [true, "Exempted"]] as const).map(([ex, name]) => (
                <button key={name} type="button" role="radio" aria-checked={form.vatExempt === ex} onClick={() => setForm({ ...form, vatExempt: ex })}
                  className={`px-4 py-2 text-sm border rounded-sm ${form.vatExempt === ex ? "bg-[#0B1929] text-white border-[#0B1929]" : "bg-white text-[#0B1929] border-[#d4cbbf] hover:border-[#C9A84C]"}`}>
                  {name}
                </button>
              ))}
            </div>
            <p className="text-xs text-[#4a5568] mt-1">Agents are exempted automatically. You can change it for any shipment.</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {([
              ["cartons", "📦 Small cartons", fees.cartonPrice],
              ["cartonsBig", "📦 Big cartons", fees.cartonBigPrice],
              ["crates", "🪵 Small crates", fees.cratePrice],
              ["cratesBig", "🪵 Big crates", fees.crateBigPrice],
            ] as const).map(([key, name, price]) => (
              <div key={key}>
                <label className="text-xs text-[#4a5568] block mb-1">{name} <span className="text-[#9a7b2e] whitespace-nowrap">({naira0(price)} each)</span></label>
                <input type="number" min="0" step="1" inputMode="numeric" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="0" aria-label={name.slice(3)} />
              </div>
            ))}
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-2 text-xs text-[#4a5568] mb-1 cursor-pointer">
                <input type="checkbox" className="w-4 h-4 accent-[#C9A84C]" checked={form.insure} onChange={(e) => setForm({ ...form, insure: e.target.checked })} />
                🛡 Cargo insurance <span className="text-[#9a7b2e]">({fees.insurancePercent}% of value{fees.insuranceMin > 0 ? `, min ${naira0(fees.insuranceMin)}` : ""})</span>
              </label>
              <input type="number" min="0" step="any" inputMode="decimal" disabled={!form.insure} required={form.insure} value={form.declaredValue} onChange={(e) => setForm({ ...form, declaredValue: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white disabled:bg-[#f2efe9] disabled:opacity-60" placeholder="Value of the goods (₦)" aria-label="Value of the goods" />
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-[#4a5568] block mb-1">🌾 Food drying / grinding (₦)</label>
              <input type="number" min="0" step="any" inputMode="decimal" value={form.foodPrep} onChange={(e) => setForm({ ...form, foodPrep: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="0" aria-label="Food drying or grinding amount" />
            </div>
            <div>
              <label className="text-xs text-[#4a5568] block mb-1">What was done (optional)</label>
              <input value={form.foodPrepNote} maxLength={60} onChange={(e) => setForm({ ...form, foodPrepNote: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="e.g. Drying 10 kg pepper, grinding" aria-label="Food drying or grinding details" />
            </div>
          </div>
          <div>
            <div className="text-xs text-[#4a5568] mb-2">Other charges</div>
            {form.otherCharges.map((x, i) => (
              <div key={i} className="flex gap-2 mb-2">
                <input value={x.label} maxLength={80} onChange={(e) => setOther(i, { label: e.target.value })} className="flex-1 min-w-0 px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="What the charge is for" aria-label={`Other charge ${i + 1} description`} />
                <input type="number" min="0" step="any" inputMode="decimal" value={x.amount} onChange={(e) => setOther(i, { amount: e.target.value })} className="w-32 px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="₦ 0" aria-label={`Other charge ${i + 1} amount`} />
                <button type="button" onClick={() => setForm((f) => ({ ...f, otherCharges: f.otherCharges.filter((_, j) => j !== i) }))} className="px-3 text-sm text-red-500 border border-[#d4cbbf] rounded-sm bg-white" aria-label={`Remove other charge ${i + 1}`}>✕</button>
              </div>
            ))}
            {form.otherCharges.length < 10 && (
              <button type="button" onClick={() => setForm((f) => ({ ...f, otherCharges: [...f.otherCharges, { label: "", amount: "" }] }))} className="text-sm text-[#0B1929] border border-dashed border-[#C9A84C] px-3 py-2 rounded-sm">+ Add a charge</button>
            )}
          </div>
          {fees.services.length > 0 && (
            <div>
              <div className="text-xs text-[#4a5568] mb-2">Other services</div>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {fees.services.map((x) => (
                  <label key={x.id} className="flex items-center gap-2 text-sm text-[#0B1929] cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 accent-[#C9A84C]" checked={form.services.includes(x.id)}
                      onChange={(e) => setForm({ ...form, services: e.target.checked ? [...form.services, x.id] : form.services.filter((id) => id !== x.id) })} />
                    {x.label} <span className="text-[#9a7b2e] text-xs">{naira0(x.amount)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="mb-4">
          <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Batch / Container No. (optional)</label>
          <input value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="e.g. MSKU-4471 or airway bill 125-1234 5675" />
        </div>
        <div>
          <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Current Location *</label>
          <input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="e.g. HGG Warehouse, Lagos" />
        </div>
      </div>

      {/* Live Price Panel */}
      <div className="bg-[#0B1929] p-5">
        <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-4">Price Estimate (live)</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          {[
            ["Total Actual Weight", `${pricing.actualKg} kg`],
            ["Total Volumetric", `${pricing.volKg} kg`],
            ["Chargeable Weight", `${pricing.chargeableKg} kg`],
            ["Rate per kg", selectedRate ? fmt(pricing.unitPrice) : "—"],
          ].map(([l, v]) => (
            <div key={l as string}>
              <div className="text-white/40 text-xs mb-1">{l as string}</div>
              <div className="text-white mono font-medium">{v as string}</div>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10 pt-4 space-y-1.5">
          {[
            ["Freight", fmt(pricing.freight)],
            ...(pricing.doorCharge > 0 ? [[`Doorstep delivery (${fmt(pricing.doorPerKg)}/kg)`, fmt(pricing.doorCharge)]] : []),
            ...charges.map((c) => [c.label, fmt(c.amount)]),
            [form.vatExempt ? (form.customerType === "agent" ? "VAT exempted (agent)" : "VAT exempted") : vatLabel(pricing.vatPercent), fmt(pricing.vat)],
          ].map(([l, v]) => (
            <div key={l as string} className="flex justify-between text-sm">
              <span className="text-white/50">{l as string}</span>
              <span className="text-white mono">{v as string}</span>
            </div>
          ))}
          <div className="flex justify-between text-base font-bold pt-2 border-t border-white/10">
            <span className="text-white">Total Estimated</span>
            <span className="text-[#C9A84C] mono text-lg">{fmt(pricing.total)}</span>
          </div>
        </div>
        {pricing.volKg > pricing.actualKg && (
          <p className="text-[#C9A84C]/70 text-xs mt-3">
            ⚠ Volumetric weight exceeds actual weight — chargeable weight is based on dimensions.
          </p>
        )}
        {!selectedRate && (
          <p className="text-white/40 text-xs mt-2">There's no price for {countryName(form.originCountry)} → {countryName(form.destinationCountry)} yet. Add the route in Rates &amp; Add-ons to calculate the price.</p>
        )}
      </div>

      <NotifyCheckbox checked={notifyClient} onChange={setNotifyClient} email={form.clientEmail} label="Email the customer their tracking number" />

      {submitErr && <p className="text-red-500 text-sm">{submitErr}</p>}
      <button type="submit" disabled={submitting} className="btn-gold px-8 py-3 text-sm rounded-sm disabled:opacity-60">
        {submitting ? "Registering…" : "Register Shipment & Generate Reference"}
      </button>
    </form>
  );
}

// ─── Customer email helpers ──────────────────────────────────────────────────

const VALID_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function NotifyCheckbox({ checked, onChange, email, label, hint }: {
  checked: boolean; onChange: (v: boolean) => void; email: string; label: string; hint?: string;
}) {
  const hasEmail = VALID_EMAIL.test((email || "").trim());
  if (!EMAIL_SENDING_ENABLED) return null;
  return (
    <label className={`flex items-start gap-3 bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-3 text-sm ${hasEmail ? "cursor-pointer" : "opacity-60"}`}>
      <input
        type="checkbox"
        className="mt-0.5 w-4 h-4 accent-[#C9A84C]"
        checked={hasEmail && checked}
        disabled={!hasEmail}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="text-[#0B1929] font-medium">{label}</span>
        <span className="block text-xs text-[#4a5568] mt-0.5">
          {hasEmail ? <>Sends to <span className="mono">{email.trim()}</span>{hint ? ` · ${hint}` : ""}</> : "No customer email on this shipment."}
        </span>
      </span>
    </label>
  );
}

function NotifyNote({ notified, email }: { notified: NotifyResult; email: string }) {
  if (!notified || !EMAIL_SENDING_ENABLED) return null;
  return notified.ok ? (
    <p className="text-green-700 text-xs text-center mb-4">✉ Email sent to {email}</p>
  ) : (
    <p className="text-red-500 text-xs text-center mb-4">Saved, but the customer email was not sent: {notified.error || "unknown error"}</p>
  );
}

// ─── WhatsApp (one tap) ───────────────────────────────────────────────────────

const WA_ICON = (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" />
  </svg>
);

function WhatsAppButton({ shipment, kind, label }: {
  shipment: Parameters<typeof whatsAppText>[0] & { clientPhone?: string };
  kind: "registered" | "update";
  label?: string;
}) {
  const [opened, setOpened] = useState(false);
  const number = waNumber(shipment.clientPhone);
  if (!number) {
    return <p className="text-xs text-[#4a5568]">WhatsApp: no usable customer phone number on this shipment.</p>;
  }
  const href = whatsAppLink(shipment.clientPhone, whatsAppText(shipment, kind));
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => setOpened(true)}
        className="inline-flex items-center gap-2 bg-[#25D366] hover:bg-[#1ebe5b] text-white text-sm font-semibold px-4 py-2.5 rounded-sm"
      >
        {WA_ICON} {label || "Send on WhatsApp"}
      </a>
      <span className="text-xs text-[#4a5568]">
        {opened ? "✓ WhatsApp opened. Press send there." : <>To <span className="mono">+{number}</span>, message written for you</>}
      </span>
    </div>
  );
}

// ─── Website contact details ─────────────────────────────────────────────────

const replySubject = (e: SavedEnquiry) => `Re: your ${e.type === "contact" ? "message" : "shipping enquiry"} — Hamsy-G Global Logistics`;

/** Opens Gmail's compose window, addressed to the customer, with their message quoted. */
function gmailReplyLink(e: SavedEnquiry): string {
  const asked = e.details.message || e.details.cargo || e.details.notes || "";
  const body = `Dear ${e.name},\n\nThank you for contacting Hamsy-G Global Logistics.\n\n\n\nKind regards,\nHamsy-G Global Logistics LTD` +
    (asked ? `\n\n--- Your message ---\n${asked}` : "");
  const enc = encodeURIComponent; // %20 for spaces: Gmail shows "+" literally in some browsers
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(e.email)}&su=${enc(replySubject(e))}&body=${enc(body)}`;
}

/** Owners: the private inbox (e.g. the company Gmail) that website enquiries are emailed to. Saved on its own. */
function EnquiryEmailBox({ publicEmail }: { publicEmail: string }) {
  const [email, setEmail] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { loadNotifyEmail().then((v) => { setEmail(v); setSaved(v); }).catch(() => { /* shown empty */ }); }, []);
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const v = await saveNotifyEmail(email.trim());
      setSaved(v); setEmail(v);
      setMsg({ ok: true, text: v ? `Saved. Enquiries will be emailed to ${v}.` : "Saved. Enquiries will be emailed to the company email above." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not save." });
    } finally { setBusy(false); }
  };
  const goesTo = saved || publicEmail;
  return (
    <div className="bg-[#FDF8EC] border border-[#C9A84C]/50 p-4">
      <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">📧 Send website enquiries to</label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setMsg(null); }} className="flex-1 px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" placeholder="e.g. hamsyglogistics@gmail.com" aria-label="Send website enquiries to" />
        <button type="button" onClick={save} disabled={busy || email.trim() === saved} className="btn-gold px-5 py-2.5 text-sm rounded-sm font-semibold disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
      </div>
      <p className="text-xs text-[#4a5568] mt-1.5">
        Private: customers never see it. When a customer clicks "Send Enquiry" or requests a quote, it is emailed straight to this Gmail. Press Reply in Gmail to answer the customer. Every enquiry is also saved under Enquiries. Leave empty to use the company email above.
        {goesTo && <span className="block mt-0.5 text-[#0B1929]">Right now enquiries go to <strong>{goesTo}</strong>.</span>}
      </p>
      {msg && <p className={`text-xs mt-1 ${msg.ok ? "text-green-700" : "text-red-500"}`}>{msg.ok ? "✓ " : ""}{msg.text}</p>}
    </div>
  );
}

/** Website Details (contact info and social media), or with bank, the Bank Accounts page. Both save the same settings. */
function SiteContactEditor({ bank = false }: { bank?: boolean }) {
  const live = useSiteContact();
  const [form, setForm] = useState<SiteContact>(live);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Fill the form with the saved details once they arrive, unless staff already started typing.
  // Each number box holds one or two numbers, so fold any older separate second number into it.
  useEffect(() => {
    if (!touched) setForm({ ...live, phone: phoneList(live).join(", "), whatsapp: whatsappList(live).join(", "), phone2: "", whatsapp2: "" });
  }, [live, touched]);

  const set = (k: keyof SiteContact, v: string) => { setTouched(true); setMsg(null); setForm((f) => ({ ...f, [k]: v })); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setMsg(null);
    try {
      const saved = await saveSiteContact({ ...form, phone: splitNumbers(form.phone).join(", "), whatsapp: splitNumbers(form.whatsapp).join(", "), phone2: "", whatsapp2: "" });
      setSiteContact(saved);
      setTouched(false);
      setMsg({ ok: true, text: bank ? "Saved. Invoices now show these bank details." : "Saved. The website now shows these details." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not save." });
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white focus:outline-none focus:border-[#C9A84C]";
  const label = "text-xs text-[#4a5568] uppercase tracking-wide block mb-1";
  const phones = splitNumbers(form.phone);
  const was = splitNumbers(form.whatsapp);
  const waNums = was.map((w) => waNumber(w));
  const badWa = was.length > 2 || waNums.some((n) => !n);
  const badPhone = phones.length > 2;
  const badSocial = SOCIALS.some((so) => !!(form[so.key] ?? "").trim() && !socialUrl(so.key, form[so.key]));
  const badSwift = !!form.usdSwift && ![8, 11].includes(form.usdSwift.length);
  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6">
      <form onSubmit={save} className="bg-white border border-[#d4cbbf] p-8 space-y-5">
        <div>
          <h2 className="serif text-2xl text-[#0B1929]">{bank ? "Bank Accounts" : "Website Details"}</h2>
          <p className="text-sm text-[#4a5568] mt-1">{bank
            ? "The company accounts customers pay into by bank transfer. They show on invoices, the payment screen and emailed invoices."
            : "The phone number, email and address customers see on the website, invoices, waybills and reports."}</p>
        </div>
        {bank ? (
          <>
        <div className="pt-1">
          <div className="text-sm text-[#0B1929] font-medium">Naira (₦) account</div>
          <p className="text-xs text-[#4a5568] mt-0.5 mb-3">Customers see this on their invoice and payment screen. Leave empty to hide the "Pay by bank transfer" option.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={label}>Bank</label>
              <input value={form.bankName} onChange={(e) => set("bankName", e.target.value)} className={input} placeholder="e.g. GTBank" />
            </div>
            <div>
              <label className={label}>Account number</label>
              <input inputMode="numeric" value={form.accountNumber} onChange={(e) => set("accountNumber", e.target.value.replace(/\D/g, "").slice(0, 10))} className={`${input} mono`} placeholder="10 digits" />
              {form.accountNumber && form.accountNumber.length !== 10 && <p className="text-xs text-red-500 mt-1">Account numbers have 10 digits.</p>}
            </div>
          </div>
          <div className="mt-4">
            <label className={label}>Account name</label>
            <input value={form.accountName} onChange={(e) => set("accountName", e.target.value)} className={input} placeholder="As it appears on the account" />
          </div>
        </div>
        <div className="border-t border-[#d4cbbf] pt-5">
          <div className="text-sm text-[#0B1929] font-medium">Dollar (USD) account</div>
          <p className="text-xs text-[#4a5568] mt-0.5 mb-3">For customers paying from abroad. It shows on invoices under "Paying from abroad?". Leave empty to hide it.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={label}>Bank</label>
              <input value={form.usdBankName ?? ""} onChange={(e) => set("usdBankName", e.target.value)} className={input} placeholder="e.g. Zenith Bank" />
            </div>
            <div>
              <label className={label}>Account number</label>
              <input value={form.usdAccountNumber ?? ""} onChange={(e) => set("usdAccountNumber", e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 34))} className={`${input} mono`} placeholder="Dollar (domiciliary) account" />
            </div>
            <div>
              <label className={label}>Account name</label>
              <input value={form.usdAccountName ?? ""} onChange={(e) => set("usdAccountName", e.target.value)} className={input} placeholder="As it appears on the account" />
            </div>
            <div>
              <label className={label}>SWIFT / BIC code</label>
              <input value={form.usdSwift ?? ""} onChange={(e) => set("usdSwift", e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 11))} className={`${input} mono`} placeholder="e.g. ZEIBNGLA" />
              {!!form.usdSwift && ![8, 11].includes(form.usdSwift.length) && <p className="text-xs text-red-500 mt-1">SWIFT codes have 8 or 11 characters.</p>}
            </div>
          </div>
          <div className="mt-4">
            <label className={label}>Other details (optional)</label>
            <textarea rows={2} value={form.usdNote ?? ""} onChange={(e) => set("usdNote", e.target.value)} className={`${input} resize-none`} placeholder="e.g. Correspondent bank: Citibank New York, SWIFT CITIUS33" />
          </div>
        </div>
          </>
        ) : (
          <>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={label}>Phone number(s) *</label>
            <input required value={form.phone} onChange={(e) => set("phone", e.target.value)} className={input} placeholder="+234 803 123 4567, +234 812 555 0202" />
            {badPhone
              ? <p className="text-xs text-red-500 mt-1">Enter at most 2 numbers.</p>
              : <p className="text-xs text-[#4a5568] mt-1">One or two numbers. Put a comma between two numbers.</p>}
          </div>
          <div>
            <label className={label}>WhatsApp number(s)</label>
            <input value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} className={input} placeholder="Optional, e.g. +234 803 123 4567" />
            {badWa
              ? <p className="text-xs text-red-500 mt-1">{was.length > 2 ? "Enter at most 2 numbers." : "Enter each full number, e.g. +234 803 123 4567, +234 812 555 0202."}</p>
              : <p className="text-xs text-[#4a5568] mt-1">One or two numbers. Put a comma between two numbers.</p>}
          </div>
        </div>
        <div>
          <label className={label}>Email address *</label>
          <input required type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={input} placeholder="info@hamsygglobal.com" />
          <p className="text-xs text-[#4a5568] mt-1">Shown to customers on the website, invoices and waybills.</p>
        </div>
        <EnquiryEmailBox publicEmail={form.email} />
        <div>
          <label className={label}>Office address *</label>
          <textarea required rows={3} value={form.address} onChange={(e) => set("address", e.target.value)} className={`${input} resize-none`} placeholder="Street, area, city" />
        </div>
        <div>
          <label className={label}>Opening hours</label>
          <input value={form.hours} onChange={(e) => set("hours", e.target.value)} className={input} placeholder="Mon – Sat, 8am – 6pm WAT" />
        </div>
        <div className="border-t border-[#d4cbbf] pt-5">
          <div className="text-sm text-[#0B1929] font-medium">Social media</div>
          <p className="text-xs text-[#4a5568] mt-0.5 mb-3">Paste the link to each page, or just the @handle. Icons show in the website footer and contact section. Leave empty to hide one.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {SOCIALS.map((so) => {
              const v = form[so.key] ?? "";
              const bad = !!v.trim() && !socialUrl(so.key, v);
              return (
                <div key={so.key}>
                  <label className={label}>{so.label}</label>
                  <input value={v} onChange={(e) => set(so.key, e.target.value)} className={input} placeholder={so.placeholder} />
                  {bad && <p className="text-xs text-red-500 mt-1">Paste the full page link or just the @handle.</p>}
                </div>
              );
            })}
          </div>
        </div>
          </>
        )}
        {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-500"}`}>{msg.ok ? "✓ " : ""}{msg.text}</p>}
        <button type="submit" disabled={saving || !touched || badWa || badPhone || badSocial || badSwift} className="btn-gold px-6 py-3 text-sm rounded-sm font-semibold disabled:opacity-50">
          {saving ? "Saving…" : "Save Details"}
        </button>
      </form>
      <div className="bg-[#0B1929] p-6 text-white h-fit">
        {bank ? (
          <>
        {form.accountNumber && (
          <div className="mb-6 last:mb-0 text-sm text-white/70 space-y-1">
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-2">Naira account on invoices</div>
            <div>{form.bankName || "—"}</div>
            <div className="mono text-white">{form.accountNumber}</div>
            <div>{form.accountName || "—"}</div>
          </div>
        )}
        {form.usdAccountNumber && (
          <div className="mb-6 last:mb-0 text-sm text-white/70 space-y-1">
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-2">Dollar account on invoices</div>
            <div>{form.usdBankName || "—"}</div>
            <div className="mono text-white">{form.usdAccountNumber}</div>
            <div>{form.usdAccountName || "—"}</div>
            {form.usdSwift && <div className="mono">SWIFT: {form.usdSwift}</div>}
            {form.usdNote && <div className="text-xs whitespace-pre-line">{form.usdNote}</div>}
          </div>
        )}
            {!form.accountNumber && !form.usdAccountNumber && <div className="text-sm text-white/60">No bank account yet. Customers won't see the "Pay by bank transfer" option until you add one.</div>}
          </>
        ) : (
          <>
        <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-4">How it looks on the website</div>
        <div className="space-y-2.5 text-white/70 text-sm">
          <div>{form.email || "—"}</div>
          {phones.length ? phones.map((p) => <div key={p}>{p}</div>) : <div>—</div>}
          {waNums.filter(Boolean).map((n) => <div key={n}>WhatsApp: +{n}</div>)}
          <div className="whitespace-pre-line">{form.address || "—"}</div>
          {form.hours && <div className="text-[#C9A84C] text-xs mt-4">{form.hours}</div>}
        </div>
        {activeSocials(form).length > 0 && (
          <div className="mt-5">
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-3">Follow Us</div>
            <SocialLinks contact={form} />
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Payment (record bank transfers and cash) ─────────────────────────────────

const PAY_METHODS = ["Bank transfer", "Cash", "POS"] as const;

function PaymentPanel({ shipment, onChanged }: { shipment: Shipment; onChanged: (s: Shipment) => void }) {
  const p = shipment.payment?.status === "paid" ? shipment.payment : null;
  const due = invoiceTotals(shipment.estimatedPrice || 0, [], undefined, shipment.vatPercent, shipmentVatToday(shipment)).total;
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<(typeof PAY_METHODS)[number]>("Bank transfer");
  const [amount, setAmount] = useState(String(Math.round(due * 100) / 100));
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const email = (shipment.clientEmail || "").trim();
  const hasEmail = EMAIL_SENDING_ENABLED && VALID_EMAIL.test(email);
  const [emailReceipt, setEmailReceipt] = useState(true);
  const isOwner = currentUser()?.role === "owner";

  const record = async () => {
    const n = Number(amount.replace(/,/g, ""));
    if (!(n > 0)) { setErr("Enter the amount received."); return; }
    setBusy(true); setErr(""); setNote("");
    try {
      const r = await markShipmentPaidOffline(shipment.ref, { amount: n, reference: [method, ref.trim()].filter(Boolean).join(" · "), emailReceipt: hasEmail && emailReceipt });
      onChanged(r.shipment);
      if (r.receipt) setNote(r.receipt.ok ? `✉ Receipt emailed to ${email}` : `Payment saved, but the receipt email was not sent: ${r.receipt.error || "unknown error"}`);
      setOpen(false);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not record the payment."); }
    finally { setBusy(false); }
  };
  const emailInvoice = async () => {
    setBusy(true); setErr(""); setNote("");
    try { setNote(`✉ Invoice emailed to ${await sendShipmentInvoice(shipment.ref)}`); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not email the invoice."); }
    finally { setBusy(false); }
  };
  const undo = async () => {
    setBusy(true); setErr("");
    try { onChanged(await clearShipmentPayment(shipment.ref)); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not undo."); }
    finally { setBusy(false); }
  };

  return (
    <div className="border border-[#d4cbbf] p-4 space-y-3">
      <div className="text-xs text-[#C9A84C] tracking-widest uppercase font-medium">Payment</div>
      {p ? (
        <div className="bg-green-50 border border-green-200 px-3 py-2.5 text-sm text-green-800 flex items-start justify-between gap-3">
          <div>
            <strong>✓ Paid {fmt(p.amount)}</strong> on {new Date(p.paidAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
            <div className="text-xs mt-0.5">{p.method === "paystack" ? `Online (Paystack${p.channel ? `, ${p.channel.replace(/_/g, " ")}` : ""}) · ${p.reference}` : `${p.reference}${p.recordedBy ? ` · recorded by ${p.recordedBy}` : ""}`}</div>
          </div>
          {p.method === "offline" && isOwner && (
            <button type="button" onClick={undo} disabled={busy} className="text-xs text-red-600 hover:underline flex-shrink-0">Undo</button>
          )}
        </div>
      ) : !(shipment.estimatedPrice > 0) ? (
        <p className="text-sm text-[#4a5568]">No price set yet.</p>
      ) : !open ? (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="text-sm text-[#0B1929]">Not paid yet · <span className="mono font-semibold">{fmt(due)}</span> due</span>
          <div className="flex gap-2 flex-wrap">
            {hasEmail && (
              <button type="button" onClick={emailInvoice} disabled={busy} title={`Sends the invoice with a "Pay online" button to ${email}`} className="text-sm px-4 py-2 border border-[#0B1929] text-[#0B1929] hover:bg-[#F5F0E8] font-medium disabled:opacity-60">{busy ? "Sending…" : "✉ Email invoice"}</button>
            )}
            <button type="button" onClick={() => { setOpen(true); setNote(""); }} className="text-sm px-4 py-2 border border-green-700 text-green-800 hover:bg-green-50 font-medium">Mark as paid</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-[#4a5568]">Check that the money is in the account before recording it. The customer's invoice will show Paid.</p>
          <div className="flex gap-2 flex-wrap">
            {PAY_METHODS.map((m) => (
              <button key={m} type="button" onClick={() => setMethod(m)} className={`text-xs px-3 py-1.5 border ${method === m ? "bg-[#0B1929] text-white border-[#0B1929]" : "border-[#d4cbbf] text-[#4a5568]"}`}>{m}</button>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Amount received (₦)</label>
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm mono" />
            </div>
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Reference (optional)</label>
              <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder={method === "Bank transfer" ? "Sender name or bank ref" : "Receipt number"} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" />
            </div>
          </div>
          {hasEmail && (
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#C9A84C]" checked={emailReceipt} onChange={(e) => setEmailReceipt(e.target.checked)} />
              <span>Email the customer a receipt <span className="block text-xs text-[#4a5568]">Sends to <span className="mono">{email}</span></span></span>
            </label>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={record} disabled={busy} className="flex-1 bg-green-700 text-white py-2.5 text-sm font-medium disabled:opacity-60">{busy ? "Saving…" : `Record ${method.toLowerCase()} payment`}</button>
            <button type="button" onClick={() => { setOpen(false); setErr(""); }} className="px-4 border border-[#d4cbbf] text-sm text-[#4a5568]">Cancel</button>
          </div>
        </div>
      )}
      {note && <p className={`text-xs ${note.startsWith("✉") ? "text-green-700" : "text-red-500"}`}>{note}</p>}
      {err && <p className="text-red-500 text-xs">{err}</p>}
    </div>
  );
}

// ─── Status Editor ────────────────────────────────────────────────────────────

function StatusEditor({ shipment: opened, onSaved, onClose }: { shipment: Shipment; onSaved: () => void; onClose: () => void }) {
  // Payment is saved on its own; keep the latest copy so the main Save isn't treated as an edit clash.
  const [shipment, setShipment] = useState(opened);
  const onPaymentChanged = (s: Shipment) => { setShipment(s); onSaved(); };
  const [steps, setSteps] = useState<ShipmentStep[]>(shipment.steps);
  const [status, setStatus] = useState(shipment.status);
  const [location, setLocation] = useState(shipment.location);
  const [eta, setEta] = useState(shipment.eta);
  const [batch, setBatch] = useState(shipment.batch ?? "");
  const isExpress = shipment.service === "Express Courier";
  const [courier, setCourier] = useState(shipment.courier || "DHL");
  const [courierTracking, setCourierTracking] = useState(shipment.courierTracking ?? "");
  const courierChanged = isExpress && (courier !== (shipment.courier || "DHL") || courierTracking.trim() !== (shipment.courierTracking ?? ""));
  const [svc, setSvc] = useState<{ receiveBy: ReceiveBy | undefined; addOns: AddOn[] }>({ receiveBy: shipment.receiveBy, addOns: shipment.addOns ?? [] });
  const svcChanged = svc.receiveBy !== shipment.receiveBy || [...svc.addOns].sort().join() !== [...(shipment.addOns ?? [])].sort().join();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [notifyClient, setNotifyClient] = useState(EMAIL_SENDING_ENABLED);
  const [notified, setNotified] = useState<NotifyResult>(null);
  const changed = status !== shipment.status || location !== shipment.location || eta !== shipment.eta;

  // Proof of delivery. photo/signature: undefined = unchanged, null = removed, string = new image.
  const prevPod = shipment.delivery;
  const [receivedBy, setReceivedBy] = useState(prevPod?.receivedBy ?? "");
  const [podNote, setPodNote] = useState(prevPod?.note ?? "");
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [signature, setSignature] = useState<string | null | undefined>(undefined);
  const [resign, setResign] = useState(false);
  const [existingPod, setExistingPod] = useState<PodImages | null>(null);
  const [podErr, setPodErr] = useState("");
  const [removePod, setRemovePod] = useState(false);
  useEffect(() => {
    if (prevPod && (prevPod.hasPhoto || prevPod.hasSignature)) loadPod(shipment.ref).then(setExistingPod).catch(() => setExistingPod(null));
  }, [prevPod, shipment.ref]);
  const showPod = status === "Delivered" || !!prevPod;
  const podTouched = receivedBy !== (prevPod?.receivedBy ?? "") || podNote !== (prevPod?.note ?? "") || photo !== undefined || signature !== undefined;
  const shownPhoto = photo === undefined ? existingPod?.photo : photo;
  const shownSignature = signature === undefined ? existingPod?.signature : signature;

  // Costs (owners only)
  const isOwner = currentUser()?.role === "owner";
  type CostRow = { id: number; label: string; amount: string };
  const [costRows, setCostRows] = useState<CostRow[]>(() => (shipment.costs ?? []).map((c, i) => ({ id: i + 1, label: c.label, amount: String(c.amount) })));
  const cleanCosts = (rows: CostRow[]): ShipmentCost[] =>
    rows.map((r) => ({ label: r.label.trim(), amount: Math.round(Number(r.amount.replace(/[^0-9.]/g, "")) || 0) })).filter((c) => c.label && c.amount > 0);
  const costsChanged = JSON.stringify(cleanCosts(costRows)) !== JSON.stringify(shipment.costs ?? []);
  const addCost = (label = "") => setCostRows((l) => [...l, { id: Math.max(0, ...l.map((r) => r.id)) + 1, label, amount: "" }]);
  const totalCost = cleanCosts(costRows).reduce((a, c) => a + c.amount, 0);
  const revenue = shipmentRevenue(shipment);
  const profit = revenue - totalCost;

  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPodErr("");
    try { setPhoto(await shrinkImage(file)); } catch (err) { setPodErr(err instanceof Error ? err.message : "Could not read that photo."); }
  };

  const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  const toggleStep = (i: number) => {
    const updated = steps.map((s, idx) => {
      if (idx === i) return { ...s, done: !s.done, date: !s.done ? today : "—" };
      return s;
    });
    setSteps(updated);
    const lastDone = [...updated].reverse().find((s) => s.done);
    if (lastDone) setStatus(lastDone.label);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveErr("");
    try {
      const delivery: DeliveryInput | null | undefined = removePod
        ? null
        : showPod && podTouched ? { receivedBy, note: podNote, photo, signature } : undefined;
      const { notified: mail } = await updateShipment(
        shipment.ref,
        { expectedUpdatedAt: shipment.updatedAt ?? "", steps, status, location, eta, ...(batch.trim() !== (shipment.batch ?? "") && { batch: batch.trim() }), ...(courierChanged && { courier, courierTracking: courierTracking.trim() }), ...(svcChanged && { receiveBy: svc.receiveBy ?? null, addOns: svc.addOns }), ...(delivery !== undefined && { delivery }), ...(isOwner && costsChanged && { costs: cleanCosts(costRows) }) },
        notifyClient
      );
      setNotified(mail);
      setSaved(true);
      // Leave a little longer when there is an email result to read.
      setTimeout(() => { setSaved(false); onSaved(); onClose(); }, mail ? 2500 : 900);
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] bg-[#0B1929]/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white w-full max-w-xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#d4cbbf] sticky top-0 bg-white z-10">
          <div>
            <div className="serif text-lg text-[#0B1929]">Update Shipment</div>
            <div className="mono text-[#C9A84C] text-xs">{shipment.ref}</div>
          </div>
          <button onClick={onClose} className="text-2xl text-[#4a5568] leading-none">&times;</button>
        </div>
        <div className="p-6 space-y-5">
          <div className="bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-3 text-sm">
            <span className="text-[#4a5568]">Customer: </span>
            <strong className="text-[#0B1929]">{shipment.clientName}</strong>
            <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-[#F5F0E8] border border-[#d4cbbf] uppercase tracking-wide">{customerTypeLabel(shipment.customerType)}</span>
            <span className="text-[#4a5568] ml-3">{shipment.origin} → {shipment.destination}</span>
            <div className="text-xs text-[#4a5568] mt-1">
              {getPackages(shipment).map((p, i) => <div key={i} className="mono">{describePackage(p, i)}</div>)}
            </div>
            {(shipment.createdBy || shipment.updatedBy) && (
              <div className="text-xs text-[#4a5568] mt-1">
                {shipment.createdBy && <>Registered by <strong>{shipment.createdBy}</strong></>}
                {shipment.updatedBy && <> · Last updated by <strong>{shipment.updatedBy}</strong>{shipment.updatedAt && ` on ${new Date(shipment.updatedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`}</>}
              </div>
            )}
          </div>

          <div>
            <div className="text-xs text-[#C9A84C] tracking-widest uppercase font-medium mb-3">Journey Steps</div>
            <div className="space-y-2">
              {steps.map((s, i) => (
                <label key={s.label} className="flex items-center gap-3 cursor-pointer">
                  <div
                    onClick={() => toggleStep(i)}
                    className={`w-6 h-6 flex-shrink-0 flex items-center justify-center border transition-colors cursor-pointer ${s.done ? "bg-[#C9A84C] border-[#C9A84C] text-[#0B1929]" : "border-[#d4cbbf] hover:border-[#C9A84C]"}`}
                  >
                    {s.done && <span className="text-xs font-bold">✓</span>}
                  </div>
                  <span className={`flex-1 text-sm ${s.done ? "text-[#0B1929] font-medium" : "text-[#4a5568]"}`}>{s.label}</span>
                  <span className={`mono text-xs flex-shrink-0 ${s.done ? "text-[#C9A84C]" : "text-[#d4cbbf]"}`}>{s.date}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Status (shown to customer) *</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white">
              {STATUS_OPTIONS.map((o) => <option key={o}>{o}</option>)}
            </select>
          </div>

          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Current Location *</label>
            <input value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" />
          </div>

          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">ETA</label>
            <input value={eta} onChange={(e) => setEta(e.target.value)} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="e.g. 15 Sep 2026" />
          </div>

          <div className="border border-[#d4cbbf] bg-[#faf7f1] p-4">
            <ServiceOptions receiveBy={svc.receiveBy} addOns={svc.addOns} onChange={setSvc} />
          </div>

          {isExpress && (
            <div className="border border-[#d4cbbf] bg-[#faf7f1] p-4">
              <div className="text-xs text-[#4a5568] uppercase tracking-wide mb-2">🚚 Express courier</div>
              <div className="grid sm:grid-cols-2 gap-3">
                <select value={courier} onChange={(e) => setCourier(e.target.value)} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" aria-label="Courier">
                  {COURIERS.map((c) => <option key={c}>{c}</option>)}
                </select>
                <input value={courierTracking} onChange={(e) => setCourierTracking(e.target.value)} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white mono" placeholder={`${courier} tracking number`} aria-label="Courier tracking number" />
              </div>
              {courierTrackUrl(courier, courierTracking) && (
                <a href={courierTrackUrl(courier, courierTracking)} target="_blank" rel="noopener noreferrer" className="inline-block text-xs text-[#9a7b2e] underline mt-2">Open on {courier}'s website ↗</a>
              )}
              <p className="text-[11px] text-[#4a5568] mt-1">The customer sees this number, with a link, on their tracking page and in their account.</p>
            </div>
          )}

          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Batch / Container No.</label>
            <input value={batch} onChange={(e) => setBatch(e.target.value)} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="Optional, e.g. MSKU-4471" />
          </div>

          {showPod && (
            <div className="border border-[#C9A84C]/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs text-[#C9A84C] tracking-widest uppercase font-medium">Proof of Delivery</div>
                {prevPod && !removePod && (
                  <button type="button" onClick={() => setRemovePod(true)} className="text-xs text-red-500 hover:underline">Remove proof</button>
                )}
              </div>
              {removePod ? (
                <p className="text-sm text-[#4a5568]">
                  The recorded proof of delivery will be removed when you save.{" "}
                  <button type="button" onClick={() => setRemovePod(false)} className="text-[#C9A84C] hover:underline">Undo</button>
                </p>
              ) : (
                <>
                  {prevPod && <p className="text-xs text-[#4a5568]">Recorded {podDate(prevPod.deliveredAt)}{prevPod.recordedBy ? ` by ${prevPod.recordedBy}` : ""}.</p>}
                  <div>
                    <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Received by</label>
                    <input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="Name of the person who collected it" className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Photo</label>
                    {shownPhoto ? (
                      <div className="flex items-start gap-3">
                        <img src={shownPhoto} alt="Delivery photo" className="w-28 h-28 object-cover border border-[#d4cbbf]" />
                        <div className="flex flex-col gap-2 text-xs">
                          <label className="text-[#C9A84C] hover:underline cursor-pointer">Replace<input type="file" accept="image/*" capture="environment" onChange={pickPhoto} className="hidden" /></label>
                          <button type="button" onClick={() => setPhoto(null)} className="text-red-500 hover:underline text-left">Remove</button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 border border-dashed border-[#C9A84C] py-4 text-sm text-[#0B1929] cursor-pointer hover:bg-[#F5F0E8]">
                        📷 Take or upload a photo
                        <input type="file" accept="image/*" capture="environment" onChange={pickPhoto} className="hidden" />
                      </label>
                    )}
                  </div>
                  <div>
                    <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Signature</label>
                    {shownSignature && !resign ? (
                      <div className="flex items-start gap-3">
                        <img src={shownSignature} alt="Signature" className="w-48 border border-[#d4cbbf] bg-white" />
                        <div className="flex flex-col gap-2 text-xs">
                          <button type="button" onClick={() => { setResign(true); setSignature(null); }} className="text-[#C9A84C] hover:underline text-left">Sign again</button>
                          <button type="button" onClick={() => setSignature(null)} className="text-red-500 hover:underline text-left">Remove</button>
                        </div>
                      </div>
                    ) : (
                      <SignaturePad onChange={setSignature} />
                    )}
                  </div>
                  <div>
                    <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Note (optional)</label>
                    <input value={podNote} onChange={(e) => setPodNote(e.target.value)} placeholder="e.g. Left with security at reception" className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" />
                  </div>
                  {podErr && <p className="text-red-500 text-xs">{podErr}</p>}
                </>
              )}
            </div>
          )}

          <PaymentPanel shipment={shipment} onChanged={onPaymentChanged} />

          {isOwner && (
            <div className="border border-[#d4cbbf] p-4 space-y-3">
              <div className="text-xs text-[#C9A84C] tracking-widest uppercase font-medium">Costs for this shipment <span className="text-[#4a5568] normal-case tracking-normal">· 🔒 owners only</span></div>
              {costRows.map((r) => (
                <div key={r.id} className="flex gap-2 items-center">
                  <input value={r.label} onChange={(e) => setCostRows((l) => l.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)))} placeholder="What it was for" list="hgg-cost-presets" className="flex-1 min-w-0 px-3 py-2 border border-[#d4cbbf] text-sm rounded-sm" />
                  <input value={r.amount} onChange={(e) => setCostRows((l) => l.map((x) => (x.id === r.id ? { ...x, amount: e.target.value } : x)))} inputMode="numeric" placeholder="₦ amount" aria-label={`Amount for ${r.label || "cost"}`} className="w-32 px-3 py-2 border border-[#d4cbbf] text-sm rounded-sm mono text-right" />
                  <button type="button" onClick={() => setCostRows((l) => l.filter((x) => x.id !== r.id))} className="text-red-500 px-1" aria-label="Remove cost">✕</button>
                </div>
              ))}
              <datalist id="hgg-cost-presets">{COST_PRESETS.map((c) => <option key={c} value={c} />)}</datalist>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                <button type="button" onClick={() => addCost()} className="text-[#C9A84C] hover:underline font-medium">+ Add cost</button>
                {COST_PRESETS.filter((c) => !costRows.some((r) => r.label === c)).slice(0, 5).map((c) => (
                  <button key={c} type="button" onClick={() => addCost(c)} className="text-[#4a5568] hover:text-[#C9A84C]">{c}</button>
                ))}
              </div>
              <div className="bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-3 text-sm space-y-1">
                <div className="flex justify-between"><span className="text-[#4a5568]">Charged to customer{shipment.payment?.status === "paid" ? " (paid)" : " (estimate)"}</span><span className="mono">{fmt(revenue)}</span></div>
                <div className="flex justify-between"><span className="text-[#4a5568]">Total costs</span><span className="mono text-red-600">− {fmt(totalCost)}</span></div>
                <div className="flex justify-between font-bold border-t border-[#d4cbbf] pt-1.5">
                  <span>Profit</span>
                  {totalCost > 0 ? (
                    <span className={`mono ${profit >= 0 ? "text-green-700" : "text-red-600"}`}>{fmt(profit)}{revenue > 0 && ` (${Math.round((profit / revenue) * 100)}%)`}</span>
                  ) : (
                    <span className="text-[#9a7b2e] font-normal text-xs self-center">Add costs to see profit</span>
                  )}
                </div>
              </div>
            </div>
          )}

          <NotifyCheckbox
            checked={notifyClient}
            onChange={setNotifyClient}
            email={shipment.clientEmail}
            label="Email the customer about this update"
            hint={changed ? undefined : "Only sent when the status, location or ETA changes."}
          />
          {saved && <NotifyNote notified={notified} email={shipment.clientEmail} />}
          <div className="bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-3">
            <WhatsAppButton shipment={{ ...shipment, status, location, eta }} kind="update" label="Send this update on WhatsApp" />
          </div>
          <ShipmentHistory shipmentRef={shipment.ref} />

          {saveErr && <p className="text-red-500 text-xs">{saveErr}</p>}
          <button onClick={handleSave} disabled={saving} className={`w-full py-3 text-sm rounded-sm font-semibold transition-colors disabled:opacity-60 ${saved ? "bg-green-500 text-white" : "btn-gold"}`}>
            {saved ? "Saved ✓" : saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Activity log ─────────────────────────────────────────────────────────────

const AREA_LABEL: Record<ActivityEntry["area"], string> = {
  shipment: "Shipment", enquiry: "Enquiry", staff: "Staff", rates: "Rates", account: "Sign-in",
  settings: "Website details", customer: "Customer",
};
const whenText = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function ShipmentHistory({ shipmentRef }: { shipmentRef: string }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [err, setErr] = useState("");
  const toggle = () => {
    setOpen((o) => !o);
    if (!entries) loadShipmentHistory(shipmentRef).then(setEntries).catch((e) => setErr(e instanceof Error ? e.message : "Could not load history."));
  };
  return (
    <div className="border-t border-[#d4cbbf] pt-3">
      <button type="button" onClick={toggle} className="text-xs text-[#C9A84C] tracking-widest uppercase font-medium">
        {open ? "▾" : "▸"} History
      </button>
      {open && (
        <div className="mt-3 space-y-3 text-xs">
          {err && <p className="text-red-500">{err}</p>}
          {!entries && !err && <p className="text-[#4a5568]">Loading…</p>}
          {entries?.length === 0 && <p className="text-[#4a5568]">No changes recorded yet. Changes are recorded from now on.</p>}
          {entries?.map((e, i) => (
            <div key={i} className="border-l-2 border-[#C9A84C] pl-3">
              <div className="text-[#0B1929]"><strong>{e.action}</strong> · {e.byName}</div>
              <div className="text-[#4a5568] mono">{whenText(e.at)}</div>
              {e.details.map((d, j) => <div key={j} className="text-[#4a5568]">{d}</div>)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ActivityLog() {
  const [days, setDays] = useState(30);
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [err, setErr] = useState("");
  const [person, setPerson] = useState("");
  const [area, setArea] = useState("");
  const [hideSignIns, setHideSignIns] = useState(true);

  useEffect(() => {
    setEntries(null); setErr("");
    loadActivity(days).then(setEntries).catch((e) => setErr(e instanceof Error ? e.message : "Could not load the activity log."));
  }, [days]);

  const people = [...new Map((entries ?? []).map((e) => [e.by, e.byName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const rows = (entries ?? []).filter((e) =>
    (!person || e.by === person) && (!area || e.area === area) && (!hideSignIns || area === "account" || e.area !== "account"));
  const itemName = (e: ActivityEntry) => (e.area === "rates" ? "Rate card" : e.area === "settings" ? "Contact details" : e.target);
  const keyOf = (e: ActivityEntry) => `${e.at}|${e.by}|${e.target}|${e.action}`;

  const columns: Column<ActivityEntry>[] = [
    { id: "when", header: "When", hideable: false, sort: (e) => e.at, csv: (e) => e.at,
      cell: (e) => <span className="mono text-xs text-[#4a5568] whitespace-nowrap">{whenText(e.at)}</span> },
    { id: "who", header: "Who", sort: (e) => e.byName, csv: (e) => `${e.byName} (${e.by})`, search: (e) => `${e.byName} ${e.by}`,
      cell: (e) => <div className="whitespace-nowrap"><div className="text-[#0B1929]">{e.byName}</div><div className="text-xs text-[#4a5568] mono">{e.by}</div></div> },
    { id: "area", header: "Area", sort: (e) => AREA_LABEL[e.area], csv: (e) => AREA_LABEL[e.area],
      cell: (e) => <span className="text-[10px] uppercase tracking-wider text-[#4a5568] whitespace-nowrap">{AREA_LABEL[e.area]}</span> },
    { id: "item", header: "Item", sort: itemName, csv: itemName, search: itemName,
      cell: (e) => <span className={`whitespace-nowrap ${e.area === "shipment" ? "mono text-[#C9A84C]" : "text-[#0B1929]"}`}>{itemName(e)}</span> },
    { id: "change", header: "What changed", hideable: false, sort: (e) => e.action, csv: (e) => [e.action, ...e.details].join("; "), search: (e) => [e.action, ...e.details].join(" "),
      cell: (e) => (
        <div>
          <div className="text-[#0B1929] font-medium">{e.action}{e.ownerOnly && <span className="ml-2 text-[10px] text-[#9a7b2e]">🔒</span>}</div>
          {e.details.map((d, j) => <div key={j} className="text-xs text-[#4a5568] whitespace-pre-line">{d}</div>)}
        </div>
      ) },
  ];

  const sel = "border border-[#d4cbbf] bg-white px-3 py-2.5 text-sm text-[#0B1929] rounded-sm";
  return (
    <div className="bg-white border border-[#d4cbbf] p-4 sm:p-6">
      <div className="mb-5">
        <h2 className="serif text-2xl text-[#0B1929]">Activity Log</h2>
        <p className="text-xs text-[#4a5568] mt-1">Who changed what, and when. 🔒 Owners only. The log starts from the day this feature went live.</p>
      </div>
      {err && <p className="text-red-500 text-sm mb-3">{err}</p>}
      {!entries && !err ? <p className="text-[#4a5568] text-sm">Loading…</p> : (
        <DataTable
          id="activity"
          exportName="hamsy-g-activity"
          rows={rows}
          columns={columns}
          rowKey={keyOf}
          defaultSort={{ col: "when", dir: "desc" }}
          searchPlaceholder="Search HGG-…, customer, status…"
          emptyText="Nothing recorded for these filters."
          minWidth={820}
          filters={
            <>
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period" className={sel}>
                <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={0}>Everything</option>
              </select>
              <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Person" className={sel}>
                <option value="">Everyone</option>{people.map(([u, n]) => <option key={u} value={u}>{n}</option>)}
              </select>
              <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area" className={sel}>
                <option value="">All areas</option>{Object.entries(AREA_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <label className="text-sm text-[#4a5568] flex items-center gap-2 px-1">
                <input type="checkbox" checked={hideSignIns} onChange={(e) => setHideSignIns(e.target.checked)} className="accent-[#C9A84C]" /> Hide sign-ins
              </label>
            </>
          }
          mobileCard={(e) => (
            <div className="border border-[#d4cbbf] p-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className={e.area === "shipment" ? "mono text-[#C9A84C]" : "text-[#0B1929] font-medium"}>{itemName(e)}</span>
                <span className="mono text-[#4a5568]">{whenText(e.at)}</span>
              </div>
              <div className="text-[#0B1929] font-medium text-sm mt-1.5">{e.action}{e.ownerOnly && <span className="ml-2 text-[10px] text-[#9a7b2e]">🔒</span>}</div>
              {e.details.map((d, j) => <div key={j} className="text-xs text-[#4a5568] whitespace-pre-line">{d}</div>)}
              <div className="text-xs text-[#4a5568] mt-2">by {e.byName} · {AREA_LABEL[e.area]}</div>
            </div>
          )}
        />
      )}
    </div>
  );
}

// ─── Waybill & labels ────────────────────────────────────────────────────────

const RECEIVER_KEY = (ref: string) => `hgg_receiver_${ref}`;

function PrintDocsDialog({ shipment, onClose, initial = "waybill" }: { shipment: Shipment; onClose: () => void; initial?: "waybill" | "labels" }) {
  const [receiver, setReceiver] = useState<Receiver>(() => {
    try {
      const saved = localStorage.getItem(RECEIVER_KEY(shipment.ref));
      if (saved) return JSON.parse(saved) as Receiver;
    } catch { /* ignore */ }
    return shipment.receiver ? { ...shipment.receiver } : { name: "", phone: "", address: "" };
  });
  const [doc, setDoc] = useState<"waybill" | "labels">(initial);
  const frame = useRef<HTMLIFrameElement>(null);
  const preparedBy = currentUser()?.name || "Staff";

  useEffect(() => {
    try { localStorage.setItem(RECEIVER_KEY(shipment.ref), JSON.stringify(receiver)); } catch { /* ignore */ }
  }, [receiver, shipment.ref]);

  const html = doc === "waybill" ? buildWaybillHtml(shipment, receiver, preparedBy) : buildLabelsHtml(shipment, receiver);
  const pieces = getPackages(shipment).reduce((n, p) => n + Math.max(1, p.quantity || 1), 0);
  const field = (key: keyof Receiver, label: string, placeholder: string) => (
    <label className="text-xs text-[#4a5568] block">{label}
      <input value={receiver[key]} onChange={(e) => setReceiver({ ...receiver, [key]: e.target.value })} placeholder={placeholder}
        className="block w-full mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]" />
    </label>
  );

  return (
    <div className="fixed inset-0 z-[250] bg-black/60 flex flex-col" role="dialog" aria-label="Print waybill and labels">
      <div className="bg-[#0B1929] px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="text-white text-sm font-semibold mr-auto">Print documents · <span className="mono text-[#C9A84C]">{shipment.ref}</span></div>
        <div className="flex border border-white/30">
          {(["waybill", "labels"] as const).map((d) => (
            <button key={d} onClick={() => setDoc(d)} className={`px-4 py-2 text-sm ${doc === d ? "bg-[#C9A84C] text-[#0B1929] font-semibold" : "text-white hover:bg-white/10"}`}>
              {d === "waybill" ? "Waybill" : `Labels (${pieces})`}
            </button>
          ))}
        </div>
        <button onClick={() => frame.current?.contentWindow?.print()} className="btn-gold px-4 py-2 text-sm rounded-sm">🖨 Print / Save as PDF</button>
        <button onClick={onClose} className="border border-white/30 text-white px-4 py-2 text-sm rounded-sm hover:bg-white/10">Close</button>
      </div>
      <div className="flex-1 overflow-hidden flex flex-col md:flex-row gap-4 p-4">
        <div className="bg-white p-4 md:w-72 space-y-3 flex-shrink-0 overflow-y-auto">
          <div className="text-xs text-[#C9A84C] tracking-widest uppercase font-medium">Receiver (optional)</div>
          <p className="text-xs text-[#4a5568]">Who collects the goods at the destination. Leave blank to fill in by hand.</p>
          {field("name", "Name", "e.g. John Smith")}
          {field("phone", "Phone", "e.g. +44 7700 900123")}
          {field("address", "Address", "Street, city, postcode")}
          <p className="text-xs text-[#4a5568] pt-2 border-t border-[#d4cbbf]">
            Labels are 100 × 150 mm (4 × 6 in), one per piece. In the print window choose your label printer, or A4 to print on paper.
          </p>
        </div>
        <iframe ref={frame} title={doc === "waybill" ? "Waybill preview" : "Labels preview"} srcDoc={html} className="flex-1 bg-white shadow-xl min-h-[60vh]" />
      </div>
    </div>
  );
}

// ─── Bulk update ─────────────────────────────────────────────────────────────

function BulkUpdateDialog({ shipments, onClose, onDone, onFinished }: {
  shipments: Shipment[]; onClose: () => void; onDone: () => void; onFinished: () => void;
}) {
  const [status, setStatus] = useState("");
  const [location, setLocation] = useState("");
  const [eta, setEta] = useState("");
  const [batch, setBatch] = useState("");
  const [step, setStep] = useState("");
  const [notifyClient, setNotifyClient] = useState(EMAIL_SENDING_ENABLED);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ ok: number; failed: { ref: string; error: string }[]; emailed: number; updated: Shipment[] } | null>(null);
  const [waSent, setWaSent] = useState<Record<string, boolean>>({});

  const withEmail = shipments.filter((s) => VALID_EMAIL.test((s.clientEmail || "").trim())).length;
  const nothing = !status && !location.trim() && !eta.trim() && !batch.trim() && !step;
  const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  /** Ticks the chosen step and any earlier unticked ones, dated today. */
  const stepsFor = (s: Shipment) => {
    const idx = s.steps.findIndex((x) => x.label === step);
    if (idx < 0) return undefined;
    return s.steps.map((x, i) => (i <= idx && !x.done ? { ...x, done: true, date: today } : x));
  };

  const run = async () => {
    setRunning(true); setProgress(0);
    const failed: { ref: string; error: string }[] = [];
    let ok = 0, emailed = 0, done = 0;
    const updated: Shipment[] = [];
    const queue = [...shipments];
    const worker = async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        const steps = step ? stepsFor(s) : undefined;
        try {
          const { shipment: saved, notified } = await updateShipment(s.ref, {
            ...(status && { status }),
            ...(location.trim() && { location: location.trim() }),
            ...(eta.trim() && { eta: eta.trim() }),
            ...(batch.trim() && { batch: batch.trim() }),
            ...(steps && { steps }),
            expectedUpdatedAt: s.updatedAt ?? "",
            bulk: true,
          }, notifyClient);
          ok++;
          updated.push(saved);
          if (notified?.ok) emailed++;
        } catch (e) {
          failed.push({ ref: s.ref, error: e instanceof Error ? e.message : "Failed" });
        }
        setProgress(++done);
      }
    };
    await Promise.all([worker(), worker(), worker()]); // three at a time
    updated.sort((a, b) => shipments.findIndex((x) => x.ref === a.ref) - shipments.findIndex((x) => x.ref === b.ref));
    setResult({ ok, failed, emailed, updated });
    setRunning(false);
    onDone();
  };

  const field = "w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white";
  return (
    <div className="fixed inset-0 z-[200] bg-[#0B1929]/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={running ? undefined : onClose}>
      <div className="bg-white w-full max-w-xl max-h-[90vh] overflow-y-auto" role="dialog" aria-label="Update selected shipments" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#d4cbbf] sticky top-0 bg-white z-10">
          <div>
            <div className="serif text-lg text-[#0B1929]">Update {shipments.length} shipment{shipments.length === 1 ? "" : "s"}</div>
            <div className="text-xs text-[#4a5568]">Only the fields you fill in are changed. Blank fields keep each shipment's own value.</div>
          </div>
          {!running && <button onClick={onClose} className="text-2xl text-[#4a5568] leading-none" aria-label="Close">&times;</button>}
        </div>
        {result ? (
          <div className="p-6 space-y-4">
            <div className={`border px-4 py-3 text-sm ${result.failed.length ? "border-amber-200 bg-amber-50 text-amber-800" : "border-green-200 bg-green-50 text-green-800"}`}>
              ✓ {result.ok} shipment{result.ok === 1 ? "" : "s"} updated{notifyClient ? ` · ${result.emailed} customer${result.emailed === 1 ? "" : "s"} emailed` : ""} · recorded in the Activity Log
            </div>
            {result.failed.length > 0 && (
              <div className="text-sm">
                <div className="text-red-600 font-medium mb-1">{result.failed.length} could not be updated:</div>
                {result.failed.map((f) => <div key={f.ref} className="text-xs"><span className="mono">{f.ref}</span> · {f.error}</div>)}
              </div>
            )}
            {result.updated.length > 0 && (
              <div>
                <div className="text-xs text-[#4a5568] uppercase tracking-wide mb-1">Send on WhatsApp</div>
                <p className="text-xs text-[#4a5568] mb-2">Tap each customer to open WhatsApp with the update written, then press send.</p>
                <div className="border border-[#d4cbbf] divide-y divide-[#eee] max-h-64 overflow-y-auto">
                  {result.updated.map((s) => {
                    const href = whatsAppLink(s.clientPhone, whatsAppText(s, "update"));
                    return (
                      <div key={s.ref} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span className="min-w-0 truncate"><span className="mono text-[#C9A84C] text-xs">{s.ref}</span> · {s.clientName}</span>
                        {href ? (
                          <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => setWaSent((m) => ({ ...m, [s.ref]: true }))}
                            className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-sm ${waSent[s.ref] ? "bg-[#e7f8ee] text-[#128C4A] border border-[#25D366]" : "bg-[#25D366] text-white hover:bg-[#1ebe5b]"}`}>
                            {WA_ICON} {waSent[s.ref] ? "Opened ✓" : "WhatsApp"}
                          </a>
                        ) : (
                          <span className="shrink-0 text-xs text-[#4a5568]">No phone</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <button onClick={onFinished} className="btn-gold w-full py-3 text-sm rounded-sm font-semibold">Done</button>
          </div>
        ) : (
          <div className="p-6 space-y-4">
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">New status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={field}>
                <option value="">Keep each shipment's status</option>{STATUS_OPTIONS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Current location</label>
              <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Leave blank to keep" className={field} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">ETA</label>
                <input value={eta} onChange={(e) => setEta(e.target.value)} placeholder="Leave blank to keep" className={field} />
              </div>
              <div>
                <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Batch / container</label>
                <input value={batch} onChange={(e) => setBatch(e.target.value)} placeholder="Leave blank to keep" className={field} />
              </div>
            </div>
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Journey step</label>
              <select value={step} onChange={(e) => setStep(e.target.value)} className={field}>
                <option value="">Don't change journey steps</option>
                {STEP_LABELS.map((l) => <option key={l} value={l}>Tick "{l}" (and earlier steps) with today's date</option>)}
              </select>
            </div>
            {EMAIL_SENDING_ENABLED && <label className={`flex items-start gap-3 bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-3 text-sm ${withEmail ? "cursor-pointer" : "opacity-60"}`}>
              <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#C9A84C]" checked={withEmail > 0 && notifyClient} disabled={!withEmail} onChange={(e) => setNotifyClient(e.target.checked)} />
              <span>
                <span className="text-[#0B1929] font-medium">Email each customer about this update</span>
                <span className="block text-xs text-[#4a5568] mt-0.5">{withEmail} of {shipments.length} have an email address · only sent when status, location or ETA changes</span>
              </span>
            </label>}
            <div className="bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-2 max-h-36 overflow-y-auto text-xs space-y-0.5">
              {shipments.map((s) => <div key={s.ref}><span className="mono text-[#C9A84C]">{s.ref}</span> · {s.clientName} · <span className="text-[#4a5568]">{s.status}</span></div>)}
            </div>
            <button onClick={run} disabled={running || nothing} className="btn-gold w-full py-3 text-sm rounded-sm font-semibold disabled:opacity-50">
              {running ? `Updating… ${progress} of ${shipments.length}` : nothing ? "Choose at least one change" : `Update ${shipments.length} Shipment${shipments.length === 1 ? "" : "s"}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Shipment Table ───────────────────────────────────────────────────────────

function ShipmentTable({ shipments, onRefresh }: { shipments: Shipment[]; onRefresh: () => void }) {
  const [editing, setEditing] = useState<Shipment | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [printing, setPrinting] = useState<Shipment | null>(null);
  const showProfit = currentUser()?.role === "owner";
  const [podFor, setPodFor] = useState<Shipment | null>(null);
  const [podImages, setPodImages] = useState<PodImages | null>(null);
  const [podErr, setPodErr] = useState("");
  const openPod = (s: Shipment) => {
    setPodFor(s); setPodImages(null); setPodErr("");
    loadPod(s.ref).then(setPodImages).catch((e) => setPodErr(e instanceof Error ? e.message : "Could not load proof of delivery."));
  };

  const [statusFilter, setStatusFilter] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkLabels, setBulkLabels] = useState<string | null>(null);
  const bulkFrame = useRef<HTMLIFrameElement>(null);

  const countries = [...new Set(shipments.map(countryOfShipment))].filter(Boolean).sort();
  const statuses = [...new Set(shipments.map((s) => s.status))].sort();
  const filtered = shipments.filter((s) =>
    (!statusFilter || s.status === statusFilter) &&
    (!countryFilter || countryOfShipment(s) === countryFilter)
  );
  const chosen = shipments.filter((s) => selected.has(s.ref));
  const printSelectedLabels = () => {
    const list = chosen.map((shipment) => {
      let receiver: Receiver = shipment.receiver ? { ...shipment.receiver } : { name: "", phone: "", address: "" };
      try { const v = localStorage.getItem(RECEIVER_KEY(shipment.ref)); if (v) receiver = JSON.parse(v); } catch { /* ignore */ }
      return { shipment, receiver };
    });
    setBulkLabels(buildManyLabelsHtml(list));
  };

  const handleDelete = async (ref: string) => {
    try {
      await deleteShipment(ref);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Could not delete shipment.");
    }
    setConfirmDel(null);
    onRefresh();
  };

  const getColor = (s: string) =>
    s === "Delivered" ? "bg-green-100 text-green-700" :
    s === "On Hold" ? "bg-red-100 text-red-700" :
    s === "Out for Delivery" || s === "Awaiting Pickup" ? "bg-purple-100 text-purple-700" :
    s.includes("Transit") || s.includes("Departed") ? "bg-blue-100 text-blue-700" :
    "bg-[#F5F0E8] text-[#4a5568]";

  const weightOf = (s: Shipment) => packageTotals(getPackages(s), s.service).actualKg;
  const profitOf = (s: Shipment) => (hasCosts(s) ? shipmentRevenue(s) - shipmentCost(s) : null);
  const actions = (s: Shipment, wide = false) => (
    <div className="flex gap-1.5">
      <button onClick={() => setEditing(s)} className="text-xs px-3 py-1.5 bg-[#0B1929] text-white hover:bg-[#122138] transition-colors">Update</button>
      <button onClick={() => setPrinting(s)} title="Print waybill and labels" aria-label={`Print ${s.ref}`}
        className="text-xs px-2 py-1.5 border border-[#C9A84C] text-[#0B1929] hover:bg-[#F5F0E8] transition-colors inline-flex items-center gap-1">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z" /></svg>
        {wide && "Print"}
      </button>
      <button onClick={() => setConfirmDel(s.ref)} title="Delete shipment" aria-label={`Delete ${s.ref}`}
        className="text-xs px-2 py-1.5 border border-red-200 text-red-500 hover:bg-red-50 transition-colors inline-flex items-center gap-1">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" /></svg>
        {wide && "Delete"}
      </button>
    </div>
  );
  const statusBadge = (s: Shipment) => (
    <>
      <span className={`inline-block px-2 py-1 text-xs rounded-sm font-medium whitespace-nowrap ${getColor(s.status)}`}>{s.status}</span>
      {s.delivery && (
        <button onClick={() => openPod(s)} className="block mt-1 text-xs text-[#C9A84C] hover:underline" title="View proof of delivery">✓ Proof of delivery</button>
      )}
    </>
  );
  const columns: Column<Shipment>[] = [
    { id: "ref", header: "Reference", hideable: false, sort: (s) => s.ref, csv: (s) => s.ref, search: (s) => `${s.ref} ${s.batch ?? ""}`,
      cell: (s) => <div className="mono text-[#C9A84C] font-medium whitespace-nowrap">{s.ref}{s.batch && <div className="text-[10px] text-[#4a5568] font-normal">📦 {s.batch}</div>}</div> },
    { id: "created", header: "Registered", defaultHidden: true, sort: (s) => s.createdAt, csv: (s) => s.createdAt.slice(0, 10),
      cell: (s) => <span className="mono text-xs text-[#4a5568] whitespace-nowrap">{new Date(s.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span> },
    { id: "client", header: "Customer", sort: (s) => s.clientName.toLowerCase(), csv: (s) => s.clientName, search: (s) => `${s.clientName} ${s.clientPhone} ${s.clientEmail}`,
      cell: (s) => <><div className="text-[#0B1929] font-medium whitespace-nowrap">{s.clientName}</div><div className="text-[#4a5568] text-xs whitespace-nowrap">{s.clientPhone}{s.customerType && s.customerType !== "individual" && <span className="ml-1.5 text-[10px] px-1 py-px bg-[#FDF8EC] border border-[#C9A84C]/50 text-[#0B1929] uppercase tracking-wide">{customerTypeLabel(s.customerType)}</span>}</div></> },
    { id: "route", header: "Route", sort: (s) => s.destination.toLowerCase(), csv: (s) => `${s.origin} → ${s.destination}`, search: (s) => `${s.origin} ${s.destination}`,
      cell: (s) => <div className="text-xs whitespace-nowrap"><div className="text-[#0B1929]">→ {s.destination}</div><div className="text-[#4a5568]">from {s.origin}</div></div> },
    { id: "service", header: "Service", sort: (s) => s.service, csv: (s) => (s.courier ? `${s.service} (${s.courier})` : s.service), search: (s) => `${s.service} ${s.courier ?? ""} ${s.courierTracking ?? ""} ${customerTypeLabel(s.customerType)}`,
      cell: (s) => <div className="text-[#4a5568] text-xs">{s.service}{s.courier && <span className="block text-[#0B1929] font-medium">{s.courier}{s.courierTracking && <span className="block mono font-normal text-[10px] text-[#4a5568]">{s.courierTracking}</span>}</span>}<ServiceTags s={s} /></div> },
    { id: "weight", header: "Weight / Qty", defaultHidden: true, sort: weightOf, csv: (s) => weightOf(s).toFixed(1),
      cell: (s) => {
        const pk = getPackages(s);
        const t = packageTotals(pk, s.service);
        return pk.length > 1 ? (
          <div className="mono text-[#0B1929] text-xs"><div>{t.actualKg.toFixed(1)}kg total</div><div className="text-[#4a5568]">{pk.length} packages · {t.boxes ? `${t.boxes} boxes · ` : ""}{t.pieces} pcs</div></div>
        ) : (
          <div className="mono text-[#0B1929] text-xs whitespace-nowrap">
            <div>{pk[0].weightIsTotal ? `${pk[0].weight}kg · ${pk[0].quantity} pcs` : `${pk[0].weight}kg × ${pk[0].quantity}`}</div>
            {pk[0].dimensions.l > 0 && <div className="text-[#4a5568]">{pk[0].dimensions.l}×{pk[0].dimensions.w}×{pk[0].dimensions.h}cm</div>}
          </div>
        );
      } },
    { id: "price", header: "Est. Price", align: "right", sort: (s) => s.estimatedPrice || 0, csv: (s) => s.estimatedPrice || 0,
      cell: (s) => (
        <>
          <span className="mono text-[#C9A84C] font-semibold whitespace-nowrap">{s.estimatedPrice ? fmt(s.estimatedPrice) : "—"}</span>
          {s.estimatedPrice > 0 && (s.payment?.status === "paid"
            ? <span className="block text-[11px] text-green-700 font-medium">Paid</span>
            : <span className="block text-[11px] text-red-500">Unpaid</span>)}
        </>
      ) },
    ...(showProfit ? [{ id: "profit", header: "Profit", align: "right" as const, sort: (s: Shipment) => profitOf(s) ?? -Infinity, csv: (s: Shipment) => profitOf(s) ?? "",
      cell: (s: Shipment) => { const p = profitOf(s); return p === null ? <span className="text-[#9a7b2e] text-xs whitespace-nowrap" title="Costs not entered yet">No costs yet</span> : <span className={`mono text-xs font-semibold whitespace-nowrap ${p >= 0 ? "text-green-700" : "text-red-600"}`}>{fmt(p)}</span>; } }] : []),
    { id: "status", header: "Status", sort: (s) => s.status, csv: (s) => s.status, search: (s) => s.status, cell: statusBadge },
    { id: "eta", header: "ETA", sort: (s) => s.eta || "", csv: (s) => s.eta || "", cell: (s) => <span className="text-[#4a5568] text-xs mono whitespace-nowrap">{s.eta || "—"}</span> },
    { id: "actions", header: "Actions", hideable: false, stickyRight: true, cell: (s) => actions(s) },
  ];

  const sel = "px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white";
  return (
    <>
      <DataTable
        id="shipments"
        exportName="hamsy-g-shipments"
        rows={filtered}
        columns={columns}
        rowKey={(s) => s.ref}
        defaultSort={{ col: "created", dir: "desc" }}
        searchPlaceholder="Search ref, customer, phone, city, batch…"
        emptyText={statusFilter || countryFilter ? "No shipments match these filters." : "No shipments registered yet."}
        minWidth={showProfit ? 1000 : 900}
        filters={
          <>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className={sel}>
              <option value="">All statuses</option>{statuses.map((o) => <option key={o}>{o}</option>)}
            </select>
            <select value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} aria-label="Filter by destination" className={sel}>
              <option value="">All destinations</option>{countries.map((o) => <option key={o}>{o}</option>)}
            </select>
          </>
        }
        selectable
        selected={selected}
        onSelectedChange={setSelected}
        bulkBar={
          <div className="bg-[#0B1929] text-white flex flex-wrap items-center gap-3 px-4 py-3 mb-4 sticky top-14 lg:top-0 z-10">
            <span className="text-[#C9A84C] font-semibold text-sm">{selected.size} selected</span>
            <button onClick={() => setBulkOpen(true)} className="btn-gold px-4 py-2 text-sm rounded-sm">Update selected</button>
            <button onClick={printSelectedLabels} className="border border-white/30 px-4 py-2 text-sm rounded-sm hover:bg-white/10">🖨 Print labels</button>
            <button onClick={() => setSelected(new Set())} className="ml-auto border border-white/30 px-4 py-2 text-sm rounded-sm hover:bg-white/10">Clear</button>
          </div>
        }
        mobileCard={(s, check) => (
          <div className={`bg-white border p-4 ${selected.has(s.ref) ? "border-[#C9A84C] bg-[#faf5e8]" : "border-[#d4cbbf]"}`}>
            <div className="flex items-start gap-3">
              {check}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="mono text-[#C9A84C] font-medium text-sm">{s.ref}</div>
                  <div className="text-right">{statusBadge(s)}</div>
                </div>
                <div className="text-[#0B1929] font-medium mt-1">{s.clientName}</div>
                <div className="text-xs text-[#4a5568]">{s.origin} → {s.destination}</div>
                <div className="flex items-center justify-between mt-2 text-xs">
                  <span className="text-[#4a5568]">{s.service} · {weightOf(s).toFixed(1)}kg{s.eta ? ` · ETA ${s.eta}` : ""}</span>
                  <span className="mono text-[#C9A84C] font-semibold">{s.estimatedPrice ? fmt(s.estimatedPrice) : ""}{s.estimatedPrice > 0 && (s.payment?.status === "paid" ? <span className="ml-1.5 font-sans text-[11px] text-green-700">· Paid</span> : <span className="ml-1.5 font-sans text-[11px] text-red-500">· Unpaid</span>)}</span>
                </div>
                <ServiceTags s={s} />
                <div className="mt-3">{actions(s, true)}</div>
              </div>
            </div>
          </div>
        )}
      />
      {editing && <StatusEditor shipment={editing} onSaved={onRefresh} onClose={() => setEditing(null)} />}
      {printing && <PrintDocsDialog shipment={printing} onClose={() => setPrinting(null)} />}
      {bulkOpen && (
        <BulkUpdateDialog
          shipments={chosen}
          onClose={() => setBulkOpen(false)}
          onDone={() => { onRefresh(); }}
          onFinished={() => { setBulkOpen(false); setSelected(new Set()); }}
        />
      )}
      {bulkLabels && (
        <div className="fixed inset-0 z-[250] bg-black/60 flex flex-col" role="dialog" aria-label="Labels for selected shipments">
          <div className="bg-[#0B1929] px-4 py-3 flex items-center gap-3">
            <div className="text-white text-sm font-semibold mr-auto">Labels · {chosen.length} shipment{chosen.length === 1 ? "" : "s"}</div>
            <button onClick={() => bulkFrame.current?.contentWindow?.print()} className="btn-gold px-4 py-2 text-sm rounded-sm">🖨 Print / Save as PDF</button>
            <button onClick={() => setBulkLabels(null)} className="border border-white/30 text-white px-4 py-2 text-sm rounded-sm hover:bg-white/10">Close</button>
          </div>
          <iframe ref={bulkFrame} title="Labels preview" srcDoc={bulkLabels} className="flex-1 bg-white m-4 shadow-xl" />
        </div>
      )}
      {podFor && (
        <PodViewer refNo={podFor.ref} delivery={podFor.delivery} images={podImages} loading={!podImages && !podErr} error={podErr} onClose={() => setPodFor(null)} />
      )}
      {confirmDel && (
        <div className="fixed inset-0 z-[300] bg-[#0B1929]/80 flex items-center justify-center p-4">
          <div className="bg-white p-6 max-w-sm w-full">
            <h3 className="serif text-lg text-[#0B1929] mb-2">Delete Shipment?</h3>
            <p className="text-[#4a5568] text-sm mb-5">
              This will permanently remove <strong className="mono text-[#C9A84C]">{confirmDel}</strong>. Customers will no longer be able to track it.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDel(null)} className="flex-1 border border-[#d4cbbf] text-[#0B1929] py-2.5 text-sm hover:bg-[#F5F0E8] transition-colors">Cancel</button>
              <button onClick={() => handleDelete(confirmDel)} className="flex-1 bg-red-500 text-white py-2.5 text-sm hover:bg-red-600 transition-colors">Delete</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Tells staff whether this shipment will show in the customer's online account (linked by phone number). */
function AccountNote({ account, phone, done = false }: { account: CustomerMatch | null | undefined; phone: string; done?: boolean }) {
  if (account === undefined || !waNumber(phone)) return null;
  if (account) {
    return (
      <div className="mt-3 bg-green-50 border border-green-200 px-3 py-2.5 text-sm text-green-800">
        ✓ {done ? "Added to" : "Linked to"} <strong>{account.name}</strong>'s online account ({account.phone}). {done ? "They can see it when they sign in." : "This shipment will show when they sign in."}
        {account.suspended && <span className="block text-xs text-red-600 mt-0.5">This account is suspended, so they can't sign in at the moment.</span>}
      </div>
    );
  }
  return (
    <div className="mt-3 bg-[#FDF8EC] border border-[#C9A84C]/50 px-3 py-2.5 text-sm text-[#0B1929]">
      No online account for {phone} yet. {done ? "Tell the customer" : "After registering, tell the customer"} they can create one at <strong>hamsygglobal.com</strong> → Register, using this phone number{done ? " and the tracking number above" : " and the tracking number"}. This shipment and any future ones will then show in their account.
    </div>
  );
}

// ─── Rates Manager ────────────────────────────────────────────────────────────

function RatesManager() {
  const [rates, setRates] = useState<ShippingRate[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [tier, setTier] = useState<CustomerType>("individual");
  const [editing, setEditing] = useState<string | null>(null);
  const [editVals, setEditVals] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [newRow, setNewRow] = useState({ route: "", air: "", sea: "", express: "", minKg: "5", door: "" });

  const refresh = useCallback(() => {
    setLoading(true);
    loadAdminRates()
      .then((r) => { setRates(r); setErr(""); })
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load rates."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const persist = async (list: ShippingRate[]) => {
    try {
      setRates(await saveRates(list));
      setErr("");
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save rates.");
      return false;
    }
  };

  const numStr = (n?: number) => (n ? String(n) : "");
  const isBase = tier === "individual";
  const own = (r: ShippingRate): TierPrices => (isBase ? { air: r.air, sea: r.sea, express: r.express } : r.tiers?.[tier] ?? {});

  const startEdit = (r: ShippingRate) => {
    const p = own(r);
    setEditing(r.id);
    setEditVals({ route: r.route, air: numStr(p.air), sea: numStr(p.sea), express: numStr(p.express), minKg: String(r.minKg), door: numStr(r.door) });
  };

  const commitEdit = async (id: string) => {
    const n = (k: string) => parseFloat(editVals[k]) || 0;
    const updated = rates.map((r) => {
      if (r.id !== id) return r;
      if (isBase) {
        if (!editVals.route) return r;
        return { ...r, route: editVals.route, air: n("air"), sea: n("sea"), express: n("express"), minKg: n("minKg"), door: n("door") };
      }
      const t: TierPrices = {};
      if (n("air") > 0) t.air = n("air");
      if (n("sea") > 0) t.sea = n("sea");
      if (n("express") > 0) t.express = n("express");
      return { ...r, tiers: { ...r.tiers, [tier]: t } };
    });
    if (isBase && !editVals.route) { setErr("Please choose the destination country."); return; }
    if (await persist(updated)) setEditing(null);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRow.route) { setErr("Please choose the destination country."); return; }
    const ok = await persist([
      ...rates,
      {
        id: Date.now().toString(),
        route: newRow.route,
        air: parseFloat(newRow.air) || 0,
        sea: parseFloat(newRow.sea) || 0,
        express: parseFloat(newRow.express) || 0,
        minKg: parseFloat(newRow.minKg) || 5,
        door: parseFloat(newRow.door) || 0,
      },
    ]);
    if (!ok) return;
    setNewRow({ route: "", air: "", sea: "", express: "", minKg: "5", door: "" });
    setAdding(false);
  };

  const handleDelete = (id: string) => { persist(rates.filter((r) => r.id !== id)); };

  const money = (n: number) => `₦${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  /** A price cell: the category's own price, or the Individual price it falls back to. */
  const cell = (r: ShippingRate, k: keyof TierPrices) => {
    const mine = own(r)[k];
    if (mine) return <span className="mono text-[#C9A84C] font-semibold">{money(mine)}</span>;
    if (isBase) return <span className="text-xs text-[#4a5568]">{k === "express" ? "Not offered" : "—"}</span>;
    const base = k === "air" ? r.air : k === "sea" ? r.sea : r.express || 0;
    return base ? <span className="text-xs text-[#4a5568]">Same as Individual<br /><span className="mono">{money(base)}</span></span> : <span className="text-xs text-[#4a5568]">Not offered</span>;
  };
  const priceInput = (k: "air" | "sea" | "express", r: ShippingRate) => {
    const base = k === "air" ? r.air : k === "sea" ? r.sea : r.express || 0;
    return (
      <input
        type="number" step="0.01" min="0"
        value={editVals[k] ?? ""}
        onChange={(e) => setEditVals({ ...editVals, [k]: e.target.value })}
        className="w-28 px-2 py-1.5 border border-[#C9A84C] text-sm rounded-sm mono"
        placeholder={isBase ? (k === "express" ? "0 = none" : "0.00") : base ? `Same: ${base}` : "Not offered"}
        aria-label={`${k} price per kg`}
      />
    );
  };
  const tierLabel = customerTypeLabel(tier);
  const headers = ["Route", "Air Freight (₦/kg)", "Sea Freight (₦/kg)", "Express Courier (₦/kg)", ...(isBase ? ["Min. Weight (kg)", "Doorstep extra (₦/kg)"] : []), "Actions"];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="serif text-3xl text-[#0B1929]">Shipping Rates</h1>
          <p className="text-[#4a5568] text-sm mt-1">One price list per customer category. The public website only shows the Individual prices.</p>
        </div>
        {isBase && (
          <button onClick={() => setAdding(!adding)} className="btn-gold px-5 py-2.5 text-sm rounded-sm">
            {adding ? "Cancel" : "+ Add Route"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-5" role="tablist" aria-label="Customer category">
        <span className="text-xs text-[#4a5568] uppercase tracking-wide mr-1">Price list for</span>
        {CUSTOMER_TYPES.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tier === t.id}
            onClick={() => { setTier(t.id); setEditing(null); setAdding(false); }}
            className={`px-4 py-2 text-sm border rounded-sm transition-colors ${tier === t.id ? "bg-[#0B1929] text-white border-[#0B1929]" : "bg-white text-[#0B1929] border-[#d4cbbf] hover:border-[#C9A84C]"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {!isBase && (
        <div className="bg-[#FDF8EC] border border-[#C9A84C]/50 px-4 py-3 text-sm text-[#0B1929] mb-5">
          Set the prices you charge <strong>{tierLabel.toLowerCase()}</strong> customers. Leave a price empty to charge the same as Individual. Routes, minimum weight and doorstep charges are shared, and are changed on the Individual list.
        </div>
      )}

      {/* Add row */}
      {adding && isBase && (
        <form onSubmit={handleAdd} className="bg-white border border-[#C9A84C] p-5 mb-5 grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          <div className="col-span-2 md:col-span-5 md:max-w-2xl">
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Route</label>
            <p className="text-xs text-[#4a5568] mb-2">Pick the cities you charge between, or leave a city empty to cover the whole country. A city route is used before the country route.</p>
            <RoutePicker value={newRow.route} onChange={(route) => setNewRow({ ...newRow, route })} />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Air (₦/kg)</label>
            <input required type="number" step="0.01" value={newRow.air} onChange={(e) => setNewRow({ ...newRow, air: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="0.00" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Sea (₦/kg)</label>
            <input required type="number" step="0.01" value={newRow.sea} onChange={(e) => setNewRow({ ...newRow, sea: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="0.00" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Express (₦/kg)</label>
            <input type="number" step="0.01" value={newRow.express} onChange={(e) => setNewRow({ ...newRow, express: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="0 = none" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Min. kg</label>
            <input type="number" value={newRow.minKg} onChange={(e) => setNewRow({ ...newRow, minKg: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Doorstep (₦/kg)</label>
            <input type="number" step="0.01" value={newRow.door} onChange={(e) => setNewRow({ ...newRow, door: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="0 = free" />
          </div>
          <div className="col-span-2 md:col-span-5 flex gap-3">
            <button type="submit" className="btn-gold px-6 py-2.5 text-sm rounded-sm">Add Route</button>
            <button type="button" onClick={() => setAdding(false)} className="btn-outline px-6 py-2.5 text-sm rounded-sm">Cancel</button>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#d4cbbf] overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-[#d4cbbf] bg-[#F5F0E8]">
              {headers.map((h) => (
                <th key={h} className="text-left text-[#4a5568] text-xs tracking-widest uppercase px-5 py-3 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rates.map((r) => (
              <tr key={r.id} className="border-b border-[#d4cbbf]/40 hover:bg-[#F5F0E8]/50 transition-colors">
                {editing === r.id ? (
                  <>
                    <td className="px-5 py-3 min-w-[200px]">
                      {isBase
                        ? <RoutePicker compact value={editVals.route ?? ""} onChange={(route) => setEditVals({ ...editVals, route })} />
                        : <span className="text-[#0B1929] font-medium">{r.route}</span>}
                    </td>
                    <td className="px-5 py-3">{priceInput("air", r)}</td>
                    <td className="px-5 py-3">{priceInput("sea", r)}</td>
                    <td className="px-5 py-3">{priceInput("express", r)}</td>
                    {isBase && (
                      <>
                        <td className="px-5 py-3">
                          <input type="number" value={editVals.minKg ?? ""} onChange={(e) => setEditVals({ ...editVals, minKg: e.target.value })} className="w-20 px-2 py-1.5 border border-[#C9A84C] text-sm rounded-sm mono" aria-label="Minimum weight" />
                        </td>
                        <td className="px-5 py-3">
                          <input type="number" step="0.01" value={editVals.door ?? ""} onChange={(e) => setEditVals({ ...editVals, door: e.target.value })} className="w-24 px-2 py-1.5 border border-[#C9A84C] text-sm rounded-sm mono" placeholder="0 = free" aria-label="Doorstep extra per kg" />
                        </td>
                      </>
                    )}
                    <td className="px-5 py-3">
                      <div className="flex gap-2">
                        <button onClick={() => commitEdit(r.id)} className="text-xs px-3 py-1.5 bg-green-500 text-white hover:bg-green-600 transition-colors">Save</button>
                        <button onClick={() => setEditing(null)} className="text-xs px-3 py-1.5 border border-[#d4cbbf] text-[#4a5568] hover:bg-[#F5F0E8] transition-colors">Cancel</button>
                      </div>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-5 py-3 text-[#0B1929] font-medium">{r.route}</td>
                    <td className="px-5 py-3">{cell(r, "air")}</td>
                    <td className="px-5 py-3">{cell(r, "sea")}</td>
                    <td className="px-5 py-3">{cell(r, "express")}</td>
                    {isBase && (
                      <>
                        <td className="px-5 py-3 mono text-[#4a5568]">{r.minKg} kg</td>
                        <td className="px-5 py-3 mono text-[#4a5568]">{r.door ? money(r.door) : "Free"}</td>
                      </>
                    )}
                    <td className="px-5 py-3">
                      <div className="flex gap-2">
                        <button onClick={() => startEdit(r)} className="text-xs px-3 py-1.5 bg-[#0B1929] text-white hover:bg-[#122138] transition-colors">{isBase ? "Edit" : "Set prices"}</button>
                        {isBase && <button onClick={() => handleDelete(r.id)} className="text-xs px-3 py-1.5 border border-red-200 text-red-500 hover:bg-red-50 transition-colors">Delete</button>}
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {err && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 mt-4">{err}</div>}
        {loading && rates.length === 0 && (
          <div className="text-center py-10 text-[#4a5568] text-sm">Loading rates…</div>
        )}
        {!loading && rates.length === 0 && (
          <div className="text-center py-10 text-[#4a5568] text-sm">No rates defined. Add a route above.</div>
        )}
      </div>

      <div className="mt-4 bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-3 text-xs text-[#4a5568]">
        💡 <strong>Note:</strong> Rates are saved as soon as you confirm an edit. When you register a shipment, pick the customer's category and the price per kg comes from that category's list. <strong>Express Courier</strong> is for DHL, FedEx, UPS and similar; leave it empty on routes where you don't offer it. Volumetric weight uses divisor 5000 for air and express, 1000 for sea. <strong>Doorstep extra</strong> is added per chargeable kg (VAT on top) when the customer chooses doorstep delivery.
      </div>
    </div>
  );
}

// ─── Dashboard Stats ──────────────────────────────────────────────────────────

function DashboardStats({ shipments }: { shipments: Shipment[] }) {
  const total = shipments.length;
  const inTransit = shipments.filter((s) => s.status.toLowerCase().includes("transit") || s.status.toLowerCase().includes("departed")).length;
  const delivered = shipments.filter((s) => s.status === "Delivered").length;
  const onHold = shipments.filter((s) => s.status === "On Hold").length;

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
      {[
        { label: "Total Shipments", value: total, color: "text-[#0B1929]" },
        { label: "In Transit", value: inTransit, color: "text-blue-600" },
        { label: "Delivered", value: delivered, color: "text-green-600" },
        { label: "On Hold", value: onHold, color: "text-red-500" },
      ].map((s) => (
        <div key={s.label} className="bg-white border border-[#d4cbbf] p-5">
          <div className={`serif text-3xl font-bold mb-1 ${s.color}`}>{s.value}</div>
          <div className="text-[#4a5568] text-xs tracking-wide uppercase">{s.label}</div>
        </div>
      ))}
    </div>
  );
}

// ─── Reports ──────────────────────────────────────────────────────────────────

function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((v) => {
    const t = String(v ?? "");
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }).join(",")).join("\n");
}

function esc(v: unknown): string {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

type ReportGroup = [string, { count: number; value: number; paid: number }][];

// ─── Income by source ─────────────────────────────────────────────────────────
// Customers are Individual, Business (Corporate) and Courier (Express Courier shipments);
// Agents are counted on their own, whatever service they use.
type IncomeSource = "Individual" | "Business" | "Courier" | "Agent";
const CUSTOMER_SOURCES: IncomeSource[] = ["Individual", "Business", "Courier"];
const INCOME_SOURCES: IncomeSource[] = [...CUSTOMER_SOURCES, "Agent"];
const incomeSource = (s: Shipment): IncomeSource =>
  s.customerType === "agent" ? "Agent" : s.service === "Express Courier" ? "Courier" : s.customerType === "corporate" ? "Business" : "Individual";
/** VAT % included in the shipment's price (older shipments without it were priced with 7.5%). */
const shipmentVatPct = (s: Shipment) => s.vatPercent ?? DEFAULT_VAT;
/** The VAT part of an amount that already includes this shipment's VAT. */
const vatPart = (amount: number, s: Shipment) => { const p = shipmentVatPct(s); return p > 0 ? (amount * p) / (100 + p) : 0; };
type SourceTotals = { count: number; invoiced: number; received: number; vat: number; withVat: number; noVat: number };
const emptyTotals = (): SourceTotals => ({ count: 0, invoiced: 0, received: 0, vat: 0, withVat: 0, noVat: 0 });
function addToTotals(t: SourceTotals, s: Shipment) {
  t.count += 1;
  t.invoiced += s.estimatedPrice || 0;
  const got = s.payment?.status === "paid" ? s.payment.amount || 0 : 0;
  t.received += got;
  t.vat += vatPart(got, s);
  if (shipmentVatPct(s) > 0) t.withVat += 1; else t.noVat += 1;
}
/** Totals for each source, the Customers subtotal and the grand total. Every source is listed, even with no shipments. */
function incomeBySource(rows: Shipment[]) {
  const by = new Map<IncomeSource, SourceTotals>(INCOME_SOURCES.map((k) => [k, emptyTotals()]));
  const customers = emptyTotals(), total = emptyTotals();
  for (const s of rows) {
    const src = incomeSource(s);
    addToTotals(by.get(src)!, s);
    if (src !== "Agent") addToTotals(customers, s);
    addToTotals(total, s);
  }
  return { by, customers, total };
}
type ProfitGroup = [string, { count: number; revenue: number; costs: number }][];

/** Profit figures cover only shipments that have costs entered, so missing costs never inflate profit. */
function profitSummary(rows: Shipment[]) {
  const costed = rows.filter(hasCosts);
  const revenue = costed.reduce((a, s) => a + shipmentRevenue(s), 0);
  const costs = costed.reduce((a, s) => a + shipmentCost(s), 0);
  const group = (key: (s: Shipment) => string): ProfitGroup => {
    const m = new Map<string, { count: number; revenue: number; costs: number }>();
    for (const s of costed) {
      const k = key(s) || "—";
      const g = m.get(k) ?? { count: 0, revenue: 0, costs: 0 };
      g.count += 1; g.revenue += shipmentRevenue(s); g.costs += shipmentCost(s);
      m.set(k, g);
    }
    return [...m.entries()];
  };
  return { costed: costed.length, missing: rows.length - costed.length, revenue, costs, profit: revenue - costs, margin: revenue ? ((revenue - costs) / revenue) * 100 : 0, group };
}

const monthName = (k: string) => (/^\d{4}-\d{2}$/.test(k) ? new Date(k + "-01T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : k);
const countryOfShipment = (s: Shipment) => s.destination.split(",").pop()?.trim() || s.destination;

/** Builds the branded, print-ready report page. "Save as PDF" in the print dialog gives a PDF. */
function buildReportHtml(opts: {
  rows: Shipment[]; from: string; to: string; preparedBy: string; filters: string[];
  byMonth: ReportGroup; byService: ReportGroup; byDestination: ReportGroup; byStatus: ReportGroup;
  includeProfit?: boolean;
}) {
  const { rows, from, to, preparedBy } = opts;
  const naira = (n: number) => "₦" + (n || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = (iso: string) => iso ? new Date(iso + (iso.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
  const period = from || to ? `${from ? day(from) : "Start"} – ${to ? day(to) : "Today"}` : "All time";
  const paid = rows.filter((s) => s.payment?.status === "paid");
  const unpaid = rows.filter((s) => s.payment?.status !== "paid");
  const invoiced = rows.reduce((a, s) => a + (s.estimatedPrice || 0), 0);
  const received = paid.reduce((a, s) => a + (s.payment?.amount || 0), 0);
  const outstanding = unpaid.reduce((a, s) => a + (s.estimatedPrice || 0), 0);
  const weight = rows.reduce((a, s) => a + (Number(s.weight) || 0), 0);
  const delivered = rows.filter((s) => s.status === "Delivered").length;
  const collection = invoiced ? Math.round((received / invoiced) * 100) : 0;
  const avg = rows.length ? invoiced / rows.length : 0;
  const now = Date.now();

  const group = (title: string, label: string, data: ReportGroup) => `
    <h3>${esc(title)}</h3>
    <table><thead><tr><th>${esc(label)}</th><th class="r">Shipments</th><th class="r">Share</th><th class="r">Invoiced</th><th class="r">Received</th></tr></thead>
    <tbody>${data.map(([k, g]) => `<tr><td>${esc(k)}</td><td class="r">${g.count}</td><td class="r">${rows.length ? Math.round((g.count / rows.length) * 100) : 0}%</td><td class="r">${naira(g.value)}</td><td class="r">${naira(g.paid)}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">No data</td></tr>`}</tbody></table>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Hamsy-G Report ${esc(period)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #0B1929; font-size: 11px; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .wrap { max-width: 900px; margin: 0 auto; padding: 24px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #C9A84C; padding-bottom: 14px; }
  .brand { display: flex; gap: 12px; align-items: center; }
  .logo { width: 44px; height: 44px; background: #C9A84C; color: #0B1929; font-weight: 800; font-size: 20px; display: flex; align-items: center; justify-content: center; clip-path: polygon(50% 0%,100% 25%,100% 75%,50% 100%,0% 75%,0% 25%); }
  .name { font-size: 17px; font-weight: 700; } .sub { color: #C9A84C; font-size: 10px; letter-spacing: 2px; text-transform: uppercase; }
  .contact { text-align: right; color: #4a5568; line-height: 1.6; }
  h1 { font-size: 22px; margin: 22px 0 2px; } .meta { color: #4a5568; margin-bottom: 18px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 1.5px; color: #0B1929; border-left: 4px solid #C9A84C; padding-left: 8px; margin: 24px 0 10px; }
  h3 { font-size: 12px; margin: 0 0 6px; color: #4a5568; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .kpi { border: 1px solid #d4cbbf; padding: 10px 12px; background: #faf7f2; }
  .kpi b { display: block; font-size: 16px; margin-bottom: 2px; } .kpi span { color: #4a5568; font-size: 9.5px; text-transform: uppercase; letter-spacing: 1px; }
  .green { color: #15803d; } .red { color: #b91c1c; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  th { background: #0B1929; color: #fff; text-align: left; font-weight: 600; padding: 6px 8px; font-size: 10px; }
  td { padding: 5px 8px; border-bottom: 1px solid #ece5da; } tr:nth-child(even) td { background: #faf7f2; }
  .r { text-align: right; } .muted { color: #8a8f98; }
  tr.subtot td { background: #f1ebe0 !important; font-weight: 600; }
  .summary { line-height: 1.7; }
  footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid #d4cbbf; color: #8a8f98; font-size: 9.5px; display: flex; justify-content: space-between; }
  .toolbar { position: sticky; top: 0; background: #0B1929; padding: 10px; text-align: center; }
  .toolbar button { background: #C9A84C; border: 0; padding: 8px 18px; font-weight: 600; cursor: pointer; }
  .avoid { break-inside: avoid; }
  @media print { .toolbar { display: none; } .wrap { padding: 0; } }
</style></head><body>
<div class="wrap">
<header>
  <div class="brand"><div class="logo">H</div><div><div class="name">Hamsy-G Global Logistics Ltd</div><div class="sub">Global Freight &amp; Forwarding</div></div></div>
  <div class="contact">${esc(getSiteContact().address).replace(/\n/g, "<br>")}<br>${esc(getSiteContact().email)}</div>
</header>
<h1>Shipment &amp; Revenue Report</h1>
<div class="meta">Reporting period: <b>${esc(period)}</b> &nbsp;·&nbsp; Prepared by ${esc(preparedBy)} on ${esc(new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" }))}${opts.filters.length ? `<br>Filtered by: <b>${esc(opts.filters.join(" · "))}</b>` : ""}</div>

<h2>Executive summary</h2>
<div class="kpis">
  <div class="kpi"><b>${rows.length}</b><span>Shipments</span></div>
  <div class="kpi"><b>${weight.toLocaleString("en-NG", { maximumFractionDigits: 1 })} kg</b><span>Total weight</span></div>
  <div class="kpi"><b>${naira(invoiced)}</b><span>Total invoiced</span></div>
  <div class="kpi"><b>${naira(avg)}</b><span>Average per shipment</span></div>
  <div class="kpi"><b class="green">${naira(received)}</b><span>Received (${paid.length})</span></div>
  <div class="kpi"><b class="red">${naira(outstanding)}</b><span>Outstanding (${unpaid.length})</span></div>
  <div class="kpi"><b>${collection}%</b><span>Collection rate</span></div>
  <div class="kpi"><b>${delivered}</b><span>Delivered</span></div>
</div>
<p class="summary">During this period Hamsy-G registered <b>${rows.length}</b> shipment${rows.length === 1 ? "" : "s"} weighing <b>${weight.toLocaleString("en-NG", { maximumFractionDigits: 1 })} kg</b>, with a total invoiced value of <b>${naira(invoiced)}</b>. <b>${naira(received)}</b> has been received (${collection}% of invoiced value), and <b>${naira(outstanding)}</b> across ${unpaid.length} shipment${unpaid.length === 1 ? "" : "s"} is still outstanding.${opts.byDestination[0] ? ` The leading destination was <b>${esc(opts.byDestination[0][0])}</b> with ${opts.byDestination[0][1].count} shipment${opts.byDestination[0][1].count === 1 ? "" : "s"}.` : ""}</p>

${(() => {
  const inc = incomeBySource(rows);
  const line = (label: string, t: SourceTotals, cls = "") => `<tr class="${cls}"><td>${label}</td><td class="r">${t.count}</td><td class="r">${naira(t.invoiced)}</td><td class="r">${naira(t.received)}</td><td class="r">${naira(t.vat)}</td><td class="r">${naira(t.received - t.vat)}</td><td class="r">${t.withVat} / ${t.noVat}</td></tr>`;
  return `<h2>Income by source</h2>
<table class="avoid"><thead><tr><th>Source</th><th class="r">Shipments</th><th class="r">Invoiced</th><th class="r">Received</th><th class="r">VAT in received</th><th class="r">Received excl. VAT</th><th class="r">With / without VAT</th></tr></thead><tbody>
<tr><td colspan="7" class="muted"><b>Customers</b></td></tr>
${CUSTOMER_SOURCES.map((k) => line("&nbsp;&nbsp;" + k, inc.by.get(k)!)).join("")}
${line("Customers subtotal", inc.customers, "subtot")}
${line("<b>Agents</b>", inc.by.get("Agent")!)}
${line("Total", inc.total, "subtot")}
</tbody></table>
<p class="muted">Courier means Express Courier shipments (DHL and others) for customers; agents are counted under Agents whatever service they use. "With / without VAT" counts shipments whose price included VAT, and those that didn't.</p>`;
})()}

<h2>Performance breakdown</h2>
<div class="avoid">${group("By month", "Month", opts.byMonth.map(([k, g]) => [/^\d{4}-\d{2}$/.test(k) ? new Date(k + "-01T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : k, g] as ReportGroup[number]))}</div>
<div class="grid2"><div class="avoid">${group("By service", "Service", opts.byService)}</div><div class="avoid">${group("By status", "Status", opts.byStatus)}</div></div>
<div class="avoid">${group("By destination country", "Country", opts.byDestination)}</div>

${opts.includeProfit ? (() => {
  const ps = profitSummary(rows);
  const pg = (title: string, label: string, data: ProfitGroup) => `
    <h3>${esc(title)}</h3>
    <table><thead><tr><th>${esc(label)}</th><th class="r">Shipments</th><th class="r">Revenue</th><th class="r">Costs</th><th class="r">Profit</th><th class="r">Margin</th></tr></thead>
    <tbody>${data.map(([k, g]) => `<tr><td>${esc(k)}</td><td class="r">${g.count}</td><td class="r">${naira(g.revenue)}</td><td class="r">${naira(g.costs)}</td><td class="r ${g.revenue - g.costs >= 0 ? "green" : "red"}">${naira(g.revenue - g.costs)}</td><td class="r">${g.revenue ? Math.round(((g.revenue - g.costs) / g.revenue) * 100) : 0}%</td></tr>`).join("") || `<tr><td colspan="6" class="muted">No shipments with costs entered.</td></tr>`}</tbody></table>`;
  return `<h2>Costs &amp; profit</h2>
<div class="kpis">
  <div class="kpi"><b>${naira(ps.revenue)}</b><span>Revenue</span></div>
  <div class="kpi"><b class="red">${naira(ps.costs)}</b><span>Costs</span></div>
  <div class="kpi"><b class="${ps.profit >= 0 ? "green" : "red"}">${naira(ps.profit)}</b><span>Profit</span></div>
  <div class="kpi"><b>${ps.margin.toFixed(1)}%</b><span>Margin</span></div>
</div>
<p class="summary">Based on ${ps.costed} shipment${ps.costed === 1 ? "" : "s"} with costs entered.${ps.missing ? ` <b>${ps.missing}</b> shipment${ps.missing === 1 ? " has" : "s have"} no costs entered and ${ps.missing === 1 ? "is" : "are"} left out of these figures.` : ""} Revenue is the amount paid, or the invoice estimate where unpaid.</p>
<div class="avoid">${pg("Profit by month", "Month", ps.group((s) => (s.createdAt || "").slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0])).map(([k, g]) => [monthName(k), g]))}</div>
<div class="grid2"><div class="avoid">${pg("Profit by service", "Service", ps.group((s) => s.service))}</div><div class="avoid">${pg("Profit by destination", "Country", ps.group(countryOfShipment).sort((a, b) => b[1].revenue - b[1].costs - (a[1].revenue - a[1].costs)))}</div></div>`;
})() : ""}

<h2>Outstanding payments</h2>
<table><thead><tr><th>Reference</th><th>Customer</th><th>Destination</th><th>Registered</th><th class="r">Days open</th><th class="r">Amount due</th></tr></thead><tbody>
${unpaid.map((s) => `<tr><td>${esc(s.ref)}</td><td>${esc(s.clientName)}<div class="muted">${esc(s.clientEmail)}</div></td><td>${esc(s.destination)}</td><td>${esc(day((s.createdAt || "").slice(0, 10)))}</td><td class="r">${s.createdAt ? Math.max(0, Math.floor((now - new Date(s.createdAt).getTime()) / 86400000)) : ""}</td><td class="r">${naira(s.estimatedPrice)}</td></tr>`).join("") || `<tr><td colspan="6" class="muted">No outstanding payments. 🎉</td></tr>`}
${unpaid.length ? `<tr><td colspan="5"><b>Total outstanding</b></td><td class="r"><b>${naira(outstanding)}</b></td></tr>` : ""}
</tbody></table>

<h2>Shipment register</h2>
<table><thead><tr><th>Reference</th><th>Date</th><th>Customer</th><th>Route</th><th>Service</th><th class="r">Weight</th><th>Status</th><th class="r">Value</th><th>Payment</th></tr></thead><tbody>
${rows.map((s) => `<tr><td>${esc(s.ref)}</td><td>${esc(day((s.createdAt || "").slice(0, 10)))}</td><td>${esc(s.clientName)}</td><td>${esc(s.origin)} → ${esc(s.destination)}</td><td>${esc(s.service)}</td><td class="r">${esc(s.weight)} kg</td><td>${esc(s.status)}</td><td class="r">${naira(s.estimatedPrice)}</td><td class="${s.payment?.status === "paid" ? "green" : "red"}">${s.payment?.status === "paid" ? "Paid" : "Unpaid"}</td></tr>`).join("") || `<tr><td colspan="9" class="muted">No shipments in this period.</td></tr>`}
</tbody></table>

<footer><span>Hamsy-G Global Logistics Ltd · Confidential — for internal use</span><span>Generated from the Hamsy-G Admin Portal</span></footer>
</div></body></html>`;

  return html;
}

/** Finance Dashboard: money in, money owed, VAT, costs and profit. Separate from Reports. */
function FinanceDashboard({ shipments }: { shipments: Shipment[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";
  const yearStart = today.slice(0, 4) + "-01-01";
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const inRange = (iso?: string) => { const d = (iso || "").slice(0, 10); return (!from || d >= from) && (!to || d <= to); };
  const isPaid = (s: Shipment) => s.payment?.status === "paid";

  const booked = shipments.filter((s) => inRange(s.createdAt));
  const payments = shipments.filter((s) => isPaid(s) && inRange(s.payment!.paidAt || s.createdAt))
    .sort((a, b) => (b.payment!.paidAt || "").localeCompare(a.payment!.paidAt || ""));
  const invoiced = booked.reduce((a, s) => a + shipmentRevenue(s), 0);
  const received = payments.reduce((a, s) => a + (s.payment!.amount || 0), 0);
  const vatCollected = payments.reduce((a, s) => a + vatPart(s.payment!.amount || 0, s), 0);
  const costs = booked.reduce((a, s) => a + shipmentCost(s), 0);
  const withCosts = booked.filter(hasCosts);
  const profit = withCosts.reduce((a, s) => a + shipmentRevenue(s) - shipmentCost(s), 0);
  // Outstanding is everything still unpaid, whatever the period, oldest first.
  const ageDays = (s: Shipment) => Math.max(0, Math.floor((Date.now() - new Date(s.createdAt || Date.now()).getTime()) / 86400000));
  const owed = shipments.filter((s) => !isPaid(s) && (s.estimatedPrice || 0) > 0).sort((a, b) => ageDays(b) - ageDays(a));
  const owedTotal = owed.reduce((a, s) => a + (s.estimatedPrice || 0), 0);
  const overdue = owed.filter((s) => ageDays(s) > 30);
  const collectionRate = invoiced > 0 ? Math.round((booked.filter(isPaid).reduce((a, s) => a + (s.payment!.amount || 0), 0) / invoiced) * 100) : 0;

  const online = payments.filter((s) => s.payment!.method === "paystack").reduce((a, s) => a + (s.payment!.amount || 0), 0);
  const offline = received - online;

  // Last 6 months, invoiced vs received.
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return d.toISOString().slice(0, 7); });
  const monthly = months.map((m) => ({
    m,
    inv: shipments.filter((s) => (s.createdAt || "").startsWith(m)).reduce((a, s) => a + shipmentRevenue(s), 0),
    rec: shipments.filter((s) => isPaid(s) && (s.payment!.paidAt || s.createdAt || "").startsWith(m)).reduce((a, s) => a + (s.payment!.amount || 0), 0),
  }));
  const peak = Math.max(1, ...monthly.flatMap((x) => [x.inv, x.rec]));
  const monthName = (m: string) => new Date(m + "-01T00:00:00").toLocaleString("en-GB", { month: "short" });

  const downloadOwed = () => {
    const csv = toCsv([
      ["Reference", "Booked", "Customer", "Phone", "Email", "Service", "Amount due (NGN)", "Days outstanding"],
      ...owed.map((s) => [s.ref, (s.createdAt || "").slice(0, 10), s.clientName, s.clientPhone, s.clientEmail, s.service, Math.round(s.estimatedPrice || 0), ageDays(s)]),
    ]);
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `hamsy-g-outstanding-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const Tile = ({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "good" | "bad" }) => (
    <div className="bg-white border border-[#d4cbbf] p-4">
      <div className="text-[11px] tracking-widest uppercase text-[#4a5568]">{label}</div>
      <div className={`mt-1 text-base sm:text-xl font-semibold mono break-words ${tone === "good" ? "text-green-700" : tone === "bad" ? "text-red-700" : "text-[#0B1929]"}`}>{value}</div>
      {note && <div className="mt-1 text-xs text-[#4a5568]">{note}</div>}
    </div>
  );
  const btn = "border border-[#d4cbbf] bg-white px-3 py-2 hover:border-[#C9A84C]";
  const panelHead = "px-5 py-3 border-b border-[#d4cbbf] text-[#C9A84C] text-xs tracking-widest uppercase";

  return (
    <div>
      <div className="flex flex-wrap items-end gap-4 mb-6">
        <label className="text-xs text-[#4a5568]">From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]" />
        </label>
        <label className="text-xs text-[#4a5568]">To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]" />
        </label>
        <div className="flex flex-wrap gap-2 text-xs">
          <button onClick={() => { setFrom(today); setTo(today); }} className={btn}>Today</button>
          <button onClick={() => { setFrom(monthStart); setTo(today); }} className={btn}>This month</button>
          <button onClick={() => { setFrom(yearStart); setTo(today); }} className={btn}>This year</button>
          <button onClick={() => { setFrom(""); setTo(""); }} className={btn}>All time</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        <Tile label="Money received" value={fmt(received)} note={`${payments.length} payment${payments.length === 1 ? "" : "s"} in this period`} tone="good" />
        <Tile label="Invoiced" value={fmt(invoiced)} note={`${booked.length} shipment${booked.length === 1 ? "" : "s"} booked · ${collectionRate}% collected`} />
        <Tile label="Outstanding (all time)" value={fmt(owedTotal)} note={`${owed.length} unpaid · ${overdue.length} over 30 days`} tone={owedTotal > 0 ? "bad" : undefined} />
        <Tile label="VAT collected" value={fmt(vatCollected)} note="Inside money received" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Tile label="Costs" value={fmt(costs)} note={`Entered on ${withCosts.length} of ${booked.length} shipments`} />
        <Tile label="Profit" value={fmt(profit)} note="Shipments with costs entered" tone={profit >= 0 ? "good" : "bad"} />
        <Tile label="Paid online" value={fmt(online)} note="Paystack" />
        <Tile label="Paid offline" value={fmt(offline)} note="Bank transfer or cash" />
      </div>

      <div className="grid lg:grid-cols-[3fr_2fr] gap-6 mb-6">
        <div className="bg-white border border-[#d4cbbf]">
          <div className={panelHead}>Last 6 months · invoiced vs received</div>
          <div className="px-5 pt-4 pb-3">
            <div className="flex items-end gap-3 h-40">
              {monthly.map((x) => (
                <div key={x.m} className="flex-1 flex items-end justify-center gap-1 h-full" title={`${monthName(x.m)}: invoiced ${fmt(x.inv)}, received ${fmt(x.rec)}`}>
                  <div className="w-1/3 bg-[#0B1929]" style={{ height: `${(x.inv / peak) * 100}%`, minHeight: x.inv ? 2 : 0 }} />
                  <div className="w-1/3 bg-[#C9A84C]" style={{ height: `${(x.rec / peak) * 100}%`, minHeight: x.rec ? 2 : 0 }} />
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-1">{monthly.map((x) => <div key={x.m} className="flex-1 text-center text-xs text-[#4a5568]">{monthName(x.m)}</div>)}</div>
            <div className="flex gap-4 mt-3 text-xs text-[#4a5568]">
              <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 bg-[#0B1929]" /> Invoiced</span>
              <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 bg-[#C9A84C]" /> Received</span>
            </div>
          </div>
        </div>
        <div className="bg-white border border-[#d4cbbf]">
          <div className={panelHead}>Recent payments</div>
          {payments.length === 0 ? (
            <div className="px-5 py-6 text-sm text-[#4a5568]">No payments in this period.</div>
          ) : (
            <ul className="divide-y divide-[#f0ebe3] max-h-64 overflow-y-auto">
              {payments.slice(0, 12).map((s) => (
                <li key={s.ref} className="px-5 py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="text-[#0B1929] truncate">{s.clientName || "—"}</div>
                    <div className="text-xs text-[#4a5568] mono">{(s.payment!.paidAt || "").slice(0, 10)} · {s.ref} · {s.payment!.method === "paystack" ? "Online" : "Offline"}</div>
                  </div>
                  <div className="mono text-green-700 whitespace-nowrap">{fmt(s.payment!.amount || 0)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="bg-white border border-[#d4cbbf]">
        <div className={`${panelHead} flex items-center justify-between gap-3`}>
          <span>Money owed · unpaid invoices</span>
          <button onClick={downloadOwed} disabled={owed.length === 0} className="normal-case tracking-normal text-[#0B1929] border border-[#0B1929] px-3 py-1 rounded-sm disabled:opacity-50">⬇ Excel (CSV)</button>
        </div>
        {owed.length === 0 ? (
          <div className="px-5 py-6 text-sm text-[#4a5568]">Nothing outstanding. Every invoice is paid.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[#4a5568] text-xs">
                  <th className="px-5 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 font-medium">Reference</th>
                  <th className="px-3 py-2 font-medium">Booked</th>
                  <th className="px-3 py-2 font-medium text-right">Days</th>
                  <th className="px-5 py-2 font-medium text-right">Amount due</th>
                </tr>
              </thead>
              <tbody>
                {owed.slice(0, 50).map((s) => (
                  <tr key={s.ref} className="border-t border-[#f0ebe3]">
                    <td className="px-5 py-2 text-[#0B1929]">{s.clientName || "—"}<div className="text-xs text-[#4a5568]">{s.clientPhone}</div></td>
                    <td className="px-3 py-2 mono">{s.ref}</td>
                    <td className="px-3 py-2 mono">{(s.createdAt || "").slice(0, 10)}</td>
                    <td className={`px-3 py-2 text-right mono ${ageDays(s) > 30 ? "text-red-700 font-semibold" : ""}`}>{ageDays(s)}</td>
                    <td className="px-5 py-2 text-right mono">{fmt(s.estimatedPrice || 0)}</td>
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

function ReportsView({ shipments, preparedBy, showProfit = false }: { shipments: Shipment[]; preparedBy: string; showProfit?: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [service, setService] = useState("");
  const [status, setStatus] = useState("");
  const [country, setCountry] = useState("");
  const [payState, setPayState] = useState("");
  const [source, setSource] = useState("");
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const previewFrame = useRef<HTMLIFrameElement>(null);

  const countryOf = (s: Shipment) => s.destination.split(",").pop()?.trim() || s.destination;
  const countries = [...new Set(shipments.map(countryOf))].filter(Boolean).sort();
  const statuses = [...new Set([...STATUS_OPTIONS, ...shipments.map((s) => s.status)])];
  const q = search.trim().toLowerCase();

  const rows = shipments.filter((s) => {
    const d = (s.createdAt || "").slice(0, 10);
    const isPaid = s.payment?.status === "paid";
    return (!from || d >= from) && (!to || d <= to)
      && (!service || s.service === service)
      && (!status || s.status === status)
      && (!country || countryOf(s) === country)
      && (!payState || (payState === "paid" ? isPaid : !isPaid))
      && (!source || (source === "Customers" ? incomeSource(s) !== "Agent" : incomeSource(s) === source))
      && (!q || [s.ref, s.clientName, s.clientEmail, s.clientPhone].some((v) => (v || "").toLowerCase().includes(q)));
  });
  const activeFilters = [
    service, status, country, source,
    payState === "paid" ? "Paid only" : payState === "unpaid" ? "Unpaid only" : "",
    q ? `Search “${search.trim()}”` : "",
  ].filter(Boolean);
  const clearFilters = () => { setService(""); setStatus(""); setCountry(""); setPayState(""); setSource(""); setSearch(""); };
  const paid = rows.filter((s) => s.payment?.status === "paid");
  const paidTotal = paid.reduce((a, s) => a + (s.payment?.amount || 0), 0);
  const unpaid = rows.filter((s) => s.payment?.status !== "paid");
  const unpaidTotal = unpaid.reduce((a, s) => a + (s.estimatedPrice || 0), 0);
  const weight = rows.reduce((a, s) => a + (Number(s.weight) || 0), 0);

  const group = (key: (s: Shipment) => string) => {
    const m = new Map<string, { count: number; value: number; paid: number }>();
    for (const s of rows) {
      const k = key(s) || "—";
      const g = m.get(k) ?? { count: 0, value: 0, paid: 0 };
      g.count += 1;
      g.value += s.estimatedPrice || 0;
      if (s.payment?.status === "paid") g.paid += s.payment.amount || 0;
      m.set(k, g);
    }
    return [...m.entries()].sort((a, b) => b[1].count - a[1].count);
  };
  const byService = group((s) => s.service);
  const byStatus = group((s) => s.status);
  const byDestination = group(countryOf);
  const byMonth = group((s) => (s.createdAt || "").slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0]));

  const download = () => {
    const csv = toCsv([
      ["Reference", "Date", "Customer", "Email", "Phone", "Origin", "Destination", "Service", "Weight (kg)", "Quantity", "Status", "Estimated price (NGN)", "Payment", "Amount paid (NGN)", "Paid on", "Payment method", "Delivery option", "Extra services",
        "Income source", "Customer category", "VAT %", "VAT in amount paid (NGN)", "Amount paid excl. VAT (NGN)",
        ...(showProfit ? ["Revenue (NGN)", "Costs (NGN)", "Profit (NGN)", "Cost details"] : [])],
      ...rows.map((s) => [
        s.ref, (s.createdAt || "").slice(0, 10), s.clientName, s.clientEmail, s.clientPhone, s.origin, s.destination, s.service,
        s.weight, s.quantity, s.status, Math.round(s.estimatedPrice || 0),
        s.payment?.status === "paid" ? "Paid" : "Unpaid", s.payment ? Math.round(s.payment.amount) : "",
        s.payment?.paidAt ? s.payment.paidAt.slice(0, 10) : "", s.payment?.method ?? "",
        s.receiveBy ? RECEIVE_LABEL[s.receiveBy] : "", (s.addOns ?? []).map((a) => ADDON_LABEL[a]).join("; "),
        incomeSource(s), customerTypeLabel(s.customerType), shipmentVatPct(s),
        s.payment?.status === "paid" ? Math.round(vatPart(s.payment.amount || 0, s) * 100) / 100 : "",
        s.payment?.status === "paid" ? Math.round(((s.payment.amount || 0) - vatPart(s.payment.amount || 0, s)) * 100) / 100 : "",
        ...(showProfit
          ? hasCosts(s)
            ? [Math.round(shipmentRevenue(s)), shipmentCost(s), Math.round(shipmentRevenue(s) - shipmentCost(s)), (s.costs ?? []).map((c) => `${c.label}: ${c.amount}`).join("; ")]
            : [Math.round(shipmentRevenue(s)), "", "", "Costs not entered"]
          : []),
      ]),
    ]);
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `hamsy-g-shipments-${from || "start"}-to-${to || today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const Table = ({ title, data }: { title: string; data: [string, { count: number; value: number; paid: number }][] }) => (
    <div className="bg-white border border-[#d4cbbf]">
      <div className="px-5 py-3 border-b border-[#d4cbbf] text-[#C9A84C] text-xs tracking-widest uppercase">{title}</div>
      {data.length === 0 ? (
        <div className="px-5 py-6 text-sm text-[#4a5568]">No shipments in this period.</div>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[#4a5568] text-xs">
              <th className="px-5 py-2 font-medium"></th>
              <th className="px-3 py-2 font-medium text-right">Shipments</th>
              <th className="px-3 py-2 font-medium text-right">Invoiced</th>
              <th className="px-5 py-2 font-medium text-right">Paid</th>
            </tr>
          </thead>
          <tbody>
            {data.map(([k, g]) => (
              <tr key={k} className="border-t border-[#f0ebe3]">
                <td className="px-5 py-2 text-[#0B1929]">{k}</td>
                <td className="px-3 py-2 text-right mono">{g.count}</td>
                <td className="px-3 py-2 text-right mono">{fmt(g.value)}</td>
                <td className="px-5 py-2 text-right mono text-green-700">{fmt(g.paid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end gap-4 mb-6">
        <label className="text-xs text-[#4a5568]">From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]" />
        </label>
        <label className="text-xs text-[#4a5568]">To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]" />
        </label>
        <div className="flex gap-2 text-xs">
          <button onClick={() => { setFrom(monthStart); setTo(today); }} className="border border-[#d4cbbf] bg-white px-3 py-2 hover:border-[#C9A84C]">This month</button>
          <button onClick={() => { setFrom(today.slice(0, 4) + "-01-01"); setTo(today); }} className="border border-[#d4cbbf] bg-white px-3 py-2 hover:border-[#C9A84C]">This year</button>
          <button onClick={() => { setFrom(""); setTo(""); }} className="border border-[#d4cbbf] bg-white px-3 py-2 hover:border-[#C9A84C]">All time</button>
        </div>
        <div className="flex gap-2 ml-auto">
          <button onClick={() => setPreview(buildReportHtml({ rows, from, to, preparedBy, filters: activeFilters, byMonth, byService, byDestination, byStatus, includeProfit: showProfit }))} className="btn-gold px-5 py-2.5 text-sm rounded-sm">👁 Preview Report</button>
          <button onClick={download} disabled={rows.length === 0} className="border border-[#0B1929] text-[#0B1929] bg-white px-5 py-2.5 text-sm rounded-sm disabled:opacity-50">⬇ Excel (CSV)</button>
        </div>
      </div>

      <div className="bg-white border border-[#d4cbbf] p-4 mb-6 flex flex-wrap items-end gap-4">
        <label className="text-xs text-[#4a5568]">Service
          <select value={service} onChange={(e) => setService(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]">
            <option value="">All services</option>{SERVICE_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#4a5568]">Status
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]">
            <option value="">All statuses</option>{statuses.map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#4a5568]">Destination country
          <select value={country} onChange={(e) => setCountry(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]">
            <option value="">All countries</option>{countries.map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#4a5568]">Payment
          <select value={payState} onChange={(e) => setPayState(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]">
            <option value="">Paid and unpaid</option><option value="paid">Paid only</option><option value="unpaid">Unpaid only</option>
          </select>
        </label>
        <label className="text-xs text-[#4a5568]">Income source
          <select value={source} onChange={(e) => setSource(e.target.value)} className="block mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]">
            <option value="">All sources</option>
            <option value="Customers">All customers</option>
            {INCOME_SOURCES.map((k) => <option key={k} value={k}>{k === "Agent" ? "Agents" : `Customers: ${k}`}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#4a5568] flex-1 min-w-[180px]">Customer or reference
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email, phone or HGG-…" className="block w-full mt-1 border border-[#d4cbbf] bg-white px-3 py-2 text-sm text-[#0B1929]" />
        </label>
        {activeFilters.length > 0 && <button onClick={clearFilters} className="text-xs text-[#C9A84C] hover:underline pb-2.5">Clear filters</button>}
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex flex-col" role="dialog" aria-label="Report preview">
          <div className="bg-[#0B1929] px-4 py-3 flex items-center gap-3">
            <div className="text-white text-sm font-semibold mr-auto">Report preview · {rows.length} shipment{rows.length === 1 ? "" : "s"}</div>
            <button onClick={() => previewFrame.current?.contentWindow?.print()} className="btn-gold px-4 py-2 text-sm rounded-sm">🖨 Print / Save as PDF</button>
            <button onClick={() => setPreview(null)} className="border border-white/30 text-white px-4 py-2 text-sm rounded-sm hover:bg-white/10">Close</button>
          </div>
          <div className="flex-1 overflow-hidden p-4">
            <iframe ref={previewFrame} title="Report preview" srcDoc={preview} className="w-full h-full bg-white shadow-xl max-w-[1000px] mx-auto block" />
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        {[
          { label: "Shipments", value: String(rows.length) },
          { label: "Total Weight", value: `${weight.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg` },
          { label: `Paid (${paid.length})`, value: fmt(paidTotal), color: "text-green-700" },
          { label: `Unpaid (${unpaid.length})`, value: fmt(unpaidTotal), color: "text-red-500" },
          { label: "Delivered", value: String(rows.filter((s) => s.status === "Delivered").length) },
        ].map((c) => (
          <div key={c.label} className="bg-white border border-[#d4cbbf] p-5">
            <div className={`serif text-2xl font-bold mb-1 ${c.color ?? "text-[#0B1929]"}`}>{c.value}</div>
            <div className="text-[#4a5568] text-xs tracking-wide uppercase">{c.label}</div>
          </div>
        ))}
      </div>

      {showProfit && (() => {
        const ps = profitSummary(rows);
        const months = ps.group((s) => (s.createdAt || "").slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0]));
        return (
          <div className="bg-white border border-[#d4cbbf] mb-6">
            <div className="px-5 py-3 border-b border-[#d4cbbf] flex flex-wrap justify-between gap-2">
              <span className="text-[#C9A84C] text-xs tracking-widest uppercase">Costs &amp; profit <span className="text-[#4a5568] normal-case tracking-normal">· 🔒 owners and finance only</span></span>
              {ps.missing > 0 && <span className="text-xs text-[#9a7b2e]">{ps.missing} shipment{ps.missing === 1 ? " has" : "s have"} no costs entered and {ps.missing === 1 ? "is" : "are"} left out</span>}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-5">
              {[
                { label: "Revenue", value: fmt(ps.revenue), color: "text-[#0B1929]" },
                { label: "Costs", value: fmt(ps.costs), color: "text-red-600" },
                { label: "Profit", value: fmt(ps.profit), color: ps.profit >= 0 ? "text-green-700" : "text-red-600" },
                { label: "Margin", value: `${ps.margin.toFixed(1)}%`, color: "text-[#0B1929]" },
              ].map((k) => (
                <div key={k.label} className="border border-[#d4cbbf] p-4">
                  <div className={`serif text-2xl font-bold mb-1 ${k.color}`}>{k.value}</div>
                  <div className="text-[#4a5568] text-xs tracking-wide uppercase">{k.label}</div>
                </div>
              ))}
            </div>
            {months.length > 0 && (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[#4a5568] text-xs">
                  <th className="px-5 py-2 font-medium">Month</th><th className="px-3 py-2 font-medium text-right">Shipments</th>
                  <th className="px-3 py-2 font-medium text-right">Revenue</th><th className="px-3 py-2 font-medium text-right">Costs</th>
                  <th className="px-3 py-2 font-medium text-right">Profit</th><th className="px-5 py-2 font-medium text-right">Margin</th>
                </tr></thead>
                <tbody>
                  {months.map(([k, g]) => (
                    <tr key={k} className="border-t border-[#f0ebe3]">
                      <td className="px-5 py-2">{monthName(k)}</td>
                      <td className="px-3 py-2 text-right mono">{g.count}</td>
                      <td className="px-3 py-2 text-right mono">{fmt(g.revenue)}</td>
                      <td className="px-3 py-2 text-right mono text-red-600">{fmt(g.costs)}</td>
                      <td className={`px-3 py-2 text-right mono ${g.revenue - g.costs >= 0 ? "text-green-700" : "text-red-600"}`}>{fmt(g.revenue - g.costs)}</td>
                      <td className="px-5 py-2 text-right mono">{g.revenue ? Math.round(((g.revenue - g.costs) / g.revenue) * 100) : 0}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })()}

      <IncomeSourceTable rows={rows} />

      <div className="grid md:grid-cols-2 gap-6">
        <Table title="By month" data={byMonth} />
        <Table title="By service" data={byService} />
        <Table title="By destination country" data={byDestination} />
        <Table title="By status" data={byStatus} />
      </div>
      <p className="text-xs text-[#4a5568] mt-4">Dates are when each shipment was registered. "Paid" is the amount actually received; "Unpaid" is the estimated price of shipments not yet paid.</p>
    </div>
  );
}

function IncomeSourceTable({ rows }: { rows: Shipment[] }) {
  const inc = incomeBySource(rows);
  const Row = ({ label, t, strong, indent }: { label: string; t: SourceTotals; strong?: boolean; indent?: boolean }) => (
    <tr className={`border-t border-[#f0ebe3] ${strong ? "bg-[#faf7f1] font-semibold" : ""}`}>
      <td className={`py-2 text-[#0B1929] ${indent ? "pl-9 pr-3" : "px-5"}`}>{label}</td>
      <td className="px-3 py-2 text-right mono">{t.count}</td>
      <td className="px-3 py-2 text-right mono">{fmt(t.invoiced)}</td>
      <td className="px-3 py-2 text-right mono text-green-700">{fmt(t.received)}</td>
      <td className="px-3 py-2 text-right mono">{fmt(t.vat)}</td>
      <td className="px-3 py-2 text-right mono">{fmt(t.received - t.vat)}</td>
      <td className="px-5 py-2 text-right mono whitespace-nowrap">{t.withVat} / {t.noVat}</td>
    </tr>
  );
  return (
    <div className="bg-white border border-[#d4cbbf] mb-6">
      <div className="px-5 py-3 border-b border-[#d4cbbf] flex flex-wrap justify-between gap-2">
        <span className="text-[#C9A84C] text-xs tracking-widest uppercase">Income by source</span>
        <span className="text-xs text-[#4a5568]">VAT received: <strong className="text-[#0B1929] mono">{fmt(inc.total.vat)}</strong></span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="text-left text-[#4a5568] text-xs">
              <th className="px-5 py-2 font-medium">Source</th>
              <th className="px-3 py-2 font-medium text-right">Shipments</th>
              <th className="px-3 py-2 font-medium text-right">Invoiced</th>
              <th className="px-3 py-2 font-medium text-right">Received</th>
              <th className="px-3 py-2 font-medium text-right">VAT in received</th>
              <th className="px-3 py-2 font-medium text-right">Received excl. VAT</th>
              <th className="px-5 py-2 font-medium text-right">With / without VAT</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-[#f0ebe3]"><td colSpan={7} className="px-5 pt-3 pb-1 text-xs uppercase tracking-wide text-[#4a5568]">Customers</td></tr>
            {CUSTOMER_SOURCES.map((k) => <Row key={k} label={k} t={inc.by.get(k)!} indent />)}
            <Row label="Customers subtotal" t={inc.customers} strong />
            <Row label="Agents" t={inc.by.get("Agent")!} />
            <Row label="Total" t={inc.total} strong />
          </tbody>
        </table>
      </div>
      <p className="px-5 py-3 text-xs text-[#4a5568] border-t border-[#f0ebe3]">Courier means Express Courier shipments for customers. Agents are counted under Agents whatever service they use. "With / without VAT" counts shipments whose price included VAT, and those that didn't.</p>
    </div>
  );
}

// ─── Change My Password ──────────────────────────────────────────────────────

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== confirm) { setErr("New passwords don't match."); return; }
    setBusy(true);
    setErr("");
    try {
      await changeMyPassword(current, next);
      setDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not change password.");
    } finally {
      setBusy(false);
    }
  };

  const input = "w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm";
  return (
    <div className="fixed inset-0 z-[200] bg-[#0B1929]/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <div className="serif text-lg text-[#0B1929]">Change My Password</div>
          <button onClick={onClose} className="text-2xl text-[#4a5568] leading-none">&times;</button>
        </div>
        {done ? (
          <div className="text-center py-4">
            <p className="text-[#0B1929] text-sm mb-1 font-medium">Password changed.</p>
            <p className="text-[#4a5568] text-xs mb-5">You've been signed out on any other devices.</p>
            <button onClick={onClose} className="btn-gold px-6 py-2.5 text-sm rounded-sm">Done</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <input required type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={input} placeholder="Current password" />
            <input required type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className={input} placeholder="New password (min. 8 characters)" />
            <input required type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} placeholder="Confirm new password" />
            {err && <p className="text-red-500 text-xs">{err}</p>}
            <button type="submit" disabled={busy} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">{busy ? "Saving…" : "Change Password"}</button>
          </form>
        )}
      </div>
    </div>
  );
}

// ─── Staff Manager (owners only) ─────────────────────────────────────────────

function fmtDateTime(iso?: string) {
  if (!iso) return "Never";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function StaffManager({ me }: { me: StaffUser }) {
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", username: "", password: "", role: "staff" as Role });
  const [busy, setBusy] = useState(false);
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    loadStaff()
      .then((l) => { setStaff(l); setErr(""); })
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load staff."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setErr("");
    setNotice("");
    try {
      await fn();
      setNotice(success);
      refresh();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => createStaff({ ...form, username: form.username.trim().toLowerCase() }), `Account created for ${form.name}. Give them their username and password.`);
    if (ok) { setForm({ name: "", username: "", password: "", role: "staff" }); setAdding(false); }
  };

  const input = "w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm";

  return (
    <div>
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="serif text-3xl text-[#0B1929]">Staff Accounts</h1>
          <p className="text-[#4a5568] text-sm mt-1">Each person signs in with their own username and password.</p>
        </div>
        <button onClick={() => setAdding(!adding)} className="btn-gold px-5 py-2.5 text-sm rounded-sm">
          {adding ? "Cancel" : "+ Add Staff"}
        </button>
      </div>

      {adding && (
        <form onSubmit={handleAdd} className="bg-white border border-[#C9A84C] p-5 mb-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div className="md:col-span-1">
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Full Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} placeholder="e.g. Amaka Obi" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Username *</label>
            <input required autoCapitalize="none" pattern="[a-zA-Z0-9._\-]{3,32}" title="3–32 letters, numbers, dot, dash or underscore" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className={`${input} mono`} placeholder="amaka" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Password *</label>
            <input required minLength={8} type="text" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={`${input} mono`} placeholder="min. 8 characters" />
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Role</label>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className={`${input} bg-white`}>
              <option value="staff">Admin (day-to-day work)</option>
              <option value="finance">Finance (finance dashboard only)</option>
              <option value="owner">Owner (full access)</option>
            </select>
          </div>
          <button type="submit" disabled={busy} className="btn-gold px-6 py-2.5 text-sm rounded-sm disabled:opacity-60">Create Account</button>
        </form>
      )}

      {notice && <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 mb-4">{notice}</div>}
      {err && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 mb-4">{err}</div>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-[#d4cbbf] text-left text-xs text-[#4a5568] uppercase tracking-wide">
              <th className="pb-3 pr-3 font-medium">Name</th>
              <th className="pb-3 pr-3 font-medium">Username</th>
              <th className="pb-3 pr-3 font-medium">Role</th>
              <th className="pb-3 pr-3 font-medium">Status</th>
              <th className="pb-3 pr-3 font-medium">Last Sign-In</th>
              <th className="pb-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((a) => {
              const self = a.username === me.username;
              return (
                <tr key={a.username} className="border-b border-[#d4cbbf]/50 align-top">
                  <td className="py-3 pr-3 text-[#0B1929] font-medium">{a.name}{self && <span className="text-[#C9A84C] text-xs ml-1">(you)</span>}</td>
                  <td className="py-3 pr-3 mono text-[#0B1929]">{a.username}</td>
                  <td className="py-3 pr-3">
                    <select
                      disabled={self || busy}
                      value={a.role}
                      onChange={(e) => run(() => updateStaff(a.username, { role: e.target.value as Role }), `${a.name} is now ${e.target.value === "owner" ? "an owner" : e.target.value === "finance" ? "a finance user" : "an admin"}.`)}
                      className="px-2 py-1 border border-[#d4cbbf] text-xs bg-white disabled:opacity-60"
                    >
                      <option value="staff">Admin</option>
                      <option value="finance">Finance</option>
                      <option value="owner">Owner</option>
                    </select>
                  </td>
                  <td className="py-3 pr-3">
                    <span className={`px-2 py-1 text-xs rounded-sm font-medium ${a.active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{a.active ? "Active" : "Deactivated"}</span>
                  </td>
                  <td className="py-3 pr-3 text-xs text-[#4a5568] mono">{fmtDateTime(a.lastLoginAt)}</td>
                  <td className="py-3">
                    {resetFor === a.username ? (
                      <form
                        className="flex gap-2"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const ok = await run(() => updateStaff(a.username, { password: resetPw }), `Password reset for ${a.name}. They've been signed out everywhere.`);
                          if (ok) { setResetFor(null); setResetPw(""); }
                        }}
                      >
                        <input required minLength={8} autoFocus value={resetPw} onChange={(e) => setResetPw(e.target.value)} className="px-2 py-1 border border-[#d4cbbf] text-xs mono w-36" placeholder="new password" />
                        <button type="submit" disabled={busy} className="text-xs px-2 py-1 bg-[#0B1929] text-white">Save</button>
                        <button type="button" onClick={() => { setResetFor(null); setResetPw(""); }} className="text-xs px-2 py-1 border border-[#d4cbbf]">Cancel</button>
                      </form>
                    ) : confirmDel === a.username ? (
                      <div className="flex gap-2 items-center">
                        <span className="text-xs text-red-600">Delete {a.username}?</span>
                        <button onClick={async () => { await run(() => deleteStaff(a.username), `${a.name}'s account was deleted.`); setConfirmDel(null); }} className="text-xs px-2 py-1 bg-red-500 text-white">Yes</button>
                        <button onClick={() => setConfirmDel(null)} className="text-xs px-2 py-1 border border-[#d4cbbf]">No</button>
                      </div>
                    ) : (
                      <div className="flex gap-2 flex-wrap">
                        <button onClick={() => setResetFor(a.username)} className="text-xs px-3 py-1.5 bg-[#0B1929] text-white hover:bg-[#122138]">Reset Password</button>
                        {!self && (
                          <>
                            <button
                              onClick={() => run(() => updateStaff(a.username, { active: !a.active }), a.active ? `${a.name} can no longer sign in.` : `${a.name} can sign in again.`)}
                              disabled={busy}
                              className="text-xs px-3 py-1.5 border border-[#d4cbbf] text-[#0B1929] hover:bg-[#F5F0E8]"
                            >
                              {a.active ? "Deactivate" : "Reactivate"}
                            </button>
                            <button onClick={() => setConfirmDel(a.username)} className="text-xs px-3 py-1.5 border border-red-200 text-red-500 hover:bg-red-50">Delete</button>
                          </>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {loading && staff.length === 0 && <div className="text-center py-10 text-[#4a5568] text-sm">Loading staff…</div>}
        {!loading && staff.length === 0 && (
          <div className="text-center py-10 text-[#4a5568] text-sm">No staff accounts yet. Click <strong>+ Add Staff</strong> to create the first one.</div>
        )}
      </div>
    </div>
  );
}

// ─── Shipping Enquiries (from "Make an Enquiry") ─────────────────────────────

function EnquiriesInbox({ onCount, onRegister }: { onCount: (n: number) => void; onRegister?: (e: SavedEnquiry) => void }) {
  const [items, setItems] = useState<SavedEnquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState<"new" | "all">("new");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    loadEnquiries()
      .then((l) => { setItems(l); setErr(""); onCount(l.filter((e) => e.status !== "handled").length); })
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load enquiries."))
      .finally(() => setLoading(false));
  }, [onCount]);
  useEffect(() => { refresh(); }, [refresh]);

  const act = async (id: string, fn: () => Promise<unknown>) => {
    setBusyId(id);
    setErr("");
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong."); }
    setBusyId(null);
    refresh();
  };

  const newCount = items.filter((e) => e.status !== "handled").length;
  const q = search.trim().toLowerCase();
  const shown = items
    .filter((e) => filter === "all" || e.status !== "handled")
    .filter((e) => !q || [e.name, e.email, e.phone, e.details.destination, e.details.origin].some((v) => v?.toLowerCase().includes(q)));

  const field = (label: string, value?: string) =>
    value ? (
      <div>
        <div className="text-[11px] text-[#4a5568] uppercase tracking-wide">{label}</div>
        <div className="text-sm text-[#0B1929] whitespace-pre-wrap">{value}</div>
      </div>
    ) : null;

  return (
    <div>
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="serif text-3xl text-[#0B1929]">Shipping Enquiries</h1>
          <p className="text-[#4a5568] text-sm mt-1">Submitted by customers through “Make an Enquiry” on the website.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {(["new", "all"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`px-4 py-2 text-xs font-medium border ${filter === f ? "bg-[#0B1929] text-white border-[#0B1929]" : "border-[#d4cbbf] text-[#4a5568]"}`}>
              {f === "new" ? `New (${newCount})` : `All (${items.length})`}
            </button>
          ))}
          <button onClick={refresh} className="px-4 py-2 text-xs border border-[#d4cbbf] text-[#4a5568]">Refresh</button>
        </div>
      </div>

      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, email, phone or city…" className="w-full md:w-96 px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm mb-4" />

      {err && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 mb-4">{err}</div>}

      <div className="space-y-3">
        {shown.map((e) => {
          const isOpen = open === e.id;
          const isNew = e.status !== "handled";
          const pk = e.packageList && e.packageList.length ? e.packageList : null;
          const t = pk ? packageTotals(pk, e.details.service || "Air Freight") : null;
          return (
            <div key={e.id} className={`border ${isNew ? "border-[#C9A84C] bg-[#C9A84C]/5" : "border-[#d4cbbf] bg-white"}`}>
              <button onClick={() => setOpen(isOpen ? null : e.id)} className="w-full text-left px-4 py-3 flex items-center gap-4 flex-wrap md:flex-nowrap">
                {isNew && <span className="w-2 h-2 rounded-full bg-[#C9A84C] flex-shrink-0" aria-label="New" />}
                <span className="text-[#0B1929] text-sm font-semibold flex-shrink-0">{e.name}</span>
                {e.type !== "enquiry" && (
                  <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 bg-[#0B1929] text-white flex-shrink-0">{e.type === "contact" ? "Message" : "Quote request"}</span>
                )}
                <span className="text-[#4a5568] text-xs truncate flex-1 min-w-0">
                  {e.type === "contact" ? (e.details.message || "") : e.type === "quote" ? `${e.details.route || "—"} · ${e.details.service || ""}${e.details.weight ? ` · ${e.details.weight}kg` : ""}` : (
                    <>
                      {e.details.origin || "—"} → {e.details.destination || "—"} · {e.details.service || ""}
                      {t ? ` · ${t.boxes ? `${t.boxes} boxes, ` : ""}${t.pieces} pcs, ${t.actualKg.toFixed(1)}kg` : ""}
                    </>
                  )}
                </span>
                <span className="text-[#4a5568] text-xs mono flex-shrink-0">{fmtDateTime(e.createdAt)}</span>
                <span className="text-[#C9A84C] text-xs flex-shrink-0">{isOpen ? "▲" : "▼"}</span>
              </button>

              {isOpen && (
                <div className="px-4 pb-5 border-t border-[#d4cbbf]/60 pt-4 space-y-5">
                  <div className="grid md:grid-cols-3 gap-4">
                    <div>
                      <div className="text-[11px] text-[#4a5568] uppercase tracking-wide">Email</div>
                      <a href={`mailto:${e.email}`} className="text-sm text-[#0B1929] underline break-all">{e.email}</a>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#4a5568] uppercase tracking-wide">Phone</div>
                      {e.phone ? <a href={`tel:${e.phone}`} className="text-sm text-[#0B1929] underline">{e.phone}</a> : <span className="text-sm">—</span>}
                    </div>
                    <div>
                      <div className="text-[11px] text-[#4a5568] uppercase tracking-wide">Status</div>
                      <div className="text-sm text-[#0B1929]">{isNew ? "New" : `Handled by ${e.handledBy} · ${fmtDateTime(e.handledAt)}`}</div>
                    </div>
                  </div>

                  {e.type !== "enquiry" && (
                    <div className="grid md:grid-cols-3 gap-4">
                      {field("Service", e.details.service)}
                      {field("Route", e.details.route)}
                      {field("Weight (kg)", e.details.weight)}
                      <div className="md:col-span-3">{field("Message", e.details.message)}</div>
                    </div>
                  )}

                  {e.type === "enquiry" && <div className="grid md:grid-cols-4 gap-4">
                    {field("Origin", e.details.origin)}
                    {field("Destination", e.details.destination)}
                    {field("Service", e.details.service)}
                    {field("Preferred ship date", e.details.shipDate)}
                  </div>}

                  {e.type === "enquiry" && <div>
                    <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-2">Packages</div>
                    {pk ? (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[480px] text-sm">
                          <thead>
                            <tr className="border-b border-[#d4cbbf] text-left text-[11px] text-[#4a5568] uppercase tracking-wide">
                              <th className="py-2 pr-3 font-medium">#</th>
                              <th className="py-2 pr-3 font-medium">Package</th>
                              <th className="py-2 pr-3 font-medium">Boxes</th>
                              <th className="py-2 pr-3 font-medium">Pieces</th>
                              <th className="py-2 pr-3 font-medium">Weight / item</th>
                              <th className="py-2 font-medium">Dimensions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pk.map((p, i) => (
                              <tr key={i} className="border-b border-[#d4cbbf]/40">
                                <td className="py-2 pr-3 mono text-[#C9A84C]">{i + 1}</td>
                                <td className="py-2 pr-3 text-[#0B1929]">{p.label || "—"}</td>
                                <td className="py-2 pr-3 mono">{p.boxes ?? "—"}</td>
                                <td className="py-2 pr-3 mono">{p.quantity}</td>
                                <td className="py-2 pr-3 mono">{p.weight} kg</td>
                                <td className="py-2 mono">{p.dimensions.l && p.dimensions.w && p.dimensions.h ? `${p.dimensions.l} × ${p.dimensions.w} × ${p.dimensions.h} cm` : "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {t && (
                          <div className="text-xs text-[#4a5568] mono mt-2">
                            {pk.length} type{pk.length > 1 ? "s" : ""} · {t.boxes ? `${t.boxes} boxes · ` : ""}{t.pieces} pcs · actual {t.actualKg.toFixed(2)}kg · volumetric {t.volKg.toFixed(2)}kg · chargeable {t.chargeableKg.toFixed(2)}kg
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-sm text-[#0B1929] whitespace-pre-wrap">{e.details.packages || "—"}</div>
                    )}
                  </div>}

                  <div className="grid md:grid-cols-2 gap-4">
                    {field("Cargo description", e.details.cargo)}
                    {field("Additional notes", e.details.notes)}
                  </div>

                  {e.details.estimate && (
                    <div className="bg-[#0B1929] px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
                      <span className="text-white/60 text-xs uppercase tracking-wide">Estimate shown to customer</span>
                      <span className="text-[#C9A84C] mono text-sm">{e.details.estimate}</span>
                    </div>
                  )}

                  {e.emailed === false && (
                    <p className="text-xs text-amber-700">The email copy to the company Gmail didn't send, so this enquiry is only here.</p>
                  )}

                  <div className="flex gap-2 flex-wrap">
                    <a
                      href={gmailReplyLink(e)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs px-3 py-1.5 btn-gold"
                    >
                      Reply with Gmail
                    </a>
                    <a
                      href={`mailto:${e.email}?subject=${encodeURIComponent(replySubject(e))}`}
                      className="text-xs px-3 py-1.5 border border-[#d4cbbf] text-[#0B1929] hover:bg-[#F5F0E8]"
                    >
                      Other email app
                    </a>
                    {onRegister && e.type === "enquiry" && (
                      <button onClick={() => onRegister(e)} className="text-xs px-3 py-1.5 border border-[#C9A84C] text-[#0B1929] hover:bg-[#F5F0E8]">
                        📦 Register as Shipment
                      </button>
                    )}
                    <button disabled={busyId === e.id} onClick={() => act(e.id, () => setEnquiryStatus(e.id, isNew ? "handled" : "new"))} className="text-xs px-3 py-1.5 bg-[#0B1929] text-white disabled:opacity-60">
                      {isNew ? "Mark as Handled" : "Mark as New"}
                    </button>
                    {confirmDel === e.id ? (
                      <>
                        <button onClick={() => { setConfirmDel(null); act(e.id, () => deleteEnquiry(e.id)); }} className="text-xs px-3 py-1.5 bg-red-500 text-white">Confirm Delete</button>
                        <button onClick={() => setConfirmDel(null)} className="text-xs px-3 py-1.5 border border-[#d4cbbf]">Cancel</button>
                      </>
                    ) : (
                      <button onClick={() => setConfirmDel(e.id)} className="text-xs px-3 py-1.5 border border-red-200 text-red-500">Delete</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {loading && items.length === 0 && <div className="text-center py-10 text-[#4a5568] text-sm">Loading enquiries…</div>}
      {!loading && shown.length === 0 && (
        <div className="text-center py-10 text-[#4a5568] text-sm">
          {q ? "No enquiries match your search." : filter === "new" ? "No new enquiries. You're all caught up." : "No enquiries yet."}
        </div>
      )}
    </div>
  );
}

// ─── Admin Panel ──────────────────────────────────────────────────────────────

type NavItem = ShellNavItem & { id: Tab; icon: IconName };
type Tab = "dashboard" | "register" | "shipments" | "rates" | "enquiries" | "reports" | "finance" | "staff" | "customers" | "activity" | "contact" | "bank" | "backup";

export default function AdminPanel({ onExit }: { onExit: () => void }) {
  const [authed, setAuthed] = useState(() => isLoggedIn());
  const [me, setMe] = useState<StaffUser | null>(() => currentUser());
  const [changingPw, setChangingPw] = useState(false);
  const [newEnquiries, setNewEnquiries] = useState(0);
  const [tab, setTab] = useState<Tab>(() => (currentUser()?.role === "finance" ? "finance" : "dashboard"));
  const [fromEnquiry, setFromEnquiry] = useState<SavedEnquiry | null>(null);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loadErr, setLoadErr] = useState("");

  const refresh = useCallback(() => {
    if (!isLoggedIn()) { setAuthed(false); return; }
    loadShipments()
      .then((list) => { setShipments(list); setLoadErr(""); })
      .catch((e) => {
        if (!isLoggedIn()) setAuthed(false); // token expired → back to sign-in
        else setLoadErr(e instanceof Error ? e.message : "Could not load shipments.");
      });
  }, []);
  useEffect(() => { if (authed) refresh(); }, [authed, refresh]);
  // New-enquiry count for the tab badge and dashboard notice
  useEffect(() => {
    if (!authed || currentUser()?.role === "finance") return;
    loadEnquiries().then((l) => setNewEnquiries(l.filter((e) => e.status !== "handled").length)).catch(() => {});
  }, [authed]);

  const handleLogout = () => { logout(); setAuthed(false); setMe(null); setShipments([]); setTab("dashboard"); };

  if (!authed || !me) return <Login onLogin={() => { setMe(currentUser()); setAuthed(true); }} />;

  const isOwner = me.role === "owner";
  const isFinance = me.role === "finance";
  const isDeveloper = me.username === "admin";
  // Finance accounts only see the Finance Dashboard.
  const groups: { title: string; items: NavItem[] }[] = isFinance ? [
    { title: "Finance", items: [{ id: "finance", label: "Finance Dashboard", icon: "chart" }, { id: "bank", label: "Bank Accounts", icon: "bank" }] },
  ] : [
    { title: "Operations", items: [
      { id: "dashboard", label: "Dashboard", icon: "dashboard" },
      { id: "register", label: "Register Shipment", icon: "plus" },
      { id: "shipments", label: "All Shipments", icon: "package", count: shipments.length || undefined },
      { id: "enquiries", label: "Enquiries", icon: "inbox", badge: newEnquiries || undefined },
      ...(isOwner ? [{ id: "customers" as Tab, label: "Customer Accounts", icon: "users" as IconName }] : []),
    ] },
    { title: "Business", items: [
      ...(isOwner ? [{ id: "rates" as Tab, label: "Rates & Add-ons", icon: "tag" as IconName }, { id: "finance" as Tab, label: "Finance Dashboard", icon: "chart" as IconName }, { id: "reports" as Tab, label: "Reports", icon: "chart" as IconName }] : []),
    ] },
    // Settings are for owners only; admins don't see this group.
    ...(isOwner ? [{ title: "Settings", items: [
      { id: "contact" as Tab, label: "Website Details", icon: "globe" as IconName },
      { id: "bank" as Tab, label: "Bank Accounts", icon: "bank" as IconName },
      { id: "staff" as Tab, label: "Staff Accounts", icon: "users" as IconName },
      { id: "activity" as Tab, label: "Activity Log", icon: "history" as IconName },
      // Backup is for the developer only (the master "admin" sign-in), not the client's owners.
      ...(isDeveloper ? [{ id: "backup" as Tab, label: "Backup", icon: "download" as IconName }] : []),
    ] }] : []),
  ];
  const current = groups.flatMap((g) => g.items).find((i) => i.id === tab);

  return (
    <AdminShell
      me={me}
      groups={groups.filter((g) => g.items.length > 0)}
      tab={tab}
      title={current?.label ?? ""}
      onTab={setTab}
      onExit={onExit}
      onLogout={handleLogout}
      onChangePassword={me.username !== "admin" ? () => setChangingPw(true) : undefined}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {loadErr && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 mb-6 flex items-center justify-between gap-4">
            <span>{loadErr}</span>
            <button onClick={refresh} className="text-xs underline flex-shrink-0">Retry</button>
          </div>
        )}
        {tab === "dashboard" && (
          <>
            <h1 className="serif text-3xl text-[#0B1929] mb-6">Dashboard</h1>
            {newEnquiries > 0 && (
              <button onClick={() => setTab("enquiries")} className="w-full text-left mb-6 bg-[#C9A84C]/10 border border-[#C9A84C] px-5 py-4 flex items-center justify-between gap-4">
                <span className="text-[#0B1929] text-sm">
                  <strong>{newEnquiries} new shipping enquir{newEnquiries === 1 ? "y" : "ies"}</strong> waiting for a reply.
                </span>
                <span className="text-[#C9A84C] text-xs font-semibold uppercase tracking-wide">View →</span>
              </button>
            )}
            {isDeveloper && <BackupReminder onOpen={() => setTab("backup")} />}
            <DashboardStats shipments={shipments} />
            <div className="bg-white border border-[#d4cbbf] p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="serif text-lg text-[#0B1929]">Recent Shipments</h2>
                <button onClick={() => setTab("shipments")} className="text-[#C9A84C] text-xs hover:underline">View all →</button>
              </div>
              {shipments.length === 0 ? (
                <div className="text-center py-10 text-[#4a5568] text-sm">
                  No shipments yet. <button onClick={() => setTab("register")} className="text-[#C9A84C] hover:underline">Register the first one →</button>
                </div>
              ) : (
                <div className="space-y-3">
                  {shipments.slice(0, 6).map((s) => (
                    <div key={s.ref} className="border-b border-[#d4cbbf]/50 pb-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 items-center md:flex md:justify-between">
                      <div className="min-w-0 md:flex md:items-center md:gap-4 md:flex-1">
                        <span className="mono text-[#C9A84C] text-sm font-medium block md:inline flex-shrink-0">{s.ref}</span>
                        <span className="text-[#0B1929] text-sm block md:inline truncate">{s.clientName}</span>
                      </div>
                      <span className="text-[#4a5568] text-xs hidden md:block">{s.origin} → {s.destination}</span>
                      {s.estimatedPrice > 0 && <span className="mono text-[#C9A84C] text-xs font-semibold hidden md:block">{fmt(s.estimatedPrice)}</span>}
                      <span className={`text-xs px-2 py-1 rounded-sm flex-shrink-0 justify-self-end text-right ${s.status === "Delivered" ? "bg-green-100 text-green-700" : s.status === "On Hold" ? "bg-red-100 text-red-700" : "bg-[#F5F0E8] text-[#4a5568]"}`}>
                        {s.status}
                      </span>
                      {s.estimatedPrice > 0 && <span className="mono text-[#C9A84C] text-xs font-semibold md:hidden col-span-2">{s.destination} · {fmt(s.estimatedPrice)}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-6 bg-[#0B1929] p-6">
              <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-4">Admin Workflow</div>
              <div className="grid md:grid-cols-4 gap-5">
                {[
                  ["1. Register", "Fill in customer details, cargo, dimensions & quantity. A tracking reference is auto-generated."],
                  isOwner
                    ? ["2. Set Rates", "Update shipping rates and invoice add-ons in Rates & Add-ons. Changes show on the website straight away."]
                    : ["2. Send Invoice", "Send the customer their invoice from All Shipments so they can pay. Rates are set by the owner."],
                  ["3. Share Ref", "Give the tracking reference to the customer so they can monitor their shipment online."],
                  ["4. Update Status", "As the cargo moves, tick off journey steps in All Shipments → Update."],
                ].map(([t, d]) => (
                  <div key={t as string}>
                    <div className="text-white text-sm font-semibold mb-1">{t as string}</div>
                    <div className="text-white/50 text-xs leading-relaxed">{d as string}</div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "register" && (
          <>
            <h1 className="serif text-3xl text-[#0B1929] mb-1">Register New Shipment</h1>
            <p className="text-[#4a5568] text-sm mb-8">Enter customer and cargo details. Price is calculated live from the current shipping rates.</p>
            <div className="bg-white border border-[#d4cbbf] p-8">
              <NewShipmentForm
                key={fromEnquiry?.id ?? "blank"}
                fromEnquiry={fromEnquiry}
                onClearEnquiry={() => setFromEnquiry(null)}
                onCreated={() => refresh()}
              />
            </div>
          </>
        )}

        {tab === "shipments" && (
          <>
            <div className="flex items-center justify-between mb-6">
              <h1 className="serif text-3xl text-[#0B1929]">All Shipments</h1>
              <button onClick={() => setTab("register")} className="btn-gold px-5 py-2.5 text-sm rounded-sm">+ Register New</button>
            </div>
            <div className="bg-white border border-[#d4cbbf] p-6">
              <ShipmentTable shipments={shipments} onRefresh={refresh} />
            </div>
          </>
        )}

        {tab === "enquiries" && (
          <div className="bg-white border border-[#d4cbbf] p-8">
            <EnquiriesInbox onCount={setNewEnquiries} onRegister={(e) => { setFromEnquiry(e); setTab("register"); window.scrollTo({ top: 0 }); }} />
          </div>
        )}

        {tab === "staff" && me.role === "owner" && (
          <div className="bg-white border border-[#d4cbbf] p-8">
            <StaffManager me={me} />
          </div>
        )}

        {tab === "customers" && isOwner && (
          <div className="bg-white border border-[#d4cbbf] p-5 sm:p-8">
            <CustomersManager />
          </div>
        )}

        {tab === "activity" && me.role === "owner" && <ActivityLog />}

        {tab === "finance" && (isOwner || isFinance) && <FinanceDashboard shipments={shipments} />}
        {tab === "reports" && isOwner && <ReportsView shipments={shipments} preparedBy={me.name} showProfit />}

        {tab === "contact" && isOwner && <SiteContactEditor />}
        {tab === "bank" && (isOwner || isFinance) && <SiteContactEditor bank />}

        {tab === "backup" && isDeveloper && <BackupPanel />}

        {tab === "rates" && isOwner && (
          <div className="space-y-6">
            <div className="bg-white border border-[#d4cbbf] p-8">
              <RatesManager />
            </div>
            <div className="bg-white border border-[#d4cbbf] p-6 sm:p-8">
              <FeesManager />
            </div>
            <div className="bg-white border border-[#d4cbbf] p-6 sm:p-8">
              <ExtrasManager />
            </div>
          </div>
        )}
      </div>
      {changingPw && <ChangePasswordModal onClose={() => setChangingPw(false)} />}
    </AdminShell>
  );
}