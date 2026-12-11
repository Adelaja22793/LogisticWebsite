import { useState, useEffect, useCallback } from "react";
import { PodViewer, podDate } from "./ProofOfDelivery";
import { downloadReceiptPdf } from "./receiptPdf";
import { useSiteContact, telHref, phoneList, whatsappList } from "./siteContact";
import { waNumber, whatsAppLink } from "./whatsapp";
import {
  Shipment,
  ClientOverview,
  ClientEnquiry,
  getClientSession,
  clientLogout,
  requestClientCode,
  verifyClientCode,
  loginClientByRef,
  loginClientByPassword,
  requestPasswordReset,
  resetPasswordWithCode,
  registerClient,
  takeIdleNotice,
  loadReceivers,
  addReceiver,
  removeReceiver,
  ShipmentReceiver,
  setClientPassword,
  ApiError,
  loadClientOverview,
  saveClientProfile,
  getPackages,
  loadClientPod,
  type PodImages,
  packageTotals,
  describePackage,
  invoiceTotals,
  courierTrackUrl,
  shipmentVatToday,
} from "./adminStore";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const naira = (n: number) => "₦" + n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

const isDelivered = (s: Shipment) => s.status === "Delivered";
const isPaid = (s: Shipment) => s.payment?.status === "paid";
const hasPrice = (s: Shipment) => s.estimatedPrice > 0;
const amountDue = (s: Shipment) => invoiceTotals(s.estimatedPrice || 0, [], undefined, s.vatPercent, shipmentVatToday(s)).total;

function statusColor(status: string) {
  if (status === "Delivered") return "bg-green-100 text-green-700";
  if (status === "On Hold") return "bg-red-100 text-red-700";
  if (status === "Out for Delivery" || status === "Awaiting Pickup") return "bg-purple-100 text-purple-700";
  if (status.includes("Transit") || status.includes("Departed")) return "bg-blue-100 text-blue-700";
  return "bg-[#F5F0E8] text-[#4a5568]";
}

function PayBadge({ s }: { s: Shipment }) {
  if (isPaid(s)) return <span className="text-[11px] px-2 py-0.5 bg-green-100 text-green-700 font-medium">Paid</span>;
  if (!hasPrice(s)) return <span className="text-[11px] px-2 py-0.5 bg-[#F5F0E8] text-[#4a5568] font-medium">Awaiting price</span>;
  return <span className="text-[11px] px-2 py-0.5 bg-amber-100 text-amber-800 font-medium">Unpaid</span>;
}

/** +2348031112222 → +234 803 111 2222 (other numbers are shown as they are). */
const prettyPhone = (p?: string) => {
  const d = (p || "").replace(/\D/g, "");
  return /^234\d{10}$/.test(d) ? `+234 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : p || "";
};

const input = "w-full px-3 py-2.5 border border-[#d4cbbf] text-sm rounded-sm bg-white";
const label = "text-xs text-[#4a5568] uppercase tracking-wide block mb-1";

// ─── Sign in ──────────────────────────────────────────────────────────────────
// For now customers sign in with a tracking number + the phone number on that shipment.
// Set to true to bring back the email-code sign-in (needs a verified email domain in Resend).
const EMAIL_LOGIN_ENABLED = false;

export type LoginMode = "signin" | "register";

function ClientLogin({ onSignedIn, startWith = "signin" }: { onSignedIn: () => void; startWith?: LoginMode }) {
  const [mode, setMode] = useState<LoginMode>(startWith);
  const [idleNotice] = useState(() => takeIdleNotice());
  const [method, setMethod] = useState<"password" | "phone" | "email">("password");
  return (
    <div className="max-w-md mx-auto bg-white border border-[#d4cbbf] p-6 sm:p-8">
      <div className="grid grid-cols-2 border-b border-[#d4cbbf] -mx-6 sm:-mx-8 -mt-6 sm:-mt-8 mb-6 text-sm font-medium">
        {(["signin", "register"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`py-3.5 ${mode === m ? "text-[#0B1929] border-b-2 border-[#C9A84C] -mb-px" : "text-[#4a5568] hover:text-[#0B1929]"}`}>
            {m === "signin" ? "Sign In" : "Register"}
          </button>
        ))}
      </div>
      {mode === "register" ? (
        <>
          <h1 className="serif text-3xl text-[#0B1929] mb-2">Create an Account</h1>
          <p className="text-[#4a5568] text-sm mb-6">Track your shipments, see invoices and pay online, all in one place.</p>
          <RegisterForm onSignedIn={onSignedIn} onSignIn={() => setMode("signin")} />
        </>
      ) : (
        <>
          {idleNotice && (
            <p className="text-sm text-[#7a5c12] bg-[#FDF8EC] border border-[#C9A84C]/50 px-3 py-2 mb-4">🔒 You were signed out after 15 minutes of inactivity, to keep your account safe. Please sign in again.</p>
          )}
          <h1 className="serif text-3xl text-[#0B1929] mb-2">Customer Login</h1>
          <p className="text-[#4a5568] text-sm mb-6">Track all your shipments, view invoices and pay online.</p>
          <div className={`grid ${EMAIL_LOGIN_ENABLED ? "grid-cols-3" : "grid-cols-2"} border border-[#d4cbbf] mb-5 text-sm`}>
            {(EMAIL_LOGIN_ENABLED ? (["password", "phone", "email"] as const) : (["password", "phone"] as const)).map((m) => (
              <button key={m} type="button" onClick={() => setMethod(m)} className={`py-2 ${method === m ? "bg-[#0B1929] text-white" : "text-[#4a5568]"}`}>
                {m === "password" ? "Password" : m === "phone" ? "Tracking number" : "Email code"}
              </button>
            ))}
          </div>
          {method === "password" ? <PasswordLogin onSignedIn={onSignedIn} onUseTracking={() => setMethod("phone")} />
            : EMAIL_LOGIN_ENABLED && method === "email" ? <EmailLogin onSignedIn={onSignedIn} />
            : <PhoneLogin onSignedIn={onSignedIn} />}
          <p className="text-sm text-[#4a5568] mt-6 text-center">
            New to Hamsy-G? <button type="button" onClick={() => setMode("register")} className="text-[#9a7b2e] font-medium underline">Create an account</button>
          </p>
        </>
      )}
    </div>
  );
}

