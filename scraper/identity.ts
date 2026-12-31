import { COUNTRIES } from "../shared/countries.ts";
import { fold, normName } from "./classify/text.ts";

/** Decides which written names are the same company, and gives each company one id and one display name. */
export interface NameInfo { name: string; jobs: number; website?: string }
export interface Identity { id: string; name: string; aliases: string[] }

const squash = (s: string) => fold(s).replace(/[^\p{L}\p{N}]/gu, "");
export const companyId = (name: string) => normName(name).replace(/[^\p{L}\p{N}]+/gu, "-") || "unknown";
const PLACES = new RegExp(`(?<![\\p{L}])(?:${COUNTRIES.flatMap((c) => [c.name, c.code, ...c.aliases]).map((x) => normName(x)).filter((x) => /^[a-z ]+$/.test(x)).join("|")}|europe|emea|apac|asia|mena|usa|us)(?![\\p{L}])`, "gu");
const CAREER = /(?<=.{3})(careers?|jobs)$/;

/** Names sharing any key are one company. ".ai" and ".io" stay, because they tell brands apart (Proton / Proton.ai). */
function keys({ name, website }: NameInfo): string[] {
  const plain = name.replace(/\.(com|co\.uk|co\.za|de|net|org)\b/i, "");
  const out = [squash(normName(plain)), squash(plain)].flatMap((k) => [k, k.replace(CAREER, "")]).filter(Boolean).map((k) => "n:" + k);
  // A website only counts together with the brand word, so a parent's site does not swallow its subsidiaries.
  const norm = normName(name), first = norm.split(" ")[0]!;
  if (website && URL.canParse(website)) {
    const label = squash(new URL(website).hostname.split(".")[0]!);
    // "Optiverus" is Optiver's US board; "Krakentech" is not Kraken.
    if (label.length > 4 && (first === label || (squash(name).startsWith(label) && squash(name).length <= label.length + 2))) out.push(`w:${website}|${label}`);
    else if (first.length > 2) out.push(`w:${website}|${first}`);
    // "BearingPoint Austria" on bearingpoint.com is plain "BearingPoint". "Sunday Natural" is not "Sunday".
    if (label === first && !norm.slice(first.length).replace(PLACES, "").trim()) out.push("n:" + first);
  }
  return out.length ? out : ["n:" + name];
}

export function resolveCompanies(infos: NameInfo[]): (name: string) => Identity {
  const byName = new Map<string, NameInfo>();
  for (const i of infos) { const o = byName.get(i.name); byName.set(i.name, { name: i.name, jobs: (o?.jobs ?? 0) + i.jobs, website: o?.website ?? i.website }); }
  const parent = new Map<string, string>();
  const root = (k: string): string => { let r = k; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(k, r); return r; };
  for (const i of byName.values()) {
    const ks = keys(i);
    for (const k of ks) if (!parent.has(k)) parent.set(k, k);
    for (const k of ks) parent.set(root(k), root(ks[0]!));
  }
  const result = new Map<string, Identity>(), used = new Set<string>();
  const groups = [...Map.groupBy(byName.values(), (i) => root(keys(i)[0]!)).values()].map((g) => g.sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name)));
  for (const group of groups.sort((a, b) => a[0]!.name.localeCompare(b[0]!.name))) {
    const name = displayName(group.map((g) => g.name));
    let id = companyId(name);
    for (let n = 2; used.has(id); n++) id = `${companyId(name)}-${n}`;
    used.add(id);
    const identity = { id, name, aliases: group.map((g) => g.name) };
    for (const g of group) result.set(g.name, identity);
  }
  return (name) => result.get(name) ?? { id: companyId(name), name, aliases: [name] };
}

/** "BearingPoint Austria" + "BearingPoint Romania" -> "BearingPoint"; "Backmarket" + "Back Market" -> "Back Market". */
function displayName(names: string[]): string {
  if (names.length === 1) return names[0]!;
  const words = names.map((n) => n.split(/[\s,-]+/));
  let n = 0;
  while (words.every((w) => w[n] && fold(w[n]!) === fold(words[0]![n]!))) n++;
  const shared = words[0]!.slice(0, n).join(" ");
  if (shared.length > 2) return names.find((x) => fold(x) === fold(shared)) ?? shared;
  const score = (x: string) => (CAREER.test(squash(x)) ? -10 : 0) + (/\.(com|co\.uk|co\.za|de|net|org)\b/i.test(x) ? -5 : 0) + (normName(x).replace(PLACES, "").trim() !== normName(x) ? -5 : 0) + x.split(/\s+/).length + (x.match(/\p{Lu}/gu)?.length ?? 0) * 0.1 - x.length * 0.01;
  return [...names].sort((a, b) => score(b) - score(a))[0]!;
}
