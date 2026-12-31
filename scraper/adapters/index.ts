import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { COUNTRIES } from "../../shared/countries.ts";
import type { Board, RawJob, RawLocation } from "../../shared/types.ts";
import { classifyRole } from "../classify/role.ts";
import { decode, htmlToText } from "../classify/text.ts";
import { getJson, getText } from "../http.ts";

export interface Adapter {
  boardUrl(slug: string): string;
  /** All open jobs on a board. */
  list(b: Board): Promise<RawJob[]>;
  /** One request that returns every description, for boards with matching jobs. */
  bulk?(b: Board): Promise<Map<string, string>>;
  /** One request per job. */
  detail?(b: Board, job: RawJob): Promise<string>;
}

const arr = (v: unknown): any[] => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]);
const join = (...x: unknown[]) => x.filter((v) => typeof v === "string" && v.trim()).join(", ");
const html = (...x: unknown[]) => x.filter((v) => typeof v === "string").join("\n");
const need = (v: unknown, what: string): any[] => { if (!Array.isArray(v)) throw new Error(`unexpected response: no ${what}`); return v; };
/** Reads each entry on its own, so a malformed job is skipped and the others stay. If most fail, the format has changed and the whole read counts as failed. */
export function each<T>(list: any[], read: (x: any) => T): T[] {
  const out: T[] = [];
  let bad = 0, first: unknown;
  for (const x of list) try { out.push(read(x)); } catch (e) { bad++; first ??= e; }
  if (bad > list.length / 2) throw new Error(`unexpected response: ${bad} of ${list.length} jobs unreadable (${String(first).slice(0, 60)})`);
  if (bad) console.warn(`skipped ${bad} of ${list.length} jobs: ${String(first).slice(0, 80)}`);
  return out;
}
/** Paging that stops early must not look like a complete list, because jobs missing from it are removed. */
const cut = (what: string) => new Error(`unexpected response: list cut short (${what})`);
const date = (v: unknown): string | undefined => {
  const d = new Date(typeof v === "string" ? v.replace(/^(\S+ \S+) UTC$/, "$1Z") : (v as number));
  return v == null || Number.isNaN(+d) ? undefined : d.toISOString().slice(0, 10);
};
const xml = new XMLParser({ ignoreAttributes: true, parseTagValue: false, processEntities: { enabled: true, maxTotalExpansions: 1e7, maxExpandedLength: 1e9 } as any });
const enc = encodeURIComponent;

const greenhouse: Adapter = {
  boardUrl: (s) => `https://job-boards.greenhouse.io/${s}`,
  async list(b) {
    const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${enc(b.slug)}/jobs`);
    return each(need(j.jobs, "jobs"), (x) => ({ id: String(x.id), title: x.title, url: x.absolute_url, posted: date(x.first_published ?? x.updated_at), companyName: x.company_name, locations: [{ text: x.location?.name ?? "" }], remote: /remote/i.test(x.location?.name ?? "") }));
  },
  async bulk(b) {
    const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${enc(b.slug)}/jobs?content=true`);
    return new Map(each(need(j.jobs, "jobs"), (x) => [String(x.id), x.content ?? ""]));
  },
};

const lever: Adapter = {
  boardUrl: (s) => `https://jobs.lever.co/${s}`,
  async list(b) {
    const url = (h: string) => `https://${h}/v0/postings/${enc(b.slug)}?mode=json`;
    const j = await getJson(url("api.lever.co")).catch((e) => { if (e.status === 404) return getJson(url("api.eu.lever.co")); throw e; });
    return each(need(j, "postings"), (x) => {
      const all = arr(x.categories?.allLocations);
      const locations: RawLocation[] = all.length > 1 ? all.map((text) => ({ text })) : [{ text: x.categories?.location ?? "", countryCode: x.country ?? undefined }];
      return { id: x.id, title: x.text, url: x.hostedUrl, posted: date(x.createdAt), locations, remote: x.workplaceType === "remote", description: html(x.description, ...arr(x.lists).map((l) => `${l.text}\n${l.content}`), x.additional) };
    });
  },
};

