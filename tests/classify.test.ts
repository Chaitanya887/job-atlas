import { describe, expect, it } from "vitest";
import { classifyLocations } from "../scraper/classify/location.ts";
import { classifyRole, classifySeniority, isLooseLead, isPaidTask, leadsTech } from "../scraper/classify/role.ts";
import { htmlToText, looseName, normName } from "../scraper/classify/text.ts";
import { findWebsite, nameFromText } from "../scraper/classify/company.ts";
import { classifyVisa, recheckVisa } from "../scraper/classify/visa.ts";
import { COUNTRIES } from "../shared/countries.ts";

const loc = (text: string, countryCode?: string) => classifyLocations([{ text, countryCode }]).map((p) => p.cc).join(",");

describe("countries", () => {
  it("has the 70 agreed countries and none of the excluded ones", () => {
    expect(COUNTRIES).toHaveLength(70);
    expect(COUNTRIES.map((c) => c.code)).toEqual(expect.not.arrayContaining(["IN", "BD", "LK", "PK", "NP", "RU"]));
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(70);
  });
});

describe("location", () => {
  it.each([
    ["Berlin, Germany", "DE"], ["Berlin, DE", "DE"], ["Tel Aviv, IL", "IL"], ["München", "DE"], ["Kraków", "PL"],
    ["London", "GB"], ["Belfast, Northern Ireland", "GB"], ["東京都渋谷区", "JP"], ["Hong Kong, China", "HK"], ["Taipei, Taiwan, China", "TW"],
    ["Ho Chi Minh City, Vietnam", "VN"], ["Dubai", "AE"], ["Tbilisi, Georgia", "GE"], ["Remote - Europe", "RM"], ["Remote, EMEA", "RM"],
    ["Paris, France; Bengaluru, India", "FR"], ["London or New York", "GB,US"], ["New York, London", "GB,US"], ["Warsaw, PL", "PL"], ["Israel, Yokneam", "IL"],
    ["Cape Town, South Africa", "ZA"], ["Johannesburg, Gauteng", "ZA"], ["Cape Town, WC", "ZA"], ["Johannesburg, SA", "ZA"], ["Pretoria, ZA", "ZA"], ["Durban, KZN, South Africa", "ZA"], ["Remote - South Africa", "ZA"], ["East London, South Africa", "ZA"],
    ["Adelaide, SA", "AU"], ["Riyadh, SA", "SA"], ["London, United Kingdom; Cape Town, South Africa", "GB,ZA"],
  ])("keeps %s", (t, cc) => expect(loc(t)).toBe(cc));
  it.each([
    "Bengaluru, India", "Hyderabad", "Dhaka, Bangladesh", "Colombo, Sri Lanka", "Mumbai, IN", "Lima, PE", "Tijuana, BC",
    "Chennai, TN", "Bogota, CO", "Buenos Aires, AR", "Remote - Brazil", "Nairobi, Kenya", "HQ",
  ])("drops %s", (t) => expect(loc(t)).toBe(""));
  it.each([
    "Atlanta, Georgia", "Georgia", "Cambridge, MA", "Paris, Texas", "Birmingham, AL", "Dublin, OH", "Dublin, CA", "Vienna, VA", "Athens, GA", "Lebanon, New Hampshire", "Wilmington, DE", "Chicago, IL",
    "New York", "Remote - US", "Manchester, NH", "Melbourne, FL", "Vancouver, WA", "United States", "San Francisco", "Washington, DC", "Washington, D.C.", "Wellington, FL", "Brisbane, CA", "New York, NY 10001",
  ])("%s is in the US", (t) => expect(loc(t)).toBe("US"));
  it.each([["Hamilton, NZ", "NZ"], ["Cambridge, New Zealand", "NZ"], ["Cambridge, NZ", "NZ"], ["Auckland", "NZ"], ["Perth, WA", "AU"], ["Adelaide, SA", "AU"], ["Newcastle, NSW", "AU"], ["Richmond VIC", "AU"], ["Sydney, New South Wales, Australia", "AU"], ["Melbourne, Victoria", "AU"], ["Sydney NSW 2000", "AU"], ["Perth, Scotland", "GB"], ["Cambridge, UK", "GB"]])("%s -> %s", (t, cc) => expect(loc(t)).toBe(cc));
  it.each([
    "London, Ontario", "Hamilton, Ontario", "Toronto, ON", "Toronto, CA", "Vancouver, BC", "Vancouver, CA", "Vancouver", "Remote, Canada", "Victoria, BC", "Cambridge, ON, CA", "Toronto, ON M5V 2T6", "Toronto, CAN",
    "Montréal", "Québec", "Sydney, NS", "Regina, SK", "St. John's, NL", "Charlottetown, PE", "Fredericton, New Brunswick", "Hybrid (Burnaby, British Columbia, CA)", "Greater Toronto Area", "Halifax, NS",
  ])("%s is in Canada", (t) => expect(loc(t)).toBe("CA"));
  it.each([
    ["Ontario, CA", "US"], ["Ontario, California", "US"], ["New Brunswick, NJ", "US"], ["Vancouver, Washington", "US"], ["Waterloo, IA", "US"], ["Toronto, OH", "US"], ["San Jose, CA", "US"], ["Windsor, CT", "US"],
    ["Waterloo, Belgium", "BE"], ["London, Waterloo", "GB"], ["Halifax, UK", "GB"], ["Utrecht, NL", "NL"], ["Nitra, SK", "SK"], ["Sydney, NSW", "AU"],
    ["United States and Canada", "CA,US"], ["Remote - North America", "CA,US"], ["Toronto, ON, New York, NY", "CA,US"], ["San Francisco, CA, Toronto", "CA,US"], ["Seattle, Washington, Vancouver, British Columbia", "CA,US"], ["Berlin; Montréal", "DE,CA"],
  ])("does not mistake a Canadian name: %s -> %s", (t, cc) => expect(loc(t)).toBe(cc));
  it("names the city", () => {
    expect(classifyLocations([{ text: "London, Ontario, Canada" }])).toEqual([{ cc: "CA", name: "London" }]);
    const names = (text: string) => classifyLocations([{ text }]).map((p) => `${p.cc} ${p.name}`.trim());
    expect(names("New York, US, Canada")).toEqual(["CA", "US New York"]); expect(names("Seattle, Washington, Canada")).toEqual(["CA", "US Seattle"]);
    expect(names("Distributed, Canada, United States")).toEqual(["CA", "US"]); expect(names("Elmira, Ontario, Canada")).toEqual(["CA Elmira"]);
    expect(classifyLocations([{ text: "Hoboken, NJ, United States" }])).toEqual([{ cc: "US", name: "Hoboken" }]);
    expect(classifyLocations([{ text: "Remote, US" }])).toEqual([{ cc: "US", name: "" }]);
  });
  it("puts the US last, so jobs open elsewhere too are not stored as US jobs", () => expect(loc("Austin, TX; Berlin, Germany")).toBe("DE,US"));
  it("keeps remote jobs for India or with no place, and still drops on-site jobs in India", () => {
    const rem = (text: string, countryCode?: string) => classifyLocations([{ text, countryCode }], true);
    expect(rem("Bengaluru, India")).toEqual([{ cc: "RM", name: "India" }]);
    expect(rem("Pune", "IN")).toEqual([{ cc: "RM", name: "India" }]);
    expect(rem("Remote")).toEqual([{ cc: "RM", name: "Remote" }]); expect(rem("Anywhere")).toEqual([{ cc: "RM", name: "Worldwide" }]);
    expect(rem("Bogota, Colombia")).toEqual([]);
    expect(loc("Bengaluru, India")).toBe(""); expect(loc("Bengaluru, India (Hybrid remote)")).toBe("");
  });
  it("trusts a country code over the text", () => {
    expect(loc("Cambridge", "US")).toBe("US");
    expect(loc("Bangalore", "in")).toBe("");
    expect(loc("Somewhere", "sg")).toBe("SG");
  });
});

