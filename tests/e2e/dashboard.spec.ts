import { expect, test, type Page } from "@playwright/test";

const crashes = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => { crashes.set(page, []); page.on("pageerror", (e) => crashes.get(page)!.push(e.message)); await page.route(/icons\.duckduckgo\.com/, (r) => r.abort()); });
test.afterEach(({ page }) => { expect(crashes.get(page)).toEqual([]); });
const HOME = "./dashboard/", JOBS = `${HOME}#/jobs`, INDEX = /scans\/index\.json/;
const tile = (page: Page, label: string) => page.getByText(label, { exact: true }).locator("xpath=following-sibling::p[1]");
/** Changes the real list of scans on its way to the page. */
async function altered(page: Page, change: (scans: any[]) => any) {
  await page.route(INDEX, async (r) => { const x = await (await r.fetch()).json(); await r.fulfill({ json: { v: 1, scans: change(x.scans) ?? x.scans } }); });
}

test("the icon opens the report, the other tabs are one click away, and the way back leads to the jobs", async ({ page }) => {
  const asked: string[] = []; page.on("request", (r) => asked.push(r.url()));
  await page.goto("./"); await expect(page.getByText(/^[\d,]+ jobs$/).first()).toBeVisible({ timeout: 20_000 }); // four browsers starting at once can be slow
  expect(asked.filter((u) => /scans\/|assets\/dashboard/.test(u))).toEqual([]);
  asked.length = 0;
  await page.getByRole("link", { name: "Daily report and dashboard" }).click();
  await expect(page.getByRole("article", { name: "Daily report" }).getByRole("heading", { name: /^Do you need to do anything\? (No|Not yet|Yes)\.$/ })).toBeVisible();
  await page.getByRole("link", { name: "Jobs", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Latest scan" }).or(page.getByRole("heading", { name: "The daily scan is overdue" }))).toBeVisible();
  await expect(tile(page, "Companies hiring")).toHaveText(/\d/);
  expect(asked.filter((u) => /data\/(jobs|companies|meta)/.test(u))).toEqual([]);
  await page.getByRole("link", { name: "Back to jobs" }).click();
  await expect(page.getByText(/^[\d,]+ jobs$/).first()).toBeVisible();
});

test("shows every section on both tabs, in both themes, without scrolling sideways", async ({ page }) => {
  const parts = { jobs: ["Needs attention", "Added and removed", "Jobs on the site", "Where the jobs are", "What kind of jobs", "Where they came from", "Who's hiring now"], health: ["Sites", "Reliability", "Why pages failed", "Preparation", "Pages we track", "All scans"] };
  for (const width of [page.viewportSize()!.width, 360]) for (const tab of ["jobs", "health"] as const) for (const days of [7, 90]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${HOME}#/${tab}?days=${days}`);
    for (const p of parts[tab]) await expect(page.getByRole("heading", { name: p, exact: true })).toBeVisible();
    await expect(page.getByText("This part couldn't be shown")).toHaveCount(0);
    expect(await page.evaluate(() => { const m = document.querySelector("main")!; return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth]; })).toEqual([0, 0]);
  }
  await page.getByRole("button", { name: /^Use (dark|light) theme/ }).click();
  await expect(page.getByRole("heading", { name: "Sites", exact: true })).toBeVisible();
});

test("a location changes the job numbers, and the US is a country like any other", async ({ page }) => {
  await page.goto(JOBS);
  const jobs = tile(page, "Jobs on the site").first(), all = await jobs.innerText();
  await page.getByRole("button", { name: "All locations" }).click();
  const box = page.getByRole("dialog");
  await box.getByRole("button", { name: "Countries in North America" }).click();
  await box.locator("label").filter({ hasText: /^United States/ }).click();
  await box.getByRole("button", { name: "Countries in Europe" }).click();
  await box.locator("label").filter({ hasText: /^Germany/ }).click();
  await box.getByRole("button", { name: "Close" }).click();
  await expect(jobs).not.toHaveText(all);
  const both = Number((await jobs.innerText()).replace(/\D/g, ""));
  const rows = page.getByRole("region", { name: "Jobs per country" }).locator("tbody tr"); await expect(rows).toHaveCount(2);
  const sum = (await rows.locator("strong").allInnerTexts()).reduce((n, t) => n + Number(t.replace(/\D/g, "")), 0);
  expect(both).toBeLessThan(sum); // a job open in both counts once in the total
  await page.reload(); await expect(jobs).toHaveText(both.toLocaleString("en"));
  await page.getByRole("button", { name: "Clear" }).click(); await expect(jobs).toHaveText(all);
});

test("another scan can be chosen with the arrows and from the list, and stays in the address", async ({ page }) => {
  await page.goto(`${HOME}#/health`);
  const which = page.getByRole("combobox", { name: "Scan" }), newest = await which.inputValue();
  await expect(page.getByRole("button", { name: "Next scan" })).toBeDisabled();
  await page.getByRole("button", { name: "Previous scan" }).click();
  await expect(which).not.toHaveValue(newest); await expect(page.getByRole("heading", { name: /^Scan of / })).toBeVisible();
  await page.reload(); await expect(which).not.toHaveValue(newest);
  await page.getByRole("region", { name: "All scans" }).locator("tbody button").first().click();
  await expect(which).toHaveValue(newest);
});

test("tables sort, and a site opens to show what went wrong", async ({ page }) => {
  await page.goto(`${HOME}#/health`);
  const table = page.getByRole("region", { name: "How each site went" }), read = async () => (await table.locator("tbody tr td:nth-child(3)").allInnerTexts()).map((t) => Number(t.replace(/\D/g, "")));
  await table.getByRole("button", { name: "Checked" }).click(); let v = await read(); expect(v).toEqual([...v].sort((a, b) => b - a));
  await table.getByRole("button", { name: "Checked" }).click(); v = await read(); expect(v).toEqual([...v].sort((a, b) => a - b));
  await table.getByRole("button", { name: "Greenhouse" }).click(); await expect(table.getByText(/For example:|Nothing went wrong/).first()).toBeVisible();
});

test("charts can be read with the keyboard", async ({ page }) => {
  await page.goto(JOBS);
  const chart = page.getByRole("group", { name: /^Jobs added and removed per day/ });
  await chart.focus(); await expect(page.getByRole("status").filter({ hasText: "added" })).toBeVisible();
  await page.keyboard.press("Home"); await page.keyboard.press("ArrowRight"); await expect(page.getByRole("status").filter({ hasText: "added" })).toBeVisible();
  await page.keyboard.press("Escape"); await expect(page.getByRole("status").filter({ hasText: "added" })).toHaveCount(0);
});

test("says when a scan is overdue", async ({ page }) => {
  await altered(page, (s) => { const by = Date.now() - 40 * 36e5 - +new Date(s.at(-1).at); for (const x of s) { x.at = new Date(+new Date(x.at) + by).toISOString(); if (x.start) x.start = new Date(+new Date(x.start) + by).toISOString(); } });
  await page.goto(JOBS);
  await expect(page.getByRole("heading", { name: "The daily scan is overdue" })).toBeVisible();
});

test("shows a failed scan with its reason, and keeps the older numbers reachable", async ({ page }) => {
  await altered(page, (s) => [...s, { id: "9-1", at: new Date().toISOString(), published: false, full: false, stopped: "x", jobsBefore: 0, jobsAfter: 0, companies: 0, sources: [], missing: [], notes: [], reasons: [{ key: "stopped", text: "Nothing was published: this step failed: prepare" }] }]);
  await page.goto(JOBS);
  await expect(page.getByText("Not published").first()).toBeVisible(); await expect(page.getByText("this step failed: prepare")).toBeVisible();
  await expect(page.getByText(/^Nothing was published in this scan, so the jobs/)).toBeVisible();
  await page.getByRole("link", { name: "Scan health" }).click(); await expect(page.getByRole("heading", { name: "All scans", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Previous scan" }).click(); await page.getByRole("link", { name: "Jobs", exact: true }).click();
  await expect(tile(page, "Companies hiring")).toHaveText(/\d/);
});

test("says when the numbers don't add up", async ({ page }) => {
  await altered(page, (s) => { s.at(-1).checks = ["5 jobs before, plus 1 added, minus 0 removed isn't 7."]; });
  await page.goto(JOBS);
  await expect(page.getByText(/The numbers don't add up\. 5 jobs before/)).toBeVisible(); await expect(page.getByText("Needs a look").first()).toBeVisible();
});

test("one scan's missing numbers can be retried while the rest shows", async ({ page }) => {
  let down = true;
  await page.route(/scans\/\d{4}-.*\.json/, (r) => (down ? r.fulfill({ status: 503 }) : r.continue()));
  await page.goto(JOBS);
  await expect(page.getByText("Some of this scan's numbers didn't load.")).toBeVisible(); await expect(tile(page, "Jobs on the site").first()).toHaveText(/\d/);
  down = false; await page.getByRole("button", { name: "Try again" }).click();
  await expect(tile(page, "Companies hiring")).toHaveText(/\d/); await expect(page.getByText("Some of this scan's numbers didn't load.")).toHaveCount(0);
});

test("a scan with only its headline numbers, or with odd contents, still opens", async ({ page }) => {
  await altered(page, (s) => { const { id, at, published, jobsAfter } = s.at(-1); s[s.length - 1] = { id, at, published, jobsAfter }; s[s.length - 2].sources = "damaged"; });
  await page.goto(`${HOME}#/health`);
  await expect(page.getByRole("heading", { name: "Latest scan" }).or(page.getByRole("heading", { name: "The daily scan is overdue" }))).toBeVisible();
  await expect(page.getByRole("heading", { name: "All scans", exact: true })).toBeVisible();
});

test("without any data it says so, and that the jobs are fine", async ({ page }) => {
  let down = true;
  await page.route(INDEX, (r) => (down ? r.fulfill({ status: 404 }) : r.continue()));
  await page.goto(JOBS);
  await expect(page.getByText("The dashboard's data is missing")).toBeVisible();
  down = false; await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible();
});

/* ---------- the daily report ---------- */
const report = (page: Page) => page.getByRole("article", { name: "Daily report" });
const PICK = { title: "Product Security Engineer", company: "Rapyuta Robotics", places: [{ cc: "JP", name: "Tokyo" }], visa: "stated", posted: "2026-12-30", url: "https://jobs.example.com/1" };
/** Gives the newest scan a list of new jobs, whatever the real one has. */
const withPicks = (page: Page, picks: object[]) => page.route(/scans\/\d{4}-.*\.json/, async (r) => r.fulfill({ json: { ...(await (await r.fetch()).json()), picks } }));

test("the report shows every part, in both themes, without scrolling sideways", async ({ page }) => {
  await withPicks(page, [PICK, { ...PICK, url: "https://jobs.example.com/2", visa: "sponsor", title: "Averyveryverylongtitlewithoutanyspaces".repeat(4), places: ["DE", "FR", "GB", "US", "JP"].map((cc) => ({ cc, name: "" })) }]);
  for (const width of [page.viewportSize()!.width, 360]) {
    await page.setViewportSize({ width, height: 800 }); await page.goto(HOME); await page.reload();
    for (const p of ["The numbers", "Problems", "New jobs worth a look"]) await expect(report(page).getByRole("heading", { name: p, exact: true })).toBeVisible();
    await expect(report(page).getByRole("link", { name: PICK.title })).toHaveAttribute("href", PICK.url); await expect(report(page).getByText("and 2 more", { exact: false })).toBeVisible();
    await expect(page.getByText("This part couldn't be shown")).toHaveCount(0); await expect(page.getByRole("group", { name: "Time range" })).toHaveCount(0);
    expect(await page.evaluate(() => { const m = document.querySelector("main")!; return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth]; })).toEqual([0, 0]);
  }
  await page.getByRole("button", { name: /^Use (dark|light) theme/ }).click(); await expect(report(page).getByRole("heading", { name: "The numbers" })).toBeVisible();
});

test("the report of an earlier scan opens with the arrow, and doesn't ask for anything", async ({ page }) => {
  await page.goto(HOME); const asks = page.getByText("Do you need to do anything?");
  await expect(asks).toBeVisible(); const jobs = await report(page).locator("dd").first().innerText();
  await page.getByRole("button", { name: "Previous scan" }).click(); await expect(asks).toHaveCount(0); await expect(report(page).locator("dd").first()).not.toHaveText(jobs);
  await page.reload(); await expect(asks).toHaveCount(0); await page.getByRole("button", { name: "Latest" }).click(); await expect(asks).toBeVisible();
});

test("the report's link opens the jobs with good visa signs", async ({ page }) => {
  await withPicks(page, []); await page.goto(HOME);
  await expect(report(page).getByText(/^No new job matched this time/)).toBeVisible();
  await report(page).getByRole("link", { name: "See all jobs with these visa signs" }).click();
  await expect(page.getByText(/^[\d,]+ jobs$/).first()).toBeVisible(); expect(page.url()).toContain("visa=stated,sponsor");
});

test("the report says what to do after a failed and an overdue scan", async ({ page }) => {
  await altered(page, (s) => [...s, { id: "9-1", at: new Date().toISOString(), published: false, full: false, stopped: "x", jobsBefore: 0, jobsAfter: 0, companies: 0, sources: [], missing: [], notes: [], reasons: [{ key: "stopped", text: "Nothing was published: this step failed: prepare" }] }]);
  await page.goto(HOME);
  await expect(report(page).getByRole("heading", { name: "The scan failed, so nothing new was published" })).toBeVisible(); await expect(report(page).getByText(/It still has the [\d,]+ jobs from/)).toBeVisible();
  await expect(report(page).getByText("this step failed: prepare")).toBeVisible(); await expect(report(page).getByRole("link", { name: "Start a scan on GitHub" })).toHaveAttribute("href", /daily\.yml$/);
  await page.unroute(INDEX); await altered(page, (s) => { const by = Date.now() - 40 * 36e5 - +new Date(s.at(-1).at); for (const x of s) { x.at = new Date(+new Date(x.at) + by).toISOString(); if (x.start) x.start = new Date(+new Date(x.start) + by).toISOString(); } });
  await page.reload(); await expect(report(page).getByRole("heading", { name: "The daily scan is overdue" })).toBeVisible(); await expect(report(page).getByRole("heading", { name: "Do you need to do anything? Yes." })).toBeVisible();
});

test("the report copes with missing data", async ({ page }) => {
  let down = true;
  await page.route(/scans\/\d{4}-.*\.json/, (r) => (down ? r.fulfill({ status: 503 }) : r.continue()));
  await page.goto(HOME); await expect(page.getByText("Some of this scan's numbers didn't load.")).toBeVisible(); await expect(report(page).locator("dd").first()).toHaveText(/\d/);
  down = false; await page.getByRole("button", { name: "Try again" }).click(); await expect(page.getByText("Some of this scan's numbers didn't load.")).toHaveCount(0);
  await altered(page, (s) => { const { id, at, published, jobsAfter } = s.at(-1); s[s.length - 1] = { id, at, published, jobsAfter }; });
  await page.reload(); await expect(report(page).getByText("This scan is from before new jobs were listed here.")).toBeVisible(); await expect(page.getByText("This part couldn't be shown")).toHaveCount(0);
});
