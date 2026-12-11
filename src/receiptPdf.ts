import logo from "./assets/logo-128.png";
import { getSiteContact, phoneList } from "./siteContact";
import type { Shipment } from "./adminStore";

// jsPDF's built-in fonts have no ₦ sign, so amounts are written as "NGN 1,234.00".
const ngn = (n: number) => "NGN " + n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function logoDataUrl(): Promise<string | null> {
  try {
    const blob = await (await fetch(logo)).blob();
    return await new Promise((ok, fail) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = fail;
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Builds the payment receipt for a paid shipment and downloads it as a PDF. */
export async function downloadReceiptPdf(s: Shipment): Promise<void> {
  const p = s.payment;
  if (p?.status !== "paid") throw new Error("This shipment hasn't been paid yet.");
  const { jsPDF } = await import("jspdf"); // loaded only when a customer downloads a receipt
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const c = getSiteContact();
  const navy: [number, number, number] = [11, 25, 41];
  const gold: [number, number, number] = [201, 168, 76];
  const grey: [number, number, number] = [74, 85, 104];
  const W = 210, M = 18;

  // Header bar
  doc.setFillColor(...navy);
  doc.rect(0, 0, W, 34, "F");
  const img = await logoDataUrl();
  if (img) doc.addImage(img, "PNG", M, 7, 20, 20);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("Hamsy-G Global Logistics LTD", M + 25, 15);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...gold);
  doc.text("Your Path to Smooth Deliveries", M + 25, 21);
  doc.setTextColor(255, 255, 255);
  doc.text([c.email, ...phoneList(c)].filter(Boolean).join("  ·  "), M + 25, 27);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...gold);
  doc.text("PAYMENT RECEIPT", W - M, 17, { align: "right" });

  // Paid stamp + amount
  let y = 50;
  doc.setTextColor(...navy);
  doc.setFontSize(22);
  doc.text(ngn(p.amount), M, y);
  doc.setFillColor(47, 133, 90);
  doc.roundedRect(W - M - 30, y - 8, 30, 10, 1.5, 1.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text("PAID", W - M - 15, y - 1.5, { align: "center" });

  const paidAt = new Date(p.paidAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }) + " WAT";
  const offline = p.method === "offline";
  const [offMethod, ...offRefParts] = (p.reference || "").split(" · ");
  const method = offline
    ? `${p.reference && p.reference !== "OFFLINE" ? offMethod : "Payment"} (confirmed by our office)`
    : p.channel ? p.channel.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase()) + " (online)" : "Online payment";
  const ref = offline ? offRefParts.join(" · ") : p.reference;

  const rows: [string, string][] = [
    ["Customer", s.clientName],
    ...(s.clientPhone ? [["Phone", s.clientPhone] as [string, string]] : []),
    ["Tracking number", s.ref],
    ["Route", `${s.origin || "-"}  to  ${s.destination || "-"}`],
    ["Service", s.courier ? `${s.service} (${s.courier})` : s.service],
    ["Paid on", paidAt],
    ["Payment method", method],
    ...(ref ? [["Payment reference", ref] as [string, string]] : []),
  ];
  y += 14;
  doc.setFontSize(10);
  for (const [k, v] of rows) {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grey);
    doc.text(k, M, y);
    doc.setTextColor(...navy);
    const lines = doc.splitTextToSize(v, W - M * 2 - 50);
    doc.text(lines, M + 50, y);
    y += 6 * lines.length + 1.5;
    doc.setDrawColor(230, 230, 230);
    doc.line(M, y - 4.5, W - M, y - 4.5);
  }

  // Charges (only when they add up to what was paid; an office payment can be a different amount)
  const lines = p.extraLines ?? [];
  const vatPct = p.vatPercent ?? 7.5;
  const freight = (s.estimatedPrice || 0) / (1 + (s.vatPercent ?? 7.5) / 100);
  const extrasSum = lines.reduce((n, l) => n + l.amount, 0);
  const fits = Math.abs((freight + extrasSum) * (1 + vatPct / 100) - p.amount) < 1;
  y += 6;
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...gold);
  doc.setFontSize(9);
  doc.text("CHARGES", M, y);
  y += 7;
  doc.setFontSize(10);
  const charges: [string, number][] = fits
    ? [["Shipping charge", freight], ...lines.map((l) => [l.label, l.amount] as [string, number]), ...(vatPct > 0 ? [[`VAT (${vatPct}%)`, p.amount - freight - extrasSum] as [string, number]] : [])]
    : [];
  for (const [k, v] of charges) {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grey);
    doc.text(k, M, y);
    doc.setTextColor(...navy);
    doc.text(ngn(v), W - M, y, { align: "right" });
    y += 7;
  }
  doc.setFillColor(245, 240, 232);
  doc.rect(M, y - 5, W - M * 2, 10, "F");
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...navy);
  doc.text("Total paid", M + 3, y + 1.5);
  doc.text(ngn(p.amount), W - M - 3, y + 1.5, { align: "right" });

  // Footer
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...grey);
  const foot = [
    "Thank you for shipping with Hamsy-G Global Logistics.",
    [c.address?.replace(/\n/g, ", "), ...phoneList(c), c.email].filter(Boolean).join("  ·  "),
    `Receipt generated ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}.`,
  ];
  doc.text(foot, W / 2, 280, { align: "center" });

  doc.save(`Receipt-${s.ref}.pdf`);
}