function PasswordInput({ id, value, onChange, autoComplete }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} required type={show ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} className={`${input} pr-16`} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[#4a5568] px-2 py-1 hover:text-[#0B1929]">{show ? "Hide" : "Show"}</button>
    </div>
  );
}

/** "Download PDF" for a paid shipment's receipt. */
function ReceiptPdfButton({ s, className }: { s: Shipment; className: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={async () => { setBusy(true); setErr(""); try { await downloadReceiptPdf(s); } catch (e) { setErr(e instanceof Error ? e.message : "Could not create the PDF."); } finally { setBusy(false); } }}
        className={className}
      >
        {busy ? "Preparing…" : "⬇ Receipt PDF"}
      </button>
      {err && <span className="text-red-600 text-xs ml-2">{err}</span>}
    </>
  );
}

/** Forgot password: phone → code emailed to the account's address → new password. */
function ForgotPassword({ phone: startPhone, onSignedIn, onBack }: { phone: string; onSignedIn: () => void; onBack: () => void }) {
  const [phone, setPhone] = useState(startPhone);
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr("");
    if (!waNumber(phone)) { setErr("Please enter a full phone number, e.g. 0803 111 2222."); return; }
    setBusy(true);
    try { setSentTo(await requestPasswordReset(phone)); }
    catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  };
  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (password.length < 8) { setErr("Please choose a password of at least 8 characters."); return; }
    if (password !== confirm) { setErr("The two passwords don't match."); return; }
    setBusy(true);
    try { await resetPasswordWithCode(phone, code, password); onSignedIn(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  };
  const back = <button type="button" onClick={onBack} className="text-xs underline text-[#0B1929]">← Back to sign in</button>;
  if (!sentTo) {
    return (
      <form onSubmit={send} className="space-y-4">
        <p className="text-sm text-[#0B1929] font-medium">Forgot your password?</p>
        <p className="text-xs text-[#4a5568] -mt-2">Enter the phone number you registered with. We'll email a 6-digit code to the email address on your account.</p>
        <div>
          <label className={label} htmlFor="fp-phone">Phone number</label>
          <input id="fp-phone" required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={input} placeholder="0803 111 2222" />
        </div>
        {err && <p className="text-red-600 text-sm">{err}</p>}
        <button type="submit" disabled={busy} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">{busy ? "Sending…" : "Email Me a Code"}</button>
        {back}
      </form>
    );
  }
  return (
    <form onSubmit={reset} className="space-y-4">
      <p className="text-sm text-green-800 bg-green-50 border border-green-200 px-3 py-2">✉ We've emailed a 6-digit code to <strong>{sentTo}</strong>. Check your spam folder too.</p>
      <div>
        <label className={label} htmlFor="fp-code">6-digit code</label>
        <input id="fp-code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${input} tracking-[0.4em] text-lg`} placeholder="••••••" />
      </div>
      <div>
        <label className={label} htmlFor="fp-pass">New password</label>
        <PasswordInput id="fp-pass" value={password} onChange={setPassword} autoComplete="new-password" />
      </div>
      <div>
        <label className={label} htmlFor="fp-confirm">Confirm new password</label>
        <PasswordInput id="fp-confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      </div>
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button type="submit" disabled={busy} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">{busy ? "Saving…" : "Set New Password & Sign In"}</button>
      <div className="flex justify-between text-xs">
        <button type="button" onClick={() => send()} disabled={busy} className="underline text-[#0B1929]">Send a new code</button>
        {back}
      </div>
    </form>
  );
}

function PasswordLogin({ onSignedIn, onUseTracking }: { onSignedIn: () => void; onUseTracking: () => void }) {
  const [forgot, setForgot] = useState(false);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!waNumber(phone)) { setErr("Please enter a full phone number, e.g. 0803 111 2222."); return; }
    setBusy(true);
    try { await loginClientByPassword(phone, password); onSignedIn(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setBusy(false); }
  };
  if (forgot) return <ForgotPassword phone={phone} onSignedIn={onSignedIn} onBack={() => setForgot(false)} />;
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className={label} htmlFor="pl-phone">Phone number</label>
        <input id="pl-phone" required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={input} placeholder="0803 111 2222" />
      </div>
      <div>
        <label className={label} htmlFor="pl-pass">Password</label>
        <PasswordInput id="pl-pass" value={password} onChange={setPassword} autoComplete="current-password" />
      </div>
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button type="submit" disabled={busy} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">{busy ? "Signing in…" : "Sign In"}</button>
      <p className="text-xs text-[#4a5568]">
        <button type="button" onClick={() => setForgot(true)} className="underline text-[#0B1929] font-medium">Forgot password?</button>
        {" "}You can also <button type="button" onClick={onUseTracking} className="underline text-[#0B1929]">sign in with a tracking number</button>.
      </p>
    </form>
  );
}

