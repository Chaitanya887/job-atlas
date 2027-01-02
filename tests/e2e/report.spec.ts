import { expect, test, type Page } from "@playwright/test";

const crashes = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => { crashes.set(page, []); page.on("pageerror", (e) => crashes.get(page)!.push(e.message)); await page.route(/icons\.duckduckgo\.com/, (r) => r.abort()); });
test.afterEach(({ page }) => { expect(crashes.get(page)).toEqual([]); });
const HOME = "./report/", INDEX = /scans\/index\.json/;
/** Changes the real list of scans on its way to the page. */
async function altered(page: Page, change: (scans: any[]) => any) {
  await page.route(INDEX, async (r) => { const x = await (await r.fetch()).json(); await r.fulfill({ json: { v: 1, scans: change(x.scans) ?? x.scans } }); });
}

const report = (page: Page) => page.getByRole("article", { name: "Daily report" });
const PICK = { title: "Product Security Engineer", company: "Rapyuta Robotics", places: [{ cc: "JP", name: "Tokyo" }], visa: "stated", posted: "2026-12-30", url: "https://jobs.example.com/1", proof: "We sponsor your visa." };
/** Gives the newest scan a list of new jobs, whatever the real one has. */
const withPicks = (page: Page, picks: object[]) => page.route(/scans\/\d{4}-.*\.json/, async (r) => r.fulfill({ json: { ...(await (await r.fetch()).json()), picks } }));

test("its own icon opens the report, and it leads back to the jobs and to the same scan's dashboard", async ({ page }) => {
  await page.goto("./"); await page.getByRole("link", { name: "Daily report" }).click();
  await expect(report(page).getByRole("heading", { name: /^Do you need to do anything\? (No|Not yet|Yes)\.$/ })).toBeVisible(); expect(page.url()).toMatch(/\/report\/$/);
  await page.getByRole("button", { name: "Previous scan" }).click(); const scan = await page.getByRole("combobox", { name: "Scan" }).inputValue();
  await page.getByRole("link", { name: "Charts and details of this scan" }).click(); await expect(page.getByRole("heading", { name: /^Scan of / })).toBeVisible(); await expect(page.getByRole("combobox", { name: "Scan" })).toHaveValue(scan);
  await page.goto(HOME); await page.getByRole("link", { name: "Back to jobs" }).click(); await expect(page.getByText(/^[\d,]+ jobs$/).first()).toBeVisible({ timeout: 20_000 });
});

test("the address it had for a day still works", async ({ page }) => { await page.goto("./dashboard/#/report"); await expect(report(page)).toBeVisible(); expect(page.url()).toContain("/report/"); });

test("without any data it says so, and that the jobs are fine", async ({ page }) => {
  let down = true; await page.route(INDEX, (r) => (down ? r.fulfill({ status: 404 }) : r.continue()));
  await page.goto(HOME); await expect(page.getByText("The report's data is missing")).toBeVisible();
  down = false; await page.getByRole("button", { name: "Try again" }).click(); await expect(report(page)).toBeVisible();
});

test("the report shows every part, in both themes, without scrolling sideways", async ({ page }) => {
  await withPicks(page, [PICK, { ...PICK, url: "https://jobs.example.com/2", visa: "sponsor", title: "Averyveryverylongtitlewithoutanyspaces".repeat(4), places: ["DE", "FR", "GB", "US", "JP"].map((cc) => ({ cc, name: "" })) }]);
  for (const width of [page.viewportSize()!.width, 360]) {
    await page.setViewportSize({ width, height: 800 }); await page.goto(HOME); await page.reload();
    for (const p of ["The numbers", "New jobs worth a look", "Country by country", "Site by site", "Problems"]) await expect(report(page).getByRole("heading", { name: p, exact: true })).toBeVisible();
    await expect(report(page).getByRole("link", { name: PICK.title })).toHaveAttribute("href", PICK.url); await expect(report(page).getByText("and 2 more", { exact: false })).toBeVisible(); await expect(report(page).getByText("The ad says: “We sponsor your visa.”")).toBeVisible();
    await expect(page.getByText("This part couldn't be shown")).toHaveCount(0);
    while (await report(page).getByRole("button", { name: /^Show all \d+$/ }).count()) await report(page).getByRole("button", { name: /^Show all \d+$/ }).first().click();
    expect(await page.evaluate(() => { const m = document.querySelector("main")!; return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth, ...[...m.querySelectorAll('[role="region"]')].map((t) => t.scrollWidth - t.clientWidth)]; })).toEqual([0, 0, 0, 0]); // no table hides a column either
  }
  await page.getByRole("button", { name: /^Use (dark|light) theme/ }).click(); await expect(report(page).getByRole("heading", { name: "The numbers" })).toBeVisible();
});

test("the report of an earlier scan opens with the arrow, and doesn't ask for anything", async ({ page }) => {
  await page.goto(HOME); const asks = page.getByText("Do you need to do anything?");
  await expect(asks).toBeVisible(); const jobs = await report(page).locator("dd").first().innerText();
  await page.getByRole("button", { name: "Previous scan" }).click(); await expect(asks).toHaveCount(0); await expect(report(page).locator("dd").first()).not.toHaveText(jobs);
  await page.reload(); await expect(asks).toHaveCount(0); await page.getByRole("button", { name: "Latest" }).click(); await expect(asks).toBeVisible();
});

