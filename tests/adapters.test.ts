/** Responses below are trimmed copies of real ones, so a change in our parsing shows up here. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADAPTERS, valid, workdayPlace } from "../scraper/adapters/index.ts";
import { classifyLocations } from "../scraper/classify/location.ts";

const board = (ats: string, slug = "acme") => ({ ats, slug, name: "", url: "" });
const reply = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const cases: Record<string, unknown> = {
  greenhouse: { jobs: [{ id: 7, title: "Engineer", absolute_url: "https://x.co/7", location: { name: "Berlin, Germany" }, first_published: "2026-10-01T09:35:14-04:00", company_name: "Acme" }] },
  lever: [{ id: "7", text: "Engineer", hostedUrl: "https://x.co/7", createdAt: 1790000000000, categories: { location: "Berlin", allLocations: ["Berlin"] }, country: "DE", description: "<p>hi</p>", lists: [{ text: "Do", content: "<li>x</li>" }] }],
  ashby: { jobs: [{ id: "7", title: "Engineer", jobUrl: "https://x.co/7", publishedAt: "2026-12-21T10:22:51.586+00:00", location: "HQ", address: { postalAddress: { addressCountry: "Germany", addressLocality: "Berlin" } }, secondaryLocations: [], descriptionHtml: "" }] },
  workable: { name: "Acme", jobs: [{ shortcode: "7", title: "Engineer", url: "https://x.co/7", published_on: "2026-09-24", locations: [{ country: "Germany", countryCode: "DE", city: "Berlin" }] }] },
  smartrecruiters: { totalFound: 1, content: [{ id: "7", name: "Engineer", releasedDate: "2026-12-23T20:01:38.444Z", company: { name: "Acme" }, location: { city: "Berlin", country: "de", fullLocation: "Berlin, , Germany" } }] },
  recruitee: { offers: [{ id: 7, title: "Engineer", careers_url: "https://x.co/7", company_name: "Acme", created_at: "2026-07-29 10:27:44 UTC", locations: [{ city: "Berlin", country: "Deutschland", country_code: "DE" }], description: "" }] },
  personio: `<?xml version="1.0"?><workzag-jobs><position><id>7</id><office>Berlin</office><name>Engineer</name><jobDescriptions><jobDescription><name>A</name><value><![CDATA[<b>x</b>]]></value></jobDescription></jobDescriptions><createdAt>2026-10-26T15:42:34+00:00</createdAt></position></workzag-jobs>`,
  teamtailor: `<rss xmlns:tt="x"><channel><title>Acme</title><item><title>Engineer</title><description>&lt;p&gt;x&lt;/p&gt;</description><pubDate>Wed, 23 Dec 2026 17:47:45 +0100</pubDate><link>https://x.co/7</link><guid>7</guid><tt:locations><tt:location><tt:city>Berlin</tt:city><tt:country>Germany</tt:country></tt:location></tt:locations></item></channel></rss>`,
  bamboohr: { result: [{ id: "7", jobOpeningName: "Engineer", location: { city: null }, atsLocation: { country: "Germany", city: "Berlin" } }] },
  breezy: [{ id: "7", name: "Engineer", url: "https://x.co/7", published_date: "2026-12-15T13:31:46.429Z", company: { name: "Acme" }, location: { country: { id: "DE", name: "Germany" }, city: "Berlin" } }],
  pinpoint: { data: [{ id: "7", title: "Engineer", url: "https://x.co/7", location: { city: "Berlin", name: "Berlin, DE" }, description: "" }] },
  rippling: [{ uuid: "7", name: "Engineer", url: "https://x.co/7", workLocation: { label: "Berlin, Germany" } }, { uuid: "7", name: "Engineer", url: "https://x.co/7", workLocation: { label: "Austin, TX" } }],
};

describe("adapters", () => {
  it.each(Object.keys(cases))("%s reads a job in Berlin", async (ats) => {
    reply(cases[ats]);
    const jobs = valid(await ADAPTERS[ats]!.list(board(ats)));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: "7", title: "Engineer" });
    expect(classifyLocations(jobs[0]!.locations)).toContainEqual({ cc: "DE", name: "Berlin" });
    if (jobs[0]!.posted) expect(jobs[0]!.posted).toMatch(/^2026-\d\d-\d\d$/);
  });
  it.each(Object.keys(cases))("%s reports a changed response instead of returning no jobs", async (ats) => {
    reply(cases[ats] instanceof Object ? { surprise: true } : "<html></html>");
    await expect(ADAPTERS[ats]!.list(board(ats))).rejects.toThrow();
  });
  it("asks Personio for the English list when the plain one is missing", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => { asked.push(u); return u.endsWith("language=en") ? new Response(String(cases.personio)) : new Response("", { status: 404 }); }));
    expect(await ADAPTERS.personio!.list(board("personio"))).toHaveLength(1);
    expect(asked).toHaveLength(2);
  });
  it("handles a feed with no jobs", async () => {
    reply('<?xml version="1.0"?><workzag-jobs></workzag-jobs>');
    expect(await ADAPTERS.personio!.list(board("personio"))).toEqual([]);
  });
  it("spaces out requests to services that refuse bursts", async () => {
    reply(cases.workable);
    const t = Date.now();
    await Promise.all([ADAPTERS.workable!.list(board("workable")), ADAPTERS.workable!.list(board("workable"))]);
    expect(Date.now() - t).toBeGreaterThan(1300);
  }, 10_000);
  it("drops malformed jobs", () => expect(valid([{ id: "1", title: "Dev", url: "javascript:alert(1)", locations: [] }, { id: "2", title: "Dev", url: "https://a.co", locations: [] }]).map((j) => j.id)).toEqual(["2"]));
});

describe("Atlassian", () => {
  const entry = (id: string, locations: string[] | null) => `{"sys":{"id":"x"},"fields":${JSON.stringify({ applyUrl: "https://x.icims.com/" + id, id, locations, title: 'Engineer "}" ' + id })}}`;
  it("reads the jobs in the page once each, and knows which can be done from India", async () => {
    reply(`<script>x={"a":[${entry("1", ["Bengaluru - India -   Bengaluru,  560071 India", "Remote - Remote"])},${entry("2", ["Sydney - Australia -   Sydney,  2000 Australia"])},${entry("2", ["Sydney - Australia"])},${entry("3", null)}]}</script>`);
    const jobs = await ADAPTERS.atlassian!.list(board("atlassian", "feed"));
    expect(jobs.map((j) => j.id)).toEqual(["1", "2", "3"]);
    expect(classifyLocations(jobs[0]!.locations, jobs[0]!.remote)).toEqual([{ cc: "RM", name: "India" }]);
    expect(classifyLocations(jobs[1]!.locations, jobs[1]!.remote).map((p) => p.cc)).toEqual(["AU"]);
  });
  it("counts as failed when the page has no jobs, so known ones stay", async () => { reply("<html></html>"); await expect(ADAPTERS.atlassian!.list(board("atlassian", "feed"))).rejects.toThrow(/no jobs/); });
});

describe("Deel", () => {
  const url = (id: string) => `https://jobs.deel.com/acme/job-details/${id}/overview`;
  const line = (id: string, title: string, where: string) => `- [${title}](${url(id)}): ${where} · Full-time · Org / Infra. Markdown: ${url(id)}.md. Apply: x`;
  const listing = `# Acme careers\n\n## Open jobs\n\n${line("a-1", "Database Administrator", "India, Thailand")}\n${line("a-2", "DevOps Engineer [EMEA]", "India, Milan")}\n${line("a-3", "Account Executive", "Paris")}\n\n- [Sitemap](https://jobs.deel.com/acme/sitemap.xml): every page`;
  const page = (mode: string, ...where: string[]) => `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", datePosted: "2026-10-17T03:34:59.905Z", description: "<p>hi</p>", jobLocation: where.map((w) => ({ address: { addressLocality: w } })) })}</script><script>push("{\\"workArrangementEnum\\":\\"${mode}\\"}")</script>`;
  const serve = (jobs: (u: string) => Response) => vi.stubGlobal("fetch", vi.fn(async (u: unknown) => (String(u).endsWith("llms.txt") ? new Response(listing) : jobs(String(u)))));
  const places = (j: any) => classifyLocations(j.locations, j.remote).map((p) => `${p.cc} ${p.name}`.trim()).sort();
  it("reads dates and what is remote from the pages of tech jobs only", async () => {
    serve((u) => new Response(u.includes("a-1") ? page("REMOTE", "India", "Thailand") : page("ON_SITE", "India", "Milan")));
    const jobs = await ADAPTERS.deel!.list(board("deel"));
    expect(jobs.map((j) => j.title)).toEqual(["Database Administrator", "DevOps Engineer [EMEA]", "Account Executive"]);
    expect(jobs[0]).toMatchObject({ id: "a-1", companyName: "Acme", posted: "2026-10-17", description: "<p>hi</p>", remote: true });
    expect(places(jobs[0])).toEqual(["RM India", "TH"]);
    expect(places(jobs[1])).toEqual(["IT Milan"]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("counts as failed when the list or the job pages change", async () => {
    serve(() => new Response("<html></html>"));
    await expect(ADAPTERS.deel!.list(board("deel"))).rejects.toThrow(/unreadable/);
    reply("<html></html>");
    await expect(ADAPTERS.deel!.list(board("deel"))).rejects.toThrow(/no job list/);
  });
});

describe("Workday places", () => {
  it("believes a title that says hybrid over a place that says remote", async () => {
    reply({ total: 2, jobPostings: ["Engineer", "Engineer - Hyderabad Hybrid"].map((title, i) => ({ title, externalPath: `/job/x/e_${i}`, locationsText: "IND - Any Location (Remote)" })) });
    const jobs = await ADAPTERS.workday!.list(board("workday", "a|wd5|b"));
    expect(jobs.map((j) => classifyLocations(j.locations, j.remote).length)).toEqual([1, 0]);
  }, 20_000);
  it("keeps India when an ad names many countries", () => {
    const many = "Poland, United Kingdom, Italy, Moldova, Albania, Spain, Portugal, Romania, Hungary, Greece, Malta, Turkey, India".split(", ").map((text) => ({ text }));
    const got = classifyLocations(many, true);
    expect(got).toHaveLength(12);
    expect(got).toContainEqual({ cc: "RM", name: "India" });
  });
  it.each([["IND - Any Location (Remote)", "RM India"], ["IND - Hyderabad - Remote", "RM India"], ["GBR - London", "GB London"], ["BRA - Any Location (Remote)", ""], ["Any Location", "RM Worldwide"], ["USA Remote", "US"]])("%s", (text, want) =>
    expect(classifyLocations([{ text: workdayPlace(text) }]).map((p) => `${p.cc} ${p.name}`.trim()).join()).toBe(want));
});

describe("Himalayas", () => {
  it("reads India to the end, with worldwide jobs, and other countries only a few pages deep", async () => {
    const asked: string[] = [], job = (id: string, locationRestrictions: string[]) => ({ guid: id, title: "Engineer", companyName: "Acme", applicationLink: "https://himalayas.app/" + id, pubDate: 1797820584, locationRestrictions, description: "hi" });
    const many = ["India", "Japan", "Spain", "Italy", "France", "Poland", "Turkey", "Egypt", "Israel"];
    vi.stubGlobal("fetch", vi.fn(async (u: unknown) => {
      const p = new URL(String(u)).searchParams, cc = p.get("country")!, page = Number(p.get("page"));
      asked.push(`${cc} ${p.get("q")} ${page}`);
      const last = cc === "IN" ? 6 : 99;
      if (p.get("q") !== "engineer") return Response.json({ jobs: [] });
      return Response.json({ jobs: Array.from({ length: page < last ? 20 : 3 }, (_, i) => job(`${cc}-${page}-${i}`, i === 0 ? [] : i === 1 ? many : [cc === "IN" ? "India" : "Japan"])) });
    }));
    vi.useFakeTimers(); // skips the pauses between requests
    let busy = true;
    const reading = ADAPTERS.himalayas!.list(board("himalayas", "feed")).finally(() => { busy = false; });
    while (busy) await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    const jobs = await reading;
    expect(asked.filter((a) => a.startsWith("IN engineer"))).toHaveLength(6);
    expect(asked.filter((a) => a.startsWith("JP engineer"))).toHaveLength(4);
    const at = (id: string) => { const j = jobs.find((x) => x.id === id); return j && classifyLocations(j.locations, j.remote).map((p) => `${p.cc} ${p.name}`); };
    expect([at("IN-1-0"), at("IN-1-1"), at("IN-6-2")]).toEqual([["RM Remote"], ["RM India"], ["RM India"]]);
    expect([at("JP-1-0"), at("JP-1-1")]).toEqual([undefined, undefined]);
  }, 30_000);
});