describe("role", () => {
  it.each([
    ["Senior Software Engineer", "software"], ["SDE II", "software"], ["Software Development Engineer, AWS", "software"], ["Full-Stack Developer (m/f/d)", "fullstack"], ["Frontend Engineer", "frontend"],
    ["React Developer", "frontend"], ["Java Developer", "backend"], ["Backend Engineer (Go)", "backend"], ["Systems Engineer", "systems"], ["Data Scientist", "data-science"],
    ["Data Engineer", "data-eng"], ["Machine Learning Engineer", "ml"], ["Site Reliability Engineer", "devops"], ["DevOps Engineer", "devops"], ["Security Engineer", "security"],
    ["iOS Engineer", "mobile"], ["Embedded Software Engineer", "embedded"], ["Engineering Manager, Payments", "management"], ["Softwareentwickler (m/w/d)", "software"],
    ["Développeur Full Stack", "fullstack"], ["バックエンドエンジニア", "backend"], ["ソフトウェアエンジニア", "software"], ["백엔드 개발자", "backend"], ["前端开发工程师", "frontend"], ["Ingeniero de Software", "software"],
    ["QA Automation Engineer", "qa"], ["QA Expert / Lead (Mobile & BLE)", "qa"], ["Software Development Manager", "management"], ["Head of Engineering", "management"], ["Software Engineer, Marketing Platform", "software"],
  ])("%s -> %s", (t, r) => expect(classifyRole(t)).toBe(r));
  it.each([
    "CNC Programmer (Mill/5-axis)", "CNC Machinist/Programmer", "CNC - Programmierer (m/w/d)", "Senior Applications Engineer - CNC - Northeast", "Lead Machinist/Programmer", "CAM Programmer (Mastercam)", "CAM-Programmierer (w/m/d)", "CMM Programmer (m/w/d)", "Laser Programmer - Operator", "Team Head Coach Senators Spring AAA Hockey Development", "Mental Health Therapist (Full-Time, Back End Day)", "Web Development Coach",
    "Sales Engineer", "Technical Recruiter", "Mechanical Engineer", "Business Developer", "Product Manager", "Account Manager", "Civil Engineer", "Security Guard",
    "Software Sales Executive", "Real Estate Developer", "Nurse", "Data Entry Clerk", "Barista", "HVAC Systems Engineer", "Business Development Manager - FMCG", "Marketplace Development Manager Spain", "QA Compliance Specialist", "Assistant Engineering Manager", "Quality Manager", "Head Of Data Protection & DPO", "Staff Supplier Quality Engineer", "Backend Retail Assistant/Runner", "Technical Product Manager",
  ])("rejects %s", (t) => expect(classifyRole(t)).toBeNull());
  it("asks the ad when a title says only technical lead", () => {
    expect(["Technical Lead", "Blast Technical Lead", "Tech Lead (m/w/d)"].map(isLooseLead)).toEqual([true, true, true]);
    expect(["Senior Java Developer / Technical Lead", "Software Engineer"].map(isLooseLead)).toEqual([false, false]);
    const road = "You will prepare drawings for highway projects and lead a team of civil engineers on site. ".repeat(4), it = "You will review code, design microservices and look after our databases and CI/CD. ".repeat(4);
    expect([leadsTech("Technical Lead", road), leadsTech("Blast Technical Lead", road), leadsTech("Technical Lead, Cleanroom Certification", road + " Knowledge of SQL is a plus.")]).toEqual([false, false, false]);
    expect([leadsTech("Technical Lead", it), leadsTech("Salesforce Technical Lead", road), leadsTech("Tech Lead", road), leadsTech("Technical Lead", "")]).toEqual([true, true, true, true]);
  });
  it.each([
    ["AI Training - Open Source CAD Research", "Prolific Academic Ltd"], ["AI Evaluation Expert: Strategy & Management Consulting", "Mindrift"], ["DevOps Lead - AI Trainer - Freelance - 8-20hrs/week - Remote", "10x Team"], ["Software Engineer, Physics (AI Task Creation)", "G2i Inc."],
    ["Backend Developer - Fully Remote | Upto $85/hr", "Mercor"], ["AI Data Specialist - Korean", "RWS"], ["Ophthalmologist, AI Expert", "Weekday AI"], ["Hindi AI Evaluation Specialist (Singaporean Dialect)", "Handshake"], ["Competitive Data Scientist (Kaggle)", "micro1"],
  ])("%s at %s is a paid task", (t, c) => expect(isPaidTask(t, c)).toBe(true));
  it.each([
    ["Senior Data Scientist", "Prolific"], ["Software Engineer, Agents", "Mercor"], ["Senior Full-Stack Software Engineer (Defense), GPS", "Scale AI"], ["Forward Deployed Engineer", "micro1"], ["Machine Learning Engineer", "Handshake"], ["AI Evaluation Specialist", "Syllo"], ["AI Evaluation Engineer", "Foodics"],
    ["Researcher, AI Evaluations", "Figma"], ["AI Data Specialist", "dell"], ["Software Engineer, AI Training and Infrastructure", "Skild AI"], ["Senior Cloud Engineer", "Weekday AI"], ["Platform Engineering Expert – SAP AI Foundation / AI Evaluation Services (Architect)", "SAP"],
  ])("%s at %s is a job", (t, c) => expect(isPaidTask(t, c)).toBe(false));
  it("reads seniority", () => {
    expect(["Senior Engineer", "Junior Dev", "Staff Engineer", "Software Intern", "Engineer"].map(classifySeniority)).toEqual(["senior", "junior", "lead", "intern", "mid"]);
  });
});