const ashby: Adapter = {
  boardUrl: (s) => `https://jobs.ashbyhq.com/${enc(s)}`,
  async list(b) {
    const j = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${enc(b.slug)}`);
    const loc = (x: any): RawLocation => { const a = x.address?.postalAddress ?? {}; return { text: join(x.location, a.addressLocality, a.addressRegion, a.addressCountry) }; };
    return each(need(j.jobs, "jobs").filter((x) => x?.isListed !== false), (x) => ({ id: x.id, title: x.title, url: x.jobUrl, posted: date(x.publishedAt), locations: [loc(x), ...arr(x.secondaryLocations).map(loc)], remote: x.workplaceType === "Remote", description: x.descriptionHtml ?? "" }));
  },
};

const workable: Adapter = {
  boardUrl: (s) => `https://apply.workable.com/${s}/`,
  async list(b) {
    // A board that had jobs last time needs its ad texts anyway, so ask once instead of twice.
    const j = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${enc(b.slug)}${b.relevant ? "?details=true" : ""}`);
    return each(need(j.jobs, "jobs"), (x) => ({ id: x.shortcode, title: x.title, url: x.url, posted: date(x.published_on), companyName: j.name, remote: !!x.telecommuting, ...(b.relevant && { description: x.description ?? "" }),
      locations: arr(x.locations).length ? arr(x.locations).map((l) => ({ text: join(l.city, l.region, l.country), countryCode: l.countryCode ?? undefined })) : [{ text: join(x.city, x.state, x.country) }] }));
  },
  async bulk(b) {
    const j = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${enc(b.slug)}?details=true`);
    return new Map(each(need(j.jobs, "jobs"), (x) => [x.shortcode, x.description ?? ""]));
  },
};

const smartrecruiters: Adapter = {
  boardUrl: (s) => `https://careers.smartrecruiters.com/${s}`,
  async list(b) {
    const out: RawJob[] = [];
    for (let offset = 0; offset < 10_000; offset += 100) {
      const j = await getJson(`https://api.smartrecruiters.com/v1/companies/${enc(b.slug)}/postings?limit=100&offset=${offset}`);
      const page = need(j.content, "content");
      out.push(...each(page, (x) => ({ id: String(x.id), title: x.name, url: `https://jobs.smartrecruiters.com/${b.slug}/${x.id}`, posted: date(x.releasedDate), companyName: x.company?.name, remote: !!x.location?.remote, locations: [{ text: x.location?.fullLocation ?? x.location?.city ?? "", countryCode: x.location?.country ?? undefined }] })));
      if (typeof j.totalFound !== "number" || (!page.length && offset < j.totalFound)) throw cut(`${out.length} of ${j.totalFound}`);
      if (offset + page.length >= j.totalFound) break;
    }
    return out;
  },
  async detail(b, job) {
    const j = await getJson(`https://api.smartrecruiters.com/v1/companies/${enc(b.slug)}/postings/${job.id}`);
    return html(...Object.values(j.jobAd?.sections ?? {}).map((s: any) => s?.text));
  },
};

const recruitee: Adapter = {
  boardUrl: (s) => `https://${s}.recruitee.com`,
  async list(b) {
    const j = await getJson(`https://${b.slug}.recruitee.com/api/offers/`);
    return each(need(j.offers, "offers"), (x) => ({ id: String(x.id ?? x.guid), title: x.title, url: x.careers_url, posted: date(x.published_at ?? x.created_at), companyName: x.company_name, remote: !!x.remote,
      locations: arr(x.locations).length ? arr(x.locations).map((l) => ({ text: join(l.city, l.state, l.country), countryCode: l.country_code ?? undefined })) : [{ text: x.location ?? "" }],
      description: html(x.description, x.requirements) }));
  },
};

const personio: Adapter = {
  boardUrl: (s) => `https://${s}.jobs.personio.de`,
  async list(b) {
    const url = `https://${b.slug}.jobs.personio.de/xml`;
    // Some companies' lists only answer when a language is named.
    const t = await getText(url).catch((e) => { if (e.status === 404) return getText(`${url}?language=en`); throw e; });
    const root = xml.parse(t)["workzag-jobs"];
    if (root === undefined) throw new Error("unexpected response: no workzag-jobs");
    return each(arr(root?.position), (x) => ({ id: String(x.id), title: x.name, url: x.applyUrl || `https://${b.slug}.jobs.personio.de/job/${x.id}`, posted: date(x.createdAt), companyName: x.subcompany || undefined,
      locations: [x.office, ...arr(x.additionalOffices?.office)].filter(Boolean).map((text) => ({ text: String(text) })), remote: /remote|homeoffice/i.test(String(x.office ?? "")),
      description: html(...arr(x.jobDescriptions?.jobDescription).map((d) => `${d.name}\n${d.value}`)) }));
  },
};

const teamtailor: Adapter = {
  boardUrl: (s) => `https://${s}.teamtailor.com/jobs`,
  async list(b) {
    const ch = xml.parse(await getText(`https://${b.slug}.teamtailor.com/jobs.rss`)).rss?.channel;
    if (!ch) throw new Error("unexpected response: no channel");
    return each(arr(ch.item), (x) => ({ id: String(x.guid), title: String(x.title), url: x.link, posted: date(x.pubDate), companyName: String(ch.title ?? "").trim() || undefined, remote: x.remoteStatus === "fully",
      locations: arr(x["tt:locations"]?.["tt:location"]).map((l) => ({ text: join(l["tt:city"], l["tt:country"]) || String(l["tt:name"] ?? "") })), description: x.description ?? "" }));
  },
};

