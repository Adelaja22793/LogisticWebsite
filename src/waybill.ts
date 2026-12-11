import { getSiteContact, phoneList } from "./siteContact";
// Printable waybill (A4) and shipping labels (100 × 150 mm, one per piece).
import qrcode from "qrcode-generator";
import { getPackages, packageTotals, type Shipment } from "./adminStore";

export type Receiver = { name: string; phone: string; address: string; email?: string };

const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const naira = (n: number) => "₦" + Math.round(n || 0).toLocaleString("en-NG");
const kg = (n: number) => `${(Math.round((n || 0) * 10) / 10).toLocaleString()} kg`;
const day = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

/** Public tracking link for a shipment on this website. */
export function trackUrl(ref: string): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL || "/"}`;
  return `${base}?track=${encodeURIComponent(ref)}`;
}

function qrSvg(text: string): string {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

// ─── Code 128 (set B) barcode ────────────────────────────────────────────────

const C128 = [
  "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
  "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
  "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
  "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
  "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
  "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
  "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
  "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
  "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
  "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
  "114131","311141","411131","211412","211214","211232","2331112",
];

function barcodeSvg(text: string, height = 60): string {
  const codes = [104]; // Start B
  for (const ch of text) {
    const c = ch.charCodeAt(0) - 32;
    codes.push(c >= 0 && c < 95 ? c : 0);
  }
  const check = codes.reduce((sum, c, i) => sum + c * (i === 0 ? 1 : i), 0) % 103;
  codes.push(check, 106); // checksum, Stop
  let x = 10; // quiet zone
  const bars: string[] = [];
  for (const c of codes) {
    const widths = C128[c];
    for (let i = 0; i < widths.length; i++) {
      const w = Number(widths[i]);
      if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${w}" height="${height}"/>`);
      x += w;
    }
  }
  const total = x + 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${height}" preserveAspectRatio="none" class="bc"><g fill="#000">${bars.join("")}</g></svg>`;
}

const COMPANY = {
  name: "Hamsy-G Global Logistics Ltd",
  /** Read when a document is built, so it always uses the details saved under Website Details. */
  get lines() {
    const c = getSiteContact();
    return [...c.address.split("\n").map((l) => l.trim()).filter(Boolean), [c.email, ...phoneList(c)].filter(Boolean).join(" · ")];
  },
};

// ─── Waybill ─────────────────────────────────────────────────────────────────

