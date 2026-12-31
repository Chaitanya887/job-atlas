import { BY_CODE, COUNTRIES, REMOTE_CODE, US } from "../../shared/countries.ts";
import type { Place, RawLocation } from "../../shared/types.ts";
import { fold } from "./text.ts";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isWestern = (s: string) => /^[\p{Script=Latin}\p{Script=Cyrillic}\s.'\-&]+$/u.test(s);

/** One regex per dictionary; longest names first so "northern ireland" beats "ireland". */
function matcher(pairs: [string, string][]) {
  const map = new Map(pairs.map(([w, code]) => [fold(w), code]));
  const words = [...map.keys()].sort((a, b) => b.length - a.length);
  const latin = words.filter(isWestern).map(esc).join("|");
  const other = words.filter((w) => !isWestern(w)).map(esc).join("|");
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${latin})(?![\\p{L}\\p{N}])${other ? `|(?:${other})` : ""}`, "gu");
  return (s: string) => [...s.matchAll(re)].map((m) => ({ word: m[0], code: map.get(m[0])! }));
}

const findCountry = matcher(COUNTRIES.flatMap((c) => c.aliases.map((a) => [a, c.code] as [string, string])));
const findCity = matcher(COUNTRIES.flatMap((c) => c.cities.map((a) => [a, c.code] as [string, string])));

/** "New York" is treated as a city, so "New York, London" stays two places. */
const US_STATES = "alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington(?! dc)|west virginia|wisconsin|wyoming|new england";
const OTHER_COUNTRIES = "india|bharat|bangladesh|sri lanka|pakistan|nepal|bhutan|maldives|mexico|brazil|brasil|argentina|chile|colombia|peru|uruguay|costa rica|nigeria|kenya|ghana|morocco|tunisia|algeria|ethiopia|rwanda|russia|belarus|iran|iraq|syria|yemen|kazakhstan|uzbekistan|azerbaijan|mongolia|cambodia|laos|myanmar|brunei|north korea|puerto rico|panama|ecuador|bolivia|venezuela|guatemala|dominican republic|jamaica|latam|latin america";
/** Their country codes are also US states: "Chennai, TN", "Bogota, CO", "Mumbai, IN". */
const INDIAN_CITIES = "mumbai|bengaluru|bangalore|hyderabad|pune|chennai|new delhi|delhi|gurgaon|gurugram|noida|kolkata|ahmedabad|kochi|coimbatore|jaipur|indore|chandigarh|trivandrum|thiruvananthapuram|goa|nagpur|vadodara|lucknow|mysore|mysuru|visakhapatnam|bhubaneswar|mohali|surat";
const OTHER_CITIES = `${INDIAN_CITIES}|dhaka|colombo|karachi|lahore|islamabad|bogota|medellin|cali|barranquilla|buenos aires|cordoba|rosario|casablanca|rabat|tunis|sao paulo|florianopolis|rio de janeiro|belo horizonte|curitiba|mexico city|guadalajara|monterrey|tijuana|mexicali|nairobi|lagos|libreville|panama city`;
const word = (p: string) => new RegExp(`(?<![\\p{L}])(?:${p})(?![\\p{L}])`, "u");
const US_STATE = word(US_STATES), OTHER = word(OTHER_COUNTRIES), OTHER_CITY = word(OTHER_CITIES), INDIA = word(`india|bharat|${INDIAN_CITIES}`);
const US_CODES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MO MS MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
/** SK, NL and PE are also countries, and the last ones are rare, so those need a Canadian city beside them. */
const CANADA_CODES = new Set("ON QC BC AB MB NS NB CAN".split(" ")), CANADA_CITY_CODES = new Set("SK NL PE YT NT NU".split(" "));
const IN_CANADA = /\b(?:ON|QC|BC|AB|MB|SK|NS|NB|NL|PE)\b/;
const AU_CODES = new Set("NSW QLD VIC TAS ACT WA SA NT".split(" ")), AU_ONLY = new Set(["NSW", "QLD", "VIC", "TAS"]);
/** "Cape Town, WC". Some of these mean something else elsewhere, so they need a South African city beside them. */
const ZA_CODES = new Set("WC EC NW FS GP GT KZN LP MP RSA".split(" "));
const REMOTE_REGION = /\b(europe|european|eu|eea|emea|apac|asia|asia pacific|middle east|mena|gcc|dach|benelux|nordics?|cee)\b/;

const displayCity = (word: string) =>
  word === "hcmc" || word === "hcm" || word === "ho chi minh" ? "Ho Chi Minh City"
    : word === "nyc" ? "New York" : word === "joburg" ? "Johannesburg" : word.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** "Austin, TX, United States" -> "Austin". Used where the city list is short. */
function lead(text: string): string {
  const first = text.replace(/\(.*?\)/g, "").split(",").map((x) => x.trim()).find((x) => x && !/\b(remote|hybrid|on-?site|office|hq|anywhere)\b|\d/i.test(x) && !/^[A-Z]{2,3}$/.test(x)) ?? "";
  const f = fold(first);
  if (!text.includes(",") || first.length > 28 || US_STATE.test(f) || findCountry(f).length) return "";
  return first;
}
const home = (cc: string, text: string, cities: { word: string; code: string }[]): Place => {
  const own = cities.find((x) => x.code === cc);
  return { cc, name: own ? displayCity(own.word) : ["US", "CA", "AU", "NZ", "ZA"].includes(cc) ? lead(text) : "" };
};

/** For a text that names several countries. "New York, US or Canada" must not make New York a Canadian city. */
const shared = (cc: string, text: string, cities: { word: string; code: string }[]): Place => (cities.some((x) => x.code === cc) ? home(cc, text, cities) : { cc, name: "" });

function classifyPiece(text: string, code?: string): Place[] {
  const cc = code?.toUpperCase() === "UK" ? "GB" : code?.toUpperCase();
  const s = fold(text).replace(/\bwashington,? d\.? ?c\b\.?|\bdistrict of columbia\b/, "washington dc")
    // Two US cities share their name with a province.
    .replace(/^\W*ontario(?=,? (?:california|oregon|ca)\b(?!.*\bcanada\b))|\bnew brunswick(?=,? (?:new jersey|nj)\b)/, " ")
    // London's Waterloo is a station.
    .replace(/\bwaterloo\b(?=.*\blondon\b)|(?<=\blondon\b.*)\bwaterloo\b/, " ");
  const cities = findCity(s);
  if (cc && /^[A-Z]{2}$/.test(cc)) return BY_CODE[cc] ? [home(cc, text, cities)] : [];
  // "Georgia" alone is usually the US state; only Tbilisi, Batumi or a GE code count.
  let names = findCountry(s).filter((x) => x.code !== "GE" || cities.some((y) => y.code === "GE") || /საქართველო/.test(s));
  const tail = text.trim().match(/(?:^|[,\s(-])([A-Z]{2,3})\)?(?:\s+(?:\d{4,5}|[A-Z]\d[A-Z]\s?\d[A-Z]\d))?$/)?.[1];
  const canadian = cities.some((x) => x.code === "CA");
  const state = US_STATE.test(s.replace(/\bgeorgia\b/, (m) => (names.some((x) => x.code === "GE") ? " " : m)));

  // "Lebanon, New Hampshire" is in the US, and so is "Dublin, Ohio".
  if (state) return OTHER.test(s) && !names.some((x) => x.code === US) ? [] : [...(names.some((x) => x.code === "CA") ? [shared("CA", text, cities)] : []), home(US, text, cities)];
  // "United Kingdom, Brazil" is a list, so keep the UK.
  if (OTHER.test(s) && !names.length) return [];
  if (names.some((x) => x.code === "HK" || x.code === "TW")) names = names.filter((x) => x.code !== "CN");
  const codes = [...new Set(names.map((x) => x.code))];
  if (codes.length) return codes.map((k) => (codes.length > 1 ? shared : home)(k, text, cities));
  if (tail) {
    const iso = tail === "UK" ? "GB" : tail;
    if (cities.some((x) => x.code === iso)) return [home(iso, text, cities)];
    if (AU_ONLY.has(tail) || (AU_CODES.has(tail) && cities.some((x) => x.code === "AU"))) return [home("AU", text, cities)];
    if (CANADA_CODES.has(tail) || (canadian && CANADA_CITY_CODES.has(tail))) return OTHER_CITY.test(s) ? [] : [home("CA", text, cities)];
    if (ZA_CODES.has(tail) && cities.some((x) => x.code === "ZA")) return [home("ZA", text, cities)];
    if (US_CODES.has(tail)) {
      if (OTHER_CITY.test(s)) return [];
      // "Toronto, CA" and "Cambridge, ON, CA" are in Canada. "Toronto, ON, New York, NY" is in both.
      const code = IN_CANADA.test(text), ca = tail === "CA" ? canadian || code : canadian && code;
      return ca && (tail === "CA") && !cities.some((x) => x.code === US) ? [home("CA", text, cities)] : [...(ca ? [shared("CA", text, cities)] : []), home(US, text, cities)];
    }
    // "Cambridge, NZ" is not the English one.
    if (BY_CODE[iso] && (!cities.length || iso === "NZ" || iso === "AU")) return [home(iso, text, cities.filter((x) => x.code === iso))];
    if (iso.length === 2 && !BY_CODE[iso] && /,\s*[A-Z]{2}\)?$/.test(text.trim())) return [];
  }
  if (cities.length) {
    const seen = new Set<string>();
    return cities.filter((x) => !seen.has(x.code) && seen.add(x.code)).map((x) => ({ cc: x.code, name: displayCity(x.word) }));
  }
  if (/\bnorth america\b/.test(s)) return [{ cc: "CA", name: "" }, { cc: US, name: "" }];
  if (REMOTE_REGION.test(s)) return [{ cc: REMOTE_CODE, name: text.trim().slice(0, 40) }];
  return [];
}

/** Remote jobs may also be open to India, or name no place at all. On-site jobs there stay out. */
export function classifyLocations(raw: RawLocation[], remote = false): Place[] {
  const out = new Map<string, Place>();
  const add = (p: Place) => { const key = p.cc + "|" + p.name; if (!out.has(key)) out.set(key, p); };
  for (const r of raw) {
    const pieces = r.countryCode ? [r.text] : r.text.split(/[;|•\n]|\s\/\s|\s+or\s+|\s+&\s+/i);
    for (const p of pieces) {
      if (!p.trim() && !r.countryCode) continue;
      classifyPiece(p, r.countryCode).forEach(add);
      const far = /\bremote\b/i.test(p) || remote;
      if (far && !/\bhybrid\b/i.test(p) && (INDIA.test(fold(p)) || r.countryCode?.toUpperCase() === "IN")) add({ cc: REMOTE_CODE, name: "India" });
    }
  }
  const text = raw.map((r) => r.text).join(" ").trim();
  if (!out.size && !raw.some((r) => r.countryCode) && (WORLD.test(text) || (/^\W*(?:(?:100% |fully )?remote(?: work| job| position)?|remoto|t[ée]l[ée]travail|home ?office|work from home)?\W*$/i.test(text) && (remote || text)))) add({ cc: REMOTE_CODE, name: WORLD.test(text) ? "Worldwide" : "Remote" });
  const all = [...out.values()];
  // Drop "Germany" when "Berlin, Germany" is already listed. The US goes last: jobs also open elsewhere are stored with the other place.
  const places = all.filter((p) => p.name || !all.some((q) => q !== p && q.cc === p.cc)).sort((a, b) => Number(a.cc === US) - Number(b.cc === US));
  // A long list is cut, but never the part that says the job is open to India.
  const kept = places.slice(0, 12), india = places.find((p) => p.cc === REMOTE_CODE && p.name === "India");
  if (india && !kept.includes(india)) kept[11] = india;
  return kept;
}
export const WORLD = /\b(?:worldwide|world[- ]wide|anywhere(?! in (?!the world))|global(?:ly)?|all locations|any location)\b/i;