test("the report lists every country, not only the ones that changed most", async ({ page }) => {
  await page.goto(HOME); const box = report(page).getByRole("region", { name: "Country by country" }), rows = box.locator("tbody tr");
  await expect(rows).toHaveCount(10); await box.getByRole("button", { name: /^Show all \d+$/ }).click(); expect(await rows.count()).toBeGreaterThan(60);
  await expect(report(page).getByText(/^\d+ of \d+ countries had jobs added or removed/)).toBeVisible();
});

test("the report's link opens the jobs with good visa signs", async ({ page }) => {
  await withPicks(page, []); await page.goto(HOME);
  await expect(report(page).getByText(/^No added job matched this time/)).toBeVisible();
  await report(page).getByRole("link", { name: "See all jobs with these visa signs" }).click();
  await expect(page.getByText(/^[\d,]+ jobs$/).first()).toBeVisible(); expect(page.url()).toContain("visa=stated,sponsor");
});

test("the report says what to do after a failed and an overdue scan", async ({ page }) => {
  await altered(page, (s) => [...s, { id: "9-1", at: new Date().toISOString(), published: false, full: false, stopped: "x", jobsBefore: 0, jobsAfter: 0, companies: 0, sources: [], missing: [], notes: [], reasons: [{ key: "stopped", text: "Nothing was published: this step failed: prepare" }] }]);
  await page.goto(HOME);
  await expect(report(page).getByRole("heading", { name: "The scan failed, so nothing new was published" })).toBeVisible(); await expect(report(page).getByText(/It still has the [\d,]+ jobs from/)).toBeVisible();
  await expect(report(page).getByText("this step failed: prepare")).toBeVisible();
  await page.unroute(INDEX); await altered(page, (s) => { const by = Date.now() - 40 * 36e5 - +new Date(s.at(-1).at); for (const x of s) { x.at = new Date(+new Date(x.at) + by).toISOString(); if (x.start) x.start = new Date(+new Date(x.start) + by).toISOString(); } });
  await page.reload(); await expect(report(page).getByRole("heading", { name: "The daily scan is overdue" })).toBeVisible(); await expect(report(page).getByRole("heading", { name: "Do you need to do anything? Yes." })).toBeVisible(); await expect(report(page).getByRole("link", { name: "Start a scan on GitHub" })).toHaveAttribute("href", /daily\.yml$/);
});

test("the report copes with missing data", async ({ page }) => {
  let down = true;
  await page.route(/scans\/\d{4}-.*\.json/, (r) => (down ? r.fulfill({ status: 503 }) : r.continue()));
  await page.goto(HOME); await expect(page.getByText("Some of this scan's details didn't load.")).toBeVisible(); await expect(report(page).locator("dd").first()).toHaveText(/\d/);
  down = false; await page.getByRole("button", { name: "Try again" }).click(); await expect(page.getByText("Some of this scan's details didn't load.")).toHaveCount(0);
  await altered(page, (s) => { const { id, at, published, jobsAfter } = s.at(-1); s[s.length - 1] = { id, at, published, jobsAfter }; });
  await page.reload(); await expect(report(page).getByText("This scan is from before new jobs were listed here.")).toBeVisible(); await expect(page.getByText("This part couldn't be shown")).toHaveCount(0);
});

test("every button in the top bar fits on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 }); await page.goto("./");
  for (const b of [page.getByRole("link", { name: "Daily report" }), page.getByRole("link", { name: "Scan dashboard" }), page.getByRole("button", { name: /^Use (dark|light) theme/ })]) { const box = (await b.boundingBox())!; expect(box.x + box.width).toBeLessThanOrEqual(360); }
});

test("the added jobs are split by age, and the parts add up to the total in the summary", async ({ page }) => {
  await page.goto(HOME); const box = report(page).getByRole("region", { name: /^The [\d,]+ added jobs$/ }), n = (s: string) => Number(s.replace(/\D/g, ""));
  await expect(box.getByText("In the last 7 days")).toBeVisible(); const all = n(await box.getByRole("heading").first().innerText());
  expect((await box.locator("table td:last-child").allInnerTexts()).reduce((sum, x) => sum + n(x), 0)).toBe(all);
  await expect(report(page).getByText(new RegExp(`It added ${all.toLocaleString("en")} jobs and removed`))).toBeVisible();
});

test("says what happened to every page", async ({ page }) => {
  await page.goto(HOME); const box = report(page).getByRole("region", { name: "Problems" });
  for (const x of ["Read", "Didn't load", "Not reached in time"]) await expect(box.locator("dt").filter({ hasText: x })).toBeVisible();
});

test("only the content scrolls: there is no empty space below the report or the dashboard", async ({ page }) => {
  for (const [at, ready] of [["./report/", "Site by site"], ["./dashboard/", "What kind of jobs"], ["./dashboard/#/health", "All scans"], ["./#/overview", "Daily scans"]] as const) {
    await page.goto(at); await expect(page.getByRole("heading", { name: ready, exact: true })).toBeVisible({ timeout: 20_000 }); await page.waitForLoadState("networkidle");
    expect([at, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)]).toEqual([at, 0]);
  }
});
