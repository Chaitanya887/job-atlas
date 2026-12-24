/** Responses below are trimmed copies of real ones, so a change in our parsing shows up here. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADAPTERS, valid } from "../scraper/adapters/index.ts";
import { classifyLocations } from "../scraper/classify/location.ts";

const board = (ats: string, slug = "acme") => ({ ats, slug, name: "", url: "" });
const reply = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());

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
