export type Region =
  | "Western Europe" | "Nordics" | "Southern Europe" | "Central Europe & Baltics" | "Rest of Europe"
  | "East Asia" | "Southeast Asia" | "Middle East" | "Africa" | "Oceania" | "Canada" | "United States" | "Remote";

export type Role =
  | "software" | "fullstack" | "frontend" | "backend" | "mobile" | "devops" | "systems" | "embedded"
  | "data-eng" | "data-science" | "ml" | "security" | "qa" | "management";

export type Seniority = "intern" | "junior" | "mid" | "senior" | "lead";

/** stated: the ad offers it. sponsor/possible: matched a register or curated source. */
export type VisaStatus = "stated" | "relocation" | "sponsor" | "past" | "possible" | "none" | "unknown";

export interface Visa { s: VisaStatus; /** evidence: the ad's sentence, or the source's name */ e?: string }

/** english: ad is in English and asks for nothing else. plus: another language helps. needed: another language is required, or the ad is not in English. */
export type LanguageStatus = "english" | "plus" | "needed" | "unknown";
export interface Language { s: LanguageStatus; l?: string[]; /** evidence */ e?: string }

/** Who may take a remote job. limited: only people in the places in `w`. unstated: the ad does not say. */
export type RemoteScope = "worldwide" | "asia" | "india" | "limited" | "unstated";
export interface Remote { s: RemoteScope; /** where, for limited */ w?: string; /** hours or time zones asked for */ tz?: string; /** evidence */ e?: string }

export interface Experience { min: number; max?: number; /** evidence */ e: string }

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
  /** Feeds only: the company's own site, and the address where people apply. */
  website?: string;
  apply?: string;
  /** Visa facts given as data rather than in the ad's words. */
  visa?: Visa;
  /** The same for the language asked for. */
  lang?: Language;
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
  /** missing on jobs stored before this was added */
  lang?: Language;
  /** years of experience asked for; missing when the ad does not say */
  exp?: Experience;
  /** work paid by the task, such as rating AI answers, rather than a job */
  task?: true;
  /** what the ad itself said, kept so sponsor matching can be redone; not sent to the site */
  ad?: Visa;
  /** version of the ad-reading rules that read the ad; not sent to the site */
  v?: number;
  /** only on remote jobs: who may apply */
  rem?: Remote;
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
  /** its jobs are on a site we don't read, so nothing is known about its openings */
  unread?: boolean;
  /** source name -> evidence */
  evidence: { country: string; source: string; url?: string; certain: boolean; /** approvals in earlier years, not a current licence */ past?: boolean }[];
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
  byCountry: Record<string, { jobs: number; companies: number; visa: number; english: number }>;
  sources: SourceStat[];
}
