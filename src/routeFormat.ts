// Shows shipping routes in one standard way, e.g. "Nigeria → United Kingdom" with "NG → GB" codes,
// whatever short form was typed when the route was added ("Nigeria → UK", "Lagos to USA"…).
import { COUNTRIES } from "./shippingData";

const ALIASES: Record<string, string[]> = {
  NG: ["nigeria", "lagos", "abuja"],
  GB: ["uk", "u.k.", "united kingdom", "great britain", "britain", "england", "london"],
  US: ["usa", "u.s.a.", "us", "united states", "united states of america", "america"],
  AE: ["uae", "u.a.e.", "united arab emirates", "dubai"],
  CN: ["china", "prc"],
  DE: ["germany", "deutschland"],
  CA: ["canada"],
};

function countryFor(text: string): { code: string; name: string } | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!t) return null;
  for (const c of COUNTRIES) {
    if (c.name.toLowerCase() === t || c.code.toLowerCase() === t || (ALIASES[c.code] ?? []).includes(t)) return { code: c.code, name: c.name };
  }
  return null;
}

export type RouteParts = { from: string; to: string; fromCode?: string; toCode?: string };

/** "Nigeria → UK" → { from: "Nigeria", to: "United Kingdom", fromCode: "NG", toCode: "GB" } */
export function parseRoute(route: string): RouteParts {
  const parts = route.split(/\s*(?:→|->|–>|=>|\bto\b)\s*/i).filter(Boolean);
  const rawFrom = parts.length > 1 ? parts[0] : "Nigeria";
  const rawTo = parts.length > 1 ? parts[parts.length - 1] : parts[0] ?? route;
  const f = countryFor(rawFrom);
  const d = countryFor(rawTo);
  return {
    from: f?.name ?? rawFrom.trim(),
    to: d?.name ?? rawTo.trim(),
    ...(f && { fromCode: f.code }),
    ...(d && { toCode: d.code }),
  };
}

/** The standard way to write a route: "Nigeria → United Kingdom". */
export const standardRoute = (route: string) => {
  const p = parseRoute(route);
  return `${p.from} → ${p.to}`;
};

/** Destinations staff can pick when adding a route (everything except Nigeria). */
export const DESTINATIONS = COUNTRIES.filter((c) => c.code !== "NG");
