// Admin: pick a route's countries from lists instead of typing "Nigeria → Country".
import { useState } from "react";
import { COUNTRIES } from "./shippingData";
import { parseRoute } from "./routeFormat";

const OTHER = "other";

export default function RoutePicker({ value, onChange, compact = false }: { value: string; onChange: (route: string) => void; compact?: boolean }) {
  const p = parseRoute(value || "Nigeria → ");
  const [fromCode, setFromCode] = useState(p.fromCode ?? "NG");
  const [toCode, setToCode] = useState(p.toCode ?? (p.to ? OTHER : ""));
  const [otherTo, setOtherTo] = useState(p.toCode ? "" : p.to);

  const name = (code: string) => COUNTRIES.find((c) => c.code === code)?.name ?? "";
  const emit = (f: string, t: string, other: string) => {
    const to = t === OTHER ? other.trim() : name(t);
    onChange(to ? `${name(f)} → ${to}` : "");
  };

  const sel = `w-full border border-[#d4cbbf] text-sm rounded-sm bg-white ${compact ? "px-2 py-1.5" : "px-3 py-2.5"}`;
  const lab = "text-[10px] text-[#4a5568] uppercase tracking-wide block mb-0.5";
  return (
    <div>
      <div className={compact ? "grid gap-1.5" : "grid grid-cols-[1fr_auto_1fr] items-end gap-2"}>
        <div>
          <label className={lab}>From</label>
          <select aria-label="From country" value={fromCode} onChange={(e) => { setFromCode(e.target.value); emit(e.target.value, toCode, otherTo); }} className={sel}>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
        {!compact && <span className="text-[#C9A84C] pb-2.5" aria-hidden="true">→</span>}
        <div>
          <label className={lab}>To</label>
          <select aria-label="To country" required value={toCode} onChange={(e) => { setToCode(e.target.value); emit(fromCode, e.target.value, otherTo); }} className={sel}>
            <option value="" disabled>Choose country</option>
            {COUNTRIES.filter((c) => c.code !== fromCode).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            <option value={OTHER}>Other country…</option>
          </select>
        </div>
      </div>
      {toCode === OTHER && (
        <input aria-label="Other country" required value={otherTo} onChange={(e) => { setOtherTo(e.target.value); emit(fromCode, OTHER, e.target.value); }} className={`${sel} mt-2`} placeholder="Country name, e.g. Italy" />
      )}
    </div>
  );
}
