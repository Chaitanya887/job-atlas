import { expect, test, type Page } from "@playwright/test";

const count = async (page: Page, noun: string) => Number((await page.getByText(new RegExp(`^[\\d,]+ ${noun}$`)).first().innerText()).replace(/\D/g, ""));
const phone = (page: Page) => (page.viewportSize()?.width ?? 0) < 900;
async function filter(page: Page, label: RegExp) {
  if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
  await page.locator("label").filter({ hasText: label }).first().click();
  if (phone(page)) await page.getByRole("button", { name: /^Show / }).click();
}
/** Opens the filters and a continent, does something there, and closes the filters again. */
async function inContinent(page: Page, name: string, act: () => Promise<void>) {
  if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
  const arrow = page.getByRole("button", { name: `Countries in ${name}` });
  if ((await arrow.getAttribute("aria-expanded")) === "false") await arrow.click();
  await act();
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
  await inContinent(page, "Europe", () => page.getByRole("group", { name: "Europe" }).locator("label").filter({ hasText: /^Germany/ }).click());
  await expect(page).toHaveURL(/country=DE/);
  const both = await count(page, "jobs");
  expect(both).toBeLessThan(visa);
  await page.reload();
  await expect.poll(() => count(page, "jobs")).toBe(both);
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect.poll(() => count(page, "jobs")).toBe(all);
});

test("hides jobs that need another language until asked", async ({ page }) => {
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
});

const flip = async (page: Page, name: RegExp) => {
  if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
  await page.locator("label").filter({ has: page.getByRole("switch", { name }) }).click();
  if (phone(page)) await page.getByRole("button", { name: /^Show / }).click();
};

for (const list of ["jobs", "companies"]) test(`picks a whole continent in ${list}, or some of its countries`, async ({ page }) => {
  const us: string[] = [];
  page.on("request", (r) => { if (/united-states/.test(r.url())) us.push(r.url()); });
  await page.goto(`./#/${list}`);
  const all = await count(page, list);
  const box = page.getByRole("checkbox", { name: /^Europe/ }), tick = page.locator("label").filter({ hasText: /^Europe/ });
  const countries = page.getByRole("group", { name: "Europe", exact: true });
  if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(countries).toBeHidden();
  const shown = Number((await tick.innerText()).replace(/\D/g, ""));
  await tick.click();
  await expect(box).toBeChecked();
  await expect(page).toHaveURL(/country=[^&]*DE/);
  expect(new URL(page.url().replace("#/", "")).searchParams.get("country")).not.toMatch(/US|JP|RM/);
  if (phone(page)) await page.getByRole("button", { name: /^Show / }).click();
  await expect.poll(() => count(page, list)).toBe(shown); // a job in five countries counts once
  await inContinent(page, "Europe", async () => {
    await countries.locator("label").filter({ hasText: /^Germany/ }).click();
    expect(await box.evaluate((e: HTMLInputElement) => e.indeterminate)).toBe(true);
    await expect(page).not.toHaveURL(/country=[^&]*DE/);
    await box.focus(); await page.keyboard.press("Space"); // the rest again
    await expect(box).toBeChecked();
    await page.keyboard.press("Space");
    await expect(box).not.toBeChecked();
    await page.getByRole("textbox", { name: /^Find in/ }).fill("viet");
    await expect(page.getByRole("checkbox", { name: /^Vietnam/ })).toBeAttached();
    await expect(tick).toHaveCount(0);
    await page.getByRole("textbox", { name: /^Find in/ }).fill("");
  });
  await expect(page).not.toHaveURL(/country=/);
  await expect.poll(() => count(page, list)).toBe(all);
  expect(us).toEqual([]);
});

test("picking North America downloads the US jobs", async ({ page }) => {
  await page.goto("./#/jobs");
  await count(page, "jobs");
  const file = page.waitForRequest(/united-states/);
  await filter(page, /^North America/);
  await file;
  await expect(page).toHaveURL(/country=US/);
  await expect.poll(() => count(page, "jobs")).toBeGreaterThan(0);
});

