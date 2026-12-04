// One-tap WhatsApp messages: builds a wa.me link with the shipment update already written,
// so staff only have to press send in WhatsApp.
import type { Shipment } from "./adminStore";

/**
 * Turns a phone number as typed into the digits WhatsApp expects (country code, no +).
 * Local Nigerian numbers such as 0803 111 2222 become 2348031112222.
 * Returns "" when the number is too short to be real.
 */
export function waNumber(phone: string | undefined): string {
  const raw = (phone || "").trim();
  let d = raw.replace(/\D/g, "");
  if (!d) return "";
  if (!raw.startsWith("+")) {
    if (d.startsWith("00")) d = d.slice(2);
    else if (d.startsWith("0") && d.length === 11) d = "234" + d.slice(1);
    else if (d.length === 10 && /^[789]/.test(d)) d = "234" + d; // 803 111 2222 typed without the 0
  }
  return d.length >= 10 && d.length <= 15 ? d : "";
}

/** The public tracking link for a shipment, based on the address this site is served from. */
export function publicTrackLink(ref: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?track=${encodeURIComponent(ref)}`;
}

type MsgShipment = Pick<Shipment, "ref" | "clientName" | "status" | "location" | "eta" | "origin" | "destination"> & {
  delivery?: { receivedBy?: string } | null;
};

export function whatsAppText(s: MsgShipment, kind: "registered" | "update"): string {
  const first = (s.clientName || "").trim().split(/\s+/)[0] || "there";
  const lines = [
    `Hello ${first},`,
    "",
    kind === "registered"
      ? `We have received your shipment. Your tracking number is *${s.ref}*.`
      : `Update on your shipment *${s.ref}*:`,
    "",
    `Status: *${s.status || "—"}*`,
    ...(s.location ? [`Location: ${s.location}`] : []),
    ...(s.eta ? [`Estimated arrival: ${s.eta}`] : []),
    `Route: ${s.origin || "—"} → ${s.destination || "—"}`,
    ...(s.delivery?.receivedBy ? [`Received by: ${s.delivery.receivedBy}`] : []),
    "",
    `Track it here: ${publicTrackLink(s.ref)}`,
    "",
    "Hamsy-G Global Logistics",
  ];
  return lines.join("\n");
}

/** A wa.me link that opens WhatsApp (app or web) on this customer's chat with the message filled in. */
export function whatsAppLink(phone: string | undefined, text: string): string {
  const n = waNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : "";
}
