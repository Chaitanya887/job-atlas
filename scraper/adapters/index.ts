import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { COUNTRIES } from "../../shared/countries.ts";
import type { Board, RawJob, RawLocation } from "../../shared/types.ts";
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
    return need(j.jobs, "jobs").map((x) => ({ id: String(x.id), title: x.title, url: x.absolute_url, posted: date(x.first_published ?? x.updated_at), companyName: x.company_name, locations: [{ text: x.location?.name ?? "" }], remote: /remote/i.test(x.location?.name ?? "") }));
  },
  async bulk(b) {
    const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${enc(b.slug)}/jobs?content=true`);
    return new Map(need(j.jobs, "jobs").map((x) => [String(x.id), x.content ?? ""]));
  },
};

const lever: Adapter = {
  boardUrl: (s) => `https://jobs.lever.co/${s}`,
  async list(b) {
    const url = (h: string) => `https://${h}/v0/postings/${enc(b.slug)}?mode=json`;
    const j = await getJson(url("api.lever.co")).catch((e) => { if (e.status === 404) return getJson(url("api.eu.lever.co")); throw e; });
    return need(j, "postings").map((x) => {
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
    return need(j.jobs, "jobs").filter((x) => x.isListed !== false).map((x) => ({ id: x.id, title: x.title, url: x.jobUrl, posted: date(x.publishedAt), locations: [loc(x), ...arr(x.secondaryLocations).map(loc)], remote: x.workplaceType === "Remote", description: x.descriptionHtml ?? "" }));
  },
};

const workable: Adapter = {
  boardUrl: (s) => `https://apply.workable.com/${s}/`,
  async list(b) {
    const j = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${enc(b.slug)}`);
    return need(j.jobs, "jobs").map((x) => ({ id: x.shortcode, title: x.title, url: x.url, posted: date(x.published_on), companyName: j.name, remote: !!x.telecommuting,
      locations: arr(x.locations).length ? arr(x.locations).map((l) => ({ text: join(l.city, l.region, l.country), countryCode: l.countryCode ?? undefined })) : [{ text: join(x.city, x.state, x.country) }] }));
  },
  async bulk(b) {
    const j = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${enc(b.slug)}?details=true`);
    return new Map(need(j.jobs, "jobs").map((x) => [x.shortcode, x.description ?? ""]));
  },
};

const smartrecruiters: Adapter = {
  boardUrl: (s) => `https://careers.smartrecruiters.com/${s}`,
  async list(b) {
    const out: RawJob[] = [];
    for (let offset = 0; offset < 10_000; offset += 100) {
      const j = await getJson(`https://api.smartrecruiters.com/v1/companies/${enc(b.slug)}/postings?limit=100&offset=${offset}`);
      const page = need(j.content, "content");
      out.push(...page.map((x) => ({ id: String(x.id), title: x.name, url: `https://jobs.smartrecruiters.com/${b.slug}/${x.id}`, posted: date(x.releasedDate), companyName: x.company?.name, remote: !!x.location?.remote, locations: [{ text: x.location?.fullLocation ?? x.location?.city ?? "", countryCode: x.location?.country ?? undefined }] })));
      if (offset + page.length >= j.totalFound || !page.length) break;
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
    return need(j.offers, "offers").map((x) => ({ id: String(x.id ?? x.guid), title: x.title, url: x.careers_url, posted: date(x.published_at ?? x.created_at), companyName: x.company_name, remote: !!x.remote,
      locations: arr(x.locations).length ? arr(x.locations).map((l) => ({ text: join(l.city, l.state, l.country), countryCode: l.country_code ?? undefined })) : [{ text: x.location ?? "" }],
      description: html(x.description, x.requirements) }));
  },
};

const personio: Adapter = {
  boardUrl: (s) => `https://${s}.jobs.personio.de`,
  async list(b) {
    const t = await getText(`https://${b.slug}.jobs.personio.de/xml`);
    const root = xml.parse(t)["workzag-jobs"];
    if (root === undefined) throw new Error("unexpected response: no workzag-jobs");
    return arr(root?.position).map((x) => ({ id: String(x.id), title: x.name, url: x.applyUrl || `https://${b.slug}.jobs.personio.de/job/${x.id}`, posted: date(x.createdAt), companyName: x.subcompany || undefined,
      locations: [x.office, ...arr(x.additionalOffices?.office)].filter(Boolean).map((text) => ({ text: String(text) })), remote: /remote|homeoffice/i.test(String(x.office ?? "")),
      description: html(...arr(x.jobDescriptions?.jobDescription).map((d) => `${d.name}\n${d.value}`)) }));
  },
};

const teamtailor: Adapter = {
  boardUrl: (s) => `https://${s}.teamtailor.com/jobs`,
  async list(b) {
    const ch = xml.parse(await getText(`https://${b.slug}.teamtailor.com/jobs.rss`)).rss?.channel;
    if (!ch) throw new Error("unexpected response: no channel");
    return arr(ch.item).map((x) => ({ id: String(x.guid), title: String(x.title), url: x.link, posted: date(x.pubDate), companyName: String(ch.title ?? "").trim() || undefined, remote: x.remoteStatus === "fully",
      locations: arr(x["tt:locations"]?.["tt:location"]).map((l) => ({ text: join(l["tt:city"], l["tt:country"]) || String(l["tt:name"] ?? "") })), description: x.description ?? "" }));
  },
};

const bamboohr: Adapter = {
  boardUrl: (s) => `https://${s}.bamboohr.com/careers`,
  async list(b) {
    const j = await getJson(`https://${b.slug}.bamboohr.com/careers/list`);
    return need(j.result, "result").map((x) => ({ id: String(x.id), title: x.jobOpeningName, url: `https://${b.slug}.bamboohr.com/careers/${x.id}`, remote: !!x.isRemote,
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
    return need(await getJson(`https://${b.slug}.breezy.hr/json?verbose=true`), "positions").map((x) => ({ id: x.id, title: x.name, url: x.url, posted: date(x.published_date), companyName: x.company?.name, remote: !!x.location?.is_remote,
      locations: (arr(x.locations).length ? arr(x.locations) : [x.location ?? {}]).map((l) => ({ text: join(l.city, l.state?.name, l.country?.name) || (l.name ?? ""), countryCode: l.country?.id })), description: x.description ?? "" }));
  },
};

const pinpoint: Adapter = {
  boardUrl: (s) => `https://${s}.pinpointhq.com`,
  async list(b) {
    const j = await getJson(`https://${b.slug}.pinpointhq.com/postings.json`);
    return need(j.data, "data").map((x) => ({ id: String(x.id), title: x.title, url: x.url, remote: x.workplace_type === "remote", locations: [{ text: join(x.location?.city, x.location?.province) + `; ${x.location?.name ?? ""}` }],
      description: html(x.description, x.key_responsibilities, x.skills_knowledge_expertise, x.benefits) }));
  },
};

const rippling: Adapter = {
  boardUrl: (s) => `https://ats.rippling.com/${s}/jobs`,
  async list(b) {
    const byId = new Map<string, RawJob>();
    for (const x of need(await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${enc(b.slug)}/jobs`), "jobs")) {
      const loc = { text: x.workLocation?.label ?? "" };
      const seen = byId.get(x.uuid);
      if (seen) seen.locations.push(loc);
      else byId.set(x.uuid, { id: x.uuid, title: x.name, url: x.url, locations: [loc], remote: /remote/i.test(loc.text) });
    }
    return [...byId.values()];
  },
  async detail(b, job) {
    const j = await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${enc(b.slug)}/jobs/${job.id}`);
    job.posted = date(j.createdOn);
    return html(j.description?.company, j.description?.role);
  },
};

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
        for (const x of page) {
          if (!x.externalPath) continue;
          const id = x.externalPath.split("_").pop()!;
          // "3 Locations" hides the list, but the URL path still names the primary one.
          const text = /^\d+ locations?$/i.test(x.locationsText ?? "") ? decodeURIComponent(x.externalPath.split("/")[2] ?? "").replace(/-+/g, " ") : x.locationsText ?? "";
          const days = Number(/(\d+)/.exec(x.postedOn ?? "")?.[1] ?? (/yesterday/i.test(x.postedOn ?? "") ? 1 : 0));
          out.set(id, { id, title: x.title, url: `${base}/${s}${x.externalPath}`, locations: [{ text }], posted: date(Date.now() - days * 864e5), remote: x.remoteType === "Remote" });
        }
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

const ISO3: Record<string, string> = { GB: "GBR", IE: "IRL", DE: "DEU", NL: "NLD", FR: "FRA", LU: "LUX", CH: "CHE", ES: "ESP", IT: "ITA", PL: "POL", RO: "ROU", SE: "SWE", JP: "JPN", CN: "CHN", TW: "TWN", KR: "KOR", SG: "SGP", AE: "ARE", SA: "SAU", IL: "ISR", JO: "JOR", EG: "EGY", TR: "TUR", CZ: "CZE", HK: "HKG", VN: "VNM", TH: "THA", MY: "MYS", ID: "IDN", PH: "PHL", BE: "BEL", AT: "AUT", GR: "GRC", FI: "FIN", DK: "DNK", BH: "BHR" };
const amazon: Adapter = {
  boardUrl: () => "https://www.amazon.jobs/en/",
  async list() {
    const out: RawJob[] = [];
    for (const [cc, iso3] of Object.entries(ISO3)) {
      for (let offset = 0; offset < 1000; offset += 100) {
        const j = await getJson(`https://www.amazon.jobs/en/search.json?result_limit=100&offset=${offset}&normalized_country_code[]=${iso3}&base_query=engineer`);
        const page = need(j.jobs, "jobs");
        out.push(...page.map((x) => ({ id: String(x.id_icims ?? x.id), title: x.title, url: `https://www.amazon.jobs${x.job_path}`, posted: date(x.posted_date), locations: [{ text: x.city ?? "", countryCode: cc }], description: html(x.description, x.basic_qualifications, x.preferred_qualifications) })));
        if (page.length < 100) break;
      }
    }
    return out;
  },
};

/** Feeds: one "board" that carries many companies. */
const arbeitnow: Adapter = {
  boardUrl: () => "https://www.arbeitnow.com",
  async list() {
    const out: RawJob[] = [];
    for (let page = 1; page <= 25; page++) {
      const data = need((await getJson(`https://www.arbeitnow.com/api/job-board-api?page=${page}`)).data, "data");
      out.push(...data.map((x) => ({ id: x.slug, title: x.title, url: x.url, posted: date(x.created_at * 1000), companyName: x.company_name, remote: !!x.remote, locations: [{ text: x.location ?? "" }], description: x.description })));
      if (!data.length || Date.now() / 1000 - (data.at(-1)?.created_at ?? 0) > 45 * 86400) break;
    }
    return out;
  },
};

const THIN = ["JP", "KR", "TW", "HK", "CN", "SG", "VN", "TH", "MY", "ID", "PH", "AE", "SA", "QA", "IL", "TR", "EG"];
const himalayas: Adapter = {
  boardUrl: () => "https://himalayas.app/jobs",
  async list() {
    const out = new Map<string, RawJob>();
    const byName = new Map(COUNTRIES.flatMap((c) => c.aliases.map((a) => [a.toLowerCase(), c.code] as const)));
    for (const cc of THIN) for (const q of ["engineer", "developer", "data"]) for (let page = 1; page <= 4; page++) {
      const jobs = need((await getJson(`https://himalayas.app/jobs/api/search?country=${cc}&q=${q}&page=${page}`)).jobs, "jobs");
      for (const x of jobs) {
        const names = arr(x.locationRestrictions).map((l) => (typeof l === "string" ? l : l?.name ?? ""));
        // Ads open to dozens of countries are contractor pools, not local jobs.
        if (!names.length || names.length > 8 || !x.guid) continue;
        out.set(x.guid, { id: x.guid, title: x.title, url: x.applicationLink || x.guid, posted: date(typeof x.pubDate === "number" ? x.pubDate * 1000 : x.pubDate), companyName: x.companyName, remote: true, locations: names.map((n) => ({ text: n, countryCode: byName.get(n.toLowerCase()) })), description: x.description });
      }
      if (jobs.length < 20) break;
    }
    return [...out.values()];
  },
};

export const ADAPTERS: Record<string, Adapter> = { greenhouse, lever, ashby, workable, smartrecruiters, recruitee, personio, teamtailor, bamboohr, breezy, pinpoint, rippling, workday, amazon, arbeitnow, himalayas };
export const FEEDS = new Set(["arbeitnow", "himalayas"]);

const RawJobSchema = z.object({ id: z.string().min(1), title: z.string().trim().min(2).max(300), url: z.url({ protocol: /^https?$/ }) });
/** Drops malformed entries so one bad job cannot break a board. */
export const valid = (jobs: RawJob[]) => jobs.filter((j) => RawJobSchema.safeParse(j).success);
