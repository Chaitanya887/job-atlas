import { describe, expect, it } from "vitest";
import { classifyExperience } from "../scraper/classify/experience.ts";
import { classifyLocations } from "../scraper/classify/location.ts";
import { classifyRemote } from "../scraper/classify/remote.ts";

const rem = (location: string, text = "") => classifyRemote(location, classifyLocations([{ text: location }], true), text);
describe("who may take a remote job", () => {
  it.each([
    ["Remote - US", "", "limited"], ["Remote, Europe", "", "limited"], ["Remote - EMEA", "", "limited"], ["Remote - APAC", "", "asia"], ["Remote, India", "", "india"], ["Worldwide", "", "worldwide"], ["Remote", "", "unstated"],
    ["Remote", "You can work from anywhere in the world.", "worldwide"], ["Remote", "This is a fully remote, worldwide position.", "worldwide"], ["Remote", "We hire people from anywhere.", "worldwide"],
    ["Remote", "Enjoy working from anywhere for 4 weeks per year.", "unstated"], ["Remote", "Location: Remote.", "unstated"], ["Remote", "Our customers are worldwide.", "unstated"], ["Remote", "We are a global remote company.", "unstated"],
    ["Remote", "Remote (US only)", "limited"], ["Remote", "Candidates must be based in the United States.", "limited"], ["Remote", "Work from anywhere in Europe.", "limited"], ["Remote", "You must be authorized to work in the United States.", "limited"],
    ["Remote", "Open to candidates based in India or Singapore.", "india"], ["Remote", "Applicants should be located in EMEA or APAC.", "asia"], ["Worldwide", "You must be located in Canada.", "limited"],
  ])("%s + %s -> %s", (l, t, s) => expect(rem(l, t).s).toBe(s));
  it("says where and which hours", () => {
    expect(rem("Remote", "Candidates must be located in Canada or Mexico.").w).toBe("Canada, Mexico");
    expect(rem("Worldwide", "You need 4 hours of overlap with CET.").tz).toMatch(/CET/);
  });
});

describe("years of experience", () => {
  it.each([
    ["3+ years of experience with Python.", 3, undefined], ["5-8 years of professional experience", 5, 8], ["At least five years of experience as an engineer", 5, undefined], ["Minimum 2 years' experience in backend development", 2, undefined],
    ["Three (3) or more years working with Java", 3, undefined], ["Mindestens 3 Jahre Berufserfahrung in der Softwareentwicklung", 3, undefined], ["3 ans d'expérience minimum", 3, undefined], ["実務経験3年以上", 3, undefined],
    ["5+ years of experience in software\n2+ years of experience with Go", 5, undefined], ["BSc with 5 years or MSc with 3 years of experience", 3, undefined], ["2 to 4 yrs experience", 2, 4], ["10+ years in data engineering or analytics, including 4+ years leading teams", 10, undefined], ["Degree or similar field of study, plus 1-4 years of professional experience", 1, 4], ["4 à 6 ans d'expérience en DevOps ou SRE, dont au moins 2 ans sur Azure.", 4, 6], ["1.5 years of experience", 1.5, undefined],
  ])("%s", (t, min, max) => expect(classifyExperience(t)).toMatchObject({ min, ...(max && { max }) }));
  it.each([
    "We have 20 years of experience in the industry.", "Over the past 10 years we have built great software.", "You must be 18 years old to work with us.", "A 2 year contract working with our team.", "Our team brings 15 years of experience.",
    "Nice to have\n5 years of experience with Rust", "4 years of vesting", "Experience with Java.", "Con nuestros más de 20 años de experiencia, hemos ayudado a empresas.", "Founded by Ari, a serial entrepreneur with over 20 years of experience", "Founded 12 years ago, building software.", "With over 25 years of experience, Acme is a leader.",
  ])("ignores: %s", (t) => expect(classifyExperience(t)).toBeUndefined());
});