const bamboohr: Adapter = {
  boardUrl: (s) => `https://${s}.bamboohr.com/careers`,
  async list(b) {
    const j = await getJson(`https://${b.slug}.bamboohr.com/careers/list`);
    return each(need(j.result, "result"), (x) => ({ id: String(x.id), title: x.jobOpeningName, url: `https://${b.slug}.bamboohr.com/careers/${x.id}`, remote: !!x.isRemote,
      locations: [{ text: join(x.atsLocation?.city ?? x.location?.city, x.atsLocation?.state ?? x.atsLocation?.province ?? x.location?.state, x.atsLocation?.country) }] }));
  },
  async detail(b, job) {
    const o = (await getJson(`https://${b.slug}.bamboohr.com/careers/${job.id}/detail`)).result?.jobOpening ?? {};
    job.posted = date(o.datePosted);
    return o.description ?? "";
  },
};

const breezy: Adapter = {
  boardUrl: (s) => `https://${s}.breezy.hr`,
  async list(b) {
    return each(need(await getJson(`https://${b.slug}.breezy.hr/json?verbose=true`), "positions"), (x) => ({ id: x.id, title: x.name, url: x.url, posted: date(x.published_date), companyName: x.company?.name, remote: !!x.location?.is_remote,
      locations: (arr(x.locations).length ? arr(x.locations) : [x.location ?? {}]).map((l) => ({ text: join(l.city, l.state?.name, l.country?.name) || (l.name ?? ""), countryCode: l.country?.id })), description: x.description ?? "" }));
  },
};

const pinpoint: Adapter = {
  boardUrl: (s) => `https://${s}.pinpointhq.com`,
  async list(b) {
    const j = await getJson(`https://${b.slug}.pinpointhq.com/postings.json`);
    return each(need(j.data, "data"), (x) => ({ id: String(x.id), title: x.title, url: x.url, remote: x.workplace_type === "remote", locations: [{ text: join(x.location?.city, x.location?.province) + `; ${x.location?.name ?? ""}` }],
      description: html(x.description, x.key_responsibilities, x.skills_knowledge_expertise, x.benefits) }));
  },
};

