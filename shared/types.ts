export type Region =
  | "Western Europe" | "Nordics" | "Southern Europe" | "Central Europe & Baltics" | "Rest of Europe"
  | "East Asia" | "Southeast Asia" | "Middle East" | "Remote";

export type Role =
  | "software" | "fullstack" | "frontend" | "backend" | "mobile" | "devops" | "systems" | "embedded"
  | "data-eng" | "data-science" | "ml" | "security" | "qa" | "management";

export type Seniority = "intern" | "junior" | "mid" | "senior" | "lead";

/** stated: the ad offers it. sponsor/possible: matched a register or curated source. */
export type VisaStatus = "stated" | "relocation" | "sponsor" | "possible" | "none" | "unknown";

export interface Visa { s: VisaStatus; /** evidence: the ad's sentence, or the source's name */ e?: string }

/** What an adapter returns before classification. */
export interface RawJob {
  id: string;
  title: string;
  url: string;
  locations: RawLocation[];
  remote?: boolean;
  posted?: string;
  /** HTML or plain text. Undefined when it needs a separate request. */
  description?: string;
  companyName?: string;
}
export interface RawLocation { text: string; countryCode?: string }

export interface Place { cc: string; name: string }

export interface Job {
  id: string;
  title: string;
  /** board key, `ats:slug` */
  board: string;
  company: string;
  places: Place[];
  role: Role;
  seniority: Seniority;
  remote: boolean;
  posted?: string;
  firstSeen: string;
  lastSeen: string;
  url: string;
  visa: Visa;
  /** what the ad itself said, kept so sponsor matching can be redone; not sent to the site */
  ad?: Visa;
  /** version of the visa rules that read the ad; not sent to the site */
  v?: number;
  tech: string[];
  /** false when the ad text has not been read yet */
  read: boolean;
  stale?: boolean;
}

export interface Board {
  ats: string;
  slug: string;
  name: string;
  url: string;
  relevant?: boolean;
  lastOk?: string;
  website?: string;
  about?: string;
  /** consecutive failed fetches */
  fails?: number;
}
export const boardKey = (b: { ats: string; slug: string }) => `${b.ats}:${b.slug}`;

export interface Company {
  id: string;
  name: string;
  website?: string;
  about?: string;
  careers: string;
  /** source name -> evidence */
  evidence: { country: string; source: string; url?: string; certain: boolean }[];
  countries: string[];
  roles: Role[];
  tech: string[];
  open: number;
  newWeek: number;
  /** jobs whose ad offers visa sponsorship */
  statedJobs: number;
  gem: number;
}

export interface SourceStat { source: string; boards: number; ok: number; failed: number; jobs: number }
export interface Meta {
  updatedAt: string;
  jobs: number;
  companies: number;
  boardsTracked: number;
  byCountry: Record<string, { jobs: number; companies: number; visa: number }>;
  sources: SourceStat[];
}
