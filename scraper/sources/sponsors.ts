import { decode, htmlToText, normName } from "../classify/text.ts";
import { strFromU8, unzipSync } from "fflate";
import { csvObjects, parseCsv } from "../csv.ts";
import { getBytes, getText, pool } from "../http.ts";
import type { Curated, Sponsors } from "../store.ts";
import { discover } from "./seeds.ts";

const today = () => new Date().toISOString().slice(0, 10);
const enough = (n: number, min: number, what: string) => { if (n < min) throw new Error(`${what}: only ${n} rows, page layout probably changed`); };

export async function uk(): Promise<Sponsors[string]> {
  const url = "https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers";
  const csv = /https:\/\/assets[^"]+\.csv/.exec(await getText(url))?.[0];
  if (!csv) throw new Error("UK register: no CSV link");
  const names: string[] = [];
  for (const r of parseCsv(await getText(csv)).slice(1)) {
    if (!/skilled worker|global business mobility|scale-?up/i.test(r[4] ?? "")) continue;
    // "Acme Ltd T/A Widget" is searchable under both names.
    for (const n of (r[0] ?? "").split(/\bt\/as?\b|\btrading as\b/i)) if (n.trim()) names.push(normName(n));
  }
  enough(names.length, 50_000, "UK register");
  return { source: "UK register of licensed sponsors", url, names: names.sort(), fetched: today() };
}

export async function nl(): Promise<Sponsors[string]> {
  const url = "https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants";
  const names = [...(await getText(url)).matchAll(/<th scope="row">([\s\S]*?)<\/th>/g)].map((m) => normName(decode(m[1]!)));
  enough(names.length, 5_000, "Dutch register");
  return { source: "Dutch IND register of recognised sponsors", url, names: names.sort(), fetched: today() };
}

const JD = "Japan Dev company profile";
/** Reads Japan Dev's company pages. Pages read in the last 30 days are kept; at most `limit` are read per run. */
export async function japanDev(prev: Curated[], limit: number) {
  const fresh = new Map(prev.filter((c) => c.source === JD && Date.now() - +new Date(c.fetched ?? 0) < 30 * 864e5).map((c) => [c.url, c]));
  const urls = [...new Set([...(await getText("https://japan-dev.com/cdn/sitemaps/sitemap.xml")).matchAll(/<loc>(https:\/\/japan-dev\.com\/companies\/[^/<]+)<\/loc>/g)].map((m) => m[1]!))];
  enough(urls.length, 100, "Japan Dev");
  const kept = prev.filter((c) => c.source === JD && urls.includes(c.url));
  const out = new Map(kept.map((c) => [c.url, c]));
  const boards: ReturnType<typeof discover> = [];
  await pool(urls.filter((u) => !fresh.has(u)).slice(0, limit), 2, async (url) => {
    try {
      const page = await getText(url);
      const name = decode(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(page)?.[1]?.replace(/<[^>]+>/g, "") ?? "").trim();
      const policy = htmlToText(/>\s*Visa Sponsorship\s*<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/.exec(page)?.[1] ?? "");
      if (!name) return;
      boards.push(...discover(page, name));
      const refuses = /\b(not|no|don't|doesn't|cannot|can't|unable)\b/i.test(policy.split(/[.\n]/)[0] ?? "");
      const yes = (/>\s*Visa Sponsorship\s*<\/a>/.test(page) || /sponsor|support|provide|yes|help/i.test(policy)) && !refuses; // checklist badge, or the written policy
      out.set(url, { name, country: "JP", source: JD, url, certain: yes, fetched: today() });
    } catch (e) { console.warn("japan-dev", url, String(e)); }
    await new Promise((r) => setTimeout(r, 500));
  });
  return { curated: [...out.values()], boards };
}

/** TokyoDev lists companies that hire international developers. That is a hint, not proof of sponsorship. */
export async function tokyoDev(): Promise<Curated[]> {
  const url = "https://www.tokyodev.com/companies";
  const page = await getText(url);
  const out = new Map<string, Curated>();
  for (const m of page.matchAll(/<a[^>]*href="\/companies\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const name = htmlToText(m[2]!).split("\n")[0]!.trim();
    if (name && name.length < 60 && !out.has(m[1]!)) out.set(m[1]!, { name, country: "JP", source: "TokyoDev (hires international developers)", url: `${url}/${m[1]}`, certain: false });
  }
  enough(out.size, 40, "TokyoDev");
  return [...out.values()];
}

/** Community list, last updated in 2024, so it only ever counts as "possible". */
export async function community() {
  const url = "https://github.com/kaf-lamed-beyt/orgs-sponsoring-relocation";
  const md = await getText("https://raw.githubusercontent.com/kaf-lamed-beyt/orgs-sponsoring-relocation/HEAD/README.md");
  const { classifyLocations } = await import("../classify/location.ts");
  const curated: Curated[] = [];
  for (const m of md.matchAll(/^- \[([^\]]+)\]\(([^)]+)\)\s*-?\s*(.*)$/gm))
    for (const p of classifyLocations([{ text: m[3]!.replace(/.*\bto (the )?/i, "") }])) curated.push({ name: m[1]!, country: p.cc, source: "Community relocation list (2024)", url, certain: false });
  enough(curated.length, 20, "community list");
  return { curated, boards: discover(md) };
}

/** US employers with approved H-1B petitions. 2023 is the newest year USCIS publishes as a file. */
export async function us(): Promise<Sponsors[string]> {
  const url = "https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub/h-1b-employer-data-hub-files";
  const files = [...(await getText(url)).matchAll(/href="([^"]+h1b_datahubexport-(\d{4})\.csv)"/g)].sort((a, b) => Number(b[2]) - Number(a[2]));
  if (!files[0]) throw new Error("USCIS: no file link");
  const names = new Set<string>();
  for (const r of csvObjects(await getText(new URL(files[0][1]!, url).href, { timeout: 90_000 }))) {
    const approved = ["Initial Approval", "Initial Approvals", "Continuing Approval", "Continuing Approvals"].reduce((n, k) => n + (Number((r[k] ?? "0").replace(/\D/g, "")) || 0), 0);
    if (approved && r.Employer) for (const n of r.Employer.split(/\bd\/?b\/?a\b/i)) if (n.trim()) names.add(normName(n));
  }
  enough(names.size, 10_000, "USCIS");
  return { source: `US government data: had H-1B approvals in ${files[0][2]}`, url, names: [...names].sort(), fetched: today() };
}

/** Irish employers that received work permits this year and last. */
export async function ie(): Promise<Sponsors[string]> {
  const names = new Set<string>(), base = "https://enterprise.gov.ie/en/publications/employment-permit-statistics-", year = new Date().getFullYear(), years: number[] = [];
  let url = "";
  for (const y of [year, year - 1]) {
    const page = await getText(`${base}${y}.html`).catch(() => "");
    const file = /href="([^"]*compan[^"]*\.xlsx)"/i.exec(page)?.[1];
    if (!file) continue;
    url ||= `${base}${y}.html`; years.push(y);
    for (const row of sheet(await getBytes(new URL(file, base).href, { timeout: 60_000 }, 2))) { const n = row.find((c) => /[a-z]{2}/i.test(c)); if (n && !/^(employer|company|grand total|total|name)\b/i.test(n)) names.add(normName(n)); }
  }
  enough(names.size, 1_000, "Irish permits");
  return { source: `Irish government list: got work permits in ${years.sort().join(" or ")}`, url, names: [...names].sort(), fetched: today() };
}
/** Rows of the first sheet of an Excel file, as text. */
export function sheet(file: Uint8Array): string[][] {
  const z = unzipSync(file, { filter: (f) => /sharedStrings\.xml$|worksheets\/sheet1\.xml$/.test(f.name) }), text = (re: RegExp) => { const k = Object.keys(z).find((n) => re.test(n)); return k ? strFromU8(z[k]!) : ""; };
  const plain = (s: string) => decode([...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));
  const shared = [...text(/sharedStrings/).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1]!));
  return [...text(/sheet1/).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => [...r[1]!.matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => { const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1] ?? ""; return /t="s"/.test(c[1]!) ? shared[Number(v)] ?? "" : /t="inlineStr"/.test(c[1]!) ? plain(c[2] ?? "") : decode(v); }));
}