const rippling: Adapter = {
  boardUrl: (s) => `https://ats.rippling.com/${s}/jobs`,
  async list(b) {
    const byId = new Map<string, RawJob>();
    each(need(await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${enc(b.slug)}/jobs`), "jobs"), (x) => {
      const loc = { text: x.workLocation?.label ?? "" };
      const seen = byId.get(x.uuid);
      if (seen) seen.locations.push(loc);
      else byId.set(x.uuid, { id: x.uuid, title: x.name, url: x.url, locations: [loc], remote: /remote/i.test(loc.text) });
    });
    return [...byId.values()];
  },
  async detail(b, job) {
    const j = await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${enc(b.slug)}/jobs/${job.id}`);
    job.posted = date(j.createdOn);
    return html(j.description?.company, j.description?.role);
  },
};

const ISO3: Record<string, string> = { CA: "CAN", ZA: "ZAF", GB: "GBR", IE: "IRL", DE: "DEU", NL: "NLD", FR: "FRA", LU: "LUX", CH: "CHE", ES: "ESP", IT: "ITA", PL: "POL", RO: "ROU", SE: "SWE", JP: "JPN", CN: "CHN", TW: "TWN", KR: "KOR", SG: "SGP", AE: "ARE", SA: "SAU", IL: "ISR", JO: "JOR", EG: "EGY", TR: "TUR", CZ: "CZE", HK: "HKG", VN: "VNM", TH: "THA", MY: "MYS", ID: "IDN", PH: "PHL", BE: "BEL", AT: "AUT", GR: "GRC", FI: "FIN", DK: "DNK", BH: "BHR", AU: "AUS", NZ: "NZL", US: "USA" };
const BY_ISO3 = new Map([...Object.entries(ISO3), ["IN", "IND"]].map(([cc, iso3]) => [iso3!, new Intl.DisplayNames("en", { type: "region" }).of(cc!)!]));
/** "IND - Any Location (Remote)" is anywhere in India, not anywhere in the world. */
export const workdayPlace = (text: string) => text.replace(/^([A-Z]{3})(?=\s)/, (code) => BY_ISO3.get(code) ?? code).replace(/(?<=\S\s*[-,]?\s*)\bany location\b/i, "").trim();
/** slug is `tenant|wd5|site`. Large employers only, listed by hand in data/companies.extra.csv. */
const wd = (slug: string) => { const [t, h, s] = slug.split("|"); if (!t || !h || !s) throw new Error("bad workday slug"); return { base: `https://${t}.${h}.myworkdayjobs.com`, t, s }; };
const WORKDAY_SEARCHES = ["software engineer", "developer", "data scientist", "data engineer", "machine learning", "devops", "security engineer"];
const workday: Adapter = {
  boardUrl: (slug) => { const { base, s } = wd(slug); return `${base}/${s}`; },
  async list(b) {
    const { base, t, s } = wd(b.slug);
    const out = new Map<string, RawJob>();
    for (const searchText of WORKDAY_SEARCHES) {
      let total = Infinity;
      for (let offset = 0; offset < Math.min(total, 400); offset += 20) {
        const j = await getJson(`${base}/wday/cxs/${t}/${s}/jobs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText }) });
        const page = need(j.jobPostings, "jobPostings");
        if (offset === 0) total = j.total ?? 0; // later pages report 0
        each(page, (x) => {
          if (!x.externalPath) return;
          const id = x.externalPath.split("_").pop()!;
          // "3 Locations" hides the list, but the URL path still names the primary one.
          const text = /^\d+ locations?$/i.test(x.locationsText ?? "") ? decodeURIComponent(x.externalPath.split("/")[2] ?? "").replace(/-+/g, " ") : x.locationsText ?? "";
          const days = Number(/(\d+)/.exec(x.postedOn ?? "")?.[1] ?? (/yesterday/i.test(x.postedOn ?? "") ? 1 : 0));
          out.set(id, { id, title: x.title, url: `${base}/${s}${x.externalPath}`, locations: [{ text: workdayPlace(text) + (/\bhybrid\b/i.test(x.title) ? " (hybrid)" : "") }], posted: date(Date.now() - days * 864e5), remote: x.remoteType === "Remote" });
        });
        if (page.length < 20) break;
      }
    }
    return [...out.values()];
  },
  async detail(b, job) {
    const { base, t, s } = wd(b.slug);
    const j = await getJson(`${base}/wday/cxs/${t}/${s}${job.url.slice(`${base}/${s}`.length)}`);
    return j.jobPostingInfo?.jobDescription ?? "";
  },
};

const amazon: Adapter = {
  boardUrl: () => "https://www.amazon.jobs/en/",
  async list() {
    const out: RawJob[] = [];
    for (const [cc, iso3] of Object.entries(ISO3)) {
      for (let offset = 0; offset < 1000; offset += 100) {
        const j = await getJson(`https://www.amazon.jobs/en/search.json?result_limit=100&offset=${offset}&normalized_country_code[]=${iso3}&base_query=engineer`);
        const page = need(j.jobs, "jobs");
        out.push(...each(page, (x) => ({ id: String(x.id_icims ?? x.id), title: x.title, url: `https://www.amazon.jobs${x.job_path}`, posted: date(x.posted_date), locations: [{ text: x.city ?? "", countryCode: cc }], description: html(x.description, x.basic_qualifications, x.preferred_qualifications) })));
        if (page.length < 100) break;
      }
    }
    return out;
  },
};

/** The JSON object that starts at `from`, found by counting brackets outside strings. */
function objectAt(s: string, from: number): any {
  let depth = 0, quoted = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(s.slice(from, i + 1));
  }
  throw new Error("cut short");
}
/** The careers page carries every job as data. It gives no dates, so a job's date is the day it was first seen. */
const atlassian: Adapter = {
  boardUrl: () => "https://www.atlassian.com/company/careers/all-jobs",
  async list() {
    const page = await getText("https://www.atlassian.com/company/careers/all-jobs", { timeout: 60_000 }), start = '"fields":{"applyUrl":';
    const found = each([...page.matchAll(new RegExp(start, "g"))], (m) => objectAt(page, m.index + '"fields":'.length));
    if (!found.length) throw new Error("unexpected response: no jobs on the page");
    return each([...new Map(found.map((x) => [String(x.id), x])).values()], (x) => {
      const all = arr(x.locations).map(String), remote = all.some((l) => /remote/i.test(l)), named = all.filter((l) => !/^remote - remote$/i.test(l.trim()));
      const locations = (named.length ? named : all).map((text) => ({ text }));
      // "Bengaluru" with "Remote" beside it can be done from anywhere in India, as the ads explain.
      if (remote && all.some((l) => /\bindia\b/i.test(l))) locations.push({ text: "Remote - India" });
      return { id: String(x.id), title: x.title, url: `https://www.atlassian.com/company/careers/details/${x.id}`, remote, locations };
    });
  },
  async detail(_b, job) {
    const page = (await getText(job.url, { timeout: 60_000 })).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ");
    const body = page.slice(page.indexOf("</h1>") + 5), end = body.search(/<h2\b|<\/main>/);
    return end > 0 ? body.slice(0, end) : "";
  },
};

/**
 * Deel publishes each company's jobs as a list for search engines and AI tools. The list has no dates and doesn't say what is remote,
 * so the pages of tech jobs are read too.
 */
const deel: Adapter = {
  boardUrl: (s) => `https://jobs.deel.com/${s}`,
  async list(b) {
    const page = await getText(`https://jobs.deel.com/${enc(b.slug)}/llms.txt`), companyName = /^# (.+) careers\s*$/m.exec(page)?.[1];
    const lines = page.split("\n").filter((l) => l.startsWith("- [") && l.includes("/job-details/"));
    if (!companyName || (!lines.length && page.includes("/job-details/"))) throw new Error("unexpected response: no job list");
    const jobs: RawJob[] = each(lines, (l) => {
      const [, title, url, id, rest] = /^- \[(.+?)\]\((https:\/\/jobs\.deel\.com\/[^)\s]+\/job-details\/([\w-]+)\/overview)\)(?:: (.*))?/.exec(l)!;
      return { id: id!, title: title!.replace(/\\(.)/g, "$1"), url: url!, companyName, locations: places(rest?.includes(" · ") ? rest.split(" · ")[0]! : "") };
    });
    const tech = jobs.filter((j) => classifyRole(j.title));
    let failed = 0;
    for (const job of tech) try { Object.assign(job, deelPage(await getText(job.url))); } catch { failed++; }
    if (failed > tech.length / 2) throw new Error(`${failed} of ${tech.length} job pages unreadable`);
    if (failed) console.warn(`${b.slug}: ${failed} of ${tech.length} job pages unreadable`);
    return jobs;
  },
};
function deelPage(page: string): Partial<RawJob> {
  const ad = [...page.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!)).find((x) => x["@type"] === "JobPosting");
  if (!ad) throw new Error("no job data");
  const locations = arr(ad.jobLocation).map((l) => ({ text: join(l.address?.addressLocality, l.address?.addressRegion, l.address?.addressCountry) })).filter((l) => l.text);
  return { posted: date(ad.datePosted), description: ad.description, remote: /workArrangementEnum\\?":\\?"REMOTE\b/.test(page), ...(locations.length && { locations }) };
}

