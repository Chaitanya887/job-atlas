import type { Board } from "../../shared/types.ts";
import { ADAPTERS } from "../adapters/index.ts";
import { csvObjects } from "../csv.ts";
import { getJson, getText } from "../http.ts";

type Seed = Pick<Board, "ats" | "slug" | "name">;

/** CC-BY-4.0, credited on the site. */
export async function storesignal(): Promise<Seed[]> {
  const rows = csvObjects(await getText("https://raw.githubusercontent.com/storesignalhq/ats-job-boards/HEAD/boards.csv"));
  return rows.filter((r) => ADAPTERS[r.ats!] && r.slug).map((r) => ({ ats: r.ats!, slug: r.slug!, name: r.company_name || "" }));
}

/** MIT. Fills the gap in Lever boards. */
export async function aggregator(): Promise<Seed[]> {
  const out: Seed[] = [];
  await Promise.all(["lever", "ashby", "greenhouse"].map(async (ats) => {
    const j = await getJson(`https://raw.githubusercontent.com/Riley-Dorrington/job-board-aggregator/HEAD/data/${ats}_companies.json`);
    const list: unknown[] = Array.isArray(j) ? j : Object.keys(j);
    for (const s of list) if (typeof s === "string" && /^[\w.%-]{2,80}$/.test(s)) out.push({ ats, slug: s, name: "" });
  }));
  return out;
}

const LINKS: [string, RegExp][] = [
  ["greenhouse", /(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/(?!embed)([\w-]+)/g], ["lever", /jobs(?:\.eu)?\.lever\.co\/([\w.-]+)/g], ["ashby", /jobs\.ashbyhq\.com\/([\w.%-]+)/g],
  ["workable", /apply\.workable\.com\/(?!api|j\/)([\w-]+)/g], ["smartrecruiters", /(?:careers|jobs)\.smartrecruiters\.com\/([\w-]+)/g], ["recruitee", /\/\/([\w-]+)\.recruitee\.com/g],
  ["greenhouse", /greenhouse\.io\/embed\/job_board(?:\/js)?\?for=([\w-]+)/g], ["bamboohr", /\/\/([\w-]+)\.bamboohr\.com/g], ["pinpoint", /\/\/([\w-]+)\.pinpointhq\.com/g], ["rippling", /ats\.rippling\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([\w-]+)/g],
  ["personio", /\/\/([\w-]+)\.jobs\.personio\.(?:de|com)/g], ["teamtailor", /\/\/([\w-]+)\.teamtailor\.com/g], ["breezy", /\/\/([\w-]+)\.breezy\.hr/g], ["deel", /jobs\.deel\.com\/(?!job-details)([\w-]+)/g],
];
/** Finds hiring-system links inside any page. */
export const discover = (html: string, name = ""): Seed[] =>
  LINKS.flatMap(([ats, re]) => [...html.matchAll(re)].map((m) => ({ ats, slug: m[1]!, name }))).filter((s) => !["www", "app", "cdn", "assets", "career", "images", "embed", "api", "help", "support", "resources", "status", "docs", "app2", "static"].includes(s.slug));
