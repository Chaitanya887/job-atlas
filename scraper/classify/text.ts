export const fold = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase()
    .replace(/ł/g, "l").replace(/ø/g, "o").replace(/ß/g, "ss").replace(/đ/g, "d").replace(/ı/g, "i").replace(/æ/g, "ae").replace(/[’‘`]/g, "'");

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "–", mdash: "—", bull: "•", hellip: "…", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", eacute: "é", egrave: "è" };
export const decode = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e] ?? m;
    const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
  });

/** Greenhouse double-escapes, so decode before and after removing tags. */
export const unescapeHtml = (s: string) => (/&lt;\/?[a-z]/i.test(s) ? decode(s) : s);

export function htmlToText(html: string): string {
  return decode(
    unescapeHtml(html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/(p|li|div|h[1-6]|ul|ol|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  ).replace(/[ \t\u00a0\u200b]+/g, " ").replace(/ ?\n[\s]*/g, "\n").trim();
}

export const sentences = (text: string) =>
  text.split(/\n|(?<=[.!?。！？])\s+|(?<=[。！？])/).map((s) => s.trim()).filter((s) => s.length > 3);

/** Company name reduced to a comparable form: no accents, punctuation or legal suffixes. */
const LEGAL = /\b(ltd|limited|llp|llc|lp|plc|inc|incorporated|corp|corporation|gmbh|mbh|ag|se|kg|kgaa|co|company|bv|b v|nv|n v|sa|s a|sas|sarl|srl|s r l|spa|s p a|ab|as|a s|aps|aktiebolag|s r o|sro|spol|oy|oyj|pte|pty|sdn|bhd|kk|k k|sp z o o|spzoo|ug|cv|c v|vof|holding|holdings|cooperatief|u a)\b/g;
export function normName(s: string): string {
  const base = fold(decode(s)).replace(/\(.*?\)/g, " ").replace(/株式会社|合同会社|有限公司|주식회사/g, " ").replace(/&/g, " and ").replace(/(?<=\w)\.(?=\w\b)/g, "").replace(/'/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const cut = base.replace(LEGAL, " ").replace(/\b(and)\s*$/, "").replace(/^the /, "").replace(/\s+/g, " ").trim();
  return cut || base;
}
/** Second, looser form: also drops place and group words. Matches on this are only "possible". */
const LOOSE = /\b(uk|u k|gb|united kingdom|great britain|europe|european|emea|netherlands|nederland|benelux|international|global|group|worldwide|technologies|technology|services|solutions|london|amsterdam|operations|digital|software|labs)\b/g;
export const looseName = (s: string) => normName(s).replace(LOOSE, " ").replace(/\s+/g, " ").trim();
/** "back-market" -> "Back Market" */
export const prettySlug = (s: string) => decodeURIComponent(s.split("|")[0]!).replace(/[-_]+/g, " ").replace(/(^|\s)\p{Ll}/gu, (m) => m.toUpperCase());
