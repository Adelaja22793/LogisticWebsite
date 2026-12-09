// Countries + city lists for the Register New Shipment form.
// Nigeria gets full state-by-state coverage; other countries have curated
// major-city lists. getCitiesForCountry() returns null for unknown countries
// so the UI can fall back to a free-text input.

export interface Country {
  code: string;
  name: string;
}

export const DEFAULT_ORIGIN_COUNTRY = "NG";

export const COUNTRIES: Country[] = [
  { code: "NG", name: "Nigeria" },
  { code: "GB", name: "United Kingdom" },
  { code: "US", name: "United States" },
  { code: "CA", name: "Canada" },
  { code: "DE", name: "Germany" },
  { code: "CN", name: "China" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "GH", name: "Ghana" },
  { code: "KE", name: "Kenya" },
  { code: "ZA", name: "South Africa" },
  { code: "FR", name: "France" },
  { code: "NL", name: "Netherlands" },
  { code: "TR", name: "Turkey" },
  { code: "IN", name: "India" },
  { code: "JP", name: "Japan" },
  { code: "SG", name: "Singapore" },
  { code: "AU", name: "Australia" },
];

export function countryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name ?? code;
}

const RATE_ALIASES: Record<string, string[]> = {
  GB: ["uk", "united kingdom", "britain", "england"],
  US: ["usa", "united states", "america"],
  AE: ["uae", "united arab emirates", "dubai"],
};

/** The rate-card row for a destination country, e.g. "Nigeria → UK" for GB. */
export function rateForCountry<T extends { route: string }>(rates: T[], countryCode: string): T | undefined {
  const names = [countryName(countryCode).toLowerCase(), ...(RATE_ALIASES[countryCode] ?? [])];
  return rates.find((r) => {
    const dest = (r.route.split(/→|->|to/i).pop() || r.route).trim().toLowerCase();
    return names.some((n) => dest === n || dest.includes(n));
  });
}

/** Splits "Ikeja, Nigeria" into a country code and city. Unknown countries keep the text as the city. */
export function parsePlace(text: string | undefined): { countryCode: string; city: string } | null {
  if (!text?.trim()) return null;
  const parts = text.split(",").map((x) => x.trim()).filter(Boolean);
  const last = (parts[parts.length - 1] || "").toLowerCase();
  const match = COUNTRIES.find((c) => c.name.toLowerCase() === last || c.code.toLowerCase() === last);
  if (!match) return null;
  return { countryCode: match.code, city: parts.slice(0, -1).join(", ") };
}