export function buildWaybillHtml(s: Shipment, receiver: Receiver, preparedBy: string): string {
  const pk = getPackages(s);
  const t = packageTotals(pk, s.service);
  const paid = s.payment?.status === "paid";
  const kind = s.service === "Sea Freight" ? "Sea Waybill" : s.service === "Express Courier" ? "Express Waybill" : "Air Waybill";
  const box = (title: string, body: string) => `<section class="box"><h3>${esc(title)}</h3>${body}</section>`;
  const line = (label: string, value: string) =>
    `<div class="ln"><span>${esc(label)}</span><b>${value ? esc(value) : '<i class="blank"></i>'}</b></div>`;
  const sign = (label: string) =>
    `<div class="sig"><div class="sl"></div><div>${esc(label)}</div><div class="muted">Name, signature &amp; date</div></div>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(kind)} ${esc(s.ref)}</title>
<style>
@page{size:A4;margin:12mm}
*{box-sizing:border-box}
body{font-family:Arial,Helvetica,sans-serif;color:#0B1929;margin:0;font-size:12px}
.page{max-width:186mm;margin:0 auto;padding:6mm 0}
header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0B1929;padding-bottom:10px}
.brand .n{font-family:Georgia,serif;font-size:20px;font-weight:bold}
.brand .muted{margin-top:2px}
.kind{text-align:right}
.kind .t{background:#0B1929;color:#C9A84C;letter-spacing:3px;text-transform:uppercase;font-size:13px;padding:6px 12px;display:inline-block}
.kind .r{font-family:'Courier New',monospace;font-size:20px;font-weight:bold;margin-top:6px}
.codes{display:flex;justify-content:space-between;align-items:center;margin:12px 0;gap:16px}
.bc{width:330px;height:56px;display:block}
.bct{font-family:'Courier New',monospace;letter-spacing:4px;text-align:center;font-size:12px;margin-top:2px}
.qr{width:84px;text-align:center;font-size:9px;color:#4a5568}
.qr svg{width:84px;height:84px;display:block}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.box{border:1px solid #c8bfb2;padding:8px 10px}
.box h3{margin:0 0 6px;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#9a7b2e}
.ln{display:flex;gap:8px;padding:3px 0;border-bottom:1px dotted #e2dbd0}
.ln>span{width:110px;color:#4a5568;flex-shrink:0}
.ln>b{font-weight:600;flex:1}
.blank{display:inline-block;width:100%;height:12px}
table{width:100%;border-collapse:collapse;margin-top:2px}
th,td{border:1px solid #c8bfb2;padding:5px 6px;text-align:left}
th{background:#F5F0E8;font-size:10px;text-transform:uppercase;letter-spacing:1px}
td.r,th.r{text-align:right}
.tot td{font-weight:bold;background:#faf7f1}
.stamp{display:inline-block;border:2px solid;padding:2px 8px;font-weight:bold;letter-spacing:2px;font-size:11px}
.paid{color:#1d7a3a}.unpaid{color:#b42318}
.sigs{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:22px}
.sig .sl{border-bottom:1px solid #0B1929;height:34px;margin-bottom:4px}
.muted{color:#6b7280;font-size:10px}
.terms{margin-top:14px;font-size:9px;color:#6b7280;line-height:1.4}
footer{margin-top:10px;display:flex;justify-content:space-between;font-size:9px;color:#6b7280;border-top:1px solid #e2dbd0;padding-top:6px}
.mt{margin-top:10px}
</style></head><body><div class="page">
<header>
  <div class="brand"><div class="n">${esc(COMPANY.name)}</div>${COMPANY.lines.map((l) => `<div class="muted">${esc(l)}</div>`).join("")}</div>
  <div class="kind"><div class="t">${esc(kind)}</div><div class="r">${esc(s.ref)}</div><div class="muted">Issued ${esc(day(new Date().toISOString()))}</div></div>
</header>

<div class="codes">
  <div><div>${barcodeSvg(s.ref)}</div><div class="bct">${esc(s.ref)}</div></div>
  <div class="qr">${qrSvg(trackUrl(s.ref))}<div>Scan to track</div></div>
</div>

<div class="grid">
${box("Shipper", line("Name", s.clientName) + line("Phone", s.clientPhone) + line("Email", s.clientEmail) + (s.senderAddress ? line("Address", s.senderAddress) : "") + line("From", s.origin))}
${box("Receiver", line("Name", receiver.name) + line("Phone", receiver.phone) + (receiver.email ? line("Email", receiver.email) : "") + line("Address", receiver.address) + line("To", s.destination))}
</div>

<div class="grid mt">
${box("Shipment", line("Service", s.service === "Express Courier" && s.courier ? `Express Courier (${s.courier})` : s.service) + line("Delivery option", s.receiveBy === "door" ? "Doorstep delivery" : s.receiveBy === "pickup" ? "Office pick-up" : "") + line("Extra services", (s.addOns ?? []).map((a) => (a === "packaging" ? "Packaging" : "Warehousing")).join(", ") || "None") + line("Booked", day(s.createdAt)) + line("Estimated arrival", s.eta) + line("Status", s.status))}
${box("Weight", (t.boxes ? line("Boxes", String(t.boxes)) : "") + line("Pieces", String(t.pieces)) + line("Actual weight", kg(t.actualKg)) + line("Volumetric", kg(t.volKg)) + line("Chargeable", kg(t.chargeableKg)))}
</div>

<section class="box mt"><h3>Packages</h3>
<table><thead><tr><th>#</th><th>Description</th><th class="r">Boxes</th><th class="r">Pcs</th><th class="r">Weight each</th><th>Dimensions (cm)</th><th class="r">Total weight</th></tr></thead><tbody>
${pk.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.label || `Package ${i + 1}`)}</td><td class="r">${p.boxes ?? "—"}</td><td class="r">${p.quantity}</td><td class="r">${p.weightIsTotal ? "—" : esc(kg(p.weight))}</td><td>${p.dimensions?.l ? `${p.dimensions.l} × ${p.dimensions.w} × ${p.dimensions.h}` : "—"}</td><td class="r">${esc(kg(p.weightIsTotal ? p.weight : p.weight * p.quantity))}</td></tr>`).join("")}
<tr class="tot"><td colspan="2">Total</td><td class="r">${t.boxes || "—"}</td><td class="r">${t.pieces}</td><td></td><td></td><td class="r">${esc(kg(t.actualKg))}</td></tr>
</tbody></table>
<div class="ln mt"><span>Contents</span><b>${esc(s.cargoDesc || "—")}</b></div>
</section>

