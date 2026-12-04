// Admin: the optional add-ons customers can tick on their invoice (packaging, insurance, or your own).
import { useEffect, useState } from "react";
import { saveInvoiceExtras } from "./adminStore";
import { useInvoiceExtras, setInvoiceExtras, describeExtra, type ExtraDef } from "./invoiceExtras";

type Row = ExtraDef & { key: string };
const toRows = (x: ExtraDef[]): Row[] => x.map((d, i) => ({ ...d, key: `${d.id}-${i}` }));

export default function ExtrasManager() {
  const live = useInvoiceExtras();
  const [rows, setRows] = useState<Row[]>(() => toRows(live));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (!dirty) setRows(toRows(live)); }, [live, dirty]);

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
      const saved = await saveInvoiceExtras(rows.map(({ key: _k, ...d }) => d));
      setInvoiceExtras(saved);
      setDirty(false);
      setRows(toRows(saved));
      setMsg({ ok: true, text: "Saved. Customers see the new add-ons on their invoices straight away." });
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
      <p className="text-sm text-[#4a5568] mb-5">Optional extras customers can tick on their invoice before paying. VAT (7.5%) is added on top automatically.</p>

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
        <button onClick={save} disabled={!dirty || saving} className="btn-gold px-6 py-2.5 text-sm rounded-sm font-semibold disabled:opacity-50">{saving ? "Saving…" : "Save Add-ons"}</button>
        {dirty && !saving && <button onClick={() => { setDirty(false); setRows(toRows(live)); setMsg(null); }} className="text-sm text-[#4a5568] hover:underline">Discard changes</button>}
        {msg && <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-500"}`}>{msg.ok ? "✓ " : ""}{msg.text}</span>}
      </div>
      <p className="text-[11px] text-[#4a5568] mt-3">Changing a price doesn't change invoices that are already paid.</p>
    </div>
  );
}
