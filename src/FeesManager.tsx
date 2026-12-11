// Admin: packaging (carton / crate), cargo insurance and other service fees used when registering a shipment.
import { useEffect, useState } from "react";
import { loadFees, saveFees, DEFAULT_FEES, type FeeSettings, type ServiceFee } from "./adminStore";

type Row = ServiceFee & { key: string };
const toText = (n: number) => (n ? String(n) : "");

export default function FeesManager() {
  const [fees, setFees] = useState<FeeSettings>(DEFAULT_FEES);
  const [form, setForm] = useState({ carton: "", cartonBig: "", crate: "", crateBig: "", pct: "", min: "" });
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const fill = (f: FeeSettings) => {
    setFees(f);
    setForm({ carton: toText(f.cartonPrice), cartonBig: toText(f.cartonBigPrice), crate: toText(f.cratePrice), crateBig: toText(f.crateBigPrice), pct: toText(f.insurancePercent), min: toText(f.insuranceMin) });
    setRows(f.services.map((x, i) => ({ ...x, key: `${x.id}-${i}` })));
  };
  useEffect(() => {
    loadFees().then(fill).catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not load fees." })).finally(() => setLoading(false));
  }, []);

  const touch = () => setMsg(null);
  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      const pct = Number(form.pct || 0);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error("Insurance must be between 0 and 100%.");
      if (rows.some((r) => !r.label.trim())) throw new Error("Give every service a name, or remove it.");
      const saved = await saveFees({
        cartonPrice: Number(form.carton || 0), cartonBigPrice: Number(form.cartonBig || 0),
        cratePrice: Number(form.crate || 0), crateBigPrice: Number(form.crateBig || 0),
        insurancePercent: pct, insuranceMin: Number(form.min || 0),
        services: rows.map(({ key: _k, ...x }) => ({ ...x, label: x.label.trim(), amount: Number(x.amount) || 0 })),
      });
      fill(saved);
      setMsg({ ok: true, text: "Saved. The new fees are used in the price estimate when you register a shipment." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not save." });
    } finally { setSaving(false); }
  };

  const input = "w-full px-3 py-2 border border-[#d4cbbf] text-sm rounded-sm bg-white focus:outline-none focus:border-[#C9A84C]";
  const money = (value: string, onChange: (v: string) => void, label: string) => (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#4a5568]">₦</span>
      <input type="number" min="0" step="any" inputMode="decimal" aria-label={label} value={value} onChange={(e) => { onChange(e.target.value); touch(); }} className={`${input} pl-7`} placeholder="0" />
    </div>
  );

  return (
    <div>
      <h2 className="serif text-2xl text-[#0B1929] mb-1">Packaging &amp; Service Fees</h2>
      <p className="text-sm text-[#4a5568] mb-5">Prices staff can add when registering a shipment. They show in the price estimate and on the customer's invoice.</p>
      {loading ? <div className="text-sm text-[#4a5568] py-6">Loading fees…</div> : (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 gap-4">
            <div className="border border-[#d4cbbf] bg-[#F5F0E8]/60 p-4">
              <div className="text-sm font-semibold text-[#0B1929] mb-3">📦 Packaging</div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Small carton</label>{money(form.carton, (v) => setForm((f) => ({ ...f, carton: v })), "Price per small carton")}</div>
                <div><label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Big carton</label>{money(form.cartonBig, (v) => setForm((f) => ({ ...f, cartonBig: v })), "Price per big carton")}</div>
                <div><label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Small crate</label>{money(form.crate, (v) => setForm((f) => ({ ...f, crate: v })), "Price per small crate")}</div>
                <div><label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Big crate</label>{money(form.crateBig, (v) => setForm((f) => ({ ...f, crateBig: v })), "Price per big crate")}</div>
              </div>
            </div>
            <div className="border border-[#d4cbbf] bg-[#F5F0E8]/60 p-4">
              <div className="text-sm font-semibold text-[#0B1929] mb-3">🛡 Cargo insurance</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">% of cargo value</label>
                  <div className="relative">
                    <input type="number" min="0" max="100" step="any" inputMode="decimal" aria-label="Insurance percent" value={form.pct} onChange={(e) => { setForm((f) => ({ ...f, pct: e.target.value })); touch(); }} className={`${input} pr-8`} placeholder="2" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[#4a5568]">%</span>
                  </div>
                </div>
                <div><label className="text-xs text-[#4a5568] uppercase tracking-wide block mb-1">Minimum charge</label>{money(form.min, (v) => setForm((f) => ({ ...f, min: v })), "Minimum insurance charge")}</div>
              </div>
            </div>
          </div>

          <div className="border border-[#d4cbbf] p-4">
            <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
              <div className="text-sm font-semibold text-[#0B1929]">🧾 Other services</div>
              <button type="button" onClick={() => { setRows((r) => [...r, { id: "", key: `new-${Date.now()}`, label: "", amount: 0 }]); touch(); }} disabled={rows.length >= 30}
                className="text-sm px-3 py-1.5 border border-[#C9A84C] text-[#9a7b2e] hover:bg-[#C9A84C]/10 disabled:opacity-50">+ Add a service</button>
            </div>
            {rows.length === 0 ? (
              <p className="text-sm text-[#4a5568]">No other services yet. Add ones you charge for, such as warehousing, customs documents or pick-up from the customer.</p>
            ) : (
              <div className="space-y-2">
                {rows.map((r) => (
                  <div key={r.key} className="flex gap-2 items-center">
                    <input value={r.label} onChange={(e) => { setRows((l) => l.map((x) => (x.key === r.key ? { ...x, label: e.target.value } : x))); touch(); }} className={input} placeholder="Service name, e.g. Warehousing" aria-label="Service name" />
                    <div className="w-40 shrink-0">{money(r.amount ? String(r.amount) : "", (v) => setRows((l) => l.map((x) => (x.key === r.key ? { ...x, amount: Number(v) } : x))), "Service price")}</div>
                    <button type="button" onClick={() => { setRows((l) => l.filter((x) => x.key !== r.key)); touch(); }} className="text-xs text-red-500 hover:underline shrink-0 px-1">Remove</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-4 flex-wrap">
            <button type="button" onClick={save} disabled={saving} className="btn-gold px-6 py-2.5 text-sm rounded-sm disabled:opacity-60">{saving ? "Saving…" : "Save fees"}</button>
            {msg && <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</span>}
            {!msg && fees.services.length > 0 && <span className="text-xs text-[#4a5568]">{fees.services.length} other service{fees.services.length === 1 ? "" : "s"} set up.</span>}
          </div>
        </div>
      )}
    </div>
  );
}
