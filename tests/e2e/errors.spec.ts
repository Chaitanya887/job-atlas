/** What a visitor sees when something goes wrong. Failures are made by intercepting the site's own requests. */
import { expect, test, type Page } from "@playwright/test";

const count = async (page: Page) => Number((await page.getByText(/^[\d,]+ jobs$/).first().innerText()).replace(/\D/g, ""));
const crashes = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  crashes.set(page, []);
  page.on("pageerror", (e) => crashes.get(page)!.push(e.message));
  await page.route(/icons\.duckduckgo\.com/, (r) => r.abort());
});
const noCrash = (page: Page) => expect(crashes.get(page)).toEqual([]);

test("one region failing leaves the rest, names what is missing, and can be retried", async ({ page }) => {
  await page.goto("./#/jobs");
  const all = await count(page);
  let down = true;
  await page.route(/jobs\/western-europe\.json/, (r) => (down ? r.fulfill({ status: 503 }) : r.continue()));
  await page.reload();
  await expect(page.getByText(/^Couldn't load: jobs in Western Europe\./)).toBeVisible();
  const some = await count(page);
  expect(some).toBeGreaterThan(0); expect(some).toBeLessThan(all);
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => count(page)).toBe(all);
  await expect(page.getByText(/^Couldn't load/)).toHaveCount(0);
  noCrash(page);
});

test("jobs still show without company details", async ({ page }) => {
  await page.route(/\/companies\.json/, (r) => r.fulfill({ contentType: "application/json", body: '[{"id":"cut o' }));
  await page.goto("./#/jobs");
  await expect(page.getByText(/^Couldn't load: company details\./)).toBeVisible();
  expect(await count(page)).toBeGreaterThan(1000);
  noCrash(page);
});

test("nothing loading shows one message, and coming back works without a reload", async ({ page }) => {
  let down = true;
  await page.route(/\/data\//, (r) => (down ? r.abort() : r.continue()));
  await page.goto("./#/jobs");
  await expect(page.getByText("Couldn't load the job data")).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => count(page)).toBeGreaterThan(1000);
  noCrash(page);
});

test("US jobs failing keeps the others and can be retried", async ({ page }) => {
  let down = true;
  await page.route(/\/meta\.json/, async (r) => {
    // The page asks for this file again now and then. A request still open when the test ends must not fail it.
    try { const m = await (await r.fetch()).json(); m.files["united-states"] = "United States"; await r.fulfill({ json: m }); } catch (e) { if (!/disposed|closed|ended/i.test(String(e))) throw e; }
  });
  await page.route(/united-states\.json/, (r) => (down ? r.fulfill({ status: 500 }) : r.fulfill({ json: [{ id: "us:1", title: "Test Engineer", company: "Yank", cid: "yank", src: "lever", places: [{ cc: "US", name: "Austin" }], role: "software", seniority: "mid", remote: false, firstSeen: "2026-12-23", url: "https://example.com", visa: { s: "unknown" }, lang: { s: "english" }, tech: [], read: true }] })));
  await page.goto("./#/jobs?country=DE,US");
  await expect(page.getByText(/^Couldn't load: US jobs\./)).toBeVisible();
  const before = await count(page); // German jobs, and those open in both countries
  expect(before).toBeGreaterThan(500);
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => count(page)).toBe(before + 1);
  noCrash(page);
});

test("damaged storage is ignored", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem("ja.marks", '{"saved":null,"hidden":5,"applied":[1,{}]}'); localStorage.setItem("ja.prefs", '{"roles":null,"years":"x","countries":7}'); localStorage.setItem("ja.visit", "null"); localStorage.setItem("ja.us", "{"); });
  await page.goto("./#/jobs");
  expect(await count(page)).toBeGreaterThan(1000);
  await expect(page.getByRole("button", { name: "Saved (0)" })).toBeVisible();
  noCrash(page);
});

test("blocked storage says that nothing is kept", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }); });
  await page.goto("./#/jobs");
  expect(await count(page)).toBeGreaterThan(1000);
  await page.getByRole("button", { name: /^Use (dark|light) theme$/ }).click();
  await expect(page.getByText(/isn't letting this site save/)).toBeVisible();
  noCrash(page);
});

test("a bad address still opens the page", async ({ page }) => {
  await page.goto("./#/jobs");
  const all = await count(page);
  await page.goto("./#/jobs?exp=abc&days=soon&sort=nonsense"); await page.reload();
  expect(await count(page)).toBe(all);
  await page.goto("./#/jobs?country=ZZ");
  await expect(page.getByText("No jobs match")).toBeVisible();
  await page.goto("./#/company/100%25%zz");
  await expect(page.getByText("Company not found")).toBeVisible();
  await page.goto("./#/no-such-page");
  await expect.poll(() => count(page)).toBe(all);
  noCrash(page);
});

test("a job that is gone is explained", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ja.marks", '{"saved":["lever:x:gone"]}'));
  await page.goto("./#/jobs?job=lever%3Ax%3Agone");
  await expect(page.getByText(/^This job is no longer listed/)).toBeVisible();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page).not.toHaveURL(/job=/);
  await page.getByRole("button", { name: "Saved (1)" }).click();
  await expect(page.getByText(/^1 job you marked is no longer listed/)).toBeVisible();
  noCrash(page);
});

test("a crashed page says so, and the rest of the site keeps working", async ({ page }) => {
  // Passes the check on load, but breaks the Companies page when it is drawn.
  await page.route(/\/companies\.json/, async (r) => { const c = await (await r.fetch()).json(); c[0].evidence = [null]; c[0].statedJobs = 0; await r.fulfill({ json: c }); });
  await page.goto("./#/companies");
  await expect(page.getByText("This page stopped working")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Jobs" }).click();
  expect(await count(page)).toBeGreaterThan(1000);
});
