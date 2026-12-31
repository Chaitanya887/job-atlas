import { describe, expect, it } from "vitest";
import { continentOf, CONTINENTS, COUNTRIES } from "../shared/countries.ts";
import { countPicks, countryOptions, withContinents } from "../web/src/lib.ts";

describe("continents", () => {
  it("cover every country, and none is empty", () => {
    for (const c of COUNTRIES) expect(CONTINENTS, c.name).toContain(continentOf(c.code));
    for (const k of CONTINENTS) expect(COUNTRIES.some((c) => continentOf(c.code) === k), k).toBe(true);
    expect(continentOf("RM")).toBeUndefined();
  });
  it.each([["DE", "Europe"], ["SE", "Europe"], ["GE", "Europe"], ["JP", "Asia"], ["AE", "Asia"], ["TR", "Asia"], ["EG", "Africa"], ["ZA", "Africa"], ["AU", "Australia & New Zealand"], ["US", "North America"], ["CA", "North America"]])("%s is in %s", (c, k) => expect(continentOf(c)).toBe(k));
  it("count a job in several countries once", () => { expect(withContinents(["DE", "FR", "JP", "RM"]).sort()).toEqual(["Asia", "DE", "Europe", "FR", "JP", "RM"]); });
  it("list the busiest country first", () => { expect(countryOptions(["FR", "DE", "FR"], { FR: 1, DE: 2 }).options.map((o) => o.value)).toEqual(["DE", "FR"]); });
  it("count as one choice when picked whole", () => {
    const { options } = countryOptions(["DE", "FR", "JP", "SG"], {});
    expect(countPicks(["DE", "FR", "JP"], options)).toBe(2);
    expect(countPicks([], options)).toBe(0);
  });
});