test("one age filter, from a day to any age, starting at three months", async ({ page }) => {
  await page.goto("./#/jobs?group=off");
  const start = await count(page, "jobs"), seen: number[] = [];
  const choose = async (name: string) => {
    if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
    const b = page.getByRole("group", { name: "Posted within" }).getByRole("button", { name, exact: true });
    await b.click(); await expect(b).toHaveAttribute("aria-pressed", "true");
    if (phone(page)) await page.getByRole("button", { name: /^Show / }).click();
    return count(page, "jobs");
  };
  for (const name of ["24 hours", "1 week", "2 weeks", "1 month", "2 months", "3 months", "Any age"]) seen.push(await choose(name));
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  expect(seen[5]).toBe(start); expect(seen[6]).toBeGreaterThan(start);
  await expect(page).toHaveURL(/days=any/);
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect(page).not.toHaveURL(/days=/);
});

test("US jobs come with the US as a country, not with a switch", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (/united-states|companies-us/.test(r.url())) asked.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem("ja.us", "1")); // left over from the old switch
  await page.goto("./#/jobs");
  const before = await count(page, "jobs");
  expect(asked).toEqual([]);
  const tickUS = () => inContinent(page, "North America", () => page.locator("label").filter({ hasText: /^United States/ }).click());
  await expect(page.getByRole("switch", { name: /US jobs/ })).toHaveCount(0);
  await tickUS();
  await expect(page).toHaveURL(/country=US/);
  await expect.poll(() => count(page, "jobs"), { timeout: 30_000 }).toBeGreaterThan(before / 2);
  expect(asked.length).toBeGreaterThan(0);
  await tickUS();
  await expect.poll(() => count(page, "jobs")).toBe(before);
});

test("a saved US job shows in your own list", async ({ page }) => {
  await page.goto("./#/jobs?country=US");
  await page.getByRole("row").nth(phone(page) ? 0 : 1).getByRole("button").first().click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto("./#/jobs?view=saved"); await page.reload();
  await expect(page.getByText(/^1 jobs$/)).toBeVisible({ timeout: 30_000 });
});

test("doesn't show a US number before its jobs are loaded", async ({ page }) => {
  await page.goto("./#/jobs");
  await count(page, "jobs");
  await inContinent(page, "North America", async () => {
    await expect(page.locator("label").filter({ hasText: /^United States/ })).toHaveText(/not loaded/);
    await expect(page.locator("label").filter({ hasText: /^North America/ })).toHaveText(/North America[\d,]+\+$/);
  });
  await page.goto("./#/jobs?country=US"); await page.reload();
  await inContinent(page, "North America", async () => { await expect(page.locator("label").filter({ hasText: /^United States/ })).toHaveText(/United States[\d,]+$/, { timeout: 30_000 }); });
});

test("hides paid online tasks until asked, and says what they are", async ({ page }) => {
  await page.goto("./#/jobs?group=off");
  const before = await count(page, "jobs");
  await flip(page, /Show paid online tasks/);
  await expect(page).toHaveURL(/tasks=1/);
  await expect.poll(() => count(page, "jobs")).toBeGreaterThan(before);
  await page.goto("./#/jobs?group=off&tasks=1&q=AI%20Trainer%20Freelance");
  await page.getByRole("button", { name: /AI Trainer/ }).first().click();
  await expect(page.getByText(/looks like a paid online task/)).toBeVisible();
});