function RegisterForm({ onSignedIn, onSignIn }: { onSignedIn: () => void; onSignIn: () => void }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "", confirm: "", ref: "" });
  const [needsRef, setNeedsRef] = useState(false);
  const [exists, setExists] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => { setF((x) => ({ ...x, ...patch })); setErr(""); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setExists(false);
    if (!waNumber(f.phone)) { setErr("Please enter a full phone number, e.g. 0803 111 2222."); return; }
    if (f.password.length < 8) { setErr("Please choose a password of at least 8 characters."); return; }
    if (f.password !== f.confirm) { setErr("The two passwords don't match."); return; }
    setBusy(true);
    try {
      await registerClient({ name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim(), password: f.password, ...(needsRef && { ref: f.ref.trim() }) });
      onSignedIn();
    } catch (e) {
      if (e instanceof ApiError && e.data.needsRef) setNeedsRef(true);
      if (e instanceof ApiError && e.data.exists) setExists(true);
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className={label} htmlFor="rg-name">Full name</label>
        <input id="rg-name" required autoComplete="name" value={f.name} onChange={(e) => set({ name: e.target.value })} className={input} placeholder="Your full name" />
      </div>
      <div>
        <label className={label} htmlFor="rg-phone">Phone / WhatsApp number</label>
        <input id="rg-phone" required type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => { set({ phone: e.target.value }); setNeedsRef(false); }} className={input} placeholder="0803 111 2222" />
        <p className="text-[11px] text-[#4a5568] mt-1">You'll sign in with this number. Give us the same number when you book.</p>
      </div>
      <div>
        <label className={label} htmlFor="rg-email">Email *</label>
        <input id="rg-email" required type="email" autoComplete="email" value={f.email} onChange={(e) => set({ email: e.target.value })} className={input} placeholder="you@example.com" />
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className={label} htmlFor="rg-pass">Password</label>
          <PasswordInput id="rg-pass" value={f.password} onChange={(v) => set({ password: v })} autoComplete="new-password" />
        </div>
        <div>
          <label className={label} htmlFor="rg-confirm">Confirm password</label>
          <PasswordInput id="rg-confirm" value={f.confirm} onChange={(v) => set({ confirm: v })} autoComplete="new-password" />
        </div>
      </div>
      <p className="text-[11px] text-[#4a5568] -mt-2">At least 8 characters.</p>
      {needsRef && (
        <div className="border border-[#C9A84C] bg-[#C9A84C]/5 p-3">
          <label className={label} htmlFor="rg-ref">One of your tracking numbers</label>
          <input id="rg-ref" required value={f.ref} onChange={(e) => set({ ref: e.target.value.toUpperCase() })} className={`${input} mono uppercase`} placeholder="HGG-2026-XXXXXX" autoComplete="off" />
          <p className="text-[11px] text-[#4a5568] mt-1">This number has shipped with us before, so we need one tracking number to check it's you.</p>
        </div>
      )}
      {err && (
        <p className="text-red-600 text-sm">
          {err} {exists && <button type="button" onClick={onSignIn} className="underline text-[#0B1929]">Go to Sign In</button>}
        </p>
      )}
      <button type="submit" disabled={busy} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">{busy ? "Creating your account…" : "Create Account"}</button>
      <p className="text-sm text-[#4a5568] text-center">
        Already have an account? <button type="button" onClick={onSignIn} className="text-[#9a7b2e] font-medium underline">Sign in</button>
      </p>
    </form>
  );
}

function PhoneLogin({ onSignedIn }: { onSignedIn: () => void }) {
  const contact = useSiteContact();
  const [ref, setRef] = useState(() => {
    try { return new URLSearchParams(window.location.search).get("track") || ""; } catch { return ""; }
  });
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!waNumber(phone)) { setErr("Please enter a full phone number, e.g. 0803 111 2222."); return; }
    setBusy(true);
    try {
      await loginClientByRef(ref, phone);
      onSignedIn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally { setBusy(false); }
  };

  const office = whatsappList(contact)[0] || phoneList(contact)[0] || "";
  const forgotLink = whatsAppLink(office, [
    "Hello Hamsy-G, I need my tracking number to sign in to my account.",
    phone.trim() ? `My phone number is ${phone.trim()}.` : "My phone number is: ",
    "My name is: ",
  ].join("\n"));
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className={label} htmlFor="cl-ref">Tracking number</label>
        <input id="cl-ref" required value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} className={`${input} mono uppercase`} placeholder="HGG-2026-XXXXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        <p className="text-[11px] text-[#4a5568] mt-1">On your waybill, receipt or WhatsApp message from us. Any one of your shipments will do.</p>
      </div>
      <div>
        <label className={label} htmlFor="cl-phone">Phone number</label>
        <input id="cl-phone" required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={input} placeholder="0803 111 2222" />
        <p className="text-[11px] text-[#4a5568] mt-1">The number you gave us when booking. With or without +234.</p>
      </div>
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button type="submit" disabled={busy} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">
        {busy ? "Checking…" : "Sign In"}
      </button>
      <p className="text-xs text-[#4a5568]">You'll see every shipment booked with this phone number.</p>
      <div className="border-t border-[#d4cbbf] pt-4">
        <p className="text-sm text-[#0B1929] font-medium mb-2">Forgot your tracking number?</p>
        {forgotLink ? (
          <a href={forgotLink} target="_blank" rel="noopener noreferrer" className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm rounded-sm border border-[#25D366] text-[#128C7E] font-medium hover:bg-[#25D366]/10">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="#25D366" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3Z"/></svg>
            Ask us on WhatsApp
          </a>
        ) : (
          <p className="text-xs text-[#4a5568]">{office ? <>Call us on <span className="text-[#0B1929] font-medium whitespace-nowrap">{office}</span> and we'll send it to you.</> : "Contact our office and we'll send it to you."}</p>
        )}
        {forgotLink && <p className="text-[11px] text-[#4a5568] mt-2">Opens WhatsApp with a message to our office already written. We'll reply with your tracking numbers.</p>}
      </div>
    </form>
  );
}

function EmailLogin({ onSignedIn }: { onSignedIn: () => void }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [info, setInfo] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true); setErr(""); setInfo("");
    try {
      setInfo(await requestClientCode(email));
      setStep("code");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally { setBusy(false); }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await verifyClientCode(email, code);
      onSignedIn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally { setBusy(false); }
  };

  return step === "email" ? (
    <form onSubmit={sendCode} className="space-y-4">
      <div>
        <label className={label}>Email address</label>
        <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} placeholder="you@example.com" />
      </div>
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button type="submit" disabled={busy} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">
        {busy ? "Sending…" : "Email me a sign-in code"}
      </button>
    </form>
  ) : (
    <form onSubmit={verify} className="space-y-4">
      {info && <div className="bg-[#F5F0E8] border border-[#d4cbbf] text-sm text-[#0B1929] px-4 py-3">{info}</div>}
      <div>
        <label className={label}>6-digit code</label>
        <input
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className={`${input} mono text-2xl tracking-[0.5em] text-center`}
          placeholder="••••••"
          aria-label="Sign-in code"
        />
      </div>
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button type="submit" disabled={busy || code.length !== 6} className="w-full btn-gold py-3 text-sm rounded-sm disabled:opacity-60">
        {busy ? "Checking…" : "Sign In"}
      </button>
      <div className="flex justify-between text-xs">
        <button type="button" onClick={() => { setStep("email"); setCode(""); setErr(""); }} className="text-[#4a5568] hover:underline">← Use a different email</button>
        <button type="button" onClick={() => sendCode()} disabled={busy} className="text-[#C9A84C] hover:underline">Resend code</button>
      </div>
    </form>
  );
}

