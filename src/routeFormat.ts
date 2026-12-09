// Shows shipping routes in one standard way, e.g. "Nigeria → United Kingdom" with "NG → GB" codes,
// whatever short form was typed when the route was added ("Nigeria → UK", "Lagos to USA"…).
import { COUNTRIES, NIGERIA_CITIES } from "./shippingData";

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

export type RouteParts = { from: string; to: string; fromCode?: string; toCode?: string; fromCity?: string; toCity?: string };

/** "Lagos, Nigeria" → { city: "Lagos", country: "Nigeria", code: "NG" }; "UK" → { country: "United Kingdom", code: "GB" }. */
function parseSide(text: string): { city?: string; country: string; code?: string } {
  const t = text.trim();
  const whole = countryFor(t);
  if (whole) return { country: whole.name, code: whole.code };
  const i = t.lastIndexOf(",");
  if (i > 0) {
    const c = countryFor(t.slice(i + 1));
    const city = t.slice(0, i).trim();
    if (c) return { country: c.name, code: c.code, ...(city && { city }) };
  }
  return { country: t };
}

/** "Lagos, Nigeria → Houston, USA" → { from: "Nigeria", fromCity: "Lagos", to: "United States", toCity: "Houston", … } */
export function parseRoute(route: string): RouteParts {
  const parts = route.split(/\s*(?:→|->|–>|=>|\bto\b)\s*/i).filter(Boolean);
  const f = parseSide(parts.length > 1 ? parts[0] : "Nigeria");
  const d = parseSide(parts.length > 1 ? parts[parts.length - 1] : parts[0] ?? route);
  return {
    from: f.country,
    to: d.country,
    ...(f.code && { fromCode: f.code }),
    ...(d.code && { toCode: d.code }),
    ...(f.city && { fromCity: f.city }),
    ...(d.city && { toCity: d.city }),
  };
}

const side = (city: string | undefined, country: string) => (city ? `${city}, ${country}` : country);

/** The standard way to write a route: "Nigeria → United Kingdom" or "Lagos, Nigeria → London, United Kingdom". */
export const standardRoute = (route: string) => {
  const p = parseRoute(route);
  return `${side(p.fromCity, p.from)} → ${side(p.toCity, p.to)}`;
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Does a route's city cover this place? Same city, or (in Nigeria) a state that contains the city. */
function cityCovers(routeCity: string, code: string, city: string): boolean {
  // "Abuja (Central)" counts as Abuja.
  const bare = (x: string) => norm(x.replace(/\(.*?\)/g, " "));
  const r = bare(routeCity), c = bare(city);
  if (!c) return false;
  if (r === c) return true;
  if (code === "NG") {
    // A state name covers its cities: "Lagos" covers Ikeja and Lekki; "Abuja" covers everything in "FCT (Abuja)".
    const state = Object.keys(NIGERIA_CITIES).find((k) => bare(k) === r || norm(k).includes(`(${r})`));
    if (state) return NIGERIA_CITIES[state].some((x) => bare(x) === c);
  }
  return false;
}

/**
 * The rate for a shipment. City-to-city routes win over country-wide ones:
 * "Lagos, Nigeria → Houston, United States" beats "Nigeria → Houston, United States" beats "Nigeria → United States".
 */
export function findRateFor<T extends { route: string }>(
  rates: T[],
  place: { fromCode: string; fromCity?: string; toCode: string; toCity?: string },
): T | undefined {
  let best: T | undefined, bestScore = -1;
  for (const r of rates) {
    const p = parseRoute(r.route);
    if ((p.fromCode ?? "NG") !== place.fromCode || p.toCode !== place.toCode) continue;
    if (p.fromCity && !cityCovers(p.fromCity, place.fromCode, place.fromCity ?? "")) continue;
    if (p.toCity && !cityCovers(p.toCity, place.toCode, place.toCity ?? "")) continue;
    const score = (p.fromCity ? 2 : 0) + (p.toCity ? 2 : 0) + (p.fromCity && norm(p.fromCity) === norm(place.fromCity ?? "") ? 1 : 0);
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return best;
}

/** Destinations staff can pick when adding a route (everything except Nigeria). */
export const DESTINATIONS = COUNTRIES.filter((c) => c.code !== "NG");
