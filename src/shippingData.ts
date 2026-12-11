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
  GB: [
    "London", "Birmingham", "Manchester", "Leeds", "Glasgow", "Liverpool", "Sheffield", "Bristol", "Edinburgh", "Leicester",
    "Coventry", "Bradford", "Cardiff", "Belfast", "Nottingham", "Kingston upon Hull", "Newcastle upon Tyne", "Stoke-on-Trent", "Southampton", "Derby",
    "Portsmouth", "Brighton", "Plymouth", "Northampton", "Reading", "Luton", "Wolverhampton", "Bolton", "Aberdeen", "Bournemouth",
    "Norwich", "Swindon", "Swansea", "Milton Keynes", "Southend-on-Sea", "Middlesbrough", "Sunderland", "Peterborough", "Warrington", "Huddersfield",
    "Slough", "Oxford", "Cambridge", "York", "Ipswich", "Dundee", "Gloucester", "Watford", "Exeter", "Chelmsford",
    "Colchester", "Crawley", "Blackpool", "Basildon", "Maidstone", "Rochdale", "Stockport", "Oldham", "Wigan", "Salford",
    "Preston", "Blackburn", "Burnley", "Gateshead", "Doncaster", "Rotherham", "Barnsley", "Wakefield", "Halifax", "Telford",
    "Walsall", "West Bromwich", "Dudley", "Solihull", "Sutton Coldfield", "Worcester", "Hereford", "Cheltenham", "Bath", "Poole",
    "Basingstoke", "Woking", "Guildford", "Croydon", "Romford", "Ilford", "Barking", "Dagenham", "Woolwich", "Lewisham",
    "Peckham", "Tottenham", "Enfield", "Edmonton", "Harrow", "Wembley", "Hounslow", "Uxbridge", "Bromley", "Sutton",
    "Kingston upon Thames", "Dartford", "Gravesend", "Chatham", "Canterbury", "Ashford", "Hastings", "Eastbourne", "Worthing", "Chichester",
    "Stevenage", "St Albans", "Hemel Hempstead", "Bedford", "High Wycombe", "Aylesbury", "Harlow", "Grays", "Lincoln", "Grimsby",
    "Scunthorpe", "Mansfield", "Chesterfield", "Shrewsbury", "Stafford", "Nuneaton", "Rugby", "Kettering", "Corby", "Wellingborough",
    "Carlisle", "Lancaster", "Chester", "Crewe", "Durham", "Darlington", "Hartlepool", "Stockton-on-Tees", "Newport", "Wrexham",
    "Inverness", "Stirling", "Perth", "Paisley", "East Kilbride", "Livingston", "Londonderry", "Lisburn", "Newry",
  ],
  // Major US cities as "City, State", biggest first, so typing a state (e.g. Maryland) lists its cities.
  // The box also accepts any city that isn't listed.
  US: [
    "New York, New York", "Los Angeles, California", "Chicago, Illinois", "Houston, Texas", "Phoenix, Arizona",
    "Philadelphia, Pennsylvania", "San Antonio, Texas", "San Diego, California", "Dallas, Texas",
    "San Jose, California", "Austin, Texas", "Jacksonville, Florida", "Fort Worth, Texas", "Columbus, Ohio",
    "Charlotte, North Carolina", "Indianapolis, Indiana", "San Francisco, California", "Seattle, Washington",
    "Denver, Colorado", "Washington, DC", "Nashville, Tennessee", "Oklahoma City, Oklahoma", "El Paso, Texas",
    "Boston, Massachusetts", "Portland, Oregon", "Las Vegas, Nevada", "Detroit, Michigan", "Memphis, Tennessee",
    "Louisville, Kentucky", "Baltimore, Maryland", "Milwaukee, Wisconsin", "Albuquerque, New Mexico",
    "Tucson, Arizona", "Fresno, California", "Sacramento, California", "Kansas City, Missouri", "Mesa, Arizona",
    "Atlanta, Georgia", "Omaha, Nebraska", "Colorado Springs, Colorado", "Raleigh, North Carolina",
    "Long Beach, California", "Virginia Beach, Virginia", "Miami, Florida", "Oakland, California",
    "Minneapolis, Minnesota", "Tulsa, Oklahoma", "Bakersfield, California", "Wichita, Kansas", "Arlington, Texas",
    "Aurora, Colorado", "Tampa, Florida", "New Orleans, Louisiana", "Cleveland, Ohio", "Honolulu, Hawaii",
    "Anaheim, California", "Lexington, Kentucky", "Stockton, California", "Corpus Christi, Texas",
    "Henderson, Nevada", "Riverside, California", "Newark, New Jersey", "Saint Paul, Minnesota",
    "Santa Ana, California", "Cincinnati, Ohio", "Irvine, California", "Orlando, Florida", "Pittsburgh, Pennsylvania",
    "St. Louis, Missouri", "Greensboro, North Carolina", "Jersey City, New Jersey", "Anchorage, Alaska",
    "Lincoln, Nebraska", "Plano, Texas", "Durham, North Carolina", "Buffalo, New York", "Brooklyn, New York",
    "Bronx, New York", "Queens, New York", "Manhattan, New York", "Staten Island, New York", "Akron, Ohio",
    "Albany, New York", "Alexandria, Louisiana", "Alexandria, Virginia", "Allentown, Pennsylvania",
    "Alpharetta, Georgia", "Amarillo, Texas", "Ann Arbor, Michigan", "Annapolis, Maryland", "Arlington, Virginia",
    "Asheville, North Carolina", "Augusta, Georgia", "Aurora, Illinois", "Baton Rouge, Louisiana", "Beaumont, Texas",
    "Beaverton, Oregon", "Bellevue, Washington", "Berkeley, California", "Billings, Montana", "Biloxi, Mississippi",
    "Birmingham, Alabama", "Bloomington, Indiana", "Boca Raton, Florida", "Boise, Idaho", "Bowie, Maryland",
    "Bridgeport, Connecticut", "Brockton, Massachusetts", "Brownsville, Texas", "Burbank, California",
    "Burlington, Vermont", "Cambridge, Massachusetts", "Camden, New Jersey", "Cape Coral, Florida",
    "Carlsbad, California", "Cary, North Carolina", "Cedar Hill, Texas", "Cedar Rapids, Iowa", "Champaign, Illinois",
    "Chandler, Arizona", "Charleston, South Carolina", "Chattanooga, Tennessee", "Chesapeake, Virginia",
    "Cheyenne, Wyoming", "Chula Vista, California", "Clarksville, Tennessee", "College Park, Maryland",
    "Columbia, South Carolina", "Columbia, Maryland", "Columbus, Georgia", "Compton, California",
    "Concord, California", "Corona, California", "Cypress, Texas", "Daly City, California", "Dayton, Ohio",
    "Daytona Beach, Florida", "DeSoto, Texas", "Decatur, Georgia", "Denton, Texas", "Des Moines, Iowa",
    "Douglasville, Georgia", "Dover, Delaware", "Downey, California", "Duluth, Georgia", "Duncanville, Texas",
    "El Monte, California", "Elizabeth, New Jersey", "Elk Grove, California", "Erie, Pennsylvania",
    "Escondido, California", "Eugene, Oregon", "Evanston, Illinois", "Everett, Washington", "Fairburn, Georgia",
    "Fairfax, Virginia", "Fargo, North Dakota", "Fayetteville, North Carolina", "Flagstaff, Arizona",
    "Flint, Michigan", "Fontana, California", "Fort Collins, Colorado", "Fort Lauderdale, Florida",
    "Fort Wayne, Indiana", "Frederick, Maryland", "Fredericksburg, Virginia", "Fremont, California", "Frisco, Texas",
    "Gainesville, Florida", "Gaithersburg, Maryland", "Garden Grove, California", "Garland, Texas", "Gary, Indiana",
    "Gastonia, North Carolina", "Germantown, Maryland", "Gilbert, Arizona", "Glendale, Arizona",
    "Glendale, California", "Grand Prairie, Texas", "Grand Rapids, Michigan", "Greenville, South Carolina",
    "Gresham, Oregon", "Gulfport, Mississippi", "Hagerstown, Maryland", "Hampton, Virginia",
    "Harrisburg, Pennsylvania", "Hartford, Connecticut", "Hayward, California", "Hialeah, Florida",
    "Hillsboro, Oregon", "Hollywood, Florida", "Hoover, Alabama", "Huntington Beach, California",
    "Huntsville, Alabama", "Hyattsville, Maryland", "Inglewood, California", "Iowa City, Iowa", "Irving, Texas",
    "Jackson, Mississippi", "Joliet, Illinois", "Jonesboro, Georgia", "Juneau, Alaska", "Katy, Texas",
    "Kennesaw, Georgia", "Kent, Washington", "Killeen, Texas", "Kissimmee, Florida", "Knoxville, Tennessee",
    "Lafayette, Louisiana", "Lake Charles, Louisiana", "Lakeland, Florida", "Lancaster, California",
    "Lancaster, Pennsylvania", "Lancaster, Texas", "Lansing, Michigan", "Laredo, Texas", "Las Cruces, New Mexico",
    "Laurel, Maryland", "Lawrence, Kansas", "Lawrenceville, Georgia", "Lewisville, Texas", "Little Rock, Arkansas",
    "Lowell, Massachusetts", "Lubbock, Texas", "Lynchburg, Virginia", "Lynn, Massachusetts", "Madison, Wisconsin",
    "Manassas, Virginia", "Manchester, New Hampshire", "Mansfield, Texas", "Marietta, Georgia", "McKinney, Texas",
    "Miramar, Florida", "Missouri City, Texas", "Mobile, Alabama", "Modesto, California", "Montgomery, Alabama",
    "Moreno Valley, California", "Murfreesboro, Tennessee", "Murrieta, California", "Naperville, Illinois",
    "New Haven, Connecticut", "Newark, Delaware", "Newport News, Virginia", "Norcross, Georgia", "Norfolk, Virginia",
    "Norman, Oklahoma", "North Las Vegas, Nevada", "Norwalk, Connecticut", "Oceanside, California", "Ogden, Utah",
    "Olympia, Washington", "Ontario, California", "Overland Park, Kansas", "Oxnard, California",
    "Palmdale, California", "Pasadena, California", "Paterson, New Jersey", "Pearland, Texas",
    "Pembroke Pines, Florida", "Pensacola, Florida", "Peoria, Illinois", "Pittsburg, California",
    "Pomona, California", "Port St. Lucie, Florida", "Portland, Maine", "Providence, Rhode Island", "Provo, Utah",
    "Quincy, Massachusetts", "Rancho Cucamonga, California", "Rapid City, South Dakota", "Reading, Pennsylvania",
    "Reno, Nevada", "Renton, Washington", "Richmond, Virginia", "Riverdale, Maryland", "Roanoke, Virginia",
    "Rochester, New York", "Rock Hill, South Carolina", "Rockford, Illinois", "Rockville, Maryland",
    "Round Rock, Texas", "Salem, Massachusetts", "Salem, Oregon", "Salt Lake City, Utah",
    "San Bernardino, California", "San Mateo, California", "Santa Barbara, California", "Santa Clara, California",
    "Santa Clarita, California", "Santa Fe, New Mexico", "Santa Rosa, California", "Sarasota, Florida",
    "Savannah, Georgia", "Scottsdale, Arizona", "Scranton, Pennsylvania", "Shreveport, Louisiana",
    "Silver Spring, Maryland", "Simi Valley, California", "Sioux Falls, South Dakota", "Smyrna, Georgia",
    "Snellville, Georgia", "Southfield, Michigan", "Spartanburg, South Carolina", "Spokane, Washington",
    "Spokane Valley, Washington", "Spring, Texas", "Springfield, Illinois", "Springfield, Massachusetts",
    "St. George, Utah", "St. Petersburg, Florida", "Stamford, Connecticut", "Stone Mountain, Georgia",
    "Sugar Land, Texas", "Sunnyvale, California", "Syracuse, New York", "Tacoma, Washington", "Tallahassee, Florida",
    "Temecula, California", "Tempe, Arizona", "Thousand Oaks, California", "Toledo, Ohio", "Topeka, Kansas",
    "Torrance, California", "Towson, Maryland", "Trenton, New Jersey", "Upper Marlboro, Maryland",
    "Vancouver, Washington", "Ventura, California", "Victorville, California", "Visalia, California", "Waco, Texas",
    "West Covina, California", "West Palm Beach, Florida", "Wilmington, Delaware", "Wilmington, North Carolina",
    "Winston-Salem, North Carolina", "Woodbridge, Virginia", "Worcester, Massachusetts", "Yonkers, New York",
    "Yuma, Arizona", "Bethesda, Maryland", "Bel Air, Maryland", "Bladensburg, Maryland", "Capitol Heights, Maryland",
    "Clinton, Maryland", "Ellicott City, Maryland", "Fort Washington, Maryland", "Glen Burnie, Maryland",
    "Greenbelt, Maryland", "Lanham, Maryland", "Largo, Maryland", "Odenton, Maryland", "Owings Mills, Maryland",
    "Pikesville, Maryland", "Randallstown, Maryland", "Waldorf, Maryland",
  ],
  CA: [
    "Toronto", "Montreal", "Calgary", "Ottawa", "Edmonton", "Winnipeg", "Mississauga", "Vancouver", "Brampton", "Hamilton",
    "Quebec City", "Surrey", "Laval", "Halifax", "London (Ontario)", "Markham", "Vaughan", "Gatineau", "Saskatoon", "Kitchener",
    "Longueuil", "Burnaby", "Windsor", "Regina", "Oakville", "Richmond", "Richmond Hill", "Burlington", "Oshawa", "Sherbrooke",
    "Greater Sudbury", "Abbotsford", "Lévis", "Coquitlam", "Barrie", "Saguenay", "Kelowna", "Guelph", "Trois-Rivières", "Whitby",
    "Cambridge", "St. Catharines", "Milton", "Langley", "Kingston", "Ajax", "Waterloo", "Terrebonne", "Saanich", "St. John's",
    "Thunder Bay", "Delta", "Brantford", "Pickering", "Chatham-Kent", "Clarington", "Red Deer", "Lethbridge", "Kamloops", "Nanaimo",
    "Moncton", "Saint John", "Fredericton", "Victoria", "Niagara Falls", "Peterborough", "Belleville", "North Bay", "Sault Ste. Marie", "Prince George",
    "Medicine Hat", "Grande Prairie", "Airdrie", "Fort McMurray", "Brandon", "Charlottetown", "Whitehorse", "Yellowknife", "Iqaluit",
  ],
  DE: [
    "Berlin", "Hamburg", "Munich", "Cologne", "Frankfurt", "Stuttgart", "Düsseldorf", "Leipzig", "Dortmund", "Essen",
    "Bremen", "Dresden", "Hanover", "Nuremberg", "Duisburg", "Bochum", "Wuppertal", "Bielefeld", "Bonn", "Münster",
    "Mannheim", "Karlsruhe", "Augsburg", "Wiesbaden", "Mönchengladbach", "Gelsenkirchen", "Aachen", "Braunschweig", "Kiel", "Chemnitz",
    "Halle", "Magdeburg", "Freiburg", "Krefeld", "Mainz", "Lübeck", "Erfurt", "Oberhausen", "Rostock", "Kassel",
    "Hagen", "Potsdam", "Saarbrücken", "Hamm", "Ludwigshafen", "Oldenburg", "Mülheim", "Osnabrück", "Leverkusen", "Darmstadt",
    "Heidelberg", "Solingen", "Herne", "Neuss", "Regensburg", "Paderborn", "Ingolstadt", "Offenbach", "Würzburg", "Fürth",
    "Ulm", "Heilbronn", "Pforzheim", "Wolfsburg", "Göttingen", "Bottrop", "Reutlingen", "Koblenz", "Bremerhaven", "Recklinghausen",
    "Bergisch Gladbach", "Erlangen", "Jena", "Remscheid", "Trier", "Salzgitter", "Moers", "Siegen", "Hildesheim", "Cottbus",
    "Gütersloh", "Kaiserslautern", "Witten", "Hanau", "Schwerin", "Esslingen", "Gera", "Iserlohn", "Düren", "Tübingen",
    "Flensburg", "Zwickau", "Gießen", "Ratingen", "Lünen", "Villingen-Schwenningen", "Konstanz", "Marl", "Worms",
  ],
  CN: [
    "Guangzhou", "Shenzhen", "Shanghai", "Beijing", "Yiwu", "Foshan", "Dongguan", "Hong Kong", "Chongqing", "Tianjin",
    "Chengdu", "Wuhan", "Hangzhou", "Xi'an", "Nanjing", "Suzhou", "Shenyang", "Harbin", "Qingdao", "Dalian",
    "Zhengzhou", "Jinan", "Changsha", "Kunming", "Xiamen", "Ningbo", "Fuzhou", "Hefei", "Nanchang", "Shijiazhuang",
    "Taiyuan", "Changchun", "Nanning", "Guiyang", "Lanzhou", "Urumqi", "Hohhot", "Xining", "Yinchuan", "Haikou",
    "Sanya", "Lhasa", "Wuxi", "Changzhou", "Nantong", "Wenzhou", "Jinhua", "Shaoxing", "Taizhou", "Jiaxing",
    "Huzhou", "Quanzhou", "Zhangzhou", "Shantou", "Zhuhai", "Zhongshan", "Jiangmen", "Huizhou", "Zhaoqing", "Shaoguan",
    "Zhanjiang", "Maoming", "Qingyuan", "Jieyang", "Chaozhou", "Yangzhou", "Xuzhou", "Yantai", "Weifang", "Zibo",
    "Linyi", "Tangshan", "Baoding", "Handan", "Luoyang", "Kaifeng", "Yichang", "Xiangyang", "Zhuzhou", "Hengyang",
    "Liuzhou", "Guilin", "Mianyang", "Baotou", "Anshan", "Jilin", "Daqing", "Macau",
  ],
  AE: [
    "Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Ras Al Khaimah", "Fujairah", "Umm Al Quwain", "Al Ain", "Khor Fakkan", "Kalba",
    "Dibba Al-Fujairah", "Dibba Al-Hisn", "Jebel Ali", "Deira", "Bur Dubai", "Al Quoz", "Jumeirah", "Dubai Marina", "Business Bay", "Al Barsha",
    "International City", "Mussafah", "Khalifa City", "Ruwais", "Madinat Zayed", "Liwa", "Al Dhaid", "Hatta",
  ],
  GH: [
    "Accra", "Kumasi", "Tamale", "Takoradi", "Sekondi", "Tema", "Cape Coast", "Obuasi", "Teshie", "Ashaiman",
    "Koforidua", "Sunyani", "Ho", "Wa", "Bolgatanga", "Techiman", "Nkawkaw", "Winneba", "Kasoa", "Madina",
    "Adenta", "Dansoman", "Lapaz", "Spintex", "East Legon", "Weija", "Nsawam", "Aflao", "Hohoe", "Keta",
    "Tarkwa", "Prestea", "Axim", "Elmina", "Dunkwa-on-Offin", "Konongo", "Ejisu", "Mampong", "Berekum", "Dormaa Ahenkro",
    "Kintampo", "Yendi", "Bawku", "Navrongo", "Damongo", "Salaga", "Akim Oda", "Suhum", "Somanya", "Akosombo",
  ],
  KE: [
    "Nairobi", "Mombasa", "Kisumu", "Nakuru", "Eldoret", "Ruiru", "Kikuyu", "Thika", "Machakos", "Naivasha",
    "Kitale", "Malindi", "Kakamega", "Kericho", "Nyeri", "Kisii", "Garissa", "Meru", "Embu", "Lamu",
    "Nanyuki", "Bungoma", "Busia", "Kitui", "Narok", "Kilifi", "Voi", "Wajir", "Mandera", "Marsabit",
    "Isiolo", "Lodwar", "Homa Bay", "Migori", "Siaya", "Kapenguria", "Kajiado", "Kiambu", "Limuru", "Athi River",
    "Karen", "Westlands", "Ongata Rongai", "Juja", "Ngong",
  ],
  ZA: [
    "Johannesburg", "Cape Town", "Durban", "Pretoria", "Port Elizabeth (Gqeberha)", "Bloemfontein", "East London", "Soweto", "Pietermaritzburg", "Polokwane",
    "Nelspruit (Mbombela)", "Kimberley", "Rustenburg", "Sandton", "Midrand", "Centurion", "Benoni", "Boksburg", "Germiston", "Kempton Park",
    "Randburg", "Roodepoort", "Krugersdorp", "Springs", "Vereeniging", "Vanderbijlpark", "Welkom", "Klerksdorp", "Potchefstroom", "Mahikeng",
    "George", "Knysna", "Mossel Bay", "Stellenbosch", "Paarl", "Worcester", "Somerset West", "Bellville", "Richards Bay", "Newcastle",
    "Ladysmith", "Umhlanga", "Ballito", "Mthatha", "Queenstown (Komani)", "Grahamstown (Makhanda)", "Upington", "Witbank (eMalahleni)", "Middelburg", "Secunda",
    "Tzaneen", "Thohoyandou",
  ],
  FR: [
    "Paris", "Marseille", "Lyon", "Toulouse", "Nice", "Nantes", "Montpellier", "Strasbourg", "Bordeaux", "Lille",
    "Rennes", "Reims", "Toulon", "Saint-Étienne", "Le Havre", "Grenoble", "Dijon", "Angers", "Nîmes", "Villeurbanne",
    "Clermont-Ferrand", "Le Mans", "Aix-en-Provence", "Brest", "Tours", "Amiens", "Limoges", "Annecy", "Perpignan", "Boulogne-Billancourt",
    "Metz", "Besançon", "Orléans", "Saint-Denis", "Argenteuil", "Rouen", "Montreuil", "Mulhouse", "Caen", "Nancy",
    "Saint-Paul", "Roubaix", "Tourcoing", "Nanterre", "Vitry-sur-Seine", "Avignon", "Créteil", "Poitiers", "Aubervilliers", "Versailles",
    "Colombes", "Asnières-sur-Seine", "Aulnay-sous-Bois", "Courbevoie", "Pau", "Cherbourg", "Rueil-Malmaison", "Champigny-sur-Marne", "Calais", "La Rochelle",
    "Dunkirk", "Antibes", "Cannes", "Béziers", "Bourges", "Saint-Nazaire", "Valence", "Ajaccio", "Bastia", "Évry",
    "Cergy", "Saint-Ouen", "Sarcelles", "Le Blanc-Mesnil", "Bobigny", "Drancy", "Noisy-le-Grand",
  ],
  NL: [
    "Amsterdam", "Rotterdam", "The Hague", "Utrecht", "Eindhoven", "Groningen", "Tilburg", "Almere", "Breda", "Nijmegen",
    "Apeldoorn", "Haarlem", "Arnhem", "Enschede", "Amersfoort", "Zaanstad", "'s-Hertogenbosch", "Haarlemmermeer", "Zwolle", "Zoetermeer",
    "Leiden", "Maastricht", "Dordrecht", "Ede", "Alphen aan den Rijn", "Westland", "Alkmaar", "Emmen", "Delft", "Venlo",
    "Deventer", "Leeuwarden", "Sittard-Geleen", "Helmond", "Oss", "Hilversum", "Heerlen", "Amstelveen", "Purmerend", "Schiedam",
    "Spijkenisse", "Vlaardingen", "Roosendaal", "Gouda", "Hoofddorp", "Schiphol", "Lelystad", "Capelle aan den IJssel", "Nieuwegein", "Den Helder",
  ],
  TR: [
    "Istanbul", "Ankara", "Izmir", "Bursa", "Antalya", "Konya", "Adana", "Gaziantep", "Şanlıurfa", "Kocaeli (Izmit)",
    "Mersin", "Diyarbakır", "Hatay (Antakya)", "Manisa", "Kayseri", "Samsun", "Balıkesir", "Kahramanmaraş", "Van", "Aydın",
    "Denizli", "Sakarya (Adapazarı)", "Muğla", "Tekirdağ", "Eskişehir", "Trabzon", "Ordu", "Malatya", "Erzurum", "Afyonkarahisar",
    "Sivas", "Tokat", "Zonguldak", "Kütahya", "Çorum", "Elazığ", "Edirne", "Isparta", "Çanakkale", "Alanya",
    "Bodrum", "Marmaris", "Fethiye", "Kuşadası", "Gebze", "Çorlu", "Iskenderun", "Batman", "Mardin", "Rize",
  ],
  IN: [
    "Mumbai", "Delhi", "Bangalore (Bengaluru)", "Hyderabad", "Ahmedabad", "Chennai", "Kolkata", "Surat", "Pune", "Jaipur",
    "Lucknow", "Kanpur", "Nagpur", "Indore", "Thane", "Bhopal", "Visakhapatnam", "Patna", "Vadodara", "Ghaziabad",
    "Ludhiana", "Agra", "Nashik", "Faridabad", "Meerut", "Rajkot", "Varanasi", "Srinagar", "Aurangabad", "Dhanbad",
    "Amritsar", "Navi Mumbai", "Allahabad (Prayagraj)", "Ranchi", "Howrah", "Coimbatore", "Jabalpur", "Gwalior", "Vijayawada", "Jodhpur",
    "Madurai", "Raipur", "Kota", "Guwahati", "Chandigarh", "Solapur", "Mysore (Mysuru)", "Tiruchirappalli", "Bareilly", "Aligarh",
    "Noida", "Gurgaon (Gurugram)", "Jalandhar", "Bhubaneswar", "Salem", "Warangal", "Thiruvananthapuram", "Kochi", "Kozhikode", "Dehradun",
    "Jammu", "Mangalore", "Udaipur", "Puducherry", "Goa (Panaji)", "Shimla", "Ajmer", "Nellore", "Belgaum", "Hubli-Dharwad",
    "Tirupati", "Siliguri", "Durgapur", "Asansol", "Cuttack", "Jamshedpur", "Bokaro", "Gaya", "Kollam", "Thrissur",
  ],
  JP: [
    "Tokyo", "Yokohama", "Osaka", "Nagoya", "Sapporo", "Fukuoka", "Kobe", "Kawasaki", "Kyoto", "Saitama",
    "Hiroshima", "Sendai", "Chiba", "Kitakyushu", "Sakai", "Niigata", "Hamamatsu", "Kumamoto", "Sagamihara", "Shizuoka",
    "Okayama", "Funabashi", "Kagoshima", "Hachioji", "Himeji", "Matsuyama", "Utsunomiya", "Higashiosaka", "Kawaguchi", "Matsudo",
    "Nishinomiya", "Kurashiki", "Ichikawa", "Oita", "Kanazawa", "Fukuyama", "Amagasaki", "Machida", "Nagasaki", "Toyama",
    "Takamatsu", "Toyota", "Gifu", "Wakayama", "Nara", "Naha", "Asahikawa", "Kochi", "Akita", "Aomori",
    "Morioka", "Fukushima", "Koriyama", "Iwaki", "Nagano", "Maebashi", "Takasaki", "Mito", "Tsukuba", "Narita",
  ],
  SG: [
    "Singapore", "Jurong", "Tuas", "Woodlands", "Tampines", "Pasir Ris", "Changi", "Bedok", "Ang Mo Kio", "Toa Payoh",
    "Bishan", "Serangoon", "Hougang", "Punggol", "Sengkang", "Yishun", "Sembawang", "Bukit Batok", "Bukit Panjang", "Choa Chu Kang",
    "Clementi", "Queenstown", "Bukit Merah", "Orchard", "Marina Bay", "Geylang", "Kallang", "Paya Lebar", "Novena",
  ],
  AU: [
    "Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide", "Gold Coast", "Newcastle", "Canberra", "Sunshine Coast", "Central Coast",
    "Wollongong", "Geelong", "Hobart", "Townsville", "Cairns", "Darwin", "Toowoomba", "Ballarat", "Bendigo", "Albury",
    "Launceston", "Mackay", "Rockhampton", "Bunbury", "Bundaberg", "Coffs Harbour", "Wagga Wagga", "Hervey Bay", "Mildura", "Shepparton",
    "Port Macquarie", "Gladstone", "Tamworth", "Traralgon", "Orange", "Dubbo", "Geraldton", "Bowral", "Busselton", "Nowra",
    "Warrnambool", "Albany", "Kalgoorlie", "Mount Gambier", "Lismore", "Bathurst", "Parramatta", "Liverpool", "Penrith", "Blacktown",
    "Campbelltown", "Ipswich", "Logan", "Frankston", "Dandenong", "Fremantle", "Joondalup", "Alice Springs",
  ],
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
