import { countryName, REMOTE_CODE } from "../../shared/countries.ts";
import type { Place, Remote } from "../../shared/types.ts";
import { classifyLocations, WORLD } from "./location.ts";
import { sentences } from "./text.ts";

const cut = (s: string, n = 200) => (s.length > n ? s.slice(0, n - 3).replace(/\s\S*$/, "") + "…" : s);

const PEOPLE = "(?:candidates?|applicants?|applications?|talent|people|engineers?|developers?|you|hire|hiring|team ?mates?|team members?|employees|work|role|position|job)";
const OPEN: RegExp[] = [
  /\bwork(?:ing)? (?:remotely )?from (?:literally |almost |pretty much )?anywhere\b/i,
  /\b(?:100% |fully |completely )?remote\b[ ,:(–-]{0,4}(?:from |work )?(?:worldwide|globally|global\b|anywhere)/i,
  /\b(?:worldwide|global(?:ly)?|anywhere)\b[ ,:(–-]{1,4}(?:fully |100% )?remote\b(?! (?:team|company|work(?:force|place)|organi))/i,
  new RegExp(`\\b${PEOPLE}\\b[^.;]{0,40}\\b(?:anywhere in the world|any (?:country|location)|(?:from|in) anywhere|all over the world)\\b`, "i"),
  /\b(?:location|based)\b ?:? ?(?:is )?(?:worldwide|anywhere|global)\b/i,
  /\b(?:open to|accept\w*|welcom\w*|consider\w*|hir\w+)\b[^.;]{0,40}\b(?:candidates|applicants|applications|people|talent)?\b[^.;]{0,20}\b(?:worldwide|globally|regardless of (?:location|where))/i,
];
/** "Work from anywhere for four weeks a year" is a perk, and "anywhere in Europe" is a limit. */
const PERK = /\b(?:weeks?|days?|months?)\b|\bper year\b|\ba year\b|\bannually\b|\btemporar|\bpolicy\b/i;
const WITHIN = /\banywhere (?:in|within|across|inside) (?:the )?(?!world\b)([\p{Lu}][^.;,)]{1,40})/u;
const LIVE = /\b(?:must|need to|have to|should|required to|only|currently|you(?:'re| are| will be)|candidates?|applicants?|anyone|people)\b[^.;]{0,45}\b(?:based|located|resid\w+|liv(?:e|ing)|domiciled)\b (?:in|within|inside|across) ([^.;]{2,80})|\b(?:remote|location)\b ?[(:–-] ?([^.;)\n]{2,50})|\b(?:authori[sz]ed|eligible|eligibility|(?:legal )?right|authori[sz]ation|permitted) to (?:legally )?work in ([^.;]{2,60})|\b([\p{Lu}][\w. ]{1,25})[- ](?:only|based only)\b|\bremote (?:in|within|across) ([^.;]{2,50})/giu;
const ZONE_CODE = /\b(?:UTC|GMT|CES?T|E[SD]?T|P[SD]?T|C[SD]T|IST|SGT|JST|BST|AEST|EET)\b/;
const ZONE = /\b(?:European?|US|American?|Asian?|APAC|EMEA|Pacific|Eastern|Central) (?:time ?zones?|business hours|working hours|hours|time)\b/i;
const HOURS = /\btime ?zones?\b|\boverlap\w*\b|\b(?:working|business|core|office) hours\b/i;

const asia = (s: string) => /\b(?:apac|asia(?:[- ]pacific)?|south asia|asian countries)\b/i.test(s);
/** Names the places in a phrase, or nothing when it holds none we know. */
function where(s: string): string {
  const known = classifyLocations([{ text: s.replace(/\b(?:and|as well as)\b|\+/g, ";").replace(/,/g, ";") }]).map((p) => (p.cc === REMOTE_CODE ? p.name : countryName(p.cc)));
  const other = s.match(/\b(?:Canada|Mexico|Brazil|Argentina|Colombia|Chile|LATAM|Latin America|South America|North America|Americas|South Africa|Nigeria|Kenya|Africa|Pakistan|Bangladesh|Sri Lanka)\b/g) ?? [];
  return [...new Set([...known, ...other])].filter((x) => !/^(?:remote|worldwide)$/i.test(x)).slice(0, 6).join(", ");
}

/** Who may take a remote job. The location field wins; the ad's text is used when that field names no place. */
export function classifyRemote(location: string, places: Place[], text: string): Remote {
  const lines = sentences(text);
  const zone = lines.find((l) => HOURS.test(l) && (ZONE_CODE.test(l) || ZONE.test(l)));
  const tz = zone && { tz: cut(zone, 140) };
  const at = (s: string) => ({ e: cut(s) });
  if (places.some((p) => p.cc === REMOTE_CODE && p.name === "India")) return { s: "india", ...tz };
  if (asia(location)) return { s: "asia", ...tz };
  const named = places.filter((p) => !(p.cc === REMOTE_CODE && ["Remote", "Worldwide"].includes(p.name)));
  if (named.length) return { s: "limited", w: [...new Set(named.map((p) => (p.cc === REMOTE_CODE ? p.name : countryName(p.cc))))].slice(0, 6).join(", "), ...tz };

  let open: string | undefined;
  for (const l of lines) {
    const within = WITHIN.exec(l)?.[1];
    const live = [...l.matchAll(LIVE)].map((m) => m.slice(1).find(Boolean));
    const spot = [within, ...live].filter(Boolean).join("; ");
    if (spot && !PERK.test(l) && !WORLD.test(spot)) {
      if (/\bindia\b/i.test(spot)) return { s: "india", ...at(l), ...tz };
      if (asia(spot)) return { s: "asia", ...at(l), ...tz };
      const w = where(spot);
      if (w) return { s: "limited", w, ...at(l), ...tz };
    }
    if (!open && !within && !PERK.test(l) && OPEN.some((r) => r.test(l))) open = l;
  }
  if (open) return { s: "worldwide", ...at(open), ...tz };
  if (WORLD.test(location)) return { s: "worldwide", ...tz };
  return { s: "unstated", ...tz };
}