/** Cities grouped by Nigerian state (all 36 states + FCT). */
export const NIGERIA_CITIES: Record<string, string[]> = {
  "Abia": ["Aba", "Umuahia", "Arochukwu", "Bende", "Isiala Ngwa", "Ohuhu"],
  "Adamawa": ["Yola", "Mubi", "Numan", "Jimeta", "Ganye", "Song"],
  "Akwa Ibom": ["Uyo", "Eket", "Ikot Ekpene", "Oron", "Abak", "Etinan"],
  "Anambra": ["Awka", "Onitsha", "Nnewi", "Ekwulobia", "Ihiala", "Ogidi"],
  "Bauchi": ["Bauchi", "Azare", "Dass", "Tafawa Balewa", "Darazo", "Misau"],
  "Bayelsa": ["Yenagoa", "Brass", "Ogbia", "Sagbama", "Odi", "Amassoma"],
  "Benue": ["Makurdi", "Gboko", "Otukpo", "Katsina-Ala", "Vandeikya", "Adikpo"],
  "Borno": ["Maiduguri", "Biu", "Bama", "Konduga", "Dikwa", "Monguno"],
  "Cross River": ["Calabar", "Ikom", "Ogoja", "Obudu", "Ugep", "Akamkpa"],
  "Delta": ["Asaba", "Warri", "Sapele", "Ughelli", "Ozoro", "Agbor"],
  "Ebonyi": ["Abakaliki", "Afikpo", "Onueke", "Ishiagu", "Izzi", "Ezza"],
  "Edo": ["Benin City", "Auchi", "Ekpoma", "Uromi", "Sabongida-Ora", "Igueben"],
  "Ekiti": ["Ado Ekiti", "Ikere Ekiti", "Ilawe Ekiti", "Iyin Ekiti", "Ijero", "Oye"],
  "Enugu": ["Enugu", "Nsukka", "Awgu", "Udi", "Oji River", "Ezeagu"],
  "FCT (Abuja)": ["Abuja (Central)", "Gwagwalada", "Kubwa", "Nyanya", "Karu", "Lugbe", "Kuje", "Abaji", "Kwali"],
  "Gombe": ["Gombe", "Kaltungo", "Billiri", "Dukku", "Deba", "Nafada"],
  "Imo": ["Owerri", "Orlu", "Okigwe", "Mbaise", "Nkwerre", "Oguta"],
  "Jigawa": ["Dutse", "Hadejia", "Gumel", "Kazaure", "Miga", "Babura"],
  "Kaduna": ["Kaduna", "Zaria", "Kafanchan", "Kachia", "Soba", "Makarfi"],
  "Kano": ["Kano", "Wudil", "Gwarzo", "Rano", "Dambatta", "Kunchi"],
  "Katsina": ["Katsina", "Daura", "Funtua", "Malumfashi", "Dutsin-Ma", "Bakori"],
  "Kebbi": ["Birnin Kebbi", "Argungu", "Yauri", "Zuru", "Kamba", "Jega"],
  "Kogi": ["Lokoja", "Okene", "Kabba", "Idah", "Ajaokuta", "Ankpa"],
  "Kwara": ["Ilorin", "Offa", "Omu-Aran", "Lafiagi", "Jebba", "Patigi"],
  "Lagos": ["Lagos Island", "Ikeja", "Lekki", "Victoria Island", "Ikoyi", "Surulere", "Yaba", "Ikorodu", "Badagry", "Epe", "Ajah", "Apapa", "Oshodi", "Mushin", "Alimosho"],
  "Nasarawa": ["Lafia", "Keffi", "Akwanga", "Nasarawa", "Doma", "Wamba"],
  "Niger": ["Minna", "Bida", "Suleja", "Kontagora", "Lapai", "New Bussa"],
  "Ogun": ["Abeokuta", "Ijebu-Ode", "Sagamu", "Ilaro", "Ota", "Ifo", "Mowe", "Sango Ota"],
  "Ondo": ["Akure", "Ondo Town", "Owo", "Ikare", "Ore", "Ile-Oluji"],
  "Osun": ["Osogbo", "Ile-Ife", "Ilesa", "Ede", "Ikire", "Iwo"],
  "Oyo": ["Ibadan", "Ogbomosho", "Oyo Town", "Iseyin", "Saki", "Ibadan North"],
  "Plateau": ["Jos", "Barkin Ladi", "Pankshin", "Shendam", "Bokkos", "Mangu"],
  "Rivers": ["Port Harcourt", "Obio-Akpor", "Bonny", "Ahoada", "Bori", "Omoku", "Eleme", "Okrika", "Degema"],
  "Sokoto": ["Sokoto", "Tambuwal", "Gwadabawa", "Wurno", "Illela", "Binji"],
  "Taraba": ["Jalingo", "Wukari", "Bali", "Takum", "Gembu", "Zing"],
  "Yobe": ["Damaturu", "Potiskum", "Gashua", "Nguru", "Buni Yadi", "Geidam"],
  "Zamfara": ["Gusau", "Kaura Namoda", "Tsafe", "Anka", "Talata Mafara", "Bungudu"],
};