test("shows remote jobs open to India, and the unclear ones only when asked", async ({ page }) => {
  await page.goto("./#/jobs");
  await page.getByRole("button", { name: /^Remote from India/ }).click();
  await expect(page).toHaveURL(/view=india/);
  const sure = await count(page, "jobs");
  expect(sure).toBeGreaterThan(0);
  await flip(page, /Show jobs that don't say/);
  await expect(page).toHaveURL(/unstated=1/);
  await expect.poll(() => count(page, "jobs")).toBeGreaterThan(sure);
});

test("hides jobs that ask for more years than you have", async ({ page }) => {
  await page.goto("./#/jobs");
  const all = await count(page, "jobs");
  if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("slider", { name: /Your experience/ }).fill("2");
  await expect(page.getByText(/^Hiding [\d,]+ that ask for more/)).toBeVisible();
  if (phone(page)) await page.getByRole("button", { name: /^Show / }).click();
  await expect(page).toHaveURL(/exp=2/);
  await expect.poll(() => count(page, "jobs")).toBeLessThan(all);
});

test("links to other job sites for the chosen country, with the search filled in", async ({ page }) => {
  await page.goto("./#/jobs?country=AU&q=data%20engineer");
  await expect(page.getByRole("link", { name: "Seek", exact: true })).toHaveAttribute("href", "https://www.seek.com.au/data-engineer-jobs");
  await page.goto("./#/jobs?country=NZ"); await page.reload();
  await expect(page.getByRole("link", { name: "Check a company" })).toBeVisible();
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
  await expect(box.getByRole("link", { name: /^View (and apply|on )/ })).toHaveAttribute("href", /^https?:/);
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
  for (const r of ["Europe", "Asia", "Australia & New Zealand", "North America", "Africa"]) await expect(page.getByRole("heading", { name: r, exact: true })).toBeVisible();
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

test("shows one row per company and opens the rest on request", async ({ page }) => {
  await page.goto("./#/jobs");
  const rows = async () => Number(await page.getByRole("table").getAttribute("aria-rowcount"));
  await count(page, "jobs");
  const before = await rows();
  expect(before).toBeLessThan(await count(page, "jobs"));
  const more = page.getByRole("button", { name: /^\+ [\d,]+ more$/ }).first();
  const extra = Number((await more.innerText()).replace(/\D/g, ""));
  await more.click();
  await expect.poll(rows).toBe(before + extra);
  await expect(page).not.toHaveURL(/job=/);
  await page.getByRole("button", { name: "Show one" }).first().click();
  await expect.poll(rows).toBe(before);
});

test("ranks by what suits you, explains why, and can be reset", async ({ page }) => {
  await page.goto("./#/jobs");
  const all = await count(page, "jobs");
  const best = page.getByRole("button", { name: "Best for you", exact: true });
  await best.click();
  const panel = page.getByRole("dialog");
  await panel.locator("label").filter({ hasText: /^Backend/ }).click();
  await panel.getByRole("slider", { name: /Your experience/ }).fill("3");
  await panel.getByLabel("Find in Skills you have").fill("python");
  await panel.locator("label").filter({ hasText: /^Python/ }).first().click();
  await panel.getByRole("button", { name: "Show jobs" }).click();
  await expect(best).toHaveAttribute("aria-pressed", "true");
  const top = page.getByRole("row").nth(phone(page) ? 0 : 1);
  await expect(top).toContainText(/Backend/); await expect(top).toContainText(/Python/);
  expect(await count(page, "jobs")).toBe(all); // ranking never hides anything
  await page.reload();
  await expect(best).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Edit what suits you" }).click();
  await panel.getByRole("button", { name: "Reset" }).click();
  await panel.getByRole("button", { name: "Show jobs" }).click();
  await expect(best).toHaveAttribute("aria-pressed", "false");
});

test("shows when the jobs were last updated, and says so when a scan is overdue", async ({ page }) => {
  let hours = 5;
  await page.route(/\/meta\.json/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), updatedAt: new Date(Date.now() - hours * 36e5).toISOString() } }); });
  await page.goto("./#/jobs");
  const shown = page.locator("a:visible").filter({ hasText: /^Updated \d{1,2} \w+ \d{4}, \d{1,2}:\d\d [ap]m/ });
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveAttribute("href", /actions\/workflows\/daily\.yml$/);
  await expect(shown).not.toContainText("overdue");
  hours = 33;
  await page.reload();
  await expect(shown).toContainText("(scan overdue)");
});

