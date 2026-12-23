import { describe, expect, it } from "vitest";
import { resolveCompanies } from "../scraper/identity.ts";

const group = (...xs: [string, number, string?][]) => { const who = resolveCompanies(xs.map(([name, jobs, website]) => ({ name, jobs, website }))); return xs.map(([n]) => who(n)); };
const same = (...xs: Parameters<typeof group>) => { const g = group(...xs); expect(new Set(g.map((x) => x.id)).size).toBe(1); return g[0]!.name; };
const apart = (...xs: Parameters<typeof group>) => expect(new Set(group(...xs).map((x) => x.id)).size).toBe(xs.length);

describe("one company, one entry", () => {
  it("joins spellings, suffixes and slugs", () => {
    expect(same(["Back Market", 12], ["Backmarket", 1])).toBe("Back Market");
    expect(same(["Agilerobotsse", 2], ["Agile Robots SE", 24])).toBe("Agile Robots SE");
    expect(same(["wizinc", 1], ["Wiz, Inc.", 20])).toBe("Wiz, Inc.");
    expect(same(["Bjakcareer", 597], ["Bjak", 82])).toBe("Bjak");
    expect(same(["Iwoca.co.uk", 15], ["iwoca", 2])).toBe("iwoca");
    same(["Mercari", 3], ["Mercari, inc.", 9]);
  });
  it("joins country offices that share a website", () => {
    const w = "https://bearingpoint.com";
    expect(same(["BearingPoint Romania", 15, w], ["BearingPoint Austria", 9, w], ["BearingPoint", 1])).toBe("BearingPoint");
    expect(same(["CoreWeave Europe", 29, "https://coreweave.com"], ["CoreWeave", 1, "https://coreweave.com"], ["Coreweaveu", 9, "https://coreweave.com"])).toBe("CoreWeave");
    same(["Optiver", 29, "https://optiver.com"], ["Optiverus", 2, "https://optiver.com"]);
  });
  it("keeps different companies apart", () => {
    apart(["Proton", 30], ["Proton.ai", 2]);
    apart(["Sword Group", 15], ["Sword", 1]);
    apart(["Alpha Bank", 1, "https://a.com"], ["Beta Bank", 1, "https://a.com"]);
    apart(["Sunday GmbH", 3], ["Sunday Natural", 5, "https://sunday.de"]);
    apart(["Harmonic", 3], ["Harmonic Security Inc", 5, "https://harmonic.security"]);
    apart(["Kraken.com", 9, "https://kraken.com"], ["Krakentech", 5, "https://kraken.com"]);
    apart(["Scale AI", 1], ["Scale", 1]);
  });
});
