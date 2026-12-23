import { expect, test } from "vitest";
import type { Job } from "../web/src/lib.ts";
import { hasPrefs, NO_PREFS, score } from "../web/src/score.ts";

const today = new Date().toISOString().slice(0, 10);
const job = (x: Partial<Job> = {}): Job => ({ id: "1", title: "Engineer", company: "A", cid: "a", src: "lever", places: [{ cc: "DE", name: "Berlin" }], role: "backend", seniority: "mid", remote: false, firstSeen: today, url: "", visa: { s: "unknown" }, tech: ["Python", "Go"], read: true, ...x });
const p = { roles: ["backend" as const], years: 3, countries: ["DE"], skills: ["Python"] };

test("nothing is assumed about the person", () => { expect(hasPrefs(NO_PREFS)).toBe(false); expect(hasPrefs({ ...NO_PREFS, years: 0 })).toBe(true); });
test("a fit beats a miss and says why", () => {
  const good = score(job({ exp: { min: 2, e: "" }, visa: { s: "stated" } }), p);
  expect(good.why).toEqual(expect.arrayContaining(["Backend", "asks 2+ years", "visa in ad", "Germany", "Python"]));
  expect(good.points).toBeGreaterThan(score(job({ role: "qa", places: [{ cc: "FR", name: "" }] }), p).points);
});
test("asking for too many years, or refusing visas, pushes a job down", () => {
  const base = score(job(), p).points;
  expect(score(job({ exp: { min: 8, e: "" } }), p).points).toBeLessThan(base);
  expect(score(job({ seniority: "lead" }), p).points).toBeLessThan(base);
  expect(score(job({ visa: { s: "none" } }), p).points).toBeLessThan(base);
});
test("experience is ignored until the person sets it", () => { expect(score(job({ exp: { min: 9, e: "" } }), { ...p, years: null }).points).toBe(score(job(), { ...p, years: null }).points); });
