/** Trimmed copies of real answers from the version 2 feeds. */
import { strToU8, zipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADAPTERS, FEEDS, parseHiring, valid } from "../scraper/adapters/index.ts";
import { allowed } from "../scraper/sources/finder.ts";
import { lmia, sheet } from "../scraper/sources/sponsors.ts";
import { discover } from "../scraper/sources/seeds.ts";
import { elsewhere } from "../shared/elsewhere.ts";
import { COUNTRIES } from "../shared/countries.ts";
import { SOURCE } from "../shared/sources.ts";

afterEach(() => vi.unstubAllGlobals());
const reply = (body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body))));
const rss = (item: string) => `<?xml version="1.0"?><rss><channel><title>x</title><item>${item}</item></channel></rss>`;

const tokyo = (says: string, title = "Backend Engineer at Acme") => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>TokyoDev Jobs</title><entry><id>tag:www.tokyodev.com,2005:Job/7</id><published>2026-12-20T15:11:53+09:00</published><link rel="alternate" type="text/html" href="https://www.tokyodev.com/companies/acme/jobs/backend-engineer"/><title>${title}</title><summary>${says}</summary><author><name>Acme</name></author></entry></feed>`;
const cases: Record<string, unknown> = {
  tokyodev: tokyo("Acme is hiring a Backend Engineer. Apply from abroad. No Japanese required. Partially remote ¥6.4M ~ ¥9.5M"),
  fourdayweek: { data: [{ id: "7", title: "Backend Engineer", url: "https://4dayweek.io/job/7", posted_at: "2026-12-20T00:00:00Z", company: { name: "Acme", website: "https://acme.com" }, work_arrangement: "remote", locations: [{ city: "Dubai", country: "United Arab Emirates" }], description: "x" }], has_more: false },
  platsbanken: { hits: [{ id: "7", headline: "Backend Engineer", webpage_url: "https://arbetsformedlingen.se/7", publication_date: "2026-12-20T10:00:00", employer: { workplace: "Acme" }, workplace_address: { municipality: "Stockholm" }, description: { text: "x" } }] },
  czechlabour: { polozky: [{ portalId: 7, pozadovanaProfese: { cs: "Backend Engineer" }, profeseCzIsco: { id: "CzIsco/25120" }, datumVlozeni: "2026-12-20", zamestnavatel: { nazev: "Acme" }, modraKarta: true, mistoVykonuPrace: { obec: { id: "Obec/554782" } } }] },
  jobicy: { jobs: [{ id: 7, jobTitle: "Backend Engineer", url: "https://jobicy.com/7", pubDate: "2026-12-20 10:00:00", companyName: "Acme", jobGeo: "Europe, APAC", jobDescription: "x" }], hasMore: false },
  weworkremotely: rss("<title>Acme: Backend Engineer</title><region>Anywhere in the World</region><link>https://weworkremotely.com/remote-jobs/7</link><pubDate>Sun, 20 Dec 2026 10:00:00 +0000</pubDate><description>x</description>"),
  workingnomads: [{ url: "https://www.workingnomads.com/job/go/7/", title: "Backend Engineer", pub_date: "2026-12-20T10:00:00", company_name: "Acme", location: "Anywhere", description: "x" }],
  pythonorg: rss("<title>Backend Engineer, Acme</title><link>https://www.python.org/jobs/7/</link><description>Berlin, Germany\nx</description>"),
};
describe("version 2 feeds", () => {
  it.each(Object.keys(cases))("%s reads a job and its company", async (ats) => {
    reply(cases[ats]);
    const jobs = valid(await ADAPTERS[ats]!.list({ ats, slug: "feed", name: "", url: "" }));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: "7", title: "Backend Engineer", companyName: "Acme" });
    if (ats !== "pythonorg") expect(jobs[0]!.posted).toBe("2026-12-20");
  });
  it.each(Object.keys(cases))("%s reports a changed answer", async (ats) => {
    reply(typeof cases[ats] === "string" ? "<html></html>" : { surprise: true });
    await expect(ADAPTERS[ats]!.list({ ats, slug: "feed", name: "", url: "" })).rejects.toThrow();
  });
  it("takes the visa mark from the Czech labour office", async () => {
    reply(cases.czechlabour);
    expect((await ADAPTERS.czechlabour!.list({ ats: "czechlabour", slug: "feed", name: "", url: "" }))[0]!.visa).toMatchObject({ s: "stated" });
  });
  it("reads who may apply and how much Japanese is needed from TokyoDev", async () => {
    const read = async (...a: Parameters<typeof tokyo>) => { reply(tokyo(...a)); return (await ADAPTERS.tokyodev!.list({ ats: "tokyodev", slug: "feed", name: "", url: "" }))[0]!; };
    const open = await read("Acme is hiring. Apply from abroad. No Japanese required. Partially remote");
    expect(open).toMatchObject({ visa: { s: "stated" }, lang: { s: "english" }, remote: false, url: "https://www.tokyodev.com/companies/acme/jobs/backend-engineer", locations: [{ text: "", countryCode: "JP" }] });
    expect(await read("Acme is hiring. Residency in Japan required. Business required. Fully remote", "Engineer, Tokyo at Acme")).toMatchObject({ title: "Engineer, Tokyo", visa: { s: "none" }, lang: { s: "needed", l: ["Japanese"] }, remote: true, locations: [{ text: "Tokyo", countryCode: "JP" }] });
    const silent = await read("Acme is hiring.");
    expect([silent.visa, silent.lang]).toEqual([undefined, undefined]);
  });
  it("credits every feed", () => { for (const f of FEEDS) expect(SOURCE[f], f).toBeDefined(); });
});

describe("Hacker News posts", () => {
  it("reads the first line", () => {
    const j = parseHiring(7, "2026-12-02T10:00:00Z", 'Acme (YC W24) | Senior Backend Engineer | Berlin or REMOTE (EU) | Full-time | <a href="https:&#x2F;&#x2F;acme.com">https:&#x2F;&#x2F;acme.com</a><p>We sponsor visas.')!;
    expect(j).toMatchObject({ title: "Senior Backend Engineer", companyName: "Acme", remote: true, website: "https://acme.com", url: "https://news.ycombinator.com/item?id=7" });
  });
  it("skips replies", () => { expect(parseHiring(7, "2026-12-02T10:00:00Z", "Is this still open?")).toBeUndefined(); });
});

describe("company finder", () => {
  it("respects robots files", () => {
    expect(allowed("User-agent: *\nDisallow: /", "/")).toBe(false);
    expect(allowed("User-agent: Googlebot\nDisallow: /", "/careers")).toBe(true);
    expect(allowed("User-agent: *\nDisallow: /careers\nAllow: /careers/jobs", "/careers/jobs")).toBe(true);
    expect(allowed("User-agent: *\nDisallow:", "/")).toBe(true);
    expect(allowed("", "/")).toBe(true);
  });
  it("finds the hiring board a page links to", () => {
    expect(discover('<a href="https://boards.greenhouse.io/acme/jobs/1">Jobs</a>', "Acme")).toContainEqual(expect.objectContaining({ ats: "greenhouse", slug: "acme" }));
  });
});

it("reads rows from an Excel file", () => {
  const file = zipSync({ "xl/sharedStrings.xml": strToU8("<sst><si><t>Employer</t></si><si><t>Smith &amp; Co</t></si></sst>"), "xl/worksheets/sheet1.xml": strToU8('<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>12</v></c></row></sheetData>') });
  expect(sheet(file)).toEqual([["Employer"], ["Smith & Co", "12"]]);
});

it("builds a valid link for every country and any search", () => {
  for (const c of COUNTRIES) for (const q of ["", "C++ / Go", "エンジニア"]) for (const [name, url] of elsewhere(c.code, c.name, q)) { expect(() => new URL(url), `${c.code} ${name}`).not.toThrow(); expect(url).not.toMatch(/\{[qd]\}|\/\/-|undefined/); }
});

it("keeps only Canadian employers approved for tech jobs", () => {
  const top = ["Province/Territory", "Program Stream", "Employer", "Address", "Occupation", "Approved Positions"], row = (stream: string, employer: string, job: string) => ["Ontario   ", stream, employer, "Toronto, ON", job, "1"];
  expect(lmia([["Employers Who Were Issued a Positive LMIA"], top,
    row("High Wage   ", "Acme Canada Inc.", "21232-Software developers and programmers"), row("Low Wage", "Tasty Farms Ltd.", "85100-Livestock labourers"), row("Low Wage", "Grill House", "63200-Cooks"),
    row("Global Talent Stream  ", "Pixel Studio Ltd.", "51120-Producers, directors"), row("High Wage", "1234567 Ontario Inc. o/a Widgetry", "21231-Software engineers and designers"), ["Notes: numbers are rounded"],
  ])).toEqual(["acme canada", "acme", "pixel studio", "widgetry"]);
  expect(() => lmia([["Something", "else"]])).toThrow(/columns/);
});