/** Feeds: one "board" that carries many companies. */
const arbeitnow: Adapter = {
  boardUrl: () => "https://www.arbeitnow.com",
  async list() {
    const out: RawJob[] = [];
    for (let page = 1; page <= 25; page++) {
      const data = need((await getJson(`https://www.arbeitnow.com/api/job-board-api?page=${page}`)).data, "data");
      out.push(...each(data, (x) => ({ id: x.slug, title: x.title, url: x.url, posted: date(x.created_at * 1000), companyName: x.company_name, remote: !!x.remote, locations: [{ text: x.location ?? "" }], description: x.description })));
      if (!data.length || Date.now() / 1000 - (data.at(-1)?.created_at ?? 0) > 45 * 86400) break;
    }
    return out;
  },
};

const THIN = ["JP", "KR", "TW", "HK", "CN", "SG", "VN", "TH", "MY", "ID", "PH", "AE", "SA", "QA", "IL", "TR", "EG", "ZA", "AU", "NZ", "CA"];
/** India is read to the end, because remote jobs are the only ones shown there. Elsewhere the first pages are enough. */
const HIMALAYAS: [string, string[], number][] = [["IN", ["engineer", "developer", "software", "data", "devops", "security", "machine learning", "QA"], 300], ...THIN.map((cc): [string, string[], number] => [cc, ["engineer", "developer", "data"], 4])];
const himalayas: Adapter = {
  boardUrl: () => "https://himalayas.app/jobs",
  async list() {
    const out = new Map<string, RawJob>();
    const byName = new Map(COUNTRIES.flatMap((c) => c.aliases.map((a) => [a.toLowerCase(), c.code] as const)));
    for (const [cc, searches, pages] of HIMALAYAS) for (const q of searches) for (let page = 1; page <= pages; page++) {
      const jobs = need((await getJson(`https://himalayas.app/jobs/api/search?country=${cc}&q=${enc(q)}&page=${page}`)).jobs, "jobs");
      each(jobs, (x) => {
        let names = arr(x.locationRestrictions).map((l) => (typeof l === "string" ? l : l?.name ?? ""));
        // Ads open to dozens of countries are contractor pools, not local jobs. From India they can still be done, so they count there only.
        if (cc === "IN" && names.length > 8) names = ["India"];
        if (!x.guid || out.has(x.guid) || names.length > 8 || (!names.length && cc !== "IN")) return;
        out.set(x.guid, { id: x.guid, title: x.title, url: x.applicationLink || x.guid, posted: date(typeof x.pubDate === "number" ? x.pubDate * 1000 : x.pubDate), companyName: x.companyName, remote: true, locations: names.length ? names.map((n) => ({ text: n, countryCode: byName.get(n.toLowerCase()) })) : [{ text: "Remote" }], description: x.description });
      });
      if (jobs.length < 20) break;
    }
    return [...out.values()];
  },
};