test("every heading keeps switching direction, however often it is clicked", async ({ page }) => {
  test.skip(phone(page), "headers are desktop only");
  for (const [p, names] of [["jobs", ["Posted", "Job", "Location", "Visa"]], ["companies", ["Open jobs", "Company", "Hiring in", "Visa evidence", "New this week", "Gem score"]]] as const) {
    await page.goto(`./#/${p}`);
    await count(page, p);
    for (const name of names) {
      const head = page.getByRole("columnheader", { name });
      await head.getByRole("button").click();
      let was = await head.getAttribute("aria-sort");
      for (let i = 0; i < 4; i++) {
        await head.getByRole("button").click();
        const now = was === "ascending" ? "descending" : "ascending";
        await expect(head).toHaveAttribute("aria-sort", now);
        was = now;
      }
    }
  }
});

test("the menu and the Back button also change the search", async ({ page }) => {
  for (const [p, name] of [["jobs", "Jobs"], ["companies", "Companies"]] as const) {
    await page.goto(`./#/${p}`);
    const all = await count(page, p), box = page.getByRole("textbox", { name: /^Search/ });
    await box.fill("engineer berlin".slice(0, p === "jobs" ? 15 : 8));
    await expect(page).toHaveURL(/q=engineer/);
    await expect.poll(() => count(page, p)).toBeLessThan(all);
    await page.getByRole("link", { name, exact: true }).click();
    await expect(box).toHaveValue("");
    await expect.poll(() => count(page, p)).toBe(all);
    await page.goBack();
    await expect(box).toHaveValue(/^engineer/);
  }
});

test("your own lists don't offer switches that do nothing there", async ({ page }) => {
  await page.goto("./#/jobs?view=saved");
  if (phone(page)) await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(page.getByText(/^Your own lists show every job/)).toBeVisible();
  await expect(page.getByRole("group", { name: "Posted within" })).toHaveCount(0);
});

test("lists companies with nothing open, below the ones that are hiring", async ({ page }) => {
  await page.goto("./#/companies");
  const all = await count(page, "companies");
  await flip(page, /^Hiring now/);
  await expect(page).toHaveURL(/hiring=1/);
  await expect.poll(() => count(page, "companies")).toBeLessThan(all);
  expect(await count(page, "companies")).toBeGreaterThan(1000);
  await page.goto("./#/companies?size=z");
  await expect.poll(() => count(page, "companies")).toBeLessThan(all);
  await page.getByRole("row").nth(phone(page) ? 0 : 1).getByRole("button").first().click();
  await expect(page.getByText("No matching tech jobs open today")).toBeVisible();
  await expect(page.getByRole("link", { name: "Careers page" })).toHaveAttribute("href", /^https?:/);
});

test("a company hiring only in the US says so, and shows its jobs on request", async ({ page }) => {
  const res = await page.request.get("./data/companies-us.json"), list = (await res.json()) as { id: string; us: number }[];
  await page.goto(`./#/company/${encodeURIComponent(list[0]!.id)}`);
  await page.getByRole("button", { name: "Show US jobs" }).click();
  await expect(page.getByRole("heading", { name: /^[\d,]+ open tech jobs?$/ })).toBeVisible();
  await page.locator("a[href*='job=']").first().click();
  await expect(page.getByRole("link", { name: /^View / }).first()).toBeVisible(); // the job opens, though US jobs are off by default
});

test("a company we can't read is listed with a link to its own site", async ({ page }) => {
  await page.goto("./#/companies?q=shopify&size=x");
  await page.getByRole("row").filter({ has: page.getByRole("button", { name: "Shopify", exact: true }) }).getByRole("button").first().click();
  await expect(page.getByRole("heading", { name: "Its jobs aren't listed here" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Careers page" })).toHaveAttribute("href", "https://www.shopify.com/careers");
});
