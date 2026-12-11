import { useState, useEffect, useRef, useCallback } from "react";
import BrandLogo from "./BrandLogo";
import { useSiteContact, telHref, activeSocials, phoneList, whatsappList } from "./siteContact";
import SocialLinks from "./SocialLinks";
import { waNumber } from "./whatsapp";
import AdminPanel from "./AdminPanel";
import ClientPortal, { type LoginMode } from "./ClientPortal";
import BankTransferBox from "./BankTransferBox";
import { useInvoiceExtras, useVatPercent, vatLabel, describeExtra, DEFAULT_VAT } from "./invoiceExtras";
import { COUNTRIES, DEFAULT_ORIGIN_COUNTRY, countryName, getCitiesForCountry } from "./shippingData";
import { findRateFor } from "./routeFormat";
import { getPackages, packageTotals, describePackage, invoiceTotals, InvoiceExtra, startPayment, verifyPayment, PaymentResult, trackShipment, lookupInvoice, Shipment, TrackedShipment, loadRates, ShippingRate, submitEnquiry, EnquiryType, sendChat, ChatMessage, getClientSession, bookShipment, loadReceivers, ShipmentReceiver, loadPublicFees, FeeSettings, DEFAULT_FEES, ratePerKg, COURIERS, courierTrackUrl, shipmentVatToday, ServiceType, ShipmentPackage, CLIENT_IDLE_MS, markClientActive, clientLastActive, clientIdleSignOut } from "./adminStore";

function naira(n: number): string {
  return "₦" + n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Submits a website form to the server, which saves it to admin Enquiries and emails it to the company Gmail. */
function useEnquirySubmit(type: EnquiryType) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [website, setWebsite] = useState(""); // spam trap — hidden from humans
  const send = async (data: Record<string, unknown>) => {
    setSending(true);
    setError("");
    try {
      await submitEnquiry(type, { ...data, name: String(data.name ?? ""), email: String(data.email ?? ""), website });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sorry, something went wrong. Please try again.");
      return false;
    } finally {
      setSending(false);
    }
  };
  const honeypot = (
    <input
      type="text"
      name="website"
      tabIndex={-1}
      autoComplete="off"
      aria-hidden="true"
      value={website}
      onChange={(e) => setWebsite(e.target.value)}
      style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }}
    />
  );
  return { send, sending, error, honeypot };
}

// ─── Types ────────────────────────────────────────────────────────────────────

type Modal = "track" | "enquiry" | "invoice" | "payment" | "rateRequest" | null;
type NavPage = "home" | "services" | "rates" | "how" | "about" | "contact" | "portal";

// ─── Data ─────────────────────────────────────────────────────────────────────

type Service = { icon: string; title: string; desc: string; detail: string; options?: { icon: string; title: string; desc: string }[]; wide?: boolean; full?: boolean };

const SERVICES: Service[] = [
  {
    icon: "✈",
    title: "International Air Freight",
    desc: "Time-critical cargo moved globally via trusted airline partners. Door-to-door tracking and customs clearance included.",
    detail: "Ideal for high-value, urgent, or perishable cargo. We handle AWB documentation, NDLEA compliance, and customs processing.",
  },
  {
    icon: "🚢",
    title: "International Sea Freight",
    desc: "Cost-effective ocean shipping for bulk cargo — FCL and LCL options with full port-to-port coverage.",
    detail: "Best for heavy or oversized cargo. We manage Bill of Lading, cargo manifests, and destination broker coordination.",
  },
  {
    icon: "📦",
    title: "Cargo Packaging",
    desc: "Professional packaging and crating services that protect your goods and meet international shipping standards.",
    detail: "Expert wrapping, strapping, and labelling ensuring compliance with IATA and IMO standards for safe transit.",
  },
  {
    icon: "🏭",
    title: "Cargo Warehousing",
    desc: "Secure storage facilities with inventory management before dispatch — short and long-term options available.",
    detail: "Climate-controlled, 24/7 monitored storage with real-time inventory access and flexible retrieval schedules.",
  },
  {
    icon: "📥",
    title: "Importation",
    desc: "We bring your goods into Nigeria from the UK, USA, China and beyond, and take care of everything on arrival.",
    detail: "Send your goods to our overseas office. We consolidate, ship by air or sea, clear customs, pay duties on your behalf, and hand over at your door or our office.",
    wide: true,
    options: [
      { icon: "🛒", title: "Shop & ship", desc: "Buy from any store abroad and have it delivered to our UK, USA or China office for shipping to Nigeria." },
      { icon: "🛃", title: "Customs & duties", desc: "We clear your goods at the Nigerian port or airport and settle import duties, with all paperwork handled." },
    ],
  },
  {
    icon: "🚚",
    title: "Doorstep Delivery",
    desc: "Once your cargo clears at the destination, choose how you receive it: delivered to your door, or collected from our office.",
    detail: "Either way, our destination office calls you to arrange it, and you can follow every step with your tracking number.",
    wide: true,
    full: true,
    options: [
      { icon: "🏠", title: "Delivery to your door", desc: "Final-mile delivery to your address, with proof of delivery and live tracking." },
      { icon: "🏢", title: "Office pick-up", desc: "Collect from our destination office Mon–Sat. Bring your tracking number and a valid ID." },
    ],
  },
];

// Rates are loaded live from the admin store so frontend always reflects admin changes

const STEPS = [
  { n: "01", title: "Make Enquiry", desc: "Submit cargo details online or call our team for a tailored rate quote." },
  { n: "02", title: "Drop Off Cargo", desc: "Bring your shipment to our warehouse. We inspect, weigh, and package professionally." },
  { n: "03", title: "Documentation", desc: "We handle all customs paperwork — NDLEA clearance, export docs, airline/shipping manifests." },
  { n: "04", title: "In Transit", desc: "Your cargo is handed to the airline or shipping line. Track it live on our portal." },
  { n: "05", title: "Destination Clearance", desc: "Our broker clears your shipment at the destination port or airport swiftly." },
  { n: "06", title: "Delivery / Pick-Up", desc: "You receive a call from our destination office to arrange doorstep delivery or office collection." },
];

// Tracking reads from the Supabase edge function (see adminStore.ts)

// ─── Components ───────────────────────────────────────────────────────────────

