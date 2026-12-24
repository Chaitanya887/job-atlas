import { fold, looseName, normName, sentences } from "./text.ts";

const squash = (s: string) => fold(s).replace(/[^\p{L}\p{N}]/gu, "");
const NOT_SITE = /(greenhouse|lever|ashbyhq|workable|smartrecruiters|recruitee|personio|teamtailor|bamboohr|breezy|pinpointhq|rippling|jobs\.deel|myworkday\w*|linkedin|facebook|instagram|twitter|youtube|youtu|glassdoor|kununu|google|github|medium|tiktok|xing|notion|arbeitnow|himalayas|amazonaws|cloudfront|wikipedia)\./;

/** A link in the ad whose domain is the company's own name. */
export function findWebsite(company: string, html: string): string | undefined {
  const names = [squash(normName(company)), squash(looseName(company))].filter((n) => n.length > 2);
  for (const m of html.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const host = m[1]!.toLowerCase().replace(/^www\./, "");
    if (NOT_SITE.test(host + ".")) continue;
    const parts = host.split(".");
    const label = parts.length > 2 && parts.at(-2)!.length <= 3 ? parts.at(-3)! : parts.at(-2)!;
    const l = label.replace(/-/g, "");
    if (names.some((n) => n === l || (l.length > 3 && n.startsWith(l)) || (n.length > 3 && l.startsWith(n)))) return "https://" + parts.slice(parts.indexOf(label)).join(".");
  }
  return undefined;
}

/** One sentence from the ad that says what the company does. */
export function describeCompany(company: string, text: string): string | undefined {
  const n = normName(company).split(" ")[0]!;
  if (n.length < 2) return undefined;
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const says = new RegExp(`^(?:at |about |the )?.{0,25}${esc}.{0,60}\\b(?:is|are|builds?|helps?|provides?|develops?|makes?|offers?|creates?|delivers?|powers?|enables?|operates?|ist|entwickelt|bietet|est|es)\\b`, "i");
  const s = sentences(text).slice(0, 40).find((x) => x.length > 45 && x.length < 420 && says.test(fold(x)) && !/\bteam\b.{0,20}\b(builds|is|develops|owns)|looking for|hiring|seeking|join (us|our)|suchen|equal opportunit|you will|this role|disabilit|discriminat/i.test(x));
  return s && (s.length > 240 ? s.slice(0, 237).replace(/\s\S*$/, "") + "…" : s);
}

/** Slugs lose spaces and capitals ("nccgroup"). Recover the written name ("NCC Group") from the ad. */
export function nameFromText(slug: string, text: string): string | undefined {
  const want = squash(decodeURIComponent(slug));
  if (want.length < 3) return undefined;
  const words = text.slice(0, 20_000).split(/\s+/);
  const found = new Map<string, number>();
  for (let i = 0; i < words.length; i++) for (let n = 1; n <= 4; n++) {
    const phrase = words.slice(i, i + n).join(" ").replace(/^[^\p{L}\p{N}]+|(?:['’]s)?[^\p{L}\p{N}]*$/gu, "");
    if (/\p{Lu}/u.test(phrase) && !/[.:;!?,]\s/.test(phrase) && !/[@/]/.test(phrase) && squash(phrase) === want) found.set(phrase, (found.get(phrase) ?? 0) + 1);
  }
  return [...found].sort((a, b) => b[1] - a[1])[0]?.[0];
}