describe("visa", () => {
  it.each([
    "We offer visa sponsorship and relocation support.", "Visa sponsorship available", "We can sponsor your visa.", "We'll help you with your visa and work permit.",
    "Mercari sponsors Japanese visas for engineers.", "Support with visa applications", "ビザサポートあり", "Wir unterstützen dich beim Visum", "We are a licensed sponsor.",
    "If you don't have a work permit, we offer visa support.", "We do sponsor visas! However, we aren't able to sponsor visas for every role and every candidate.",
  ])("stated: %s", (t) => expect(classifyVisa(t).s).toBe("stated"));
  it.each([
    "We do not sponsor visas.", "We are unable to offer visa sponsorship at this time.", "Visa sponsorship is not available for this role.", "No visa sponsorship.",
    "You must be able to work in the UK without sponsorship.", "Unfortunately, we can't provide visa support.", "This role isn't eligible for visa sponsorship.",
    "Applicants must have the right to work in the UK. We cannot sponsor work visas.",
  ])("none: %s", (t) => expect(classifyVisa(t).s).toBe("none"));
  it.each([
    "You will integrate Visa and Mastercard payments.", "Do you require visa sponsorship?", "We sponsor local football clubs.", "Free lunch.",
    "Will you now or in the future require sponsorship for a work visa?", "Relocation assistance is not available.", "Unfortunately, we are unable to consider candidates on a student visa.", "Residency status and nationality, which is required for visa processing.", "Benefits vary by country and may include relocation support.",
  ])("unknown: %s", (t) => expect(classifyVisa(t).s).toBe("unknown"));
  it.each([
    "We don’t offer visa sponsorship.", "We can’t provide visa sponsorship for this role.", "This position isNOTeligible for Visa sponsorship.", "This position is not eligible for visa support.",
    "Visa support will not be provided.", "H1B/Visa support is not currently available for this specific position.", "Citizens only, as no work/H1B visa is provided.", "Only Permanent Residents may apply, we are not supporting Employment Visa",
    "All candidates must be authorized to work in the US, as we are unable to sponsor or transfer Visas at this time.", "Our company is currently unable to support any application for work-related visa",
    "Note: Only candidates with an appropriate Canadian work visa will be considered for this position.", "Eine Unterstützung bei Visum oder Umzug können wir leider nicht anbieten.", "Houd er rekening mee dat wij voor deze functie geen visumsponsoring aanbieden.",
    "We do not provide sponsorship or hire students who are currently on OPT, F-1 or J-1 student visas.",
  ])("none, also with curly apostrophes, lost spaces and other wording: %s", (t) => expect(classifyVisa(t).s).toBe("none"));
  it.each([
    "We will be prioritising applicants who have a current right to work in Singapore, and do not require OKX's sponsorship of a visa.", "We are prioritizing candidates who are eligible to work in Sweden without visa sponsorship.",
    "We're helping thousands of customers, including OpenAI, Google, and Visa, with data and support.", "We simplify passports, travel visas and vehicle registrations with full support.", "We invest in you, offering sponsorship for AWS Certifications.",
    "Clearance sponsorship will be available.", "We provide data-driven marketing and sponsorship services.", "We're only able to support relocation with an existing EU work visa for this role.",
  ])("neither an offer nor a refusal: %s", (t) => expect(classifyVisa(t).s).toBe("unknown"));
  it.each(["Visa sponsorship available; relocation not available.", "Visa sponsorship available (including takeover of an existing Dutch visa; no relocation support)", "We do sponsor and take over sponsorship of employment visas for this role.", "We sponsor visas: you don’t need to be in the UK today, you just need to be willing to move.", "We can sponsor visas but please note we aren't able to support remote working outside of the UK at the moment"])("still an offer: %s", (t) => expect(classifyVisa(t).s).toBe("stated"));
  it("corrects a stored offer by its quote, and leaves everything else alone", () => {
    expect(recheckVisa({ s: "stated", e: "We don’t offer visa sponsorship." }).s).toBe("none");
    for (const e of ["This position is ineligible for visa sponsorship.", "Visa Sponsorship Available: No", "**Visa sponsorship:** No"]) expect([e, recheckVisa({ s: "stated", e }).s]).toEqual([e, "none"]);
    for (const e of ["AUMOVIO may offer visa support for internal candidates.", "Each posting states whether visa sponsorship for employment is available for that role.", "International students who require visa support must meet one of these:", "Active security clearance preferred, or the ability to obtain one, with sponsorship available."]) expect([e, recheckVisa({ s: "stated", e }).s]).toEqual([e, "unknown"]);
    for (const e of ["Visa sponsorship: no problem, we sponsor visas.", "Visa sponsorship: Yes", "Visa sponsorship: November start, we sponsor visas."]) expect([e, recheckVisa({ s: "stated", e }).s]).toEqual([e, "stated"]);
    expect(recheckVisa({ s: "stated", e: "We will be prioritising applicants who do not require sponsorship of a visa." })).toEqual({ s: "unknown" });
    for (const v of [{ s: "stated", e: "The employer told the Czech labour office this job is open to EU Blue Card holders." }, { s: "stated" }, { s: "none", e: "TokyoDev says this job is only for people who already live in Japan." }, { s: "unknown" }] as const) expect(recheckVisa(v)).toBe(v);
  });
  it("keeps relocation separate", () => expect(classifyVisa("We provide a relocation package.").s).toBe("relocation"));
  it("a refusal beats an offer elsewhere in the ad", () => expect(classifyVisa("Relocation support. We do not offer visa sponsorship.").s).toBe("none"));
});

describe("names", () => {
  it("normalises legal suffixes", () => {
    expect(normName("Adyen N.V.")).toBe(normName("Adyen"));
    expect(normName("Monzo Bank Limited")).toBe("monzo bank");
    expect(normName("The Foo Co. Ltd")).toBe("foo");
    expect(looseName("Spotify UK Ltd")).toBe("spotify");
  });
  it("reads double-escaped html", () => expect(htmlToText("&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;&lt;p&gt;x&lt;/p&gt;")).toBe("Hi & bye\nx"));
});

describe("company details", () => {
  it("recovers a written name from a slug", () => {
    expect(nameFromText("nccgroup", "About NCC Group\nNCC Group is a cyber firm. At NCC Group's labs")).toBe("NCC Group");
    expect(nameFromText("acme", "nothing here")).toBeUndefined();
  });
  it("accepts only the company's own domain", () => {
    expect(findWebsite("Adyen N.V.", '<a href="https://linkedin.com/x">a</a> <a href="https://www.adyen.com/jobs">b</a>')).toBe("https://adyen.com");
    expect(findWebsite("Monzo", '<a href="https://example.com">x</a>')).toBeUndefined();
  });
});