function NavBar({ activePage, onNav, clientSignedIn, onAccount }: { activePage: NavPage; onNav: (p: NavPage) => void; clientSignedIn: boolean; onAccount: (mode: LoginMode) => void }) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = () => { if (window.innerWidth >= 1024) setMobileOpen(false); };
    window.addEventListener("resize", close);
    return () => { document.body.style.overflow = prev; window.removeEventListener("resize", close); };
  }, [mobileOpen]);

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", h);
    return () => window.removeEventListener("scroll", h);
  }, []);

  const links: { id: NavPage; label: string }[] = [
    { id: "home", label: "Home" },
    { id: "services", label: "Services" },
    { id: "how", label: "How It Works" },
    { id: "about", label: "About Us" },
    { id: "contact", label: "Contact" },
  ];

  return (
    <nav
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled ? "bg-[#0B1929] shadow-xl py-3" : "bg-[#0B1929]/90 backdrop-blur-md py-4"
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">
        {/* Logo */}
        <button onClick={() => onNav("home")} className="flex items-center gap-3 group">
          <BrandLogo size={44} />
          <div className="text-left">
            <div className="text-white font-semibold text-sm leading-tight tracking-wide">Hamsy-G Global</div>
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase">Logistics LTD</div>
          </div>
        </button>

        {/* Desktop Nav */}
        <div className="hidden lg:flex items-center gap-7">
          {links.map((l) => (
            <button
              key={l.id}
              onClick={() => onNav(l.id)}
              className={`nav-link text-sm font-medium tracking-wide transition-colors ${
                activePage === l.id ? "text-[#C9A84C]" : "text-white/80 hover:text-white"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        {/* CTA */}
        <div className="hidden lg:flex items-center gap-3">
        <button
          onClick={() => onAccount("signin")}
          className={`px-4 py-2 text-sm border ${activePage === "portal" ? "border-[#C9A84C] text-[#C9A84C]" : "border-white/30 text-white/90 hover:border-white"}`}
        >
          {clientSignedIn ? "My Account" : "Customer Login"}
        </button>
        {!clientSignedIn && (
          <button onClick={() => onAccount("register")} className="px-4 py-2 text-sm border border-white/30 text-white/90 hover:border-white">
            Register
          </button>
        )}
        <button
          onClick={() => onNav("contact")}
          className="btn-gold px-5 py-2 text-sm rounded-sm"
        >
          Get a Quote
        </button>
        </div>

        {/* Mobile toggle */}
        <button
          className={`lg:hidden flex items-center gap-2 h-11 pl-3 pr-3.5 rounded-md border transition-colors ${mobileOpen ? "border-[#C9A84C] bg-[#C9A84C] text-[#0B1929]" : "border-[#C9A84C]/70 text-[#C9A84C] hover:bg-[#C9A84C]/10"}`}
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
            {mobileOpen ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          <span className="text-xs font-semibold tracking-widest uppercase">{mobileOpen ? "Close" : "Menu"}</span>
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="lg:hidden bg-[#0B1929] border-t border-white/10 overflow-y-auto max-h-[calc(100dvh-64px)] mt-3">
          <div className="px-6 py-4 flex flex-col">
            {links.map((l) => (
              <button
                key={l.id}
                onClick={() => { onNav(l.id); setMobileOpen(false); }}
                className={`flex items-center justify-between py-4 border-b border-white/10 text-base font-medium text-left ${activePage === l.id ? "text-[#C9A84C]" : "text-white"}`}
              >
                {l.label}
                <span className={activePage === l.id ? "text-[#C9A84C]" : "text-white/30"} aria-hidden="true">›</span>
              </button>
            ))}
            <div className="grid grid-cols-2 gap-3 mt-6">
              <button
                onClick={() => { onAccount("signin"); setMobileOpen(false); }}
                className="py-3.5 text-sm font-medium border border-white/40 text-white rounded-sm"
              >
                {clientSignedIn ? "My Account" : "Customer Login"}
              </button>
              {!clientSignedIn && (
                <button
                  onClick={() => { onAccount("register"); setMobileOpen(false); }}
                  className="py-3.5 text-sm font-medium border border-white/40 text-white rounded-sm"
                >
                  Register
                </button>
              )}
              <button
                onClick={() => { onNav("contact"); setMobileOpen(false); }}
                className={`btn-gold py-3.5 text-sm rounded-sm ${clientSignedIn ? "" : "col-span-2"}`}
              >
                Get a Quote
              </button>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}

function Hero({ onModal, onNav, signedIn }: { onModal: (m: Modal) => void; onNav: (p: NavPage) => void; signedIn: boolean }) {
  return (
    <section className="relative min-h-screen flex items-center overflow-hidden bg-[#0B1929]">
      {/* Background image with overlay */}
      <div className="absolute inset-0">
        <img
          src="https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?w=1600&h=900&fit=crop&auto=format"
          alt="Cargo freight at dusk"
          className="w-full h-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B1929] via-[#0B1929]/80 to-transparent" />
      </div>

      {/* Grid lines */}
      <div className="absolute inset-0 opacity-5" style={{ backgroundImage: "linear-gradient(var(--gold) 1px, transparent 1px), linear-gradient(90deg, var(--gold) 1px, transparent 1px)", backgroundSize: "80px 80px" }} />

      <div className="relative max-w-7xl mx-auto px-6 pt-28 pb-20 grid lg:grid-cols-2 gap-16 items-center">
        <div>
          <div className="inline-flex items-center gap-2 bg-[#C9A84C]/10 border border-[#C9A84C]/30 px-4 py-1.5 mb-8">
            <span className="w-2 h-2 rounded-full bg-[#C9A84C] animate-pulse" />
            <span className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium">Global Freight & Forwarding</span>
          </div>

          <h1 className="serif text-5xl lg:text-7xl text-white leading-[1.05] mb-6">
            Your Path to
            <br />
            <span className="text-[#C9A84C]">Smooth</span>
            <br />
            Deliveries.
          </h1>

          <p className="text-white/60 text-lg leading-relaxed mb-10 max-w-md">
            Hamsy-G Global Logistics provides end-to-end freight solutions — air, sea, warehousing, and last-mile delivery — with full customs compliance and real-time tracking.
          </p>

          <div className="flex flex-wrap gap-4">
            <button onClick={() => (signedIn ? onModal("enquiry") : onNav("contact"))} className="btn-gold px-8 py-3.5 rounded-sm text-sm">
              {signedIn ? "Get a Price & Book" : "Get a Quote"}
            </button>
            <button onClick={() => onModal("track")} className="btn-outline px-8 py-3.5 rounded-sm text-sm">
              Track Shipment
            </button>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-8 mt-16 pt-10 border-t border-white/10">
            {[["150+", "Routes Covered"], ["99%", "On-Time Rate"], ["5K+", "Customers Served"]].map(([v, l]) => (
              <div key={l}>
                <div className="serif text-3xl text-[#C9A84C]">{v}</div>
                <div className="text-white/50 text-xs tracking-wide mt-1">{l}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick track panel */}
        <div className="hidden lg:block">
          <div className="bg-white/5 backdrop-blur-sm border border-white/10 p-8">
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-6">Quick Track</div>
            <TrackingForm inline />
          </div>
        </div>
      </div>

      {/* Scroll hint */}
      {/* <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 text-white/30">
        <span className="text-xs tracking-widest uppercase">Scroll</span>
        <div className="w-px h-10 bg-gradient-to-b from-white/30 to-transparent animate-pulse" />
      </div> */}
    </section>
  );
}

function TrackingForm({ inline = false, initialRef = "" }: { inline?: boolean; initialRef?: string }) {
  const [ref, setRef] = useState(initialRef);
  const [result, setResult] = useState<TrackedShipment | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleTrack = async (value = ref) => {
    if (!value.trim() || loading) return;
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const r = await trackShipment(value);
      if (r) setResult(r);
      else setError("No shipment found. Please check your reference number or contact our office.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Opened from a "Track shipment" email link: look it up straight away.
  useEffect(() => {
    if (initialRef) handleTrack(initialRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <div className="flex gap-2">
        <input
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleTrack()}
          placeholder="Enter tracking number (e.g. HGG-2026-AB12CD)"
          className={`flex-1 px-4 py-3 text-sm border font-mono ${
            inline
              ? "bg-white/10 border-white/20 text-white placeholder-white/30"
              : "bg-white border-[#d4cbbf] text-[#0B1929] placeholder-gray-400"
          } rounded-sm`}
        />
        <button
          onClick={() => handleTrack()}
          disabled={loading || !ref}
          className="btn-gold px-5 py-3 text-sm rounded-sm whitespace-nowrap disabled:opacity-50"
        >
          {loading ? "..." : "Track"}
        </button>
      </div>

      {error && <p className="text-red-400 text-xs mt-3">{error}</p>}

      {result && (
        <div className="mt-6">
          <div className={`flex items-center justify-between mb-5 pb-4 border-b ${inline ? "border-white/10" : "border-[#d4cbbf]"}`}>
            <div>
              <div className={`text-xs tracking-widest uppercase mb-1 ${inline ? "text-white/40" : "text-[#4a5568]"}`}>Status</div>
              <div className="text-[#C9A84C] font-semibold">{result.status}</div>
            </div>
            <div className="text-right">
              <div className={`text-xs tracking-widest uppercase mb-1 ${inline ? "text-white/40" : "text-[#4a5568]"}`}>ETA</div>
              <div className={`font-semibold ${inline ? "text-white" : "text-[#0B1929]"}`}>{result.eta || "—"}</div>
            </div>
          </div>
          <div className={`text-xs mb-2 ${inline ? "text-white/50" : "text-[#4a5568]"}`}>
            Route: <span className={inline ? "text-white" : "text-[#0B1929] font-medium"}>{result.origin} → {result.destination}</span>
          </div>
          <div className={`text-xs mb-4 ${inline ? "text-white/50" : "text-[#4a5568]"}`}>
            Current location: <span className={inline ? "text-white" : "text-[#0B1929] font-medium"}>{result.location}</span>
          </div>
          {result.courierTracking && (
            <div className={`text-xs mb-4 -mt-2 px-3 py-2 border ${inline ? "border-white/15 text-white/70" : "border-[#d4cbbf] bg-[#faf7f1] text-[#4a5568]"}`}>
              🚚 Sent with <strong className={inline ? "text-white" : "text-[#0B1929]"}>{result.courier || "courier"}</strong>, tracking number{" "}
              <span className={`mono ${inline ? "text-white" : "text-[#0B1929]"}`}>{result.courierTracking}</span>
              {courierTrackUrl(result.courier, result.courierTracking) && (
                <> · <a href={courierTrackUrl(result.courier, result.courierTracking)} target="_blank" rel="noopener noreferrer" className="text-[#C9A84C] underline">Track on {result.courier}'s website ↗</a></>
              )}
            </div>
          )}
          {result.receiveBy && (
            <div className={`text-xs mb-4 -mt-2 ${inline ? "text-white/50" : "text-[#4a5568]"}`}>
              Delivery option: <span className={inline ? "text-white" : "text-[#0B1929] font-medium"}>{result.receiveBy === "door" ? "Doorstep delivery" : "Office pick-up"}</span>
            </div>
          )}
          {result.delivery && (
            <div className={`text-xs mb-4 px-3 py-2 border ${inline ? "border-[#C9A84C]/40 text-white/80" : "border-green-200 bg-green-50 text-green-800"}`}>
              ✓ Delivered{result.delivery.receivedBy ? <> · received by <strong>{result.delivery.receivedBy}</strong></> : null}
              {result.delivery.deliveredAt && <> on {new Date(result.delivery.deliveredAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</>}
            </div>
          )}
          <div className="space-y-3">
            {result.steps.map((s) => (
              <div key={s.label} className="flex items-center gap-3">
                <div className={`w-4 h-4 flex-shrink-0 flex items-center justify-center text-xs ${s.done ? "bg-[#C9A84C]" : inline ? "bg-white/10 border border-white/20" : "bg-gray-100 border border-gray-300"}`}>
                  {s.done && <span className="text-[#0B1929] text-[10px] font-bold">✓</span>}
                </div>
                <span className={`flex-1 text-xs ${s.done ? (inline ? "text-white" : "text-[#0B1929]") : "text-gray-400"}`}>{s.label}</span>
                <span className={`text-xs mono ${s.done ? "text-[#C9A84C]" : "text-gray-400"}`}>{s.date}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ServicesSection({ showHeading = true }: { showHeading?: boolean }) {
  const [active, setActive] = useState<number | null>(null);

  return (
    <section id="services" className={`${showHeading ? "py-24" : "py-14 lg:py-20"} bg-[#F5F0E8]`}>
      <div className="max-w-7xl mx-auto px-6">
        {showHeading && <div className="mb-16">
          <div className="divider" />
          <h2 className="serif text-4xl lg:text-5xl text-[#0B1929] mb-4">Our Services</h2>
          <p className="text-[#4a5568] max-w-xl">
            End-to-end freight solutions built around your cargo's unique needs — from origin to final delivery.
          </p>
        </div>}

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {SERVICES.map((s, i) => (
            <div
              key={s.title}
              className={`service-card bg-white border border-[#d4cbbf] p-8 cursor-pointer ${s.wide ? "md:col-span-2" : ""} ${s.full ? "lg:col-span-3" : ""}`}
              onClick={() => setActive(active === i ? null : i)}
            >
              <div className="text-4xl mb-5">{s.icon}</div>
              <h3 className="serif text-xl text-[#0B1929] mb-3">{s.title}</h3>
              <p className="text-[#4a5568] text-sm leading-relaxed">{s.desc}</p>
              {s.options && (
                <div className="grid sm:grid-cols-2 gap-3 mt-5">
                  {s.options.map((o) => (
                    <div key={o.title} className="bg-[#F5F0E8] border border-[#d4cbbf] p-4">
                      <div className="text-[#0B1929] text-sm font-semibold mb-1">{o.icon} {o.title}</div>
                      <p className="text-[#4a5568] text-xs leading-relaxed">{o.desc}</p>
                    </div>
                  ))}
                </div>
              )}
              {active === i && (
                <div className="mt-5 pt-5 border-t border-[#d4cbbf]">
                  <p className="text-[#0B1929] text-sm leading-relaxed">{s.detail}</p>
                </div>
              )}
              <div className="mt-5 flex items-center gap-2 text-[#C9A84C] text-xs font-semibold tracking-wide uppercase">
                <span>{active === i ? "Show less" : "Learn more"}</span>
                <span>{active === i ? "↑" : "→"}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function RatesSection({ onModal }: { onModal: (m: Modal) => void }) {
  const [rates, setRates] = useState<ShippingRate[]>([]);
  const [ratesState, setRatesState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    loadRates()
      .then((r) => { setRates(r); setRatesState("ready"); })
      .catch(() => setRatesState("error"));
  }, []);

  return (
    <section id="rates" className="py-24 bg-[#0B1929]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="mb-16">
          <div className="divider" />
          <h2 className="serif text-4xl lg:text-5xl text-white mb-4">Shipping Rates</h2>
          <p className="text-white/50 max-w-xl">
            Indicative rates per kg from Nigeria. Final pricing depends on cargo dimensions, type, and route specifics. Request a precise quote below.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px]">
            <thead>
              <tr className="border-b border-white/10">
                <th className="text-left text-[#C9A84C] text-xs tracking-widest uppercase pb-4 font-medium">Route</th>
                <th className="text-left text-[#C9A84C] text-xs tracking-widest uppercase pb-4 font-medium">Air Freight</th>
                <th className="text-left text-[#C9A84C] text-xs tracking-widest uppercase pb-4 font-medium">Sea Freight</th>
                <th className="text-left text-[#C9A84C] text-xs tracking-widest uppercase pb-4 font-medium">Min. Weight</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r, i) => (
                <tr key={r.id} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i % 2 === 0 ? "" : "bg-white/2"}`}>
                  <td className="py-4 text-white font-medium">{r.route}</td>
                  <td className="py-4 text-[#C9A84C] mono">₦{r.air.toLocaleString("en-NG")}/kg</td>
                  <td className="py-4 text-[#C9A84C] mono">₦{r.sea.toLocaleString("en-NG")}/kg</td>
                  <td className="py-4 text-white/50 mono">{r.minKg}kg</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ratesState === "loading" && <p className="text-white/40 text-sm py-6">Loading current rates…</p>}
          {ratesState === "error" && (
            <p className="text-white/50 text-sm py-6">
              We couldn't load the latest rates right now. Please refresh the page or request a custom quote below.
            </p>
          )}
        </div>

        <div className="mt-12 flex flex-wrap gap-4 items-center justify-between border-t border-white/10 pt-8">
          <p className="text-white/40 text-sm">
            * Rates are indicative and exclude duties, taxes, and destination charges. Packaging is additional.
          </p>
          <button onClick={() => onModal("rateRequest")} className="btn-gold px-6 py-3 text-sm rounded-sm">
            Request Custom Quote
          </button>
        </div>
      </div>
    </section>
  );
}

function HowItWorksSection() {
  return (
    <section id="how" className="py-24 bg-[#F5F0E8]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="mb-16">
          <div className="divider" />
          <h2 className="serif text-4xl lg:text-5xl text-[#0B1929] mb-4">How It Works</h2>
          <p className="text-[#4a5568] max-w-xl">
            A clear, proven process from your enquiry to delivery — every step managed by our expert team.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
          {STEPS.map((s) => (
            <div key={s.n} className="relative">
              <div className="flex items-start gap-5">
                <div className="flex-shrink-0">
                  <div className="w-12 h-12 bg-[#0B1929] flex items-center justify-center">
                    <span className="mono text-[#C9A84C] text-sm font-bold">{s.n}</span>
                  </div>
                </div>
                <div>
                  <h3 className="serif text-lg text-[#0B1929] mb-2">{s.title}</h3>
                  <p className="text-[#4a5568] text-sm leading-relaxed">{s.desc}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Visual journey strip */}
        <div className="mt-20 bg-[#0B1929] p-8">
          <div className="flex items-center justify-between overflow-x-auto gap-4 min-w-0">
            {["Lagos, NG", "→", "Customs", "→", "Airline / Ship", "→", "Transit", "→", "Destination", "→", "Your Door"].map((item, i) => (
              <div key={i} className={`text-xs flex-shrink-0 ${item === "→" ? "text-[#C9A84C] text-lg" : "text-white font-medium tracking-wide"}`}>
                {item}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function AboutSection() {
  return (
    <section id="about" className="py-24 bg-white">
      <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-16 items-center">
        <div>
          <div className="divider" />
          <h2 className="serif text-4xl lg:text-5xl text-[#0B1929] mb-6">
            About<br /><span className="text-[#C9A84C]">Hamsy-G Global</span>
          </h2>
          <p className="text-[#4a5568] leading-relaxed mb-5">
            Hamsy-G Global Logistics LTD is a freight and forwarding company built to connect Nigerian businesses and individuals with the world. We combine deep regulatory knowledge — from NDLEA compliance to customs documentation — with a personal commitment to your cargo's safety.
          </p>
          <p className="text-[#4a5568] leading-relaxed mb-5">
            From the moment your shipment reaches our warehouse, our team manages packaging, weighing, documentation, and airline handover. At the destination, our broker network ensures swift clearance and delivery — whether to your door or our office.
          </p>
          <p className="text-[#4a5568] leading-relaxed mb-10">
            We believe logistics should be transparent and stress-free. That's why every customer receives real-time updates, dedicated support, and clear, upfront pricing.
          </p>
          <div className="grid grid-cols-3 gap-6">
            {[["Air Freight", "✈"], ["Sea Freight", "🚢"], ["Last Mile", "🚚"]].map(([l, ic]) => (
              <div key={l} className="text-center border border-[#d4cbbf] py-5">
                <div className="text-3xl mb-2">{ic}</div>
                <div className="text-xs text-[#4a5568] tracking-wide">{l}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative">
          <img
            src="https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=700&h=800&fit=crop&auto=format"
            alt="Logistics warehouse operations"
            className="w-full object-cover"
          />
          <div className="absolute bottom-6 left-6 right-6 bg-[#0B1929] p-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-[#C9A84C] flex items-center justify-center text-[#0B1929] text-xl font-bold">✓</div>
              <div>
                <div className="text-white text-sm font-semibold">NDLEA & Customs Compliant</div>
                <div className="text-white/50 text-xs">All shipments fully documented and cleared</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ContactSection({ onModal }: { onModal: (m: Modal) => void }) {
  const contact = useSiteContact();
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", service: "International Air Freight", message: "" });
  const { send, sending, error, honeypot } = useEnquirySubmit("contact");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await send(form)) setSent(true);
  };

  return (
    <section id="contact" className="py-24 bg-[#F5F0E8]">
      <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-16">
        <div>
          <div className="divider" />
          <h2 className="serif text-4xl lg:text-5xl text-[#0B1929] mb-6">Get in Touch</h2>
          <p className="text-[#4a5568] leading-relaxed mb-10">
            Have a shipment in mind? Need a rate for a specific route? Our team responds within one business day — often faster.
          </p>

          <div className="space-y-6 mb-10">
            {([
              { label: "Email", value: contact.email, icon: "✉", href: `mailto:${contact.email}` },
              ...phoneList(contact).map((p, i) => ({ label: i ? "Phone 2" : "Phone", value: p, icon: "📞", href: telHref(p) })),
              ...whatsappList(contact).filter((w) => waNumber(w)).map((w, i) => ({ label: i ? "WhatsApp 2" : "WhatsApp", value: w, icon: "💬", href: `https://wa.me/${waNumber(w)}` })),
              { label: "Office", value: contact.address, icon: "📍", href: "" },
              ...(contact.hours ? [{ label: "Hours", value: contact.hours, icon: "🕐", href: "" }] : []),
            ] as { label: string; value: string; icon: string; href: string }[]).map((c) => (
              <div key={c.label} className="flex items-center gap-4">
                <div className="w-10 h-10 shrink-0 bg-[#0B1929] flex items-center justify-center text-lg">{c.icon}</div>
                <div>
                  <div className="text-xs text-[#4a5568] tracking-wide uppercase mb-0.5">{c.label}</div>
                  {c.href ? (
                    <a href={c.href} {...(c.href.startsWith("https:") && { target: "_blank", rel: "noopener noreferrer" })} className="text-[#0B1929] font-medium text-sm hover:text-[#C9A84C] break-all">{c.value}</a>
                  ) : (
                    <div className="text-[#0B1929] font-medium text-sm whitespace-pre-line">{c.value}</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {activeSocials(contact).length > 0 && (
            <div className="mb-10">
              <div className="text-xs text-[#4a5568] tracking-wide uppercase mb-3">Follow Us</div>
              <SocialLinks contact={contact} tone="light" />
            </div>
          )}

          {/* Quick actions */}
          <div className="border-t border-[#d4cbbf] pt-8 space-y-3">
            <button onClick={() => onModal("invoice")} className="w-full border border-[#0B1929] text-[#0B1929] py-3 text-sm font-medium tracking-wide hover:bg-[#0B1929] hover:text-white transition-colors">
              Generate Invoice
            </button>
            <button onClick={() => onModal("payment")} className="w-full btn-gold py-3 text-sm rounded-sm">
              Make Payment
            </button>
          </div>
        </div>

        {/* Contact form */}
        <div className="bg-white border border-[#d4cbbf] p-8">
          {sent ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-16 h-16 bg-[#C9A84C] flex items-center justify-center text-[#0B1929] text-3xl mb-5">✓</div>
              <h3 className="serif text-2xl text-[#0B1929] mb-3">Enquiry Received</h3>
              <p className="text-[#4a5568] text-sm leading-relaxed">
                Thank you, {form.name}. Your message has been sent to our team, and we will reply to {form.email} within one business day.
              </p>
              <button onClick={() => { setSent(false); setForm({ ...form, message: "" }); }} className="mt-6 btn-outline px-6 py-2 text-sm rounded-sm">
                Send Another
              </button>
            </div>
          ) : (
            <>
              <h3 className="serif text-xl text-[#0B1929] mb-6">Send us a Message</h3>
              <form onSubmit={handleSubmit} className="space-y-4 relative">
                {honeypot}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-[#4a5568] tracking-wide uppercase block mb-1.5">Full Name *</label>
                    <input
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full px-4 py-3 border border-[#d4cbbf] text-sm bg-white rounded-sm"
                      placeholder="Your name"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#4a5568] tracking-wide uppercase block mb-1.5">Phone</label>
                    <input
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full px-4 py-3 border border-[#d4cbbf] text-sm bg-white rounded-sm"
                      placeholder="+234 ..."
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-[#4a5568] tracking-wide uppercase block mb-1.5">Email *</label>
                  <input
                    required
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-4 py-3 border border-[#d4cbbf] text-sm bg-white rounded-sm"
                    placeholder="your@email.com"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#4a5568] tracking-wide uppercase block mb-1.5">Service Interest</label>
                  <select value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })} className="w-full px-4 py-3 border border-[#d4cbbf] text-sm bg-white rounded-sm text-[#0B1929]">
                    <option>International Air Freight</option>
                    <option>International Sea Freight</option>
                    <option>Importation</option>
                    <option>Express Courier (DHL &amp; others)</option>
                    <option>Cargo Packaging</option>
                    <option>Cargo Warehousing</option>
                    <option>Doorstep Delivery</option>
                    <option>Office Pick-Up</option>
                    <option>General Enquiry</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-[#4a5568] tracking-wide uppercase block mb-1.5">Message *</label>
                  <textarea
                    required
                    rows={4}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    className="w-full px-4 py-3 border border-[#d4cbbf] text-sm bg-white rounded-sm resize-none"
                    placeholder="Describe your cargo and shipping requirements..."
                  />
                </div>
                {error && <p className="text-red-500 text-sm">{error}</p>}
                <button type="submit" disabled={sending} className="w-full btn-gold py-3.5 text-sm rounded-sm disabled:opacity-60">
                  {sending ? "Sending…" : "Send Enquiry"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Footer({ onNav, onAdmin }: { onNav: (p: NavPage) => void; onAdmin?: () => void }) {
  const contact = useSiteContact();
  return (
    <footer className="bg-[#0B1929] pt-16 pb-8">
      <div className="max-w-7xl mx-auto px-6">
        <div className="grid md:grid-cols-4 gap-10 pb-12 border-b border-white/10">
          <div className="md:col-span-2">
            <div className="flex items-center gap-3 mb-5">
              <BrandLogo size={52} />
              <div>
                <div className="text-white font-semibold text-sm">Hamsy-G Global Logistics LTD</div>
                <div className="text-[#C9A84C] text-xs italic">Your Path to Smooth Deliveries</div>
              </div>
            </div>
            <p className="text-white/40 text-sm leading-relaxed max-w-xs">
              Connecting Nigeria to the world through reliable, compliant, and transparent freight solutions.
            </p>
          </div>
          <div>
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-5">Navigation</div>
            <div className="space-y-2.5">
              {(["home", "services", "how", "about", "contact"] as NavPage[]).map((p) => (
                <button key={p} onClick={() => onNav(p)} className="block text-white/50 text-sm hover:text-white transition-colors capitalize">
                  {p === "how" ? "How It Works" : p}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-5">Contact</div>
            <div className="space-y-2.5 text-white/50 text-sm">
              <div><a href={`mailto:${contact.email}`} className="hover:text-white break-all">{contact.email}</a></div>
              {phoneList(contact).map((p) => <div key={p}>{telHref(p) ? <a href={telHref(p)} className="hover:text-white">{p}</a> : p}</div>)}
              {whatsappList(contact).filter((w) => waNumber(w)).map((w) => <div key={w}><a href={`https://wa.me/${waNumber(w)}`} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp: {w}</a></div>)}
              <div className="whitespace-pre-line">{contact.address}</div>
              {contact.hours && <div className="text-[#C9A84C] text-xs mt-4">{contact.hours}</div>}
            </div>
            {activeSocials(contact).length > 0 && (
              <div className="mt-6">
                <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-3">Follow Us</div>
                <SocialLinks contact={contact} />
              </div>
            )}
          </div>
        </div>
        <div className="pt-8 flex flex-wrap items-center justify-between gap-4">
          <p className="text-white/30 text-xs">© 2026 Hamsy-G Global Logistics LTD. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <p className="text-white/20 text-xs">Secure payments by Paystack</p>
            {onAdmin && (
              <button onClick={onAdmin} className="text-white/10 hover:text-white/30 text-xs transition-colors">
                Staff
              </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}

// ─── Modals ───────────────────────────────────────────────────────────────────

/** Signs a customer out after CLIENT_IDLE_MS with no activity, with a one-minute warning first.
 *  Activity in any of their open tabs counts (it's shared through localStorage). */
function IdleSignOut({ onSignedOut }: { onSignedOut: () => void }) {
  const WARN_MS = 60 * 1000;
  const [left, setLeft] = useState<number | null>(null); // seconds left, while the warning shows
  useEffect(() => {
    markClientActive();
    let lastWrite = 0;
    const activity = () => {
      const now = Date.now();
      if (now - lastWrite > 10000) { lastWrite = now; markClientActive(); }
    };
    const events = ["mousedown", "mousemove", "keydown", "scroll", "touchstart", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));
    const tick = window.setInterval(() => {
      const idle = Date.now() - clientLastActive();
      if (idle >= CLIENT_IDLE_MS) { clientIdleSignOut(); onSignedOut(); return; }
      setLeft(idle >= CLIENT_IDLE_MS - WARN_MS ? Math.ceil((CLIENT_IDLE_MS - idle) / 1000) : null);
    }, 1000);
    return () => { events.forEach((e) => window.removeEventListener(e, activity)); window.clearInterval(tick); };
  }, [onSignedOut]);
  if (left === null) return null;
  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="idle-title">
      <div className="bg-white max-w-sm w-full p-6 text-center shadow-2xl">
        <div className="text-3xl mb-2">⏳</div>
        <h2 id="idle-title" className="serif text-2xl text-[#0B1929] mb-2">Are you still there?</h2>
        <p className="text-sm text-[#4a5568] mb-1">For your security, you'll be signed out because you've been inactive.</p>
        <p className="text-sm text-[#0B1929] mb-5">Signing out in <strong className="mono text-[#9a7b2e]">{left}s</strong></p>
        <div className="flex gap-2">
          <button onClick={() => { markClientActive(); setLeft(null); }} className="flex-1 btn-gold py-2.5 text-sm rounded-sm font-semibold">Stay signed in</button>
          <button onClick={() => { clientIdleSignOut(); onSignedOut(); }} className="px-4 border border-[#d4cbbf] text-sm text-[#4a5568]">Sign out</button>
        </div>
      </div>
    </div>
  );
}

function ModalWrapper({ onClose, children, title, wide = false }: { onClose: () => void; children: React.ReactNode; title: string; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  return (
    <div className="modal-backdrop fixed inset-0 z-[100] bg-[#0B1929]/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className={`modal-box bg-white w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[90vh] overflow-y-auto relative`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-6 border-b border-[#d4cbbf] sticky top-0 bg-white z-10">
          <h2 className="serif text-xl text-[#0B1929]">{title}</h2>
          <button onClick={onClose} className="text-[#4a5568] hover:text-[#0B1929] text-2xl leading-none">&times;</button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function TrackModal({ onClose, initialRef }: { onClose: () => void; initialRef?: string }) {
  return (
    <ModalWrapper onClose={onClose} title="Track Your Shipment">
      <p className="text-[#4a5568] text-sm mb-6">Enter your shipment reference number to view real-time status.</p>
      <TrackingForm initialRef={initialRef} />
    </ModalWrapper>
  );
}

// Matches a destination country to a row in the public rates table (e.g. "Nigeria → UK").
// perItem: the weight and size are for each piece (multiplied by the quantity); otherwise for all pieces together.
type PackageRow = { id: number; label: string; weight: string; boxes: string; quantity: string; l: string; w: string; h: string; perItem: boolean };
const newPackage = (id: number): PackageRow => ({ id, label: "", weight: "", boxes: "1", quantity: "1", l: "", w: "", h: "", perItem: true });

// The "Getting the cargo to us" (drop off / collect) choice in the booking form. Hidden at the owner's request.
const SHOW_COLLECTION = false;

// Price calculator. Anyone can see an estimate; only customers signed in to an account can book.
function EnquiryModal({ onClose, signedIn, onAccount }: { onClose: () => void; signedIn: boolean; onAccount: (m: LoginMode) => void; prefill?: { name: string; email: string; phone: string } }) {
  const [confirming, setConfirming] = useState(false);
  const [extraNote, setExtraNote] = useState("");
  const [sending, setSending] = useState(false);
  const [bookErr, setBookErr] = useState("");
  const [booked, setBooked] = useState<{ name: string; phone: string; email: string } | null>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const [rates, setRates] = useState<ShippingRate[]>([]);
  const [form, setForm] = useState({
    originCountry: DEFAULT_ORIGIN_COUNTRY, originCity: "Ikeja",
    destinationCountry: "GB", destinationCity: "",
    service: "Air Freight" as ServiceType,
    courier: "DHL",
    shipDateRaw: "",
    cargo: "",
    receiveBy: "" as "" | "door" | "pickup",
    // How the cargo reaches us: brought to the office, or collected from the customer.
    collect: "" as "" | "dropoff" | "collect",
    pickupAddress: "",
    cartons: "", cartonsBig: "", crates: "", cratesBig: "",
    insure: false, declaredValue: "",
    services: [] as string[],
  });
  const [fees, setFees] = useState<FeeSettings>(DEFAULT_FEES);
  const [agreed, setAgreed] = useState(false);
  const [packages, setPackages] = useState<PackageRow[]>([newPackage(1)]);
  // Receiver: pick from the customer's saved receivers, or type a new one (and optionally save it).
  const [receiver, setReceiver] = useState<ShipmentReceiver>({ name: "", phone: "", email: "", address: "" });
  const [known, setKnown] = useState<ShipmentReceiver[]>([]);
  const [saveRcv, setSaveRcv] = useState(true);
  const [pickedRcv, setPickedRcv] = useState("");
  useEffect(() => {
    if (!signedIn) return;
    loadReceivers().then((r) => setKnown([...r.saved, ...r.past])).catch(() => {});
  }, [signedIn]);
  const setRcv = (patch: Partial<ShipmentReceiver>) => { setReceiver((r) => ({ ...r, ...patch })); setPickedRcv(""); };
  const rcvKey = (r: ShipmentReceiver) => `${r.name}|${r.phone}`;

  const updatePkg = (id: number, patch: Partial<PackageRow>) =>
    setPackages((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const addPkg = () => setPackages((list) => (list.length >= 20 ? list : [...list, newPackage(Math.max(...list.map((p) => p.id)) + 1)]));
  const removePkg = (id: number) => setPackages((list) => (list.length > 1 ? list.filter((p) => p.id !== id) : list));

  useEffect(() => {
    loadRates().then(setRates).catch(() => {});
    loadPublicFees().then(setFees).catch(() => {});
  }, []);

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const originCities = getCitiesForCountry(form.originCountry);
  const destinationCities = getCitiesForCountry(form.destinationCountry);

  // Same pricing rules as the staff Register Shipment form, summed across all packages
  const pkgCalc = packages.map((p) => {
    const weight = parseFloat(p.weight) || 0;
    const qty = Math.max(1, parseInt(p.quantity) || 1);
    const l = parseFloat(p.l) || 0, w = parseFloat(p.w) || 0, h = parseFloat(p.h) || 0;
    return { ...p, weightNum: weight, qty, l, w, h };
  });
  const pkgList: ShipmentPackage[] = pkgCalc.map((p) => ({
    label: p.label.trim(), weight: p.weightNum, quantity: p.qty, boxes: Math.max(1, parseInt(p.boxes) || 1), dimensions: { l: p.l, w: p.w, h: p.h },
    ...(!p.perItem && { weightIsTotal: true }),
  }));
  const totals = packageTotals(pkgList, form.service);
  const { pieces: totalPieces, actualKg, volKg, chargeableKg } = totals;
  const rate = findRateFor(rates, { fromCode: form.originCountry, fromCity: form.originCity, toCode: form.destinationCountry, toCity: form.destinationCity });
  const perKg = ratePerKg(rate, form.service);
  const belowMin = rate ? chargeableKg > 0 && chargeableKg < rate.minKg : false;
  const billedKg = Math.max(chargeableKg, rate?.minKg ?? 0);
  const freight = billedKg * perKg;
  // Doorstep delivery adds the route's per-kg doorstep price (set in admin → Rates).
  const doorPerKg = form.receiveBy === "door" ? rate?.door || 0 : 0;
  const doorCharge = Math.round(billedKg * doorPerKg * 100) / 100;
  // Packaging, insurance and other services, priced like the staff Register Shipment form.
  const naira0 = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
  const count = (v: string) => Math.max(0, parseInt(v) || 0);
  const packing = [
    { key: "cartons", n: count(form.cartons), one: "small carton", price: fees.cartonPrice },
    { key: "cartonsBig", n: count(form.cartonsBig), one: "big carton", price: fees.cartonBigPrice },
    { key: "crates", n: count(form.crates), one: "small crate", price: fees.cratePrice },
    { key: "cratesBig", n: count(form.cratesBig), one: "big crate", price: fees.crateBigPrice },
  ] as const;
  const declared = Math.max(0, parseFloat(form.declaredValue) || 0);
  const insuranceAmount = form.insure && declared > 0 ? Math.round(Math.max(declared * fees.insurancePercent / 100, fees.insuranceMin) * 100) / 100 : 0;
  const pickedServices = fees.services.filter((x) => form.services.includes(x.id));
  const charges = [
    ...packing.filter((x) => x.n > 0).map((x) => ({ label: `${x.n} ${x.one}${x.n > 1 ? "s" : ""} × ${naira0(x.price)}`, amount: x.n * x.price })),
    ...(insuranceAmount > 0 ? [{ label: `Insurance (${fees.insurancePercent}% of ${naira0(declared)})`, amount: insuranceAmount }] : []),
    ...pickedServices.map((x) => ({ label: x.label, amount: x.amount })),
  ].filter((c) => c.amount > 0);
  const extraTotal = charges.reduce((n, c) => n + c.amount, 0);
  const subtotal = freight + doorCharge + extraTotal;
  const vatPercent = useVatPercent();
  const vat = subtotal * vatPercent / 100;
  const total = subtotal + vat;
  const hasEstimate = !!rate && perKg > 0 && chargeableKg > 0;
  const serviceText = form.service === "Express Courier" ? `Express Courier (${form.courier})` : form.service;

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signedIn) return;
    if (!confirming) {
      setConfirming(true);
      setTimeout(() => confirmRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      return;
    }
    setSending(true); setBookErr("");
    const shipDate = form.shipDateRaw
      ? new Date(form.shipDateRaw + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
      : "";
    try {
      const who = await bookShipment({
        service: serviceText,
        origin: `${form.originCity}, ${countryName(form.originCountry)}`,
        destination: `${form.destinationCity}, ${countryName(form.destinationCountry)}`,
        shipDate,
        packages: pkgCalc
          .map((p, i) =>
            `${i + 1}. ${p.label || "Package"} — ` +
            (p.perItem ? `${p.qty} × ${p.weightNum} kg` : `${p.qty} pcs, ${p.weightNum} kg in total`) +
            (p.l && p.w && p.h ? `, ${p.l} × ${p.w} × ${p.h} cm${p.perItem && p.qty > 1 ? " each" : ""}` : ", no dimensions given")
          )
          .join("\n"),
        totals: `${packages.length} package type${packages.length > 1 ? "s" : ""}, ${totals.boxes} box${totals.boxes > 1 ? "es" : ""}, ${totalPieces} piece${totalPieces > 1 ? "s" : ""} · actual ${actualKg.toFixed(2)} kg · volumetric ${volKg.toFixed(2)} kg`,
        chargeableWeight: chargeableKg ? `${chargeableKg.toFixed(2)} kg` : "",
        estimate: hasEstimate ? `${naira(total)} (${rate!.route}, ₦${perKg.toLocaleString("en-NG")}/kg${doorCharge > 0 ? ` + doorstep ₦${doorPerKg.toLocaleString("en-NG")}/kg` : ""}${extraTotal > 0 ? ` + extras ${naira(extraTotal)}` : ""}${vatPercent > 0 ? ` incl. ${vatPercent}% VAT` : ""})` : "",
        cargo: form.cargo,
        notes: extraNote.trim(),
        receiveBy: form.receiveBy === "door" ? "Doorstep delivery" : form.receiveBy === "pickup" ? "Office pick-up" : "",
        ...(form.service === "Express Courier" && { courier: form.courier }),
        pickup: form.collect === "collect" ? `Please collect from: ${form.pickupAddress.trim()}` : form.collect === "dropoff" ? "Customer will drop it at the office" : "",
        ...Object.fromEntries(packing.filter((x) => x.n > 0).map((x) => [x.key, String(x.n)])),
        ...(declared > 0 && { declaredValue: naira0(declared) }),
        ...(form.insure && declared > 0 && { insurance: `Yes, insure it (${naira0(insuranceAmount)})` }),
        ...(pickedServices.length > 0 && { extraServices: pickedServices.map((x) => x.label).join(", ") }),
        agreed: "Customer confirmed the cargo has no prohibited or dangerous goods",
        ...(receiver.name.trim() && { receiverInfo: { ...receiver, name: receiver.name.trim(), phone: receiver.phone.trim(), email: receiver.email?.trim() || "", address: receiver.address.trim() }, saveReceiver: !pickedRcv && saveRcv }),
        packageList: pkgList,
      });
      setBooked(who);
    } catch (err) {
      setBookErr(err instanceof Error ? err.message : "Sorry, something went wrong. Please try again.");
    } finally { setSending(false); }
  };

  if (booked) return (
    <ModalWrapper onClose={onClose} title="Booking Sent">
      <div className="text-center py-8">
        <div className="w-16 h-16 bg-[#C9A84C] flex items-center justify-center text-[#0B1929] text-3xl mx-auto mb-5">✓</div>
        <h3 className="serif text-xl text-[#0B1929] mb-2">Thank you, {booked.name}!</h3>
        <p className="text-[#4a5568] text-sm">We've received your booking. Our team will contact you on {booked.phone || booked.email} to confirm the price and tell you where to drop off your cargo.</p>
        <p className="text-[#4a5568] text-xs mt-3">You can see it any time under Enquiries in your account.</p>
      </div>
    </ModalWrapper>
  );

  const input = "w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm";
  const label = "text-xs text-[#4a5568] uppercase tracking-wide block mb-1";
  const section = "text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3";

  const citySelect = (cities: string[] | null, value: string, onChange: (v: string) => void) =>
    cities ? (
      <select required value={value} onChange={(e) => onChange(e.target.value)} className={`${input} bg-white`}>
        <option value="" disabled>Select city</option>
        {cities.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    ) : (
      <input required value={value} onChange={(e) => onChange(e.target.value)} className={input} placeholder="Enter city" />
    );

  return (
    <ModalWrapper onClose={onClose} title={signedIn ? "Book a Shipment" : "Price Estimate"} wide>
      <form onSubmit={handleBook} className="space-y-6 relative">
        {/* Route */}
        <div>
          <div className={section}>Shipment Route</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
            <div>
              <label className={label}>Origin Country *</label>
              <select value={form.originCountry} onChange={(e) => set({ originCountry: e.target.value, originCity: "" })} className={`${input} bg-white`}>
                {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Origin City *</label>
              {citySelect(originCities, form.originCity, (v) => set({ originCity: v }))}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
            <div>
              <label className={label}>Destination Country *</label>
              <select value={form.destinationCountry} onChange={(e) => set({ destinationCountry: e.target.value, destinationCity: "" })} className={`${input} bg-white`}>
                {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Destination City *</label>
              {citySelect(destinationCities, form.destinationCity, (v) => set({ destinationCity: v }))}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className={label}>Service *</label>
              <select value={form.service} onChange={(e) => set({ service: e.target.value as ServiceType })} className={`${input} bg-white`}>
                <option value="Air Freight">Air Freight</option>
                <option value="Sea Freight">Sea Freight</option>
                <option value="Express Courier">Express Courier (DHL, FedEx, UPS)</option>
              </select>
              {form.service === "Express Courier" && (
                <div className="mt-2">
                  <label className={label}>Courier</label>
                  <select value={form.courier} onChange={(e) => set({ courier: e.target.value })} className={`${input} bg-white`} aria-label="Courier">
                    {COURIERS.map((c) => <option key={c} value={c}>{c === "Other" ? "Any / no preference" : c}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div>
              <label className={label}>Preferred Shipping Date</label>
              <input type="date" value={form.shipDateRaw} min={new Date().toISOString().split("T")[0]} onChange={(e) => set({ shipDateRaw: e.target.value })} className={`${input} bg-white`} />
            </div>
          </div>
        </div>

        {/* Cargo */}
        <div>
          <div className={section}>Packages / Parcels</div>
          <div className="space-y-3 mb-3">
            {packages.map((p, i) => (
              <div key={p.id} className="border border-[#d4cbbf] bg-[#F5F0E8]/50 p-3">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <span className="mono text-xs text-[#C9A84C] font-bold flex-shrink-0">#{i + 1}</span>
                    <input
                      value={p.label}
                      onChange={(e) => updatePkg(p.id, { label: e.target.value })}
                      className="flex-1 min-w-0 px-2 py-1 border border-transparent hover:border-[#d4cbbf] focus:border-[#d4cbbf] bg-transparent text-sm text-[#0B1929]"
                      placeholder="Package name (optional, e.g. Carton, Suitcase)"
                      aria-label={`Package ${i + 1} name`}
                    />
                  </div>
                  {packages.length > 1 && (
                    <button type="button" onClick={() => removePkg(p.id)} className="text-xs text-red-500 hover:underline flex-shrink-0">
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                  <div>
                    <label className={label}>Number of boxes *</label>
                    <input required type="number" min="1" value={p.boxes} onChange={(e) => updatePkg(p.id, { boxes: e.target.value })} className={`${input} bg-white`} aria-label={`Package ${i + 1} number of boxes`} />
                  </div>
                  <div>
                    <label className={label}>Number of pieces *</label>
                    <input required type="number" min="1" aria-label={`Package ${i + 1} number of pieces`} value={p.quantity} onChange={(e) => updatePkg(p.id, { quantity: e.target.value })} className={`${input} bg-white`} />
                  </div>
                  <div>
                    <label className={label}>{p.perItem ? "Weight of each (kg) *" : "Total weight (kg) *"}</label>
                    <input required type="number" min="0.1" step="0.01" value={p.weight} onChange={(e) => updatePkg(p.id, { weight: e.target.value })} className={`${input} bg-white`} placeholder="0.00" />
                  </div>
                  <div className="col-span-2">
                    <label className={label}>{p.perItem ? "Size of each — L × W × H (cm)" : "Size of the whole lot — L × W × H (cm)"}</label>
                    <div className="flex gap-2">
                      {(["l", "w", "h"] as const).map((k) => (
                        <input key={k} type="number" min="0" step="0.1" value={p[k]} onChange={(e) => updatePkg(p.id, { [k]: e.target.value })} className={`${input} bg-white`} placeholder={k.toUpperCase()} aria-label={`Package ${i + 1} ${k.toUpperCase()}`} />
                      ))}
                    </div>
                  </div>
                </div>
                {(parseInt(p.quantity) || 1) > 1 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-[#4a5568]" role="radiogroup" aria-label={`Package ${i + 1} weight is for`}>
                    <span>The weight is for:</span>
                    {([[true, "each piece"], [false, "all pieces together"]] as const).map(([v, t]) => (
                      <label key={t} className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" className="accent-[#C9A84C]" name={`per-${p.id}`} checked={p.perItem === v} onChange={() => updatePkg(p.id, { perItem: v })} />
                        {t}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <button type="button" onClick={addPkg} disabled={packages.length >= 20} className="disabled:opacity-40 text-sm px-4 py-2 border border-dashed border-[#C9A84C] text-[#0B1929] hover:bg-[#C9A84C]/10">
                + Add another package
              </button>
              <span className="text-xs text-[#4a5568] mono">
                {packages.length} type{packages.length > 1 ? "s" : ""} · {totals.boxes} box{totals.boxes > 1 ? "es" : ""} · {totalPieces} piece{totalPieces > 1 ? "s" : ""} · {actualKg.toFixed(2)} kg
              </span>
            </div>
          </div>
          <div className="mb-3">
            <label className={label}>Cargo Description *</label>
            <textarea required rows={3} value={form.cargo} onChange={(e) => set({ cargo: e.target.value })} className={`${input} resize-none`} placeholder="Contents, packaging type, any fragile or hazardous items..." />
          </div>
          <div className="mb-3">
            <label className={label}>How would you like to receive it?</label>
            <div className="grid sm:grid-cols-2 gap-2">
              {([["door", "🏠 Doorstep delivery", "We deliver to the receiver's address"], ["pickup", "🏢 Office pick-up", "Collect from our destination office"]] as const).map(([v, t, d]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={form.receiveBy === v}
                  onClick={() => set({ receiveBy: form.receiveBy === v ? "" : v })}
                  className={`text-left px-4 py-3 border rounded-sm ${form.receiveBy === v ? "border-[#C9A84C] bg-[#C9A84C]/10" : "border-[#d4cbbf] bg-white hover:border-[#C9A84C]"}`}
                >
                  <div className="text-sm text-[#0B1929] font-medium">{t}</div>
                  <div className="text-xs text-[#4a5568]">
                    {d}
                    {v === "door" && rate?.door ? <span className="text-[#9a7b2e] font-medium"> · +₦{rate.door.toLocaleString("en-NG")}/kg</span> : null}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Collection: how the cargo gets to us. Hidden for now; set SHOW_COLLECTION to true to bring it back. */}
        {SHOW_COLLECTION && <div>
          <div className={section}>Getting the cargo to us</div>
          <div className="grid sm:grid-cols-2 gap-2">
            {([["dropoff", "🏢 I'll drop it off", "Bring it to our office"], ["collect", "🚚 Collect it from me", "We pick it up from your address"]] as const).map(([v, t, d]) => (
              <button
                key={v}
                type="button"
                aria-pressed={form.collect === v}
                onClick={() => set({ collect: form.collect === v ? "" : v })}
                className={`text-left px-4 py-3 border rounded-sm ${form.collect === v ? "border-[#C9A84C] bg-[#C9A84C]/10" : "border-[#d4cbbf] bg-white hover:border-[#C9A84C]"}`}
              >
                <div className="text-sm text-[#0B1929] font-medium">{t}</div>
                <div className="text-xs text-[#4a5568]">{d}</div>
              </button>
            ))}
          </div>
          {form.collect === "collect" && (
            <div className="mt-3">
              <label className={label}>Pick-up address *</label>
              <input required value={form.pickupAddress} onChange={(e) => set({ pickupAddress: e.target.value })} className={input} placeholder="House number, street, area, city" />
              <p className="text-[11px] text-[#4a5568] mt-1">We'll confirm the pick-up day and any pick-up fee with you.</p>
            </div>
          )}
        </div>}

        {/* Packaging, insurance and other services */}
        <div>
          <div className={section}>Packaging, insurance &amp; extras</div>
          <div className="border border-[#d4cbbf] bg-[#faf7f1] p-4 space-y-4">
            <div className="text-xs text-[#4a5568]">Cartons and crates we supply</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {packing.map((x) => {
                const name = `${x.key.startsWith("carton") ? "📦" : "🪵"} ${x.one[0].toUpperCase()}${x.one.slice(1)}s`;
                return (
                  <div key={x.key}>
                    <label className="text-xs text-[#4a5568] block mb-1">{name} <span className="text-[#9a7b2e] whitespace-nowrap">({naira0(x.price)} each)</span></label>
                    <input type="number" min="0" step="1" inputMode="numeric" value={form[x.key]} onChange={(e) => set({ [x.key]: e.target.value })} className={`${input} bg-white`} placeholder="0" aria-label={name.slice(3)} />
                  </div>
                );
              })}
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-[#4a5568] block mb-1">💰 Value of the goods (₦)</label>
                <input type="number" min="0" step="any" inputMode="decimal" required={form.insure} value={form.declaredValue} onChange={(e) => set({ declaredValue: e.target.value })} className={`${input} bg-white`} placeholder="e.g. 250000" aria-label="Value of the goods" />
              </div>
            </div>
            <label className="flex items-start gap-2 text-sm text-[#0B1929] cursor-pointer">
              <input type="checkbox" className="w-4 h-4 mt-0.5 accent-[#C9A84C]" checked={form.insure} onChange={(e) => set({ insure: e.target.checked })} />
              <span>🛡 Insure my cargo <span className="text-[#9a7b2e] text-xs">({fees.insurancePercent}% of the value{fees.insuranceMin > 0 ? `, minimum ${naira0(fees.insuranceMin)}` : ""})</span>
                {form.insure && !declared && <span className="block text-xs text-red-500">Enter the value of the goods above.</span>}
              </span>
            </label>
            {fees.services.length > 0 && (
              <div>
                <div className="text-xs text-[#4a5568] mb-2">Other services</div>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  {fees.services.map((x) => (
                    <label key={x.id} className="flex items-center gap-2 text-sm text-[#0B1929] cursor-pointer">
                      <input type="checkbox" className="w-4 h-4 accent-[#C9A84C]" checked={form.services.includes(x.id)}
                        onChange={(e) => set({ services: e.target.checked ? [...form.services, x.id] : form.services.filter((id) => id !== x.id) })} />
                      {x.label} <span className="text-[#9a7b2e] text-xs">{naira0(x.amount)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Receiver (booking needs a signed-in customer) */}
        {signedIn && <div>
          <div className={section}>Receiver at the destination</div>
          {known.length > 0 && (
            <div className="mb-3">
              <label className={label}>Choose a saved receiver</label>
              <select
                value={pickedRcv}
                onChange={(e) => {
                  const r = known.find((k) => rcvKey(k) === e.target.value);
                  setPickedRcv(e.target.value);
                  setReceiver(r ? { name: r.name, phone: r.phone, email: r.email || "", address: r.address } : { name: "", phone: "", email: "", address: "" });
                }}
                className={`${input} bg-white`}
                aria-label="Choose a saved receiver"
              >
                <option value="">+ New receiver</option>
                {known.map((r) => <option key={rcvKey(r)} value={rcvKey(r)}>{r.name}{r.phone ? ` · ${r.phone}` : ""}{r.address ? ` · ${r.address.slice(0, 40)}` : ""}</option>)}
              </select>
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={label}>Receiver's full name *</label>
              <input required value={receiver.name} onChange={(e) => setRcv({ name: e.target.value })} className={input} placeholder="Who will receive the cargo" />
            </div>
            <div>
              <label className={label}>Receiver's phone *</label>
              <input required type="tel" value={receiver.phone} onChange={(e) => setRcv({ phone: e.target.value })} className={input} placeholder="+44 ..." />
            </div>
            <div>
              <label className={label}>Receiver's email</label>
              <input type="email" value={receiver.email || ""} onChange={(e) => setRcv({ email: e.target.value })} className={input} placeholder="Optional" />
            </div>
            <div>
              <label className={label}>Delivery address{form.receiveBy === "door" ? " *" : ""}</label>
              <input required={form.receiveBy === "door"} value={receiver.address} onChange={(e) => setRcv({ address: e.target.value })} className={input} placeholder="House number, street, city, postcode / ZIP" />
            </div>
          </div>
          {signedIn && !pickedRcv && receiver.name.trim() && (
            <label className="flex items-center gap-2 text-sm mt-3 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-[#C9A84C]" checked={saveRcv} onChange={(e) => setSaveRcv(e.target.checked)} />
              Save this receiver for next time
            </label>
          )}
        </div>}

        {/* Live estimate */}
        <div className="bg-[#0B1929] p-5">
          <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-4">Price Estimate (live)</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            {[
              ["Total Actual Weight", `${actualKg.toFixed(2)} kg`],
              ["Total Volumetric", `${volKg.toFixed(2)} kg`],
              ["Chargeable Weight", `${chargeableKg.toFixed(2)} kg`],
              ["Rate per kg", rate ? naira(perKg) : "—"],
            ].map(([l, v]) => (
              <div key={l}>
                <div className="text-white/40 text-xs mb-1">{l}</div>
                <div className="text-white mono font-medium text-sm">{v}</div>
              </div>
            ))}
          </div>
          {hasEstimate ? (
            <div className="border-t border-white/10 pt-4 space-y-1.5">
              <div className="flex justify-between text-sm"><span className="text-white/50">Freight</span><span className="text-white mono">{naira(freight)}</span></div>
              {doorCharge > 0 && <div className="flex justify-between text-sm"><span className="text-white/50">Doorstep delivery ({naira(doorPerKg)}/kg)</span><span className="text-white mono">{naira(doorCharge)}</span></div>}
              {charges.map((c) => <div key={c.label} className="flex justify-between text-sm"><span className="text-white/50">{c.label}</span><span className="text-white mono">{naira(c.amount)}</span></div>)}
              <div className="flex justify-between text-sm"><span className="text-white/50">{vatLabel(vatPercent)}</span><span className="text-white mono">{naira(vat)}</span></div>
              <div className="flex justify-between text-base font-bold pt-2 border-t border-white/10">
                <span className="text-white">Estimated Total</span>
                <span className="text-[#C9A84C] mono text-lg">{naira(total)}</span>
              </div>
              {doorCharge > 0 && <p className="text-[#C9A84C]/70 text-xs pt-1">Remote areas may cost more; we'll confirm the delivery price with you.</p>}
              {belowMin && <p className="text-[#C9A84C]/70 text-xs pt-1">Minimum charge of {rate!.minKg}kg applies on this route.</p>}
              {volKg > actualKg && <p className="text-[#C9A84C]/70 text-xs">⚠ Volumetric weight exceeds actual weight — price is based on dimensions.</p>}
            </div>
          ) : (
            <p className="text-white/40 text-xs border-t border-white/10 pt-4">
              {!rate
                ? "We don't have a listed rate for this route yet. We'll send you a custom quote."
                : !perKg
                  ? `We don't list a ${form.service === "Express Courier" ? "courier" : form.service.toLowerCase()} price for this route yet. We'll send you a custom quote.`
                  : "Enter package weights to see an estimate."}
            </p>
          )}
          <p className="text-white/30 text-[11px] mt-3">Indicative only. Excludes duties, taxes and destination charges. {signedIn ? "Your confirmed price comes when you book." : "Contact us to confirm your quote."}</p>
        </div>

        {!signedIn ? null : !confirming ? (
          <button type="submit" className="w-full btn-gold py-3 text-sm rounded-sm font-semibold">Book This Shipment</button>
        ) : (
          <div ref={confirmRef} className="border border-[#C9A84C] p-5 scroll-mt-4">
            <div className={section}>Confirm your booking</div>
            <p className="text-sm text-[#4a5568] mb-3">We'll use the name and phone number on your account. You can change them under Profile.</p>
            <label className={label}>Anything else we should know?</label>
            <textarea rows={2} value={extraNote} onChange={(e) => setExtraNote(e.target.value)} className={`${input} resize-none mb-4`} placeholder="Special handling, when you can drop off the cargo, etc." />
            <label className="flex items-start gap-2 text-sm text-[#0B1929] mb-4 cursor-pointer border border-[#d4cbbf] bg-[#faf7f1] p-3">
              <input type="checkbox" required className="w-4 h-4 mt-0.5 accent-[#C9A84C] flex-shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>I confirm my cargo has <strong>no prohibited or dangerous goods</strong>, such as weapons, drugs, explosives, flammable liquids, gas cylinders, fake goods, cash or live animals, and that the description above is true.</span>
            </label>
            {bookErr && <p className="text-red-500 text-sm mb-3">{bookErr}</p>}
            <button type="submit" disabled={sending} className="w-full btn-gold py-3 text-sm rounded-sm font-semibold disabled:opacity-60">{sending ? "Sending…" : "Send Booking"}</button>
            <p className="text-[11px] text-[#4a5568] mt-2 text-center">Nothing is charged now. You'll pay on your invoice once we've registered the shipment.</p>
          </div>
        )}

      </form>
    </ModalWrapper>
  );
}

function InvoiceModal({ onClose, mode = "invoice", onPaid, preset, prefill }: {
  onClose: () => void;
  mode?: "invoice" | "pay";
  onPaid?: (reference: string) => void;
  /** Opened from the client portal: skip the look-up step. */
  preset?: { shipment: Shipment; email: string; showInvoice?: boolean };
  /** Opened from the "Pay online" link in an invoice email: look the shipment up straight away. */
  prefill?: { ref: string; email: string };
}) {
  const contact = useSiteContact();
  const extraDefs = useInvoiceExtras();
  const [refInput, setRefInput] = useState(preset?.shipment.ref ?? prefill?.ref ?? "");
  const [emailInput, setEmailInput] = useState(preset?.email ?? prefill?.email ?? "");
  const [shipment, setShipment] = useState<Shipment | null>(preset?.shipment ?? null);
  const [notFound, setNotFound] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [looking, setLooking] = useState(false);
  const [extras, setExtras] = useState<InvoiceExtra[]>([]);
  const [generated, setGenerated] = useState(!!preset?.showInvoice);
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState("");

  // Fixed once per modal so the number doesn't change on every re-render
  const [invNum] = useState(() => `HGG-INV-${Date.now().toString().slice(-6)}`);
  const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  const canLookup = refInput.trim() !== "" && emailInput.trim() !== "" && !looking;

  const handleLookup = async () => {
    if (!canLookup) return;
    setNotFound(false);
    setLookupError("");
    setShipment(null);
    setLooking(true);
    try {
      const s = await lookupInvoice(refInput, emailInput);
      if (s) { setShipment(s); setExtras([]); }
      else setNotFound(true);
    } catch (e) {
      setLookupError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setLooking(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (prefill && !preset && prefill.ref && prefill.email) handleLookup(); }, []);

  const paid = shipment?.payment?.status === "paid" ? shipment.payment : null;
  const hasPrice = !!shipment && shipment.estimatedPrice > 0;

  const toggleExtra = (v: InvoiceExtra) => {
    if (paid) return; // locked once paid
    setExtras((prev) => prev.includes(v) ? prev.filter((e) => e !== v) : [...prev, v]);
  };

  // Opened from the client portal for a shipment with no email on file: ask for one (Paystack sends the receipt there).
  // Paystack only when the server has it set up; otherwise customers pay by bank transfer.
  const payOnline = contact.payOnline !== false;
  const hasBank = !!contact.accountNumber;
  const needsEmail = payOnline && !!preset && !preset.email;
  const payNow = async () => {
    if (!shipment || paid || paying) return;
    if (needsEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim())) {
      setPayErr("Please enter your email address. Paystack sends your receipt there.");
      return;
    }
    setPaying(true);
    setPayErr("");
    try {
      // Send the customer to Paystack's secure payment page (card / transfer / USSD).
      // Paystack sends them back to this site with ?reference=…, where PaymentResultModal confirms it.
      const start = await startPayment(shipment.ref, emailInput, extras);
      if (preset) { try { sessionStorage.setItem("hgg_return_portal", "1"); } catch { /* ignore */ } }
      window.location.assign(start.authorizationUrl);
    } catch (e) {
      setPayErr(e instanceof Error ? e.message : "We couldn't start the payment. Please try again.");
      setPaying(false);
    }
  };

  // Pricing derived from the shipment's stored estimate price breakdown
  const shipmentPackages = shipment ? getPackages(shipment) : [];
  const totals = shipment ? packageTotals(shipmentPackages, shipment.service) : null;
  const chargeableKg = totals ? totals.chargeableKg : 0;

  // Doorstep delivery is part of estimatedPrice; it's shown as its own line.
  const doorCharge = shipment?.doorCharge || 0;
  // Packaging, insurance and other services are part of estimatedPrice too, each shown as its own line.
  const charges = (shipment?.charges ?? []).filter((c) => c.amount > 0);
  const otherCharges = charges.reduce((n, c) => n + c.amount, 0);
  const perKg = shipment && shipment.estimatedPrice > 0 && chargeableKg > 0
    ? parseFloat(((shipment.estimatedPrice / (1 + (shipment.vatPercent ?? DEFAULT_VAT) / 100) - doorCharge - otherCharges) / chargeableKg).toFixed(4))
    : 0;

  // Same maths the server uses to decide the amount charged
  const effectiveExtras: InvoiceExtra[] = paid ? paid.extras : extras;
  // A paid invoice shows the VAT rate it was paid at; an unpaid one uses today's rate.
  const vatNow = useVatPercent();
  const vatPct = paid ? (paid.vatPercent ?? DEFAULT_VAT) : shipmentVatToday(shipment, vatNow);
  const inv = invoiceTotals(shipment?.estimatedPrice || 0, effectiveExtras, extraDefs, shipment?.vatPercent, vatPct);
  const freightSubtotal = inv.freight;
  // A paid invoice shows add-ons at the price they were paid at, even if prices changed since.
  const extraLines = paid?.extraLines ?? inv.lines;
  const vat = paid?.extraLines ? (freightSubtotal + paid.extraLines.reduce((n, l) => n + l.amount, 0)) * vatPct / 100 : inv.vat;
  const total = paid ? paid.amount : inv.total;
  // Add-ons to offer: switched-on ones, or (on a paid invoice) the ones that were paid for.
  const offeredExtras = paid
    ? (paid.extraLines ?? inv.lines).map((l) => ({ id: l.id, title: l.label, sub: `₦${l.amount.toLocaleString("en-NG", { minimumFractionDigits: 2 })}`, note: "" }))
    : extraDefs.filter((d) => d.enabled && !(d.id === "packaging" && charges.some((c) => c.label.startsWith("Packaging"))) && !(d.id === "insurance" && charges.some((c) => c.label.startsWith("Cargo insurance"))))
        .map((d) => ({ id: d.id, title: d.label, sub: describeExtra(d), note: d.note }));

  const lineItems: [string, number][] = shipment
    ? [
        [`${shipment.service} — ${chargeableKg.toFixed(2)}kg × ₦${perKg.toLocaleString("en-NG", { maximumFractionDigits: 2 })}/kg`, freightSubtotal - doorCharge - otherCharges],
        ...(doorCharge > 0 ? [["Doorstep delivery", doorCharge] as [string, number]] : []),
        ...charges.map((c) => [c.label, c.amount] as [string, number]),
        ...extraLines.map((l) => [l.label, l.amount] as [string, number]),
        ...(vatPct > 0 ? [[vatLabel(vatPct), vat] as [string, number]] : []),
      ]
    : [];

  const payEmailBox = (
    <div className="mb-4">
      <label htmlFor="pay-email" className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Email for your receipt</label>
      <input id="pay-email" type="email" inputMode="email" autoComplete="email" value={emailInput}
        onChange={(e) => { setEmailInput(e.target.value); setPayErr(""); }}
        placeholder="you@example.com" className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white" />
      <p className="text-[11px] text-[#4a5568] mt-1">Paystack needs an email to send your payment receipt. We'll also use it for your invoices.</p>
    </div>
  );

  if (generated && shipment) return (
    <ModalWrapper onClose={onClose} title="Invoice">
      <div className="border border-[#d4cbbf] p-6 mb-5">
        {/* Header */}
        <div className="flex items-start justify-between mb-6 pb-5 border-b border-[#d4cbbf]">
          <div>
            <div className="serif text-lg text-[#0B1929] font-bold mb-0.5">Hamsy-G Global Logistics LTD</div>
            <div className="text-[#4a5568] text-xs whitespace-pre-line">{contact.address}</div>
            <div className="text-[#4a5568] text-xs">{[contact.email, ...phoneList(contact)].join(" · ")}</div>
          </div>
          <div className="text-right">
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium">Tax Invoice</div>
            <div className="mono text-sm font-bold text-[#0B1929]">{invNum}</div>
            <div className="text-[#4a5568] text-xs">Date: {today}</div>
            {shipment.eta && <div className="text-[#4a5568] text-xs">ETA: {shipment.eta}</div>}
          </div>
        </div>

        {/* Bill-to & shipment info */}
        <div className="grid grid-cols-2 gap-5 mb-6">
          <div>
            <div className="text-xs text-[#4a5568] uppercase tracking-wide mb-1.5">Billed To</div>
            <div className="text-[#0B1929] font-semibold text-sm">{shipment.clientName}</div>
            {shipment.clientEmail && <div className="text-[#4a5568] text-xs">{shipment.clientEmail}</div>}
            {shipment.clientPhone && <div className="text-[#4a5568] text-xs">{shipment.clientPhone}</div>}
          </div>
          <div>
            <div className="text-xs text-[#4a5568] uppercase tracking-wide mb-1.5">Shipment Details</div>
            <div className="mono text-[#C9A84C] text-sm font-bold">{shipment.ref}</div>
            <div className="text-[#4a5568] text-xs">{shipment.origin} → {shipment.destination}</div>
            <div className="text-[#4a5568] text-xs">{shipment.service}</div>
            {shipmentPackages.map((p, i) => (
              <div key={i} className="text-[#4a5568] text-xs mono">{describePackage(p, i)}</div>
            ))}
            {totals && shipmentPackages.length > 1 && (
              <div className="text-[#4a5568] text-xs">{totals.pieces} pcs · {totals.actualKg.toFixed(2)}kg total</div>
            )}
          </div>
        </div>

        {/* Cargo description */}
        {shipment.cargoDesc && (
          <div className="mb-5 bg-[#F5F0E8] px-4 py-3">
            <div className="text-xs text-[#4a5568] uppercase tracking-wide mb-1">Cargo Description</div>
            <div className="text-[#0B1929] text-sm">{shipment.cargoDesc}</div>
          </div>
        )}

        {/* Line items */}
        <table className="w-full text-sm mb-4">
          <thead>
            <tr className="border-b border-[#d4cbbf]">
              <th className="text-left text-[#4a5568] text-xs tracking-wide pb-2 font-medium">Description</th>
              <th className="text-right text-[#4a5568] text-xs tracking-wide pb-2 font-medium">Amount (₦)</th>
            </tr>
          </thead>
          <tbody>
            {lineItems.map(([l, v]) => (
              <tr key={l} className="border-b border-[#d4cbbf]/40">
                <td className="py-2.5 text-[#4a5568]">{l}</td>
                <td className="py-2.5 text-right mono text-[#0B1929]">{naira(v)}</td>
              </tr>
            ))}
            <tr>
              <td className="pt-4 font-bold text-[#0B1929] text-base">{paid ? "Total Paid" : "Total Due"}</td>
              <td className="pt-4 text-right mono font-bold text-[#C9A84C] text-lg">{naira(total)}</td>
            </tr>
          </tbody>
        </table>

        {/* Footer bar */}
        <div className="bg-[#0B1929] px-4 py-3 flex items-center justify-between mt-2">
          <span className="text-white/60 text-xs">
            {paid
              ? `Paid ${new Date(paid.paidAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}${paid.method === "paystack" ? ` · Ref ${paid.reference}` : ""}`
              : "Payment due within 7 days of invoice date"}
          </span>
          <span className={`text-xs font-semibold tracking-wide ${paid ? "text-green-400" : "text-[#C9A84C]"}`}>{paid ? "PAID" : "UNPAID"}</span>
        </div>
        {!paid && hasPrice && hasBank && (
          <div className="mt-4"><BankTransferBox compact shipmentRef={shipment.ref} amount={total} clientName={shipment.clientName} /></div>
        )}
      </div>
      {needsEmail && !paid && hasPrice && payEmailBox}
      {payErr && <p className="text-red-500 text-xs mb-3">{payErr}</p>}
      <div className="flex gap-3">
        <button onClick={() => window.print()} className="flex-1 border border-[#0B1929] text-[#0B1929] py-2.5 text-sm font-medium hover:bg-[#0B1929] hover:text-white transition-colors">
          Print / Save PDF
        </button>
        {!paid && hasPrice && payOnline ? (
          <button onClick={payNow} disabled={paying} className="flex-1 btn-gold py-2.5 text-sm rounded-sm disabled:opacity-60">
            {paying ? "Redirecting…" : `Pay ${naira(total)} online`}
          </button>
        ) : (
          <button onClick={onClose} className="flex-1 btn-gold py-2.5 text-sm rounded-sm">Done</button>
        )}
      </div>
    </ModalWrapper>
  );

  return (
    <ModalWrapper onClose={onClose} title={mode === "pay" ? "Pay Your Invoice" : "Generate Invoice"}>
      {/* Step 1 — look up reference (skipped when opened from the client portal) */}
      <div className={preset ? "hidden" : "mb-5"}>
        <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1.5">
          Shipment Reference Number *
        </label>
        <input
          value={refInput}
          onChange={(e) => { setRefInput(e.target.value); setNotFound(false); }}
          onKeyDown={(e) => e.key === "Enter" && handleLookup()}
          className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm mono mb-3"
          placeholder="e.g. HGG-2026-AB12CD"
        />
        <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1.5">
          Email Used When Booking *
        </label>
        <div className="flex gap-2">
          <input
            type="email"
            value={emailInput}
            onChange={(e) => { setEmailInput(e.target.value); setNotFound(false); }}
            onKeyDown={(e) => e.key === "Enter" && handleLookup()}
            className="flex-1 px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm"
            placeholder="email@example.com"
          />
          <button
            onClick={handleLookup}
            disabled={!canLookup}
            className="btn-gold px-5 py-2.5 text-sm rounded-sm disabled:opacity-50"
          >
            {looking ? "..." : "Look Up"}
          </button>
        </div>
        {notFound && (
          <p className="text-red-500 text-xs mt-2">
            We couldn't find a shipment with that reference and email. Check both and try again, or contact our office.
          </p>
        )}
        {lookupError && <p className="text-red-500 text-xs mt-2">{lookupError}</p>}
      </div>

      {/* Step 2 — shipment found, show summary + add-ons */}
      {shipment && (
        <>
          {/* Shipment confirmation card */}
          <div className="bg-[#F5F0E8] border border-[#d4cbbf] p-4 mb-5">
            <div className="flex items-start justify-between mb-3">
              <div>
                <div className="mono text-[#C9A84C] text-sm font-bold">{shipment.ref}</div>
                <div className="text-[#0B1929] font-semibold text-sm mt-0.5">{shipment.clientName}</div>
                {shipment.clientEmail && <div className="text-[#4a5568] text-xs">{shipment.clientEmail}</div>}
              </div>
              <span className="text-xs bg-white border border-[#d4cbbf] px-2 py-1 text-[#4a5568]">{shipment.status}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <div><span className="text-[#4a5568]">Route: </span><span className="text-[#0B1929]">{shipment.origin} → {shipment.destination}</span></div>
              <div><span className="text-[#4a5568]">Service: </span><span className="text-[#0B1929]">{shipment.service}</span></div>
              <div><span className="text-[#4a5568]">Packages: </span><span className="mono text-[#0B1929]">{shipmentPackages.length} ({totals?.pieces} pcs)</span></div>
              <div><span className="text-[#4a5568]">Total weight: </span><span className="mono text-[#0B1929]">{totals?.actualKg.toFixed(2)}kg</span></div>
              {shipment.eta && <div><span className="text-[#4a5568]">ETA: </span><span className="text-[#0B1929]">{shipment.eta}</span></div>}
              <div><span className="text-[#4a5568]">Chargeable kg: </span><span className="mono text-[#0B1929]">{chargeableKg.toFixed(2)}kg</span></div>
            </div>
          </div>

          {/* Add-ons */}
          {offeredExtras.length > 0 && <div className="mb-5">
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-2">{paid ? "Add-Ons Paid For" : "Optional Add-Ons"}</label>
            <div className="flex flex-col gap-2">
              {offeredExtras.map(({ id: v, title: l, sub, note }) => (
                <label key={v} className={`flex items-center justify-between gap-3 border px-4 py-3 ${paid ? "cursor-default" : "cursor-pointer"} transition-colors ${effectiveExtras.includes(v) ? "border-[#C9A84C] bg-[#C9A84C]/5" : "border-[#d4cbbf] hover:border-[#C9A84C]/50"}`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-4 h-4 flex-shrink-0 border flex items-center justify-center ${effectiveExtras.includes(v) ? "bg-[#C9A84C] border-[#C9A84C]" : "border-[#d4cbbf]"}`}>
                      {effectiveExtras.includes(v) && <span className="text-[#0B1929] text-[10px] font-bold">✓</span>}
                    </div>
                    <span>
                      <span className="text-[#0B1929] text-sm font-medium block">{l}</span>
                      {note && <span className="text-[11px] text-[#4a5568] block">{note}</span>}
                    </span>
                  </div>
                  <span className="text-[#4a5568] text-xs mono">{sub}</span>
                  <input type="checkbox" className="hidden" checked={effectiveExtras.includes(v)} disabled={!!paid} onChange={() => toggleExtra(v)} />
                </label>
              ))}
            </div>
          </div>}

          {/* Live price breakdown */}
          <div className="bg-[#0B1929] p-4 mb-5">
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3">Invoice Breakdown</div>
            <div className="space-y-1.5 text-sm">
              {lineItems.map(([l, v]) => (
                <div key={l} className="flex justify-between">
                  <span className="text-white/60">{l}</span>
                  <span className="mono text-white">{naira(v)}</span>
                </div>
              ))}
              <div className="flex justify-between font-bold pt-2 border-t border-white/10">
                <span className="text-white">{paid ? "Total Paid" : "Total Due"}</span>
                <span className="mono text-[#C9A84C] text-base">{naira(total)}</span>
              </div>
            </div>
          </div>

          {paid && (
            <div className="bg-green-50 border border-green-200 text-green-800 text-sm px-4 py-3 mb-4">
              ✓ Paid on {new Date(paid.paidAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}. Thank you!
            </div>
          )}
          {!hasPrice && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-3 mb-4">
              This shipment doesn't have a price yet. Please contact our office for your invoice.
            </div>
          )}
          {needsEmail && !paid && hasPrice && payEmailBox}
          {payErr && <p className="text-red-500 text-xs mb-3">{payErr}</p>}

          {mode === "pay" && !paid && hasPrice ? (
            <div className="space-y-3">
              {payOnline && (
                <>
                  <button onClick={payNow} disabled={paying} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">
                    {paying ? "Redirecting to Paystack…" : `Pay ${naira(total)} securely online`}
                  </button>
                  <p className="text-[11px] text-[#4a5568] text-center">Card, bank transfer or USSD on Paystack's secure page. Your invoice updates straight away.</p>
                </>
              )}
              {hasBank && payOnline && <div className="flex items-center gap-3 text-[11px] text-[#4a5568] uppercase tracking-wide"><span className="flex-1 border-t border-[#d4cbbf]" />or<span className="flex-1 border-t border-[#d4cbbf]" /></div>}
              <BankTransferBox shipmentRef={shipment.ref} amount={total} clientName={shipment.clientName} />
              {!payOnline && !hasBank && (
                <div className="bg-[#F5F0E8] border border-[#d4cbbf] text-sm text-[#0B1929] px-4 py-3">
                  To pay, please contact our office{phoneList(contact).length ? <> on <strong className="whitespace-nowrap">{phoneList(contact).join(" or ")}</strong></> : ""} for our account details.
                </div>
              )}
              <button onClick={() => setGenerated(true)} className="w-full border border-[#0B1929] text-[#0B1929] py-2.5 text-sm font-medium">View Invoice</button>
            </div>
          ) : (
            <div className="space-y-2">
              <button onClick={() => setGenerated(true)} className="w-full btn-gold py-3 text-sm rounded-sm">
                {paid ? "View Receipt / Invoice" : "Generate Invoice"}
              </button>
              {!paid && hasPrice && payOnline && (
                <button onClick={payNow} disabled={paying} className="w-full border border-[#0B1929] text-[#0B1929] py-2.5 text-sm font-medium disabled:opacity-60">
                  {paying ? "Redirecting to Paystack…" : `Pay ${naira(total)} Online`}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {!shipment && !notFound && (
        <p className="text-[#4a5568] text-xs text-center mt-2">
          Enter your shipment reference and the email address you gave when booking.
        </p>
      )}
    </ModalWrapper>
  );
}

function PaymentModal({ onClose, onPaid, preset, prefill }: { onClose: () => void; onPaid: (reference: string) => void; preset?: { shipment: Shipment; email: string }; prefill?: { ref: string; email: string } }) {
  return <InvoiceModal onClose={onClose} mode="pay" onPaid={onPaid} preset={preset} prefill={prefill} />;
}

/** Shown when the customer comes back from Paystack (?reference=…). Confirms the payment with our server. */
function PaymentResultModal({ reference, cancelled = false, onClose }: { reference: string; cancelled?: boolean; onClose: () => void }) {
  const [result, setResult] = useState<PaymentResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    const check = () =>
      verifyPayment(reference)
        .then((r) => {
          if (cancelled) return;
          // Paystack can take a few seconds to settle — retry briefly while still pending
          if (r.status === "pending" && !cancelled && tries++ < 4) setTimeout(check, 2500);
          else setResult(r);
        })
        .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "We couldn't confirm the payment."));
    check();
    return () => { cancelled = true; };
  }, [reference, cancelled]);

  const ok = result?.status === "paid";
  return (
    <ModalWrapper onClose={onClose} title={ok ? "Payment Successful" : cancelled ? "Payment Cancelled" : "Payment Status"}>
      <div className="text-center py-6">
        {!result && !error && <p className="text-[#4a5568] text-sm">Confirming your payment…</p>}
        {error && <p className="text-red-600 text-sm">{error}</p>}
        {result && (
          <>
            <div className={`w-16 h-16 flex items-center justify-center text-3xl mx-auto mb-5 rounded-full ${ok ? "bg-green-500 text-white" : "bg-amber-100 text-amber-700"}`}>
              {ok ? "✓" : "!"}
            </div>
            <h3 className="serif text-xl text-[#0B1929] mb-2">
              {ok ? "Thank you — payment received" : cancelled ? "Payment cancelled" : result.status === "pending" ? "Payment still processing" : "Payment not completed"}
            </h3>
            <p className="text-[#4a5568] text-sm mb-5">
              {ok
                ? "Your shipment has been marked as paid. Paystack has emailed you a receipt."
                : cancelled
                ? "You cancelled on Paystack's page, so no money was taken. You can pay any time from Make Payment."
                : result.status === "pending"
                ? "This can take a few minutes. Check your invoice again shortly — you won't be charged twice."
                : "No money was taken. You can try again from Make Payment, or contact our office."}
            </p>
            <div className="bg-[#F5F0E8] p-4 border border-[#d4cbbf] text-left text-sm space-y-1">
              <div className="flex justify-between"><span className="text-[#4a5568]">Shipment</span><span className="mono text-[#0B1929]">{result.shipmentRef}</span></div>
              <div className="flex justify-between"><span className="text-[#4a5568]">Amount</span><span className="mono text-[#C9A84C] font-semibold">{naira(result.amount)}</span></div>
              <div className="flex justify-between"><span className="text-[#4a5568]">Payment ref</span><span className="mono text-[#0B1929] text-xs">{result.reference}</span></div>
              {result.channel && <div className="flex justify-between"><span className="text-[#4a5568]">Method</span><span className="text-[#0B1929] capitalize">{result.channel.replace(/_/g, " ")}</span></div>}
            </div>
          </>
        )}
        <button onClick={onClose} className="mt-6 btn-gold px-8 py-2.5 text-sm rounded-sm">Close</button>
      </div>
    </ModalWrapper>
  );
}

function RateRequestModal({ onClose }: { onClose: () => void }) {
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", route: "", weight: "", cargo: "", service: "Air Freight" });
  const { send, sending, error, honeypot } = useEnquirySubmit("quote");

  return (
    <ModalWrapper onClose={onClose} title="Request Custom Quote">
      {sent ? (
        <div className="text-center py-8">
          <div className="w-14 h-14 bg-[#C9A84C] flex items-center justify-center text-[#0B1929] text-2xl mx-auto mb-4">✓</div>
          <h3 className="serif text-xl text-[#0B1929] mb-2">Quote Request Sent</h3>
          <p className="text-[#4a5568] text-sm">We'll send a personalised quote to {form.email} within 4 business hours.</p>
        </div>
      ) : (
        <form onSubmit={async (e) => { e.preventDefault(); if (await send(form)) setSent(true); }} className="space-y-4 relative">
          {honeypot}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Name *</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" />
            </div>
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Email *</label>
              <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" />
            </div>
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Route (Origin → Destination) *</label>
            <input required value={form.route} onChange={(e) => setForm({ ...form, route: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="e.g. Lagos → Toronto" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Service</label>
              <select value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white">
                <option>Air Freight</option><option>Sea Freight</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Weight (kg)</label>
              <input type="number" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm" placeholder="0" />
            </div>
          </div>
          <div>
            <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Cargo Description</label>
            <textarea rows={3} value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} className="w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm resize-none" placeholder="Type, dimensions, special requirements..." />
          </div>
          {error && <p className="text-red-500 text-sm">{error}</p>}
          <button type="submit" disabled={sending} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">{sending ? "Sending…" : "Request Quote"}</button>
        </form>
      )}
    </ModalWrapper>
  );
}

// Set to true to bring the website chat assistant back (needs ANTHROPIC_API_KEY in Supabase).
const CHAT_ENABLED = false;

// ─── Chat Assistant ───────────────────────────────────────────────────────────

const CHAT_WELCOME = "Hi! 👋 I'm the Hamsy-G assistant. I can check shipping rates, estimate a price, track a shipment, or explain how our service works. How can I help?";
const CHAT_SUGGESTIONS = [
  "How much to send 20kg to London by air?",
  "Track my shipment",
  "What items can't I ship?",
  "How does the process work?",
];

/** Renders **bold** and line breaks from the assistant's plain-text replies. */
function ChatText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>
      )}
    </>
  );
}

function ChatWidget({ onEnquiry }: { onEnquiry: () => void }) {
  const [open, setOpen] = useState(false);
  // The client portal's Help tab opens the chat via this event
  useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener("hgg-open-chat", h);
    return () => window.removeEventListener("hgg-open-chat", h);
  }, []);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, thinking, open]);
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || thinking) return;
    const next: ChatMessage[] = [...messages, { role: "user", content: q.slice(0, 1500) }];
    setMessages(next);
    setInput("");
    setError("");
    setThinking(true);
    try {
      const reply = await sendChat(next);
      setMessages((m) => [...m, { role: "assistant", content: reply }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sorry, something went wrong. Please try again.");
    } finally {
      setThinking(false);
    }
  };

  return (
    <>
      {/* Launcher */}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close chat assistant" : "Open chat assistant"}
        className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full bg-[#0B1929] text-[#C9A84C] shadow-2xl border-2 border-[#C9A84C] flex items-center justify-center text-2xl hover:scale-105 transition-transform"
      >
        {open ? "×" : "💬"}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Hamsy-G chat assistant"
          className="fixed z-50 bottom-24 right-4 left-4 sm:left-auto sm:right-6 sm:w-[380px] h-[min(560px,calc(100vh-8rem))] bg-white shadow-2xl border border-[#d4cbbf] flex flex-col"
        >
          {/* Header */}
          <div className="bg-[#0B1929] px-4 py-3 flex items-center gap-3">
            <BrandLogo size={36} />
            <div className="flex-1 min-w-0">
              <div className="text-white text-sm font-semibold">Hamsy-G Assistant</div>
              <div className="text-white/50 text-[11px]">AI assistant · answers may need confirming</div>
            </div>
            <button onClick={onEnquiry} className="text-[11px] px-2.5 py-1.5 bg-[#C9A84C] text-[#0B1929] font-semibold flex-shrink-0">Estimate a Price</button>
          </div>

          {/* Messages */}
          <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#F5F0E8]/50" aria-live="polite">
            <div className="max-w-[85%] bg-white border border-[#d4cbbf] px-3 py-2 text-sm text-[#0B1929] leading-relaxed">{CHAT_WELCOME}</div>
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {CHAT_SUGGESTIONS.map((sug) => (
                  <button key={sug} onClick={() => ask(sug)} className="text-xs px-3 py-1.5 border border-[#C9A84C] text-[#0B1929] bg-white hover:bg-[#C9A84C]/10 text-left">
                    {sug}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === "user" ? "bg-[#0B1929] text-white" : "bg-white border border-[#d4cbbf] text-[#0B1929]"
                  }`}
                >
                  <ChatText text={m.content} />
                </div>
              </div>
            ))}
            {thinking && (
              <div className="flex justify-start">
                <div className="bg-white border border-[#d4cbbf] px-3 py-2 text-sm text-[#4a5568] flex gap-1" aria-label="Assistant is typing">
                  <span className="animate-pulse">●</span>
                  <span className="animate-pulse [animation-delay:150ms]">●</span>
                  <span className="animate-pulse [animation-delay:300ms]">●</span>
                </div>
              </div>
            )}
            {error && <div className="text-xs text-red-600 bg-red-50 border border-red-200 px-3 py-2">{error}</div>}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => { e.preventDefault(); ask(input); }}
            className="border-t border-[#d4cbbf] p-3 flex gap-2 items-end bg-white"
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={1500}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }}
              placeholder="Type your question…"
              aria-label="Message"
              className="flex-1 resize-none px-3 py-2 border border-[#d4cbbf] text-sm max-h-28"
            />
            <button type="submit" disabled={thinking || !input.trim()} className="btn-gold px-4 py-2 text-sm disabled:opacity-50">Send</button>
          </form>
        </div>
      )}
    </>
  );
}

// ─── Page Router ──────────────────────────────────────────────────────────────

function PageContent({ page, onModal, onNav, clientSignedIn }: { page: NavPage; onModal: (m: Modal) => void; onNav: (p: NavPage) => void; clientSignedIn: boolean }) {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [page]);

  if (page === "home") return (
    <>
      <Hero signedIn={clientSignedIn} onModal={onModal} onNav={onNav} />
      <ServicesSection />
      <HowItWorksSection />
      <AboutSection />
      <ContactSection onModal={onModal} />
    </>
  );

  if (page === "services") return (
    <div className="pt-24 bg-[#0B1929]">
      <div className="bg-[#0B1929] py-16 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="divider" />
          <h1 className="serif text-4xl lg:text-5xl text-white mb-3">Our Services</h1>
          <p className="text-white/50">Comprehensive freight and forwarding solutions — air, sea, ground, and storage.</p>
        </div>
      </div>
      <ServicesSection showHeading={false} />
      <HowItWorksSection />
    </div>
  );

  if (page === "rates") return (
    <div className="pt-24">
      <RatesSection onModal={onModal} />
    </div>
  );

  if (page === "how") return (
    <div className="pt-24 bg-[#0B1929]">
      <div className="bg-[#0B1929] py-16 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="divider" />
          <h1 className="serif text-4xl lg:text-5xl text-white mb-3">How It Works</h1>
          <p className="text-white/50">Six clear steps from enquiry to delivery.</p>
        </div>
      </div>
      <HowItWorksSection />
    </div>
  );

  if (page === "about") return (
    <div className="pt-24">
      <AboutSection />
    </div>
  );

  if (page === "contact") return (
    <div className="pt-24 bg-[#0B1929]">
      <div className="bg-[#0B1929] py-16 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="divider" />
          <h1 className="serif text-4xl lg:text-5xl text-white mb-3">Contact Us</h1>
          <p className="text-white/50">Make an enquiry, track a shipment, or get a custom rate.</p>
        </div>
      </div>
      <ContactSection onModal={onModal} />
    </div>
  );

  return null;
}

// ─── App ──────────────────────────────────────────────────────────────────────

function App() {
  // After paying from the portal, Paystack brings the client back here — reopen their portal.
  const [page, setPage] = useState<NavPage>(() => {
    try {
      if (sessionStorage.getItem("hgg_return_portal")) { sessionStorage.removeItem("hgg_return_portal"); return "portal"; }
    } catch { /* ignore */ }
    return "home";
  });
  const [modal, setModalRaw] = useState<Modal>(null);
  // Portal opens invoice/payment/enquiry already filled in
  const [invoicePreset, setInvoicePreset] = useState<{ shipment: Shipment; email: string; showInvoice?: boolean } | undefined>();
  const [enquiryPrefill, setEnquiryPrefill] = useState<{ name: string; email: string; phone: string } | undefined>();
  const [portalKey, setPortalKey] = useState(0);
  const [portalMode, setPortalMode] = useState<LoginMode>("signin");
  const [clientSignedIn, setClientSignedIn] = useState(() => !!getClientSession());
  useEffect(() => { if (page === "portal") window.scrollTo({ top: 0 }); }, [page]);
  const onIdleSignedOut = useCallback(() => {
    setClientSignedIn(false);
    setPortalMode("signin");
    setPortalKey((k) => k + 1); // shows the sign-in screen with the "signed out" notice
  }, []);
  const setModal = (m: Modal) => {
    if (m === null) { setInvoicePreset(undefined); setEnquiryPrefill(undefined); }
    setModalRaw(m);
  };
  const [adminMode, setAdminMode] = useState(false);
  // Paystack redirects back with ?reference=… (and trxref=…) after checkout
  const [payRef, setPayRef] = useState<string | null>(() => {
    const q = new URLSearchParams(window.location.search);
    return q.get("reference") || q.get("trxref");
  });
  const [payCancelled] = useState(() => new URLSearchParams(window.location.search).get("cancelled") === "1");
  useEffect(() => {
    if (payRef) window.history.replaceState(null, "", window.location.pathname); // tidy the address bar
  }, [payRef]);

  // "Track shipment" links in customer emails open the tracker with ?track=REF
  const [trackRef, setTrackRef] = useState(() => (new URLSearchParams(window.location.search).get("track") || "").trim().slice(0, 40));
  useEffect(() => {
    if (!trackRef) return;
    setModalRaw("track");
    window.history.replaceState(null, "", window.location.pathname); // tidy the address bar
  }, [trackRef]);

  // "Pay online" links in invoice emails open the payment window with ?pay=REF&email=…
  const [payPrefill, setPayPrefill] = useState<{ ref: string; email: string } | undefined>(() => {
    const q = new URLSearchParams(window.location.search);
    const ref = (q.get("pay") || "").trim().slice(0, 40);
    return ref ? { ref, email: (q.get("email") || "").trim().slice(0, 200) } : undefined;
  });
  useEffect(() => {
    if (!payPrefill) return;
    setModalRaw("payment");
    window.history.replaceState(null, "", window.location.pathname); // tidy the address bar
  }, [payPrefill]);

  // Secret URL-style trigger: add ?admin to URL or click hidden footer link
  useEffect(() => {
    if (window.location.search.includes("admin")) setAdminMode(true);
  }, []);

  if (adminMode) return <AdminPanel onExit={() => setAdminMode(false)} />;

  return (
    <div className="min-h-screen bg-[#F5F0E8]">
      <NavBar activePage={page} onNav={setPage} clientSignedIn={clientSignedIn}
        onAccount={(m) => { setPortalMode(m); if (!clientSignedIn) setPortalKey((k) => k + 1); setPage("portal"); }} />
      {page === "portal" ? (
        <div className="pt-28 pb-20 px-6">
          <div className="max-w-6xl mx-auto">
            <ClientPortal
              key={portalKey}
              startWith={portalMode}
              onPay={(s, email) => { setInvoicePreset({ shipment: s, email }); setModalRaw("payment"); }}
              onInvoice={(s, email) => { setInvoicePreset({ shipment: s, email, showInvoice: true }); setModalRaw("invoice"); }}
              onEnquiry={(prefill) => { setEnquiryPrefill(prefill); setModalRaw("enquiry"); }}
              onAskAssistant={CHAT_ENABLED ? () => window.dispatchEvent(new Event("hgg-open-chat")) : undefined}
              onAuthChange={setClientSignedIn}
            />
          </div>
        </div>
      ) : (
        <PageContent page={page} onModal={setModal} onNav={setPage} clientSignedIn={clientSignedIn} />
      )}
      <Footer onNav={setPage} onAdmin={() => setAdminMode(true)} />

      {clientSignedIn && <IdleSignOut onSignedOut={onIdleSignedOut} />}

      {/* Floating track button (not on the customer dashboard, which lists their shipments) */}
      {page !== "portal" && <button
        onClick={() => setModal("track")}
        className="fixed bottom-6 right-24 z-40 bg-[#C9A84C] text-[#0B1929] px-4 py-3 text-xs font-bold tracking-wide uppercase shadow-xl hover:bg-[#E4C97A] transition-colors flex items-center gap-2"
      >
        <span>📦</span> Track
      </button>}

      {CHAT_ENABLED && <ChatWidget onEnquiry={() => setModal("enquiry")} />}

      {/* Modals */}
      {modal === "track" && <TrackModal initialRef={trackRef} onClose={() => { setTrackRef(""); setModal(null); }} />}
      {modal === "enquiry" && <EnquiryModal prefill={enquiryPrefill} signedIn={clientSignedIn}
        onAccount={(m) => { setModal(null); setPortalMode(m); setPortalKey((k) => k + 1); setPage("portal"); }} onClose={() => { setModal(null); setPortalKey((k) => k + 1); }} />}
      {modal === "invoice" && <InvoiceModal preset={invoicePreset} onClose={() => setModal(null)} onPaid={(r) => { setModal(null); setPayRef(r); }} />}
      {modal === "payment" && <PaymentModal preset={invoicePreset} prefill={payPrefill} onClose={() => { setPayPrefill(undefined); setModal(null); }} onPaid={(r) => { setPayPrefill(undefined); setModal(null); setPayRef(r); }} />}
      {payRef && <PaymentResultModal reference={payRef} cancelled={payCancelled} onClose={() => { setPayRef(null); setPortalKey((k) => k + 1); }} />}
      {modal === "rateRequest" && <RateRequestModal onClose={() => setModal(null)} />}
    </div>
  );
}

export default App;
