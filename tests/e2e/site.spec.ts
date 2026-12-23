import { expect, test, type Page } from "@playwright/test";

const count = async (page: Page, noun: string) => Number((await page.getByText(new RegExp(`^[\\d,]+ ${noun}$`)).first().innerText()).replace(/\D/g, ""));
const phone = (page: Page) => (page.viewportSize()?.width ?? 0) < 900;
async function filter(page: Page, label: RegExp) {
  if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
  await page.locator("label").filter({ hasText: label }).first().click();
  if (phone(page)) await page.getByRole("button", { name: /^Show / }).click();
}
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  (page as any).errors = errors;
  await page.route(/icons\.duckduckgo\.com/, (r) => r.abort());
});
test.afterEach(({ page }) => { expect((page as any).errors).toEqual([]); });

test("filters jobs by visa label and country, and keeps them in the address", async ({ page }) => {
  await page.goto("./#/jobs");
  const all = await count(page, "jobs");
  expect(all).toBeGreaterThan(1000);
  await filter(page, /^Visa in ad/);
  await expect(page).toHaveURL(/visa=stated/);
  const visa = await count(page, "jobs");
  expect(visa).toBeGreaterThan(0); expect(visa).toBeLessThan(all);
  await filter(page, /^Germany/);
  await expect(page).toHaveURL(/country=DE/);
  const both = await count(page, "jobs");
  expect(both).toBeLessThan(visa);
  await page.reload();
  await expect.poll(() => count(page, "jobs")).toBe(both);
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect.poll(() => count(page, "jobs")).toBe(all);
});

test("hides jobs that need another language until asked, and can hide old ads", async ({ page }) => {
  await page.goto("./#/jobs");
  const start = await count(page, "jobs");
  const flip = async (name: RegExp) => {
    if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
    await page.locator("label").filter({ has: page.getByRole("switch", { name }) }).click();
    if (phone(page)) await page.getByRole("button", { name: /^Show / }).click();
  };
  await flip(/English is enough/);
  await expect(page).toHaveURL(/lang=any/);
  await expect.poll(() => count(page, "jobs")).toBeGreaterThan(start);
  const all = await count(page, "jobs");
  await flip(/Hide old ads/);
  await expect(page).toHaveURL(/fresh=1/);
  await expect.poll(() => count(page, "jobs")).toBeLessThan(all);
});

test("searches", async ({ page }) => {
  await page.goto("./#/jobs");
  const all = await count(page, "jobs");
  await page.getByLabel("Search title, company, skill or city").fill("python berlin");
  await expect.poll(() => count(page, "jobs")).toBeLessThan(all / 5);
  expect(await count(page, "jobs")).toBeGreaterThan(0);
  await page.getByLabel("Search title, company, skill or city").fill("zzzzqqqq");
  await expect(page.getByText("No jobs match")).toBeVisible();
});

test("opens a job, saves it, and remembers it", async ({ page }) => {
  await page.goto("./#/jobs");
  await page.getByRole("row").filter({ has: page.getByRole("button") }).nth(phone(page) ? 0 : 1).getByRole("button").first().click();
  const box = phone(page) ? page.getByRole("dialog") : page.getByLabel("Job details");
  await expect(box.getByRole("link", { name: "View and apply" })).toHaveAttribute("href", /^https?:/);
  await box.getByRole("button", { name: "Save", exact: true }).click();
  await box.getByRole("button", { name: "Mark applied" }).click();
  await page.goto("./#/jobs?view=saved"); await page.reload();
  await expect.poll(() => count(page, "jobs")).toBe(1);
  await page.goto("./#/jobs?view=applied");
  await expect.poll(() => count(page, "jobs")).toBe(1);
});

test("sorts by title both ways", async ({ page }) => {
  test.skip(phone(page), "headers are desktop only");
  await page.goto("./#/jobs");
  const first = () => page.getByRole("row").nth(1).getByRole("button").first().innerText();
  await page.getByRole("button", { name: "Job", exact: true }).click();
  await expect(page).toHaveURL(/sort=title/);
  const a = await first();
  await page.getByRole("button", { name: "Job", exact: true }).click();
  await expect(page).toHaveURL(/sort=-title/);
  expect(await first()).not.toBe(a);
});

test("shows hidden gems and a company page", async ({ page }) => {
  await page.goto("./#/companies");
  const all = await count(page, "companies");
  await page.getByRole("button", { name: "Hidden gems" }).click();
  await expect.poll(() => count(page, "companies")).toBeLessThan(all);
  await page.getByRole("row").nth(phone(page) ? 0 : 1).getByRole("button").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Careers page" })).toHaveAttribute("href", /^https?:/);
  await expect(page.getByText("Visa evidence")).toBeVisible();
});

test("coverage lists all regions and no excluded country", async ({ page }) => {
  await page.goto("./#/overview");
  for (const r of ["Nordics", "East Asia", "Southeast Asia", "Middle East"]) await expect(page.getByRole("heading", { name: r, exact: true })).toBeVisible();
  for (const c of ["India", "Bangladesh", "Sri Lanka", "Pakistan"]) await expect(page.getByRole("cell", { name: c, exact: true })).toHaveCount(0);
});

test("nothing scrolls sideways", async ({ page }) => {
  for (const p of ["jobs", "companies", "overview"]) {
    await page.goto(`./#/${p}`); await page.reload();
    await expect(page.getByRole("navigation")).toBeVisible(); await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("the page itself never scrolls, also after using a filter far down", async ({ page }) => {
  const extra = () => page.evaluate(() => ({ room: document.documentElement.scrollHeight - innerHeight, at: scrollY }));
  for (const [p, label] of [["jobs", /^Lead & above/], ["companies", /^26 or more/]] as const) {
    await page.goto(`./#/${p}`); await page.reload();
    await count(page, p);
    expect(await extra()).toEqual({ room: 0, at: 0 });
    if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
    await page.locator("label").filter({ hasText: label }).first().click();
    expect(await extra()).toEqual({ room: 0, at: 0 });
  }
});