/** Curated city lists for non-Nigeria countries. */
const INTERNATIONAL_CITIES: Record<string, string[]> = {
  GB: ["London", "Manchester", "Birmingham", "Leeds", "Liverpool", "Glasgow", "Southampton", "Nottingham"],
  // Major US cities, biggest first (the box also accepts any city that isn't listed).
  US: [
    "New York", "Los Angeles", "Chicago", "Houston", "Phoenix", "Philadelphia", "San Antonio", "San Diego",
    "Dallas", "San Jose", "Austin", "Jacksonville", "Fort Worth", "Columbus", "Charlotte", "Indianapolis",
    "San Francisco", "Seattle", "Denver", "Washington DC", "Nashville", "Oklahoma City", "El Paso", "Boston",
    "Portland", "Las Vegas", "Detroit", "Memphis", "Louisville", "Baltimore", "Milwaukee", "Albuquerque",
    "Tucson", "Fresno", "Sacramento", "Kansas City", "Mesa", "Atlanta", "Omaha", "Colorado Springs",
    "Raleigh", "Long Beach", "Virginia Beach", "Miami", "Oakland", "Minneapolis", "Tulsa", "Bakersfield",
    "Wichita", "Arlington", "Aurora", "Tampa", "New Orleans", "Cleveland", "Honolulu", "Anaheim",
    "Lexington", "Stockton", "Corpus Christi", "Henderson", "Riverside", "Newark", "Saint Paul", "Santa Ana",
    "Cincinnati", "Irvine", "Orlando", "Pittsburgh", "St. Louis", "Greensboro", "Jersey City", "Anchorage",
    "Lincoln", "Plano", "Durham", "Buffalo", "Brooklyn", "Bronx", "Queens", "Manhattan", "Staten Island",
    "Akron", "Albany", "Alexandria", "Alexandria (Virginia)", "Allentown", "Alpharetta", "Amarillo",
    "Ann Arbor", "Annapolis", "Arlington (Virginia)", "Asheville", "Augusta", "Aurora (Illinois)",
    "Baton Rouge", "Beaumont", "Beaverton", "Bellevue", "Berkeley", "Billings", "Biloxi", "Birmingham",
    "Bloomington", "Boca Raton", "Boise", "Bowie", "Bridgeport", "Brockton", "Brownsville", "Burbank",
    "Burlington", "Cambridge", "Camden", "Cape Coral", "Carlsbad", "Cary", "Cedar Hill", "Cedar Rapids",
    "Champaign", "Chandler", "Charleston", "Chattanooga", "Chesapeake", "Cheyenne", "Chula Vista",
    "Clarksville", "College Park", "Columbia", "Columbia (Maryland)", "Columbus (Georgia)", "Compton",
    "Concord", "Corona", "Cypress", "Daly City", "Dayton", "Daytona Beach", "DeSoto", "Decatur", "Denton",
    "Des Moines", "Douglasville", "Dover", "Downey", "Duluth", "Duncanville", "El Monte", "Elizabeth",
    "Elk Grove", "Erie", "Escondido", "Eugene", "Evanston", "Everett", "Fairburn", "Fairfax", "Fargo",
    "Fayetteville", "Flagstaff", "Flint", "Fontana", "Fort Collins", "Fort Lauderdale", "Fort Wayne",
    "Frederick", "Fredericksburg", "Fremont", "Frisco", "Gainesville", "Gaithersburg", "Garden Grove",
    "Garland", "Gary", "Gastonia", "Germantown", "Gilbert", "Glendale", "Glendale (California)",
    "Grand Prairie", "Grand Rapids", "Greenville", "Gresham", "Gulfport", "Hagerstown", "Hampton",
    "Harrisburg", "Hartford", "Hayward", "Hialeah", "Hillsboro", "Hollywood (Florida)", "Hoover",
    "Huntington Beach", "Huntsville", "Hyattsville", "Inglewood", "Iowa City", "Irving", "Jackson", "Joliet",
    "Jonesboro", "Juneau", "Katy", "Kennesaw", "Kent", "Killeen", "Kissimmee", "Knoxville", "Lafayette",
    "Lake Charles", "Lakeland", "Lancaster", "Lancaster (Pennsylvania)", "Lancaster (Texas)", "Lansing",
    "Laredo", "Las Cruces", "Laurel", "Lawrence", "Lawrenceville", "Lewisville", "Little Rock", "Lowell",
    "Lubbock", "Lynchburg", "Lynn", "Madison", "Manassas", "Manchester", "Mansfield", "Marietta", "McKinney",
    "Miramar", "Missouri City", "Mobile", "Modesto", "Montgomery", "Moreno Valley", "Murfreesboro",
    "Murrieta", "Naperville", "New Haven", "Newark (Delaware)", "Newport News", "Norcross", "Norfolk",
    "Norman", "North Las Vegas", "Norwalk", "Oceanside", "Ogden", "Olympia", "Ontario", "Overland Park",
    "Oxnard", "Palmdale", "Pasadena", "Paterson", "Pearland", "Pembroke Pines", "Pensacola", "Peoria",
    "Pittsburg", "Pomona", "Port St. Lucie", "Portland (Maine)", "Providence", "Provo", "Quincy",
    "Rancho Cucamonga", "Rapid City", "Reading", "Reno", "Renton", "Richmond", "Riverdale", "Roanoke",
    "Rochester", "Rock Hill", "Rockford", "Rockville", "Round Rock", "Salem", "Salem (Oregon)",
    "Salt Lake City", "San Bernardino", "San Mateo", "Santa Barbara", "Santa Clara", "Santa Clarita",
    "Santa Fe", "Santa Rosa", "Sarasota", "Savannah", "Scottsdale", "Scranton", "Shreveport",
    "Silver Spring", "Simi Valley", "Sioux Falls", "Smyrna", "Snellville", "Southfield", "Spartanburg",
    "Spokane", "Spokane Valley", "Spring", "Springfield", "Springfield (Massachusetts)", "St. George",
    "St. Petersburg", "Stamford", "Stone Mountain", "Sugar Land", "Sunnyvale", "Syracuse", "Tacoma",
    "Tallahassee", "Temecula", "Tempe", "Thousand Oaks", "Toledo", "Topeka", "Torrance", "Towson", "Trenton",
    "Upper Marlboro", "Vancouver (Washington)", "Ventura", "Victorville", "Visalia", "Waco", "West Covina",
    "West Palm Beach", "Wilmington", "Wilmington (North Carolina)", "Winston-Salem", "Woodbridge",
    "Worcester", "Yonkers", "Yuma",
  ],
  CA: ["Toronto", "Vancouver", "Montreal", "Calgary", "Ottawa", "Edmonton", "Winnipeg"],
  DE: ["Berlin", "Hamburg", "Munich", "Cologne", "Frankfurt", "Stuttgart", "Düsseldorf"],
  CN: ["Guangzhou", "Shenzhen", "Shanghai", "Beijing", "Hangzhou", "Yiwu", "Ningbo", "Qingdao"],
  AE: ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Ras Al Khaimah", "Fujairah"],
  GH: ["Accra", "Kumasi", "Takoradi", "Tamale", "Tema", "Cape Coast"],
  KE: ["Nairobi", "Mombasa", "Kisumu", "Nakuru", "Eldoret", "Thika"],
  ZA: ["Johannesburg", "Cape Town", "Durban", "Pretoria", "Port Elizabeth", "Bloemfontein"],
  FR: ["Paris", "Lyon", "Marseille", "Lille", "Bordeaux", "Nantes"],
  NL: ["Amsterdam", "Rotterdam", "The Hague", "Utrecht", "Eindhoven"],
  TR: ["Istanbul", "Ankara", "Izmir", "Bursa", "Antalya"],
  IN: ["Mumbai", "Delhi", "Bangalore", "Chennai", "Hyderabad", "Kolkata"],
  JP: ["Tokyo", "Osaka", "Nagoya", "Fukuoka", "Sapporo", "Kobe"],
  SG: ["Singapore"],
  AU: ["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide"],
};

/**
 * Returns the list of cities for a country code, or null when we have no
 * curated list (UI falls back to a free-text input in that case).
 */
export function getCitiesForCountry(countryCode: string): string[] | null {
  if (countryCode === "NG") {
    return Object.values(NIGERIA_CITIES).flat().sort();
  }
  return INTERNATIONAL_CITIES[countryCode] ?? null;
}