/* ---------- feeds added in version 2; the site credits and links to each ---------- */
const items = async (url: string): Promise<any[]> => {
  const ch = xml.parse(await getText(url)).rss?.channel;
  if (!ch) throw new Error("unexpected response: no channel");
  return arr(ch.item);
};
const str = (v: unknown) => String((v as any)?.["#text"] ?? v ?? "").trim();
/** "Europe, APAC, USA" is a list of places, not one address. */
const places = (s: string): RawLocation[] => s.split(",").map((text) => ({ text: text.trim() })).filter((l) => l.text);

const fourdayweek: Adapter = {
  boardUrl: () => "https://4dayweek.io",
  async list() {
    const out = new Map<string, RawJob>();
    for (const category of ["engineering", "data", "devops", "security"]) for (let page = 1; page <= 150; page++) {
      const j = await getJson(`https://4dayweek.io/api/v2/jobs?limit=100&category=${category}&page=${page}`);
      each(need(j.data, "data"), (x) => {
        const all = arr(x.locations), remote = x.work_arrangement === "remote";
        out.set(x.id, { id: x.id, title: x.title, url: x.url, posted: date(x.posted_at), companyName: x.company?.name, website: x.company?.website ?? undefined, remote, description: x.description ?? "",
          locations: all.length ? all.map((l) => ({ text: join(l.city, l.country) || (l.continent ?? "") })) : [{ text: remote ? "Remote" : "" }] });
      });
      if (typeof j.has_more !== "boolean" || (j.has_more && !j.data.length)) throw cut(`${category}, page ${page}`);
      if (!j.has_more) break;
    }
    return [...out.values()];
  },
};

/** Swedish public employment service. The ads are CC0. */
const platsbanken: Adapter = {
  boardUrl: () => "https://arbetsformedlingen.se/platsbanken",
  async list() {
    const out = new Map<string, RawJob>();
    let before = "";
    // The service returns at most 2,000 results per search, so continue from the oldest date seen.
    for (let page = 0; page < 80; page++) {
      const j = await getJson(`https://jobsearch.api.jobtechdev.se/search?occupation-field=apaJ_2ja_LuF&sort=pubdate-desc&limit=100${before && `&published-before=${enc(before)}`}`);
      const hits = need(j.hits, "hits"), size = out.size;
      each(hits, (x) => out.set(x.id, { id: x.id, title: x.headline, url: x.webpage_url, posted: date(x.publication_date), companyName: [x.employer?.workplace, x.employer?.name].find((n) => n && n !== x.workplace_address?.municipality && n !== x.workplace_address?.city), apply: x.application_details?.url ?? undefined, description: x.description?.text_formatted || x.description?.text || "", locations: [{ text: x.workplace_address?.city || x.workplace_address?.municipality || "", countryCode: "SE" }] }));
      if (hits.length < 100 || out.size === size) break;
      before = hits.at(-1).publication_date;
    }
    return [...out.values()];
  },
};

const CZ_CITY: Record<string, string> = { "Obec/554782": "Prague", "Obec/582786": "Brno", "Obec/554821": "Ostrava", "Obec/554791": "Pilsen", "Obec/500496": "Olomouc" };
/** Czech labour ministry open data, one large file. Employers mark each job as open to work-permit and Blue Card holders or not. */
const czechlabour: Adapter = {
  boardUrl: () => "https://data.mpsv.cz",
  async list() {
    const j = await getJson("https://data.mpsv.cz/od/soubory/volna-mista/volna-mista.json", { timeout: 180_000 });
    return each(need(j.polozky, "polozky").filter((x) => /CzIsco\/(133|251|252)/.test(x?.profeseCzIsco?.id ?? "")), (x) => {
      const spot = x.mistoVykonuPrace ?? {}, city = spot.obec?.id ?? arr(spot.pracoviste)[0]?.adresa?.obec?.id;
      const card = x.modraKarta ? "EU Blue Card holders" : x.zamestnaneckaKarta ? "holders of a Czech Employee Card (work permit)" : "";
      return { id: String(x.portalId), title: x.pozadovanaProfese?.cs ?? "", url: `https://up.gov.cz/volna-mista-v-cr#/volna-mista-detail/${x.portalId}`, posted: date(x.datumVlozeni), companyName: x.zamestnavatel?.nazev, apply: x.urlAdresa ?? undefined,
        locations: [{ text: CZ_CITY[city] ?? "", countryCode: "CZ" }], description: x.upresnujiciInformace?.cs ?? "", ...(card && { visa: { s: "stated" as const, e: `The employer told the Czech labour office this job is open to ${card}.` } }) };
    });
  },
};

