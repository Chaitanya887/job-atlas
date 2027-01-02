import type { Visa } from "../../shared/types.ts";
import { sentences } from "./text.ts";

const VISA = "(?:visas?|work(?:ing)?[- ](?:permits?|authori[sz]ation|visas?)|blue ?cards?|skilled worker|immigration|relocation|sponsorship)";
const NEG = "(?:not|n't|cannot|no|unable|never|without|neither|nor|unfortunately|isn't|aren't)";

/** The ad rules sponsorship out. Relocation is left out on purpose: "no relocation" says nothing about visas. */
const NO: RegExp[] = [
  new RegExp(`\\b${NEG}\\b[^.;]{0,70}\\b(?:visa|work permit|work authori[sz]ation)?\\s*sponsor(?:ship|ed|s|ing)?\\b`, "i"),
  /\b(?:visa|work permit)? ?sponsorship\b[^.;]{0,50}\b(?:is|are|will)?\s*(?:not|n't|unavailable|cannot|isn't)\b/i,
  /\bno (?:visa|work permit|sponsorship)\b/i,
  /\bineligible for\b[^.;]{0,40}\b(?:sponsor|visa)/i,
  /\b(?:visa|sponsorship)(?: \w+){0,2}\s*[:?]\**\s*no\b(?! (?:problem|worries|issue))/i,
  /\b(?:cannot|can't|do not|don't|does not|doesn't|unable to|not able to|won't|will not)\b[^.;]{0,40}\b(?:visas?|work permits?)\b/i,
  /\b(?:not|isn't|aren't|unable|without)\b[^.;,]{0,45}\bvisa (?:support|assistance)\b/i,
  /\bvisa (?:support|assistance)\b[^.;,]{0,15}\b(?:is|are|will|can)(?:n't| not)\b/i,
  /\bnot (?:support|offer|provid|sponsor)\w*\b[^.;,]{0,40}\bvisas?\b|\bunable to (?:support|sponsor|offer|provide)\b[^.;]{0,45}\bvisas?\b/i,
  /\bno\b[^.;,]{0,20}\bvisas? (?:is|are) (?:provided|offered|available)\b/i,
  /\bonly\b[^.;]{0,60}\bcandidates with an? (?:\w+ ){0,3}visa will be considered\b/i,
  /\bvisum\w*\b[^.;]{0,50}\bleider nicht\b|\bgeen\b[^.;]{0,40}\bvisum/i,
  /\b(?:kein(?:e|en)?)\b[^.;]{0,40}\b(?:visum|visa|visumssponsoring|sponsoring)/i,
  /ビザ(?:の)?(?:サポート|スポンサー)[^。]{0,15}(?:なし|不可|ありません|できません|行っておりません)/,
];
/** Double negatives that are really offers, or are about something else. */
const NOT_NO = /\b(?:every|all|each) (?:role|position|job|visa)|\b(?:for|sponsor\w*) (?:every|all|each) candidate|\bpriorit|\b(?:student|tourist|visitor|travel|dependent) visas?|\bno (?:problem|worries|issue)|not only|(?:sponsor(?:ed|s|ship)?)\b[^.;]{0,25}\b(?:pension|event|project|programme|program|trial|study|studies|clinical)|not (?:yet )?(?:have|hold|need)\b[^.;]{0,40}(?:we|happy)|if you (?:do not|don't)/i;

const OFFER = "(?:offer|provid|support|sponsor|assist|help|cover|handl|arrang|facilitat|tak\\w* care|includ|available|package|happy to|can )";
const YES_VISA: RegExp[] = [
  /\bvisa (?:and (?:work permit|relocation|immigration) )?(?:sponsorship|support|assistance|sponsoring|application support|help)\b/i,
  /\b(?:sponsorship|support|assistance|help)\b[^.;]{0,25}\b(?:for|with|of|regarding) (?:your |the |a |any |work |obtaining )*(?:visas?|work permits?|blue ?card)/i,
  new RegExp(`\\b(?:we|company|employer|team)\\b[^.;]{0,60}\\b${OFFER}\\w*\\b[^.;]{0,60}\\b(?:visas?|work permits?|blue ?card|sponsorship)\\b`, "i"),
  /\bsponsor(?:s|ing)? (?:your |a |work |employment |skilled worker |japanese |h1b |uk |eu )*(?:visas?|work permits?)\b/i,
  /\b(?:sponsorship|visas?) (?:is |are |may be |can be |will be )?(?:available|provided|offered|possible|considered)\b/i,
  /\b(?:licen[cs]ed|registered|recogni[sz]ed) (?:visa )?sponsor\b/i,
  /\b(?:unterstütz\w*|hilfe|übernahme)\b[^.;]{0,50}\b(?:visum|visa\w*|arbeitserlaubnis|aufenthalts\w*)|\bvisum\w*(?:unterstützung|sponsoring|hilfe)/i,
  /ビザ(?:の)?(?:サポート|スポンサー|取得支援|支援|申請サポート)|就労ビザ.{0,12}(?:支援|サポート)|(?:비자|취업비자).{0,10}(?:지원|스폰)|(?:工作)?签证(?:支持|协助|办理)|(?:協助|提供).{0,8}(?:工作證|工作簽證)/,
];
const YES_RELOCATION = /\brelocation (?:package|assistance|support|bonus|allowance|budget|help|benefits?|services|reimbursement|offered|available|provided|is (?:available|offered|possible))\b|\b(?:offer|provide|support|assist|help|cover)\w*\b[^.;]{0,50}\brelocat(?:ion|ing|e)\b|\bumzugs(?:hilfe|unterstützung|kosten)|\baide (?:à la|au) (?:relocation|déménagement)/i;
const NEG_NEAR = new RegExp(`\\b${NEG}\\b`, "i");
/** Application-form questions and conditions, not offers. */
const QUESTION = /personal information|\?\s*$|^(?:do|will|would|are|have) you\b|\bwill you (?:now|require)|\brequire(?:s|d)? (?:visa )?sponsorship\b/i;
/** So plain that a second subject in the sentence doesn't matter. */
const FLAT_NO = /\bwe do not (?:provide|offer) sponsorship\b(?! (?:for|to) (?:every|all|each))/i;
/** The same words about something else: the payment company, travel visas, certificates, security clearance, or help only for people who have a visa or already work there. */
const NOT_OFFER = /\b(?:Google|OpenAI|Anthropic|Stripe|PayPal|Amazon|Microsoft|KKR|Goldman Sachs|Mastercard)\b[^.;]{0,40} and Visa\b|\btravel visas\b|\bsponsorship (?:for|of) (?:\w+ ){0,2}[Cc]ertif|\b[Cc]learance sponsorship\b|\bsponsorship services\b|\bonly\b[^.;]{0,50}\bwith an existing\b|\bclearance\b[^.]{0,120}\bsponsorship available\b|\bvisa \w+ for internal (?:candidates|staff|employees)\b|\bstates whether\b[^.;]{0,20}\bvisa\b|\brequire (?:\w+ )?visa support(?: must\b|\))/;
/** "We prioritise people who don't need a visa" neither offers one nor rules it out. */
const PREFERS = /\bpriorit\w*\b[^.;]{0,160}\b(?:not require|without)\b[^.;]{0,60}\b(?:visas?|sponsor)/i;
const CARD = /\b(?:visa (?:card|inc|direct|debit|credit|europe)|mastercard|amex)\b/i;

/** Raise this after changing any rule here or in language.ts, remote.ts or experience.ts: stored ads are then read again on the next scan. */
export const CLASSIFIER = 4;

/** Ads use curly apostrophes, and lose the spaces around bold words: "isNOTeligible". */
const tidy = (s: string) => s.replace(/[’‘ʼ]/g, "'").replace(/([a-z])NOT(?=[a-z\s])/g, "$1 NOT").replace(/\bNOT(?=[a-z])/g, "NOT ");

export function classifyVisa(ad: string): Visa {
  const text = tidy(ad);
  if (!/visa|visum|sponsor|relocat|permit|blue ?card|ビザ|비자|签证|簽證|工作證|umzug|authori[sz]ation/i.test(text)) return { s: "unknown" };
  let yes: string | undefined, move: string | undefined;
  for (const raw of sentences(text)) {
    if (!new RegExp(VISA, "i").test(raw) && !/visum|sponsor|ビザ|비자|签证|簽證|工作證|umzug|relocat|arbeitserlaubnis/i.test(raw)) continue;
    const e = raw.length > 260 ? around(raw) : raw;
    if ((FLAT_NO.test(raw) || !NOT_NO.test(raw)) && NO.some((r) => r.test(raw)) && !/\?\s*$/.test(raw)) return { s: "none", e };
    if (QUESTION.test(raw) || PREFERS.test(raw) || NOT_OFFER.test(raw)) continue;
    if (!yes && !CARD.test(raw) && YES_VISA.some((r) => r.test(raw))) yes = e;
    if (!move && YES_RELOCATION.test(raw) && !/\bmay include\b/i.test(raw) && !NEG_NEAR.test(raw)) move = e;
  }
  if (yes) return { s: "stated", e: yes };
  if (move) return { s: "relocation", e: move };
  return { s: "unknown" };
}

/** Checks a stored offer again by its quoted sentence, so a better rule also corrects ads that aren't read again. */
export function recheckVisa(v: Visa): Visa {
  if (v.s !== "stated" || !v.e) return v;
  const again = classifyVisa(v.e);
  return again.s === "none" ? again : PREFERS.test(tidy(v.e)) || NOT_OFFER.test(tidy(v.e)) ? { s: "unknown" } : v;
}

function around(s: string): string {
  const i = Math.max(0, s.search(/visa|visum|sponsor|relocat|permit|ビザ|비자|签证/i) - 110);
  return (i ? "…" : "") + s.slice(i, i + 250).trim() + (i + 250 < s.length ? "…" : "");
}
