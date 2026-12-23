import { BY_CODE, COUNTRIES, REMOTE_CODE } from "../../shared/countries.ts";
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

const STATES = "alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|ontario|quebec|british columbia|alberta|manitoba|saskatchewan|nova scotia|new brunswick|new south wales|queensland|new england";
const OTHER_COUNTRIES = "india|bharat|bangladesh|sri lanka|pakistan|nepal|bhutan|maldives|united states|united states of america|usa|u\\.s\\.a?\\.?|us|canada|mexico|brazil|brasil|argentina|chile|colombia|peru|uruguay|costa rica|australia|new zealand|south africa|nigeria|kenya|ghana|morocco|tunisia|algeria|ethiopia|rwanda|russia|belarus|iran|iraq|syria|yemen|kazakhstan|uzbekistan|azerbaijan|mongolia|cambodia|laos|myanmar|brunei|north korea|puerto rico|panama|ecuador|bolivia|venezuela|guatemala|dominican republic|jamaica|atlanta";
const EXCLUDED = new RegExp(`(?<![\\p{L}])(?:${STATES}|${OTHER_COUNTRIES})(?![\\p{L}])`, "u");
const STATE_CODES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MO MS MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC ON QC BC AB MB SK NS NB NSW QLD VIC".split(" "));
/** Country names that are also US places. They need support from a code or city when a state is present. */
const REMOTE_REGION = /\b(europe|european|eu|eea|emea|apac|asia|asia pacific|middle east|mena|gcc|dach|benelux|nordics?|cee)\b/;

const displayCity = (word: string) =>
  word === "hcmc" || word === "hcm" || word === "ho chi minh" ? "Ho Chi Minh City"
    : word.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

function classifyPiece(text: string, code?: string): Place[] {
  const cc = code?.toUpperCase() === "UK" ? "GB" : code?.toUpperCase();
  const s = fold(text);
  const cities = findCity(s);
  if (cc && /^[A-Z]{2}$/.test(cc)) {
    if (!BY_CODE[cc]) return [];
    const own = cities.find((x) => x.code === cc);
    return [{ cc, name: own ? displayCity(own.word) : "" }];
  }
  // "Georgia" alone is usually the US state; only Tbilisi, Batumi or a GE code count.
  let names = findCountry(s).filter((x) => x.code !== "GE" || cities.some((y) => y.code === "GE") || /საქართველო/.test(s));
  const excluded = EXCLUDED.test(s) || (/\bgeorgia\b/.test(s) && !names.some((x) => x.code === "GE"));
  const tail = text.trim().match(/(?:^|[,\s(-])([A-Z]{2,3})\)?(?:\s+\d{5})?$/)?.[1];

  if (excluded) {
    // "Lebanon, New Hampshire" is out. "United Kingdom, United States" is a list, so keep the UK.
    const stateHit = new RegExp(`(?<![\\p{L}])(?:${STATES}|georgia)(?![\\p{L}])`, "u").test(s);
    if (stateHit || !names.length) return [];
  }
  if (names.some((x) => x.code === "HK" || x.code === "TW")) names = names.filter((x) => x.code !== "CN");
  if (names.length) {
    const codes = [...new Set(names.map((x) => x.code))];
    return codes.map((k) => {
      const own = cities.find((x) => x.code === k);
      return { cc: k, name: own ? displayCity(own.word) : "" };
    });
  }
  if (tail) {
    const iso = tail === "UK" ? "GB" : tail;
    const cityAgrees = cities.find((x) => x.code === iso);
    if (cityAgrees) return [{ cc: iso, name: displayCity(cityAgrees.word) }];
    if (STATE_CODES.has(tail) || tail === "US" || tail === "USA") return [];
    if (BY_CODE[iso] && !cities.length) return [{ cc: iso, name: "" }];
    if (iso.length === 2 && !BY_CODE[iso] && /,\s*[A-Z]{2}\)?$/.test(text.trim())) return [];
  }
  if (cities.length) {
    const seen = new Set<string>();
    return cities.filter((x) => !seen.has(x.code) && seen.add(x.code)).map((x) => ({ cc: x.code, name: displayCity(x.word) }));
  }
  if (REMOTE_REGION.test(s)) return [{ cc: REMOTE_CODE, name: text.trim().slice(0, 40) }];
  return [];
}

export function classifyLocations(raw: RawLocation[]): Place[] {
  const out = new Map<string, Place>();
  for (const r of raw) {
    const pieces = r.countryCode ? [r.text] : r.text.split(/[;|•\n]|\s\/\s|\s+or\s+|\s+&\s+/i);
    for (const p of pieces) {
      if (!p.trim() && !r.countryCode) continue;
      for (const place of classifyPiece(p, r.countryCode)) {
        const key = place.cc + "|" + place.name;
        if (!out.has(key)) out.set(key, place);
      }
    }
  }
  const all = [...out.values()];
  // Drop "Germany" when "Berlin, Germany" is already listed.
  return all.filter((p) => p.name || !all.some((q) => q !== p && q.cc === p.cc)).slice(0, 12);
}
