import { describe, expect, it } from "vitest";
import { usableCompanies, usableJobs, yearsIn } from "../web/src/lib.ts";

const job = { id: "a", title: "Dev", company: "Acme", places: [{ cc: "DE" }], tech: [], visa: { s: "unknown" } };
describe("data the pages can't show", () => {
  it("is left out, and the rest is kept", () => {
    expect(usableJobs([job, null, {}, { ...job, id: "b", places: [] }, { ...job, id: "c", visa: undefined }, { ...job, id: "d", visa: { s: "new-label" } }, { ...job, id: "e", tech: null }]).map((j) => j.id)).toEqual(["a"]);
    expect(usableCompanies([{ id: "x", name: "X", countries: [], roles: [], tech: [], evidence: [] }, { id: "y", name: "Y" }, null]).map((c) => c.id)).toEqual(["x"]);
  });
  it("shows a job once when two files have it", () => { expect(usableJobs([job, { ...job }])).toHaveLength(1); });
  it("counts as a failed download when it isn't a list", () => { expect(() => usableJobs({ error: 1 })).toThrow(); expect(() => usableCompanies(null)).toThrow(); });
});
it("reads years only when they make sense", () => {
  for (const [v, want] of [["3", 3], [0, 0], ["0", 0], ["15", 15], ["16", null], ["-1", null], ["abc", null], ["", null], ["2.5", null], [NaN, null], [null, null], [[3], null]] as const) expect(yearsIn(v), String(v)).toBe(want);
});
