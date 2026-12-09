// Admin: pick a route's countries (and, optionally, cities) from lists instead of typing "Lagos, Nigeria → Houston, United States".
import { useState } from "react";
import { COUNTRIES, getCitiesForCountry, NIGERIA_CITIES } from "./shippingData";
import { parseRoute } from "./routeFormat";
import CityInput from "./CityInput";

const OTHER = "other";

/** Cities staff can choose for a route. In Nigeria a whole state (e.g. "Lagos") can be picked too. */
function routeCities(code: string): string[] | null {
  const list = getCitiesForCountry(code);
  if (code !== "NG" || !list) return list;
  return [...new Set([...Object.keys(NIGERIA_CITIES), ...list])].sort();
}

export default function RoutePicker({ value, onChange, compact = false }: { value: string; onChange: (route: string) => void; compact?: boolean }) {
  const p = parseRoute(value || "Nigeria → ");
  const [fromCode, setFromCode] = useState(p.fromCode ?? "NG");
  const [toCode, setToCode] = useState(p.toCode ?? (p.to ? OTHER : ""));
  const [otherTo, setOtherTo] = useState(p.toCode ? "" : p.to);
  const [fromCity, setFromCity] = useState(p.fromCity ?? "");
  const [toCity, setToCity] = useState(p.toCity ?? "");

  const name = (code: string) => COUNTRIES.find((c) => c.code === code)?.name ?? "";
  const emit = (v: { f?: string; t?: string; other?: string; fc?: string; tc?: string }) => {
    const f = v.f ?? fromCode, t = v.t ?? toCode, other = v.other ?? otherTo;
    const fc = (v.fc ?? fromCity).trim(), tc = (t === OTHER ? "" : v.tc ?? toCity).trim();
    const to = t === OTHER ? other.trim() : name(t);
    onChange(to ? `${fc ? `${fc}, ` : ""}${name(f)} → ${tc ? `${tc}, ` : ""}${to}` : "");
  };

  const sel = `w-full border border-[#d4cbbf] text-sm rounded-sm bg-white ${compact ? "px-2 py-1.5" : "px-3 py-2.5"}`;
  const lab = "text-[10px] text-[#4a5568] uppercase tracking-wide block mb-0.5";
  return (
    <div>
      <div className={compact ? "grid gap-1.5" : "grid grid-cols-[1fr_auto_1fr] items-start gap-2"}>
        <div className="space-y-1.5">
          <label className={lab}>From</label>
          <select aria-label="From country" value={fromCode} onChange={(e) => { setFromCode(e.target.value); setFromCity(""); emit({ f: e.target.value, fc: "" }); }} className={sel}>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
          <CityInput ariaLabel="From city" value={fromCity} cities={routeCities(fromCode)} onChange={(v) => { setFromCity(v); emit({ fc: v }); }} className={sel} placeholder="Any city (or type one)" />
        </div>
        {!compact && <span className="text-[#C9A84C] pt-6" aria-hidden="true">→</span>}
        <div className="space-y-1.5">
          <label className={lab}>To</label>
          <select aria-label="To country" required value={toCode} onChange={(e) => { setToCode(e.target.value); setToCity(""); emit({ t: e.target.value, tc: "" }); }} className={sel}>
            <option value="" disabled>Choose country</option>
            {COUNTRIES.filter((c) => c.code !== fromCode).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            <option value={OTHER}>Other country…</option>
          </select>
          {toCode === OTHER ? (
            <input aria-label="Other country" required value={otherTo} onChange={(e) => { setOtherTo(e.target.value); emit({ other: e.target.value }); }} className={sel} placeholder="Country name, e.g. Italy" />
          ) : (
            toCode && <CityInput ariaLabel="To city" value={toCity} cities={routeCities(toCode)} onChange={(v) => { setToCity(v); emit({ tc: v }); }} className={sel} placeholder="Any city (or type one)" />
          )}
        </div>
      </div>
    </div>
  );
}