// ─── Shipment detail ──────────────────────────────────────────────────────────

function ShipmentDetail({ s, onPay, onInvoice }: { s: Shipment; onPay: () => void; onInvoice: () => void }) {
  const pk = getPackages(s);
  const t = packageTotals(pk, s.service);
  const [podOpen, setPodOpen] = useState(false);
  const [pod, setPod] = useState<PodImages | null>(null);
  const [podErr, setPodErr] = useState("");
  const openPod = () => {
    setPodOpen(true); setPodErr("");
    if (!pod) loadClientPod(s.ref).then(setPod).catch((e) => setPodErr(e instanceof Error ? e.message : "Could not load proof of delivery."));
  };
  return (
    <div className="px-5 pb-6 pt-5 border-t border-[#d4cbbf]/60 space-y-6">
      {s.delivery && (
        <div className="bg-green-50 border border-green-200 px-4 py-3 flex items-center justify-between gap-4 flex-wrap text-sm">
          <span className="text-green-800">
            ✓ Delivered {podDate(s.delivery.deliveredAt)}{s.delivery.receivedBy && <> · received by <strong>{s.delivery.receivedBy}</strong></>}
          </span>
          {(s.delivery.hasPhoto || s.delivery.hasSignature) && (
            <button onClick={openPod} className="text-xs px-3 py-2 border border-green-700 text-green-800 hover:bg-green-100">View proof of delivery</button>
          )}
        </div>
      )}
      {podOpen && (
        <PodViewer refNo={s.ref} delivery={s.delivery} images={pod} loading={!pod && !podErr} error={podErr} onClose={() => setPodOpen(false)} />
      )}
      {s.courierTracking && (
        <div className="border border-[#d4cbbf] bg-[#faf7f1] px-4 py-3 text-sm flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[#4a5568]">🚚 {s.courier || "Courier"} tracking number: <strong className="mono text-[#0B1929]">{s.courierTracking}</strong></span>
          {courierTrackUrl(s.courier, s.courierTracking) && (
            <a href={courierTrackUrl(s.courier, s.courierTracking)} target="_blank" rel="noopener noreferrer" className="text-xs px-3 py-2 border border-[#C9A84C] text-[#0B1929] hover:bg-[#C9A84C]/10">Track on {s.courier}'s website ↗</a>
          )}
        </div>
      )}
      <div className="grid md:grid-cols-4 gap-4 text-sm">
        {[
          ["Route", `${s.origin} → ${s.destination}`],
          ["Service", s.courier ? `${s.service} (${s.courier})` : s.service],
          ...(s.receiveBy ? [["Delivery option", s.receiveBy === "door" ? "Doorstep delivery" : "Office pick-up"]] : []),
          ...(s.addOns?.length ? [["Extra services", s.addOns.map((a) => (a === "packaging" ? "Packaging" : "Warehousing")).join(", ")]] : []),
          ["Current location", s.location || "—"],
          ["ETA", s.eta || "—"],
        ].map(([l, v]) => (
          <div key={l}>
            <div className="text-[11px] text-[#4a5568] uppercase tracking-wide">{l}</div>
            <div className="text-[#0B1929]">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div>
          <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3">Journey</div>
          <ol className="relative border-l-2 border-[#d4cbbf] ml-2 space-y-3">
            {s.steps.map((st) => (
              <li key={st.label} className="ml-4">
                <span className={`absolute -left-[7px] w-3 h-3 rounded-full ${st.done ? "bg-[#C9A84C]" : "bg-white border-2 border-[#d4cbbf]"}`} />
                <div className="flex justify-between gap-3 text-sm">
                  <span className={st.done ? "text-[#0B1929] font-medium" : "text-[#4a5568]"}>{st.label}</span>
                  <span className={`mono text-xs ${st.done ? "text-[#C9A84C]" : "text-[#d4cbbf]"}`}>{st.date}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <div className="text-[#C9A84C] text-xs tracking-widest uppercase font-medium mb-3">Packages</div>
          <ul className="space-y-1.5 text-sm text-[#0B1929]">
            {pk.map((p, i) => <li key={i} className="mono text-xs">{describePackage(p, i)}</li>)}
          </ul>
          <div className="text-xs text-[#4a5568] mono mt-2">
            {t.pieces} pcs · {t.actualKg.toFixed(2)}kg actual · {t.chargeableKg.toFixed(2)}kg chargeable
          </div>
          {s.cargoDesc && (
            <div className="mt-4">
              <div className="text-[11px] text-[#4a5568] uppercase tracking-wide">Cargo</div>
              <div className="text-sm text-[#0B1929]">{s.cargoDesc}</div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
        <div className="text-sm">
          {isPaid(s) ? (
            <span className="text-green-700">✓ Paid {naira(s.payment!.amount)} on {fmtDate(s.payment!.paidAt)}</span>
          ) : hasPrice(s) ? (
            <span className="text-[#0B1929]">Amount due: <strong className="mono">{naira(amountDue(s))}</strong> <span className="text-[#4a5568] text-xs">(before optional add-ons)</span></span>
          ) : (
            <span className="text-[#4a5568]">Your invoice will be ready once our team confirms the price.</span>
          )}
        </div>
        <div className="flex gap-2">
          {hasPrice(s) && (
            <button onClick={onInvoice} className="text-xs px-3 py-2 border border-[#0B1929] text-[#0B1929] hover:bg-[#0B1929] hover:text-white">
              {isPaid(s) ? "View Receipt" : "View Invoice"}
            </button>
          )}
          {isPaid(s) && <ReceiptPdfButton s={s} className="text-xs px-3 py-2 btn-gold disabled:opacity-60" />}
          {hasPrice(s) && !isPaid(s) && <button onClick={onPay} className="text-xs px-4 py-2 btn-gold">Pay Now</button>}
        </div>
      </div>
    </div>
  );
}

// ─── Portal ───────────────────────────────────────────────────────────────────

type Tab = "dashboard" | "shipments" | "invoices" | "enquiries" | "profile" | "help";

export default function ClientPortal({
  onPay,
  onInvoice,
  onEnquiry,
  onAskAssistant,
  onAuthChange,
  startWith,
}: {
  onPay: (s: Shipment, email: string) => void;
  onInvoice: (s: Shipment, email: string) => void;
  onEnquiry: (prefill: { name: string; email: string; phone: string }) => void;
  onAskAssistant?: () => void;
  onAuthChange?: (signedIn: boolean) => void;
  startWith?: LoginMode;
}) {
  const contact = useSiteContact();
  const [signedIn, setSignedIn] = useState(() => !!getClientSession());
  const [data, setData] = useState<ClientOverview | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("dashboard");
  const [openRef, setOpenRef] = useState<string | null>(null);

  const refresh = useCallback(() => {
    loadClientOverview()
      .then((d) => { setData(d); setErr(""); })
      .catch((e) => {
        if (!getClientSession()) { setSignedIn(false); setData(null); }
        else setErr(e instanceof Error ? e.message : "Could not load your account.");
      });
  }, []);
  useEffect(() => { if (signedIn) refresh(); }, [signedIn, refresh]);
  useEffect(() => { onAuthChange?.(signedIn); }, [signedIn, onAuthChange]);

  if (!signedIn) return <ClientLogin startWith={startWith} onSignedIn={() => setSignedIn(true)} />;
  if (!data) {
    return (
      <div className="text-center py-20 text-[#4a5568] text-sm">
        {err ? <>{err} <button onClick={refresh} className="underline ml-2">Retry</button></> : "Loading your account…"}
      </div>
    );
  }

  const { shipments, enquiries, profile, email } = data;
  const active = shipments.filter((s) => !isDelivered(s));
  const unpaid = shipments.filter((s) => hasPrice(s) && !isPaid(s));
  const totalDue = unpaid.reduce((n, s) => n + amountDue(s), 0);
  const firstName = (profile.name || "").split(" ")[0];
  const phoneShown = prettyPhone(data.phone || profile.phone);
  const prefill = { name: profile.name, email, phone: phoneShown };
  // Payment uses the email saved on that shipment; if there is none, the payment screen asks for one.
  const shipEmail = (s: Shipment) => (s.clientEmail || "").trim() || email;
  const pay = (s: Shipment) => onPay(s, shipEmail(s));
  const invoice = (s: Shipment) => onInvoice(s, shipEmail(s));

  const signOut = () => { clientLogout(); setSignedIn(false); setData(null); setTab("dashboard"); };
  const openShipment = (ref: string) => { setTab("shipments"); setOpenRef(ref); };

  const tabs: { id: Tab; label: string }[] = [
    { id: "dashboard", label: "Dashboard" },
    { id: "shipments", label: `My Shipments (${shipments.length})` },
    { id: "invoices", label: unpaid.length ? `Invoices & Payments (${unpaid.length} due)` : "Invoices & Payments" },
    { id: "enquiries", label: "My Enquiries" },
    { id: "profile", label: "Profile" },
    { id: "help", label: "Help" },
  ];

  const ShipmentRow = ({ s }: { s: Shipment }) => (
    <button onClick={() => openShipment(s.ref)} className="w-full text-left flex items-center gap-4 border-b border-[#d4cbbf]/50 py-3 hover:bg-[#F5F0E8]/60 px-2 flex-wrap md:flex-nowrap">
      <span className="mono text-[#C9A84C] text-sm font-medium flex-shrink-0">{s.ref}</span>
      <span className="text-[#0B1929] text-sm basis-full md:basis-auto md:flex-1 min-w-0 truncate order-last md:order-none">{s.origin} → {s.destination}</span>
      <span className={`text-xs px-2 py-1 flex-shrink-0 ${statusColor(s.status)}`}>{s.status}</span>
      <PayBadge s={s} />
    </button>
  );

  return (
    <div>
      {/* Header */}
      <div className="flex items-end justify-between gap-4 flex-wrap mb-6">
        <div>
          <div className="divider" />
          <h1 className="serif text-3xl lg:text-4xl text-[#0B1929]">{firstName ? `Welcome, ${firstName}` : "Your Account"}</h1>
          <p className="text-[#4a5568] text-sm mt-1">{data.signedInWith === "phone" ? phoneShown : email}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onEnquiry(prefill)} className="btn-gold px-4 py-2.5 text-sm rounded-sm">Book a Shipment</button>
          <button onClick={signOut} className="border border-[#d4cbbf] px-4 py-2.5 text-sm text-[#4a5568] hover:bg-white">Sign Out</button>
        </div>
      </div>

      {/* Tabs */}
      {/* Phones: a 3 × 2 grid so every tab is visible. Larger screens: one row. */}
      <div className="grid grid-cols-3 md:flex gap-0 border-b border-[#d4cbbf] mb-6 bg-white">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`px-2 md:px-4 py-3 text-xs md:text-sm md:whitespace-nowrap leading-tight border-b-2 ${tab === t.id ? "border-[#C9A84C] text-[#0B1929] font-medium bg-[#C9A84C]/10 md:bg-transparent" : "border-transparent text-[#4a5568] hover:text-[#0B1929]"}`}>
            {t.label}
          </button>
        ))}
      </div>
      {err && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 mb-4">{err}</div>}

      {/* Dashboard */}
      {tab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              ["Active shipments", String(active.length), () => setTab("shipments")],
              ["Invoices due", unpaid.length ? `${unpaid.length} · ${naira(totalDue)}` : "None", () => setTab("invoices")],
              ["Open enquiries", String(enquiries.filter((e) => e.status === "new").length), () => setTab("enquiries")],
            ].map(([l, v, go]) => (
              <button key={l as string} onClick={go as () => void} className="text-left bg-white border border-[#d4cbbf] p-5 hover:border-[#C9A84C]">
                <div className="text-xs text-[#4a5568] uppercase tracking-wide">{l as string}</div>
                <div className="serif text-2xl text-[#0B1929] mt-1">{v as string}</div>
              </button>
            ))}
          </div>

          {unpaid.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 px-5 py-4 flex items-center justify-between gap-4 flex-wrap">
              <span className="text-sm text-amber-900">You have {unpaid.length} unpaid invoice{unpaid.length > 1 ? "s" : ""} totalling <strong>{naira(totalDue)}</strong>.</span>
              <button onClick={() => setTab("invoices")} className="text-xs px-4 py-2 btn-gold">Pay now</button>
            </div>
          )}

          <div className="bg-white border border-[#d4cbbf] p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="serif text-lg text-[#0B1929]">Recent shipments</h2>
              {shipments.length > 0 && <button onClick={() => setTab("shipments")} className="text-[#C9A84C] text-xs hover:underline">View all →</button>}
            </div>
            {shipments.length === 0 ? (
              <p className="text-sm text-[#4a5568] py-4">No shipments yet. Once our team registers your cargo, it will appear here with live tracking.</p>
            ) : (
              shipments.slice(0, 5).map((s) => <ShipmentRow key={s.ref} s={s} />)
            )}
          </div>
        </div>
      )}

      {/* Shipments */}
      {tab === "shipments" && (
        <div className="space-y-3">
          {shipments.length === 0 && <p className="text-sm text-[#4a5568] bg-white border border-[#d4cbbf] p-6">No shipments yet.</p>}
          {shipments.map((s) => {
            const open = openRef === s.ref;
            const last = [...s.steps].reverse().find((x) => x.done);
            return (
              <div key={s.ref} className="bg-white border border-[#d4cbbf]">
                <button onClick={() => setOpenRef(open ? null : s.ref)} className="w-full text-left px-5 py-4 flex items-center gap-4 flex-wrap md:flex-nowrap">
                  <span className="mono text-[#C9A84C] font-medium flex-shrink-0">{s.ref}</span>
                  <span className="text-[#0B1929] text-sm basis-full md:basis-auto md:flex-1 min-w-0 order-last md:order-none">
                    {s.origin} → {s.destination}
                    <span className="block text-xs text-[#4a5568]">Booked {fmtDate(s.createdAt)}{last ? ` · last update ${last.date}` : ""}</span>
                  </span>
                  <span className={`text-xs px-2 py-1 flex-shrink-0 ${statusColor(s.status)}`}>{s.status}</span>
                  <PayBadge s={s} />
                  <span className="text-[#C9A84C] text-xs">{open ? "▲" : "▼"}</span>
                </button>
                {open && <ShipmentDetail s={s} onPay={() => pay(s)} onInvoice={() => invoice(s)} />}
              </div>
            );
          })}
        </div>
      )}

      {/* Invoices & payments */}
      {tab === "invoices" && (
        <div className="bg-white border border-[#d4cbbf] p-5 overflow-x-auto">
          {shipments.filter(hasPrice).length === 0 ? (
            <p className="text-sm text-[#4a5568] py-4">No invoices yet. Invoices appear once our team confirms the price of a shipment.</p>
          ) : (
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-[#d4cbbf] text-left text-[11px] text-[#4a5568] uppercase tracking-wide">
                  <th className="py-2 pr-3 font-medium">Shipment</th>
                  <th className="py-2 pr-3 font-medium">Route</th>
                  <th className="py-2 pr-3 font-medium">Amount</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {shipments.filter(hasPrice).map((s) => (
                  <tr key={s.ref} className="border-b border-[#d4cbbf]/50">
                    <td className="py-3 pr-3 mono text-[#C9A84C]">{s.ref}</td>
                    <td className="py-3 pr-3 text-[#0B1929]">{s.destination}</td>
                    <td className="py-3 pr-3 mono">{naira(isPaid(s) ? s.payment!.amount : amountDue(s))}</td>
                    <td className="py-3 pr-3">
                      <PayBadge s={s} />
                      {isPaid(s) && <div className="text-[11px] text-[#4a5568] mt-1">{fmtDate(s.payment!.paidAt)}{s.payment!.method === "paystack" && s.payment!.channel ? ` · ${s.payment!.channel.replace(/_/g, " ")}` : ""}</div>}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button onClick={() => invoice(s)} className="text-xs px-3 py-1.5 border border-[#0B1929] text-[#0B1929] mr-2">{isPaid(s) ? "View receipt" : "Invoice"}</button>
                      {isPaid(s) && <ReceiptPdfButton s={s} className="text-xs px-3 py-1.5 btn-gold disabled:opacity-60" />}
                      {!isPaid(s) && <button onClick={() => pay(s)} className="text-xs px-3 py-1.5 btn-gold">Pay</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-[11px] text-[#4a5568] mt-4">{contact.payOnline !== false ? "Online payments are processed securely by Paystack (card, bank transfer or USSD). " : ""}Paid by bank transfer or at our office? It shows here as Paid once our team confirms it.</p>
        </div>
      )}

      {/* Enquiries */}
      {tab === "enquiries" && (
        <div className="space-y-3">
          <div className="flex justify-end"><button onClick={() => onEnquiry(prefill)} className="btn-gold px-4 py-2 text-sm rounded-sm">Book a Shipment</button></div>
          {enquiries.length === 0 && <p className="text-sm text-[#4a5568] bg-white border border-[#d4cbbf] p-6">You haven't sent any shipping enquiries yet.</p>}
          {enquiries.map((e: ClientEnquiry) => {
            const t = e.packageList?.length ? packageTotals(e.packageList, e.details.service || "Air Freight") : null;
            return (
              <div key={e.id} className="bg-white border border-[#d4cbbf] px-5 py-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-sm text-[#0B1929]">
                    <strong>{e.details.origin || "—"} → {e.details.destination || "—"}</strong>
                    <span className="text-[#4a5568]"> · {e.details.service}{t ? ` · ${t.pieces} pcs, ${t.actualKg.toFixed(1)}kg` : ""}</span>
                  </div>
                  <span className={`text-xs px-2 py-1 ${e.status === "handled" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>
                    {e.status === "handled" ? "Responded" : "Received — we'll be in touch"}
                  </span>
                </div>
                <div className="text-xs text-[#4a5568] mt-1">Sent {fmtDate(e.createdAt)}{e.details.estimate ? ` · Estimate shown: ${e.details.estimate}` : ""}</div>
                {e.details.cargo && <div className="text-sm text-[#0B1929] mt-2">{e.details.cargo}</div>}
              </div>
            );
          })}
        </div>
      )}

      {/* Profile */}
      {tab === "profile" && (
        <div className="space-y-6">
          <ProfileForm data={data} onSaved={refresh} />
          <SavedReceivers />
          {data.signedInWith === "phone" && <PasswordForm hasPassword={!!data.hasPassword} onSaved={refresh} />}
        </div>
      )}

      {/* Help */}
      {tab === "help" && (
        <div className="grid md:grid-cols-2 gap-6">
          {onAskAssistant && (
            <div className="bg-[#0B1929] p-6 text-white">
              <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-2">Ask our assistant</div>
              <p className="text-white/70 text-sm mb-4">Get instant answers about your shipments, payments, rates and what you can ship — 24/7.</p>
              <button onClick={onAskAssistant} className="btn-gold px-5 py-2.5 text-sm rounded-sm">💬 Open chat</button>
            </div>
          )}
          <div className="bg-white border border-[#d4cbbf] p-6 text-sm space-y-2">
            <div className="text-[#C9A84C] text-xs tracking-widest uppercase mb-2">Contact our office</div>
            <div><span className="text-[#4a5568]">Email: </span><a href={`mailto:${contact.email}`} className="text-[#0B1929] underline">{contact.email}</a></div>
            <div><span className="text-[#4a5568]">Phone: </span>{phoneList(contact).map((p, i) => <span key={p}>{i > 0 && " · "}{telHref(p) ? <a href={telHref(p)} className="text-[#0B1929] underline">{p}</a> : p}</span>)}</div>
            {whatsappList(contact).some((w) => waNumber(w)) && <div><span className="text-[#4a5568]">WhatsApp: </span>{whatsappList(contact).filter((w) => waNumber(w)).map((w, i) => <span key={w}>{i > 0 && " · "}<a href={`https://wa.me/${waNumber(w)}`} target="_blank" rel="noopener noreferrer" className="text-[#0B1929] underline">{w}</a></span>)}</div>}
            <div className="whitespace-pre-line"><span className="text-[#4a5568]">Office: </span>{contact.address}</div>
            {contact.hours && <div><span className="text-[#4a5568]">Hours: </span>{contact.hours}</div>}
            <p className="text-xs text-[#4a5568] pt-2">Please quote your shipment reference (e.g. HGG-2026-AB12CD) when you contact us.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** The customer's address book: receivers they can pick when booking. */
function SavedReceivers() {
  const [saved, setSaved] = useState<ShipmentReceiver[] | null>(null);
  const [past, setPast] = useState<ShipmentReceiver[]>([]);
  const [adding, setAdding] = useState(false);
  const [r, setR] = useState<ShipmentReceiver>({ name: "", phone: "", email: "", address: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadReceivers().then((x) => { setSaved(x.saved); setPast(x.past); }).catch(() => setSaved([])); }, []);
  const run = async (fn: () => Promise<ShipmentReceiver[]>) => {
    setBusy(true); setErr("");
    try { setSaved(await fn()); return true; }
    catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong."); return false; }
    finally { setBusy(false); }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => addReceiver(r))) { setAdding(false); setR({ name: "", phone: "", email: "", address: "" }); }
  };
  const row = (x: ShipmentReceiver, action: React.ReactNode) => (
    <div key={`${x.name}|${x.phone}`} className="flex items-start justify-between gap-3 border-b border-[#d4cbbf]/50 py-3">
      <div className="text-sm min-w-0">
        <div className="text-[#0B1929] font-medium">{x.name}</div>
        <div className="text-xs text-[#4a5568] break-words">{[x.phone, x.email, x.address].filter(Boolean).join(" · ")}</div>
      </div>
      {action}
    </div>
  );
  const isSaved = (x: ShipmentReceiver) => !!saved?.some((y) => y.name === x.name && y.phone === x.phone);
  return (
    <div className="bg-white border border-[#d4cbbf] p-6">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className="serif text-xl text-[#0B1929]">Saved Receivers</h2>
        {!adding && <button type="button" onClick={() => setAdding(true)} className="text-xs px-3 py-1.5 border border-[#0B1929] text-[#0B1929]">+ Add receiver</button>}
      </div>
      <p className="text-xs text-[#4a5568] mb-3">People you ship to. Pick one when you book a shipment instead of typing their details again.</p>
      {adding && (
        <form onSubmit={add} className="grid sm:grid-cols-2 gap-3 bg-[#F5F0E8] border border-[#d4cbbf] p-4 mb-3">
          <div><label className={label} htmlFor="rv-name">Full name *</label><input id="rv-name" required value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} className={input} /></div>
          <div><label className={label} htmlFor="rv-phone">Phone *</label><input id="rv-phone" required type="tel" value={r.phone} onChange={(e) => setR({ ...r, phone: e.target.value })} className={input} placeholder="+44 ..." /></div>
          <div><label className={label} htmlFor="rv-email">Email</label><input id="rv-email" type="email" value={r.email} onChange={(e) => setR({ ...r, email: e.target.value })} className={input} /></div>
          <div><label className={label} htmlFor="rv-addr">Delivery address</label><input id="rv-addr" value={r.address} onChange={(e) => setR({ ...r, address: e.target.value })} className={input} placeholder="Street, city, postcode" /></div>
          <div className="sm:col-span-2 flex gap-2">
            <button type="submit" disabled={busy} className="btn-gold px-5 py-2 text-sm rounded-sm disabled:opacity-60">{busy ? "Saving…" : "Save Receiver"}</button>
            <button type="button" onClick={() => { setAdding(false); setErr(""); }} className="px-4 py-2 border border-[#d4cbbf] text-sm text-[#4a5568]">Cancel</button>
          </div>
        </form>
      )}
      {saved === null ? <p className="text-sm text-[#4a5568]">Loading…</p>
        : saved.length === 0 && !adding ? <p className="text-sm text-[#4a5568] py-2">No saved receivers yet. They're added when you tick "Save this receiver" while booking, or with the button above.</p>
        : saved.map((x) => row(x, <button type="button" disabled={busy} onClick={() => run(() => removeReceiver(x))} className="text-xs text-red-600 hover:underline flex-shrink-0">Remove</button>))}
      {past.filter((x) => !isSaved(x)).length > 0 && (
        <>
          <div className="text-[#C9A84C] text-xs tracking-widest uppercase mt-5 mb-1">From your past shipments</div>
          {past.filter((x) => !isSaved(x)).map((x) => row(x, <button type="button" disabled={busy} onClick={() => run(() => addReceiver({ ...x, email: x.email || "" }))} className="text-xs px-3 py-1 border border-[#C9A84C] text-[#9a7b2e] flex-shrink-0">Save</button>))}
        </>
      )}
      {err && <p className="text-red-600 text-sm mt-2">{err}</p>}
    </div>
  );
}

function ProfileForm({ data, onSaved }: { data: ClientOverview; onSaved: () => void }) {
  const [p, setP] = useState({
    name: data.profile.name || "", phone: data.profile.phone || "",
    address: data.profile.address || "", city: data.profile.city || "", country: data.profile.country || "Nigeria",
  });
  const byPhone = data.signedInWith === "phone";
  const [email, setEmail] = useState(data.email || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(""); setErr("");
    try { await saveClientProfile(byPhone ? { ...p, email: email.trim() } : p); setMsg("Saved. Your details will be filled in automatically next time."); onSaved(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save."); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} className="bg-white border border-[#d4cbbf] p-6 max-w-2xl space-y-4">
      <div className="grid md:grid-cols-2 gap-4">
        <div><label className={label}>Full name</label><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className={input} /></div>
        <div><label className={label}>Phone</label><input value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} className={input} placeholder="+234 ..." /></div>
      </div>
      {byPhone ? (
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className={label}>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} placeholder="you@example.com" />
            <p className="text-[11px] text-[#4a5568] mt-1">For receipts, invoices and password resets.</p>
          </div>
          <div><label className={label}>Signed in with</label><input value={prettyPhone(data.phone)} disabled className={`${input} bg-[#F5F0E8] text-[#4a5568]`} /></div>
        </div>
      ) : <div><label className={label}>Email</label><input value={data.email} disabled className={`${input} bg-[#F5F0E8] text-[#4a5568]`} /></div>}
      <div><label className={label}>Default pickup / delivery address</label><input value={p.address} onChange={(e) => setP({ ...p, address: e.target.value })} className={input} placeholder="Street and house number" /></div>
      <div className="grid md:grid-cols-2 gap-4">
        <div><label className={label}>City</label><input value={p.city} onChange={(e) => setP({ ...p, city: e.target.value })} className={input} /></div>
        <div><label className={label}>Country</label><input value={p.country} onChange={(e) => setP({ ...p, country: e.target.value })} className={input} /></div>
      </div>
      {msg && <p className="text-green-700 text-sm">{msg}</p>}
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button type="submit" disabled={busy} className="btn-gold px-6 py-2.5 text-sm rounded-sm disabled:opacity-60">{busy ? "Saving…" : "Save Profile"}</button>
      <p className="text-[11px] text-[#4a5568]">To change the phone number or email on a shipment, please contact our office.</p>
    </form>
  );
}
function PasswordForm({ hasPassword, onSaved }: { hasPassword: boolean; onSaved: () => void }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(""); setErr("");
    if (pw.length < 8) { setErr("Please choose a password of at least 8 characters."); return; }
    if (pw !== confirm) { setErr("The two passwords don't match."); return; }
    setBusy(true);
    try { await setClientPassword(pw); setPw(""); setConfirm(""); setMsg("Saved. Next time you can sign in with your phone number and this password."); onSaved(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save."); }
    finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="bg-white border border-[#d4cbbf] p-6 max-w-2xl space-y-4">
      <div>
        <h3 className="serif text-xl text-[#0B1929]">{hasPassword ? "Change Password" : "Set a Password"}</h3>
        <p className="text-sm text-[#4a5568] mt-1">{hasPassword ? "Choose a new password for signing in with your phone number." : "Add a password so you can sign in with just your phone number, no tracking number needed."}</p>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div><label className={label} htmlFor="pf-pass">New password</label><PasswordInput id="pf-pass" value={pw} onChange={setPw} autoComplete="new-password" /></div>
        <div><label className={label} htmlFor="pf-confirm">Confirm password</label><PasswordInput id="pf-confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" /></div>
      </div>
      {msg && <p className="text-green-700 text-sm">{msg}</p>}
      {err && <p className="text-red-600 text-sm">{err}</p>}
      <button type="submit" disabled={busy} className="btn-gold px-6 py-2.5 text-sm rounded-sm disabled:opacity-60">{busy ? "Saving…" : hasPassword ? "Change Password" : "Set Password"}</button>
    </form>
  );
}