const jobicy: Adapter = {
  boardUrl: () => "https://jobicy.com",
  async list() {
    const out = new Map<string, RawJob>();
    for (const industry of ["engineering", "data-science", "admin"]) {
      let cursor = "";
      for (let page = 0; page < 10; page++) {
        const j = await getJson(`https://jobicy.com/api/jobs?count=100&industry=${industry}${cursor && `&cursor=${enc(cursor)}`}`);
        each(need(j.jobs, "jobs"), (x) => out.set(String(x.id), { id: String(x.id), title: decode(x.jobTitle), url: x.url, posted: date(x.pubDate), companyName: decode(x.companyName ?? ""), remote: true, locations: places(x.jobGeo || "Remote"), description: x.jobDescription ?? "" }));
        if (!j.hasMore || !j.nextCursor) break;
        cursor = j.nextCursor;
      }
    }
    return [...out.values()];
  },
};

const weworkremotely: Adapter = {
  boardUrl: () => "https://weworkremotely.com",
  async list() {
    const out = new Map<string, RawJob>();
    for (const c of ["remote-programming-jobs", "remote-full-stack-programming-jobs", "remote-back-end-programming-jobs", "remote-front-end-programming-jobs", "remote-devops-sysadmin-jobs"])
      each(await items(`https://weworkremotely.com/categories/${c}.rss`), (x) => {
        const [, company, title] = /^(.+?): (.+)$/s.exec(str(x.title)) ?? [];
        const url = str(x.link) || str(x.guid);
        if (title) out.set(url, { id: url.split("/").pop()!, title, url, posted: date(str(x.pubDate)), companyName: company, website: /URL:\s*<\/strong>\s*<a href="(https?:\/\/[^"]+)"/i.exec(str(x.description))?.[1], remote: true, locations: places(str(x.region) || "Remote"), description: str(x.description) });
      });
    return [...out.values()];
  },
};

const workingnomads: Adapter = {
  boardUrl: () => "https://www.workingnomads.com",
  async list() {
    return each(need(await getJson("https://www.workingnomads.com/api/exposed_jobs/"), "jobs"), (x) => ({ id: /\/(\d+)\/?$/.exec(x.url)?.[1] ?? x.url, title: x.title, url: x.url, posted: date(x.pub_date), companyName: x.company_name, remote: true, locations: places(x.location || "Remote"), description: x.description ?? "" }));
  },
};

const pythonorg: Adapter = {
  boardUrl: () => "https://www.python.org/jobs/",
  async list() {
    return each(await items("https://www.python.org/jobs/feed/rss/"), (x) => {
      // "Backend Engineer, Data Pipelines, Acme, Inc." ends with the company; the first line of the text is the place.
      const [, title = str(x.title), company] = /^(.+), ([^,]+(?:, (?:Inc|LLC|Ltd|GmbH|Corp)\.?)?)$/.exec(str(x.title)) ?? [];
      const text = str(x.description), first = text.split("\n")[0]!;
      return { id: str(x.link).match(/(\d+)\/?$/)?.[1] ?? str(x.link), title, url: str(x.link), companyName: company, remote: /remote/i.test(first), locations: [{ text: first }], description: text };
    });
  },
};