<section class="box mt"><h3>Charges</h3>
${(s.charges ?? []).map((c) => `<div class="ln"><span>${esc(c.label)}</span><b>${esc(naira(c.amount))}</b></div>`).join("")}
<div class="ln"><span>${(s.charges ?? []).length ? "Total charge" : "Freight charge"}</span><b>${esc(naira(paid ? s.payment!.amount : s.estimatedPrice))}</b></div>
<div class="ln"><span>Payment</span><b>${paid
    ? `<span class="stamp paid">PAID</span> &nbsp;${esc(s.payment!.method === "paystack" ? "Online (Paystack)" : "Offline")} · ${esc(day(s.payment!.paidAt))} · Ref ${esc(s.payment!.reference)}`
    : `<span class="stamp unpaid">UNPAID</span>`}</b></div>
</section>

<div class="sigs">${sign("Shipper")}${sign("Received by Hamsy-G")}${s.delivery
    ? `<div class="sig"><div class="sl" style="display:flex;align-items:flex-end;font-weight:bold">${esc(s.delivery.receivedBy || "—")}</div><div>Delivered to receiver</div><div class="muted">${esc(day(s.delivery.deliveredAt))}${s.delivery.hasSignature ? " · signed electronically" : ""}</div></div>`
    : sign("Delivered to receiver")}</div>

<p class="terms">The shipper confirms the contents are accurately described and contain no prohibited or dangerous goods. Goods are carried subject to Hamsy-G Global Logistics standard terms of carriage. Chargeable weight is the greater of actual and volumetric weight (air ÷5000, sea ÷1000). Track this shipment at any time by scanning the QR code or entering ${esc(s.ref)} on our website.</p>

