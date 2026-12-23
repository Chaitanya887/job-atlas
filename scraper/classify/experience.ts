import type { Experience } from "../../shared/types.ts";
import { sentences } from "./text.ts";

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15 };
const N = `(\\d{1,2}(?:[.,]5)?|${Object.keys(WORDS).join("|")})`;
const YEARS = "(?:years?|yrs?|jahren?|ans|années?|años|anos|anni|jaar|lat|år)(?![\\p{L}])";
/** "3+ years", "3-5 years", "three (3) or more years", "3年以上" */
const SPAN = new RegExp(`(?<![\\d.,$€£%/\\p{L}])${N}(?: ?\\(\\d{1,2}\\))? ?(?:\\+|plus|or more|or above)? ?(?:(?:-|–|—|to|bis|à|a|tot|do) ?${N} ?\\+?)? ?(?:\\+ ?)?(?:or more |full |solid |relevant )?${YEARS}|(\\d{1,2}) ?(?:年|년) ?(?:以上|이상)`, "giu");

const ABOUT_WORK = /experien|expertise|background|track record|hands[- ]on|working (?:with|in|as|on)|worked|professional|industry|building|developing|erfahrung|expérience|experiencia|esperienza|ervaring|doświadczen|erfarenhet|経験|경력|경험|develop|engineer|programming|coding|writing|software|designing/i;
/** Years that describe the company, the contract or the person's age. Checked close to the number only, because a long sentence can mention both. */
const NOT_ASKED = /\b(?:in business|founded|since \d{4}|(?:over|for|in|within|during) (?:the )?(?:past|last|next|coming|first)|(?:we|our (?:team|company|founders?|clients?)|company|firm|founders?|who)(?:'ve| have| has|'s| brings?| with)? (?:over |more than |been |nearly |almost |a |combined |around )*\d+|with (?:over|more than) \d+ years of (?:history|experience (?:in the market|serving|helping|delivering))|years? (?:old|of age)|age[ds]? |anniversary|vest\w*|contract|fixed[- ]term|visa|bond|warranty|history|heritage|market leader|every \w+ years?|once|sabbatical|tenure|after \d+ years?|years? (?:in a row|ago|later|from now)|university|degree programme|studies|nuestr\w+|notre|nos|unser\w*|onze|nossa?|hemos|somos|entrepreneur|founded by)\b/i;
const NICE = /\b(?:nice[- ]to[- ]have|bonus|a plus|preferred|preferably|ideally|desirable|advantage|optional)\b/i;
const NICE_HEADER = /nice[- ]to[- ]have|bonus|plus|preferred|desirable|even better|good to have|extra credit|stand out/i;
/** "5 years, or 3 years" and "BSc with 5 years or MSc with 3 years": meeting one is enough. */
const EITHER = /\b(?:or|oder|ou)\b (?:\W*$|[^,;]{0,40}\b(?:degree|masters?|master's|msc|m\.?s\.?|ph\.?d|bachelors?|bachelor's|bsc|doctorate)\b[^,;]{0,20}$)/i;
const num = (s: string) => WORDS[s.toLowerCase()] ?? Number(s.replace(",", "."));

/** Years of experience the ad requires. Of several demands the largest counts; within one sentence, "or" means the smallest will do. */
export function classifyExperience(text: string): Experience | undefined {
  let best: Experience | undefined, nice = false;
  for (const l of sentences(text)) {
    const hits = [...l.matchAll(SPAN)];
    if (!hits.length) { if (l.length < 60 && !/[.!?;,]$/.test(l)) nice = NICE_HEADER.test(l); continue; }
    if (!ABOUT_WORK.test(l) && !/^\W*(?:minimum|at least)?\W*\d+\W{0,3}years?\b/i.test(l)) continue;
    const spans = hits.filter((m) => !NOT_ASKED.test(l.slice(Math.max(0, m.index - 45), m.index + m[0].length + 32))).map((m) => ({ at: m.index, min: num(m[1] ?? m[3]!), max: m[2] ? num(m[2]) : undefined })).filter((x) => x.min <= 20 && (x.max === undefined || (x.max > x.min && x.max <= 25)));
    if (!spans.length) continue;
    const pick = spans.reduce((a, b) => ((EITHER.test(l.slice(a.at, b.at)) ? b.min < a.min : b.min > a.min) ? b : a));
    const found = { min: pick.min, ...(pick.max !== undefined && { max: pick.max }), e: l.length > 200 ? around(l, hits[0]!.index) : l };
    if (nice || NICE.test(l.slice(Math.max(0, pick.at - 40), pick.at + 60))) continue;
    if (!best || found.min > best.min) best = found;
  }
  return best;
}
const around = (s: string, i: number) => { const a = Math.max(0, i - 60); return (a ? "…" : "") + s.slice(a, a + 190).trim() + "…"; };