/** "Acme (YC W24) | Senior Engineer | Berlin or REMOTE (EU) | Full-time | https://acme.com" */
export function parseHiring(id: number, posted: string, body: string): RawJob | undefined {
  const [head = ""] = body.split(/<p>/i);
  const line = htmlToText(head).split("\n")[0]!;
  const parts = line.split(/\s*\|\s*/).filter(Boolean);
  if (parts.length < 3) return;
  const rest = parts.slice(1), title = rest.find((p) => p.length < 120 && classifyRole(p));
  if (!title) return;
  const spots = rest.filter((p) => p !== title && !/https?:|[$€£¥]|\b\d{2,3}k\b/i.test(p));
  const link = /href="([^"]+)"/.exec(head)?.[1];
  return { id: String(id), title: title.replace(/\s*\((?:remote|onsite)[^)]*\)/i, ""), url: `https://news.ycombinator.com/item?id=${id}`, posted: date(posted), companyName: parts[0]!.replace(/\(.*?\)|https?:\S+/g, "").trim(), website: link ? decode(link) : undefined,
    remote: spots.some((p) => /\bremote\b/i.test(p) && !/\bno remote\b|not remote/i.test(p)), locations: spots.map((text) => ({ text })), description: body };
}
const hackernews: Adapter = {
  boardUrl: () => "https://news.ycombinator.com/submitted?id=whoishiring",
  async list() {
    const threads = need((await getJson("https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=8")).hits, "hits").filter((h) => /who is hiring/i.test(h.title));
    if (!threads.length) throw new Error("unexpected response: no hiring thread");
    // Early in the month the new thread is still short, so the previous one is read as well.
    const recent = threads.slice(0, Date.now() - +new Date(threads[0].created_at) < 12 * 864e5 ? 2 : 1);
    const out: RawJob[] = [];
    for (const t of recent) for (const c of need((await getJson(`https://hn.algolia.com/api/v1/items/${t.objectID}`)).children, "children")) { const j = c.text && parseHiring(c.id, c.created_at, c.text); if (j) out.push(j); }
    return out;
  },
};

const atom = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "", parseTagValue: false });
/** TokyoDev's own feed of its newest 20 jobs in Japan. Each entry says who may apply and how much Japanese is needed. */
const tokyodev: Adapter = {
  boardUrl: () => "https://www.tokyodev.com/jobs",
  async list() {
    const feed = atom.parse(await getText("https://www.tokyodev.com/jobs/atom.xml")).feed;
    if (!feed) throw new Error("unexpected response: no feed");
    return each(arr(feed.entry), (x) => {
      const company = decode(str(x.author?.name)), full = decode(str(x.title)), end = ` at ${company}`, says = decode(str(x.summary));
      const id = /Job\/(\d+)$/.exec(str(x.id))?.[1], url = arr(x.link).find((l) => l.href)?.href;
      if (!id || !url || !company) throw new Error("no id, link or company");
      const japanese = /\b(No Japanese|Basic|Conversational|Business|Fluent|Native)(?: Japanese)? required\b/i.exec(says)?.[1];
      return { id, title: full.endsWith(end) ? full.slice(0, -end.length) : full, url, posted: date(str(x.published)), companyName: company, remote: /\bfully remote\b/i.test(says), description: "",
        locations: [{ text: /\b(?:Tokyo|Osaka|Kyoto|Fukuoka|Nagoya)\b/.exec(full)?.[0] ?? "", countryCode: "JP" }],
        ...(/\bapply from abroad\b/i.test(says) ? { visa: { s: "stated" as const, e: "TokyoDev says people can apply for this job from abroad, which normally means the company arranges the visa." } }
          : /\bresiden\w+ (?:in japan )?(?:required|only)\b/i.test(says) && { visa: { s: "none" as const, e: "TokyoDev says this job is only for people who already live in Japan." } }),
        ...(japanese && { lang: /^no/i.test(japanese) ? { s: "english" as const } : { s: "needed" as const, l: ["Japanese"], e: `TokyoDev lists the Japanese level needed as "${japanese}".` } }) };
    });
  },
};

export const ADAPTERS: Record<string, Adapter> = { greenhouse, lever, ashby, workable, smartrecruiters, recruitee, personio, teamtailor, bamboohr, breezy, pinpoint, rippling, deel, workday, amazon, atlassian, arbeitnow, himalayas, fourdayweek, platsbanken, czechlabour, jobicy, weworkremotely, workingnomads, pythonorg, hackernews, tokyodev };
export const FEEDS = new Set(["arbeitnow", "himalayas", "fourdayweek", "platsbanken", "czechlabour", "jobicy", "weworkremotely", "workingnomads", "pythonorg", "hackernews", "tokyodev"]);
/** Feeds that only show their newest jobs. A job that is pushed off the end may still be open, so it stays for this many days after posting. */
export const NEWEST_ONLY: Record<string, number> = { tokyodev: 60, arbeitnow: 30 };
/** Of those, the sites whose page for a removed ad answers "gone", so jobs that left the feed can be checked one by one. */
export const TELLS_GONE = new Set(["arbeitnow"]);

const RawJobSchema = z.object({ id: z.string().min(1), title: z.string().trim().min(2).max(300), url: z.url({ protocol: /^https?$/ }) });
/** Drops malformed entries so one bad job cannot break a board. */
export const valid = (jobs: RawJob[]) => jobs.filter((j) => RawJobSchema.safeParse(j).success);
