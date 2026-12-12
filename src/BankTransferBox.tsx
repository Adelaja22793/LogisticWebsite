// "Pay by bank transfer": the company's account details on the invoice and payment screen,
// with the tracking number as the transfer reference, and a WhatsApp button to send proof.
import { useState } from "react";
import { useSiteContact, phoneList, whatsappList } from "./siteContact";
import { whatsAppLink } from "./whatsapp";

const naira = (n: number) => "₦" + n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function CopyRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* copy not allowed */ }
  };
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-[#d4cbbf]/60 last:border-0">
      <div className="min-w-0">
        <div className="text-[11px] text-[#4a5568] uppercase tracking-wide">{label}</div>
        <div className={`text-[#0B1929] font-semibold break-words ${mono ? "mono text-base" : "text-sm"}`}>{value}</div>
      </div>
      <button type="button" onClick={copy} className="text-xs px-2.5 py-1.5 border border-[#d4cbbf] text-[#4a5568] hover:border-[#C9A84C] flex-shrink-0 print:hidden">
        {copied ? "Copied ✓" : "Copy"}
      </button>
    </div>
  );
}

/** Returns null when no bank account is set in Website Details. */
export default function BankTransferBox({ shipmentRef, amount, clientName, compact }: { shipmentRef: string; amount: number; clientName?: string; compact?: boolean }) {
  const c = useSiteContact();
  const hasNgn = !!c.accountNumber;
  const hasUsd = !!c.usdAccountNumber;
  const [cur, setCur] = useState<"ngn" | "usd">("ngn");
  if (!hasNgn && !hasUsd) return null;
  const usd = hasUsd && (cur === "usd" || !hasNgn);
  const proof = whatsAppLink(whatsappList(c)[0] || phoneList(c)[0] || "", [
    `Hello Hamsy-G, I have paid by ${usd ? "dollar (USD) transfer" : "bank transfer"}.`,
    `Tracking number: ${shipmentRef}`,
    `Invoice amount: ${naira(amount)}`,
    ...(clientName ? [`Name: ${clientName}`] : []),
    "I'm attaching the receipt.",
  ].join("\n"));
  const tab = (on: boolean) => `flex-1 py-1.5 text-xs font-medium border ${on ? "bg-[#0B1929] text-white border-[#0B1929]" : "bg-white text-[#4a5568] border-[#d4cbbf]"}`;

  return (
    <div className={`border border-[#C9A84C] bg-[#FBF8F1] ${compact ? "p-4" : "p-5"}`}>
      <div className="text-xs text-[#9a7b2e] tracking-widest uppercase font-semibold mb-1">Pay by bank transfer</div>
      {hasNgn && hasUsd && (
        <div className="flex gap-1 my-2 print:hidden" role="tablist">
          <button type="button" role="tab" aria-selected={!usd} onClick={() => setCur("ngn")} className={tab(!usd)}>₦ Naira account</button>
          <button type="button" role="tab" aria-selected={usd} onClick={() => setCur("usd")} className={tab(usd)}>$ Dollar account (abroad)</button>
        </div>
      )}
      {usd ? (
        <>
          <p className="text-xs text-[#4a5568] mb-2">Paying from abroad? Send US dollars to this account. Please contact us for the dollar amount first, and put your tracking number in the payment reference.</p>
          <div className="bg-white border border-[#d4cbbf] px-3">
            <CopyRow label="Account number" value={c.usdAccountNumber} mono />
            <CopyRow label="Bank" value={c.usdBankName} />
            <CopyRow label="Account name" value={c.usdAccountName} />
            {c.usdSwift && <CopyRow label="SWIFT / BIC" value={c.usdSwift} mono />}
            {c.usdNote && <CopyRow label="Other details" value={c.usdNote} />}
            <CopyRow label="Payment reference" value={shipmentRef} mono />
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-[#4a5568] mb-2">Transfer from any bank app. Use your tracking number as the narration so we can match your payment.</p>
          <div className="bg-white border border-[#d4cbbf] px-3">
            <CopyRow label="Account number" value={c.accountNumber} mono />
            <CopyRow label="Bank" value={c.bankName} />
            <CopyRow label="Account name" value={c.accountName} />
            <CopyRow label="Amount" value={naira(amount)} mono />
            <CopyRow label="Narration / reference" value={shipmentRef} mono />
          </div>
        </>
      )}
      {proof && (
        <a href={proof} target="_blank" rel="noopener noreferrer" className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm rounded-sm bg-[#25D366] text-white font-medium print:hidden">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm4.5 12.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3Z" /></svg>
          I've paid: send receipt on WhatsApp
        </a>
      )}
      <p className="text-[11px] text-[#4a5568] mt-2">Your invoice changes to Paid once our team confirms the money has arrived.</p>
    </div>
  );
}
