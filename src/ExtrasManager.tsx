// Admin: the optional add-ons customers can tick on their invoice (packaging, insurance, or your own).
import { useEffect, useState } from "react";
import { saveInvoiceExtras } from "./adminStore";
import { useInvoiceExtras, setInvoiceExtras, useVatPercent, setVatPercent, describeExtra, type ExtraDef } from "./invoiceExtras";

type Row = ExtraDef & { key: string };
const toRows = (x: ExtraDef[]): Row[] => x.map((d, i) => ({ ...d, key: `${d.id}-${i}` }));

export default function ExtrasManager() {
  const live = useInvoiceExtras();
  const [rows, setRows] = useState<Row[]>(() => toRows(live));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const liveVat = useVatPercent();
  const [vatOn, setVatOn] = useState(liveVat > 0);
  const [vatText, setVatText] = useState(String(liveVat || 7.5));
  const resetVat = (v: number) => { setVatOn(v > 0); setVatText(String(v || 7.5)); };
  useEffect(() => { if (!dirty) { setRows(toRows(live)); resetVat(liveVat); } }, [live, liveVat, dirty]);
  const vatNum = Number(vatText);
  const vatValid = !vatOn || (vatText.trim() !== "" && Number.isFinite(vatNum) && vatNum > 0 && vatNum <= 100);

  const change = (key: string, patch: Partial<ExtraDef>) => {
    setDirty(true); setMsg(null);
    setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  };
  const add = () => {
    setDirty(true); setMsg(null);
    setRows((r) => [...r, { id: "", key: `new-${Date.now()}`, label: "", kind: "flat", amount: 0, enabled: true }]);
  };
  const remove = (key: string) => { setDirty(true); setMsg(null); setRows((r) => r.filter((x) => x.key !== key)); };

  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      if (!vatValid) throw new Error("Enter a VAT rate between 0 and 100%, or untick Charge VAT.");
      const saved = await saveInvoiceExtras(rows.map(({ key: _k, ...d }) => d), vatOn ? vatNum : 0);
      setInvoiceExtras(saved.extras);
      setVatPercent(saved.vatPercent);
      setDirty(false);
      setRows(toRows(saved.extras));
      resetVat(saved.vatPercent);
      setMsg({ ok: true, text: "Saved. Customers see the changes on their invoices straight away." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not save." });
    } finally { setSaving(false); }
  };

  const input = "w-full px-3 py-2 border border-[#d4cbbf] text-sm rounded-sm bg-white focus:outline-none focus:border-[#C9A84C]";
  return (
    <div>
      <div className="flex items-start justify-between gap-4 flex-wrap mb-1">
        <h2 className="serif text-2xl text-[#0B1929]">Invoice Add-ons</h2>
        <button onClick={add} disabled={rows.length >= 12} className="text-sm px-4 py-2 border border-[#C9A84C] text-[#9a7b2e] hover:bg-[#C9A84C]/10 disabled:opacity-50">+ Add an add-on</button>
      </div>
      <p className="text-sm text-[#4a5568] mb-5">Optional extras customers can tick on their invoice before paying, and the VAT added to every invoice.</p>

      <div className="border border-[#d4cbbf] bg-[#F5F0E8]/60 p-4 mb-5">
        <div className="flex items-center gap-4 flex-wrap">
          <span className="text-sm font-semibold text-[#0B1929] w-12">VAT</span>
          <label className="flex items-center gap-2 text-sm text-[#0B1929] cursor-pointer">
            <input type="checkbox" checked={vatOn} onChange={(e) => { setDirty(true); setMsg(null); setVatOn(e.target.checked); }} className="w-4 h-4 accent-[#C9A84C]" />
            Charge VAT
          </label>
          {vatOn && (
            <div className="flex items-center gap-2">
              <input aria-label="VAT rate" inputMode="decimal" value={vatText} onChange={(e) => { setDirty(true); setMsg(null); setVatText(e.target.value.replace(/[^\d.]/g, "")); }} className={`${input.replace("w-full", "w-24")} mono ${vatValid ? "" : "border-red-400"}`} />
              <span className="text-sm text-[#4a5568]">% of freight and add-ons</span>
            </div>
          )}
        </div>
        <p className="text-[11px] text-[#4a5568] mt-2">
          {vatOn ? `Customers see: VAT (${vatValid ? vatNum : "?"}%) added at the bottom of their invoice. Nigeria's standard rate is 7.5%.` : "Customers won't be charged VAT. Untick this only if your business isn't VAT-registered."}
        </p>
      </div>

      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.key} className={`border p-4 ${r.enabled ? "border-[#d4cbbf]" : "border-dashed border-[#d4cbbf] bg-[#F5F0E8]/50"}`}>
            <div className="grid md:grid-cols-[1.4fr_auto_0.8fr_auto] gap-3 items-end">
              <div>
                <label className="text-[11px] text-[#4a5568] uppercase tracking-wide block mb-1">Name</label>
                <input value={r.label} onChange={(e) => change(r.key, { label: e.target.value })} className={input} placeholder="e.g. Warehousing (per week)" />
              </div>
              <div>
                <label className="text-[11px] text-[#4a5568] uppercase tracking-wide block mb-1">Charged as</label>
                <div className="flex border border-[#d4cbbf] text-sm">
                  {(["flat", "percent"] as const).map((k) => (
                    <button key={k} type="button" onClick={() => change(r.key, { kind: k })} className={`px-3 py-2 whitespace-nowrap ${r.kind === k ? "bg-[#0B1929] text-white" : "text-[#4a5568]"}`}>
                      {k === "flat" ? "₦ Fixed price" : "% of freight"}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[11px] text-[#4a5568] uppercase tracking-wide block mb-1">{r.kind === "flat" ? "Price (₦)" : "Percent (%)"}</label>
                <input inputMode="decimal" value={r.amount || ""} onChange={(e) => change(r.key, { amount: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 })} className={`${input} mono`} placeholder={r.kind === "flat" ? "40000" : "2"} />
              </div>
              <div className="flex items-center gap-3 pb-1">
                <label className="flex items-center gap-2 text-sm text-[#0B1929] cursor-pointer whitespace-nowrap">
                  <input type="checkbox" checked={r.enabled} onChange={(e) => change(r.key, { enabled: e.target.checked })} className="w-4 h-4 accent-[#C9A84C]" />
                  Offer it
                </label>
                <button type="button" onClick={() => remove(r.key)} className="text-xs text-red-500 hover:underline">Remove</button>
              </div>
            </div>
            <div className="mt-3">
              <input value={r.note ?? ""} onChange={(e) => change(r.key, { note: e.target.value })} className={`${input} text-xs`} placeholder="Short note shown to customers (optional), e.g. Bubble wrap and a sealed carton" />
            </div>
            {r.label && r.amount > 0 && (
              <p className="text-[11px] text-[#4a5568] mt-2">Customers see: <strong className="text-[#0B1929]">{r.label}</strong> · {describeExtra(r)}{r.enabled ? "" : " (hidden: not offered)"}</p>
            )}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-[#4a5568] border border-dashed border-[#d4cbbf] p-6 text-center">No add-ons. Customers won't see an add-ons section on their invoice.</p>}
      </div>

      <div className="flex items-center gap-4 mt-5 flex-wrap">
        <button onClick={save} disabled={!dirty || saving} className="btn-gold px-6 py-2.5 text-sm rounded-sm font-semibold disabled:opacity-50">{saving ? "Saving…" : "Save changes"}</button>
        {dirty && !saving && <button onClick={() => { setDirty(false); setRows(toRows(live)); resetVat(liveVat); setMsg(null); }} className="text-sm text-[#4a5568] hover:underline">Discard changes</button>}
        {msg && <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-500"}`}>{msg.ok ? "✓ " : ""}{msg.text}</span>}
      </div>
      <p className="text-[11px] text-[#4a5568] mt-3">Changing a price or the VAT doesn't change invoices that are already paid.</p>
    </div>
  );
}