<footer><span>${esc(COMPANY.name)}</span><span>Prepared by ${esc(preparedBy)} · ${esc(new Date().toLocaleString("en-GB"))}</span></footer>
</div></body></html>`;
}

// ─── Labels ──────────────────────────────────────────────────────────────────

function labelPages(s: Shipment, receiver: Receiver): string {
  const pk = getPackages(s);
  const t = packageTotals(pk, s.service);
  const pieces: { label: string; weight: number }[] = [];
  pk.forEach((p, i) => {
    // A package weighed as a whole gets one label; otherwise one label per item.
    const n = p.weightIsTotal ? 1 : Math.max(1, p.quantity || 1);
    for (let q = 0; q < n; q++) pieces.push({ label: p.label || `Package ${i + 1}`, weight: p.weight });
  });
  const total = pieces.length;
  const qr = qrSvg(trackUrl(s.ref));
  const bc = barcodeSvg(s.ref, 70);
  const short = (v: string) => esc(v || "—");

  const label = (p: { label: string; weight: number }, i: number) => `<div class="label">
  <div class="top"><div class="co">HAMSY-G GLOBAL LOGISTICS</div><div class="svc">${s.service === "Sea Freight" ? "SEA" : s.service === "Express Courier" ? esc((s.courier || "EXPRESS").toUpperCase()) : "AIR"}</div></div>
  ${s.receiveBy ? `<div class="recv">${s.receiveBy === "door" ? "DOORSTEP DELIVERY" : "OFFICE PICK-UP"}</div>` : ""}
  <div class="row two">
    <div><div class="h">From</div><div class="b">${short(s.clientName)}</div><div>${short(s.origin)}</div><div>${short(s.clientPhone)}</div></div>
    <div><div class="h">Piece</div><div class="big">${i + 1}<small> of ${total}</small></div></div>
  </div>
  <div class="row to">
    <div class="h">Ship to</div>
    <div class="b">${esc(receiver.name || s.clientName)}</div>
    ${receiver.address ? `<div>${esc(receiver.address)}</div>` : ""}
    <div class="dest">${short(s.destination)}</div>
    ${receiver.phone ? `<div>${esc(receiver.phone)}</div>` : ""}
  </div>
  <div class="row two">
    <div><div class="h">Contents</div><div>${esc(p.label)}</div><div class="h mt">Weight</div><div class="b">${esc(kg(p.weight))} <span class="muted">/ ${esc(kg(t.actualKg))} total</span></div></div>
    <div class="qr">${qr}</div>
  </div>
  <div class="row bcw">${bc}<div class="ref">${esc(s.ref)}</div></div>
</div>`;

  return pieces.map(label).join("");

}

const LABEL_STYLE = `
@page{size:100mm 150mm;margin:0}
*{box-sizing:border-box}
body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#000;background:#e5e7eb}
.label{width:100mm;height:150mm;padding:4mm;background:#fff;display:flex;flex-direction:column;page-break-after:always;break-after:page;margin:0 auto 6mm;border:1px solid #000}
.label:last-child{page-break-after:auto;break-after:auto}
@media print{body{background:#fff}.label{margin:0;border:none}}
.top{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #000;padding-bottom:2mm}
.co{font-weight:bold;font-size:12px;letter-spacing:1px}
.svc{background:#000;color:#fff;font-weight:bold;font-size:18px;padding:1mm 3mm}
.recv{border:2px solid #000;text-align:center;font-weight:bold;font-size:13px;letter-spacing:2px;padding:1mm;margin-top:2mm}
.row{border-bottom:1px solid #000;padding:2mm 0;font-size:11px;line-height:1.3}
.two{display:grid;grid-template-columns:1fr 30mm;gap:3mm;align-items:start}
.h{font-size:8px;text-transform:uppercase;letter-spacing:1px;color:#444}
.mt{margin-top:1.5mm}
.b{font-weight:bold}
.big{font-size:30px;font-weight:bold;line-height:1}
.big small{font-size:12px}
.to{flex:1}
.to .b{font-size:15px}
.dest{font-size:20px;font-weight:bold;text-transform:uppercase;margin-top:1mm}
.qr svg{width:28mm;height:28mm;display:block}
.bcw{border-bottom:none;text-align:center}
.bc{width:100%;height:18mm;display:block}
.ref{font-family:'Courier New',monospace;font-weight:bold;font-size:16px;letter-spacing:3px;margin-top:1mm}
.muted{color:#555;font-weight:normal}
`;

export function buildLabelsHtml(s: Shipment, receiver: Receiver): string {
  return buildManyLabelsHtml([{ shipment: s, receiver }]);
}

/** Labels for several shipments in one print job. */
export function buildManyLabelsHtml(list: { shipment: Shipment; receiver: Receiver }[]): string {
  const title = list.length === 1 ? `Labels ${list[0].shipment.ref}` : `Labels (${list.length} shipments)`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${LABEL_STYLE}</style></head><body>${list.map((x) => labelPages(x.shipment, x.receiver)).join("")}</body></html>`;
}
