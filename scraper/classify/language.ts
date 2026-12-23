import type { Language } from "../../shared/types.ts";

/** English names are matched with their capital, so "polish the interface" is not a language. */
const NAMES: [string, string][] = [
  ["German", "German|Deutsch\\w*"], ["French", "French|Français"], ["Dutch", "Dutch|Nederlands\\w*"], ["Spanish", "Spanish|Español"], ["Italian", "Italian|Italiano"], ["Portuguese", "Portuguese|Português"],
  ["Polish", "Polish"], ["Czech", "Czech"], ["Slovak", "Slovak"], ["Hungarian", "Hungarian"], ["Romanian", "Romanian"], ["Bulgarian", "Bulgarian"], ["Croatian", "Croatian"], ["Serbian", "Serbian"], ["Slovenian", "Slovenian|Slovene"], ["Greek", "Greek"],
  ["Swedish", "Swedish"], ["Danish", "Danish"], ["Norwegian", "Norwegian"], ["Finnish", "Finnish"], ["Icelandic", "Icelandic"], ["Estonian", "Estonian"], ["Latvian", "Latvian"], ["Lithuanian", "Lithuanian"], ["Ukrainian", "Ukrainian"], ["Russian", "Russian"], ["Turkish", "Turkish"],
  ["Japanese", "Japanese"], ["Chinese", "Chinese|Mandarin|Putonghua|Cantonese"], ["Korean", "Korean"], ["Vietnamese", "Vietnamese"], ["Thai", "Thai"], ["Indonesian", "Bahasa(?: Indonesia)?|Indonesian"], ["Malay", "Malay"], ["Arabic", "Arabic"], ["Hebrew", "Hebrew"],
];
const ANY = `(?:${NAMES.map(([, p]) => p).join("|")})`;
const NAME_RES = NAMES.map(([n, p]) => [n, new RegExp(`(?<![\\p{L}])(?:${p})(?![\\p{L}])`, "u")] as const);

const SKILL = "(?:[Ff]luen\\w*|[Nn]ative|[Mm]other tongue|[Pp]roficien\\w*|[Bb]usiness[- ](?:level|fluent)|[Pp]rofessional|[Cc]onversational|[Cc]ommand of|[Kk]nowledge of|[Ss]peak(?:s|ing|er)?|[Bb]ilingual|[Ll]anguages?|[Ss]kills in|[Ll]evel|(?:[Ss]trong|[Ee]xcellent|[Gg]ood|[Vv]ery good|[Ss]olid) (?:(?:written|spoken|verbal|oral|and|communication|skills?|in|both|English|,|/|&) ?)*)";
const AFTER = "(?:language|skills?|level|proficien\\w*|fluen\\w*|speak\\w*|native|required|mandatory|is (?:a )?(?:must|required|mandatory|essential|needed|(?:an? )?(?:\\w+ )?(?:plus|advantage|bonus|asset|benefit))|\\(?(?:min\\w*\\.? |at least |level )?(?:[ABC][12]|N[1-5]|JLPT)\\b|kenntnisse|sprachkenntnisse)";
/** The language is tied to an ability. "The German market" is not. */
const ASKS = new RegExp(`${SKILL}[^.;\\n]{0,45}(?<![\\p{L}])${ANY}(?![\\p{L}])|(?<![\\p{L}])${ANY}(?![\\p{L}])[^.;\\n]{0,35}${AFTER}`, "u");
const NOT_LANGUAGE = new RegExp(`${ANY}[ -](?:markets?|customers?|clients?|compan\\w+|offices?|teams?|laws?|tax|government|federal|automotive|economy|industr\\w+|engineering|public|bank\\w*|start-?ups?|subsidiar\\w+|citizens?\\w*|nationals?|passport|labou?r|employment|holidays?|food|lessons?|class\\w*|courses?|version|entity|users?)\\b|(?:[Ll]anguage|${ANY}) (?:lessons?|class\\w*|courses?|training)|[Ll]earn(?:ing)? ${ANY}`, "gu");

const OPTIONAL = /\b(?:a (?:big |strong |huge |real |definite )?plus|plus point|nice[- ]to[- ]have|bonus|advantage\w*|prefer\w*|beneficial|desirable|desired|an asset|ideally|optional|welcome|helpful|appreciated|willing\w* to learn|von Vorteil|wünschenswert|another|additional|other (?:european )?languages?|second language|one of|any of|one or more|such as|e\.g\.|or other)\b/i;
const NOT_NEEDED = new RegExp(`(?:\\b(?:[Nn]o|[Nn]ot|never|[Ww]ithout|[Nn]on)|n['’]t)\\b[^.;\\n]{0,45}${ANY}|${ANY}[^.;\\n]{0,45}\\b(?:not (?:a )?(?:required|necessary|needed|mandatory|requirement|must)|isn't|unnecessary)`, "u");
const EITHER = new RegExp(`English,? (?:and/)?or (?:\\w+ )?${ANY}|${ANY},? (?:and/)?or (?:\\w+ )?English`, "u");
/** "Fluent German; French is a plus" holds two separate statements. */
const CLAUSE = new RegExp(`(?<=[.!?])\\s+(?=\\p{Lu})|;\\s*|,\\s+(?=${ANY} (?:is|would|will|language|skills))`, "u");
const NICE_HEADER = /nice[- ]to[- ]have|bonus|plus|preferred|desirable|even better|good to have|extra credit|stand out/i;

/** Common short words that tell European languages apart. */
const WORDS: Record<string, Set<string>> = Object.fromEntries(Object.entries({
  English: "the and you with for our are will your this that have from their who what as be we of to in is or on an by can all more",
  German: "und der die das mit für wir du ist sind eine einen einer dich dein deine bei von auf zu im den dem oder nicht auch werden sowie als ihr ihre unser unsere",
  French: "et les des vous nous une dans pour avec sur est votre notre au aux ou qui que vos nos sont ce cette du le la en un par plus être",
  Dutch: "en het een van voor met je wij zijn bij ons onze jij jouw op te niet aan ook als dat die deze worden naar binnen jou",
  Spanish: "y los las una con para por del en el la que tu nuestro nuestra es son como más al se un sus equipo",
  Italian: "e il di che la per un una con del della nel sono gli dei le nostro nostra è alla ai dal delle",
  Portuguese: "e os as uma com para por do da em o a que você nosso nossa são como mais ao dos das um no na",
  Polish: "i w z na do się nie że oraz dla jest od jak lub przez praca nasz ciebie masz będziesz po",
  Swedish: "och att det som en för med vi du är av på till ett har dig din vår om eller kommer inom",
  Danish: "og at det som en for med vi du er af på til et har dig din vores om eller hos",
  Norwegian: "og å det som en for med vi du er av på til et har deg din vår om eller hos",
  Finnish: "ja on että se ovat sinulla me sekä tai kanssa meillä sinä olet joka voit työ",
  Czech: "a v na se je s pro do že nebo k ve jsme co jako máš tě naše práce",
  Hungarian: "a az és hogy egy nem is vagy meg van amely valamint csapat munka",
  Romanian: "și în de la cu pentru un o este sau din care să ne ai echipa",
  Turkish: "ve bir ile için bu olarak veya da de en çok olan ekip",
}).map(([k, v]) => [k, new Set(v.split(" "))]));
const SCRIPTS: [string, RegExp][] = [["Japanese", /[\u3040-\u30ff]/g], ["Korean", /[\uac00-\ud7af]/g], ["Thai", /[\u0e00-\u0e7f]/g], ["Arabic", /[\u0600-\u06ff]/g], ["Hebrew", /[\u0590-\u05ff]/g], ["Greek", /[\u0370-\u03ff]/g], ["Ukrainian or Russian", /[\u0400-\u04ff]/g], ["Chinese", /[\u4e00-\u9fff]/g]];

/** The language an ad is written in. An ad that is given in English as well counts as English. */
export function writtenIn(text: string): string | undefined {
  const words = text.toLowerCase().match(/\p{Script=Latin}+/gu) ?? [];
  const hits = (l: string) => words.reduce((n, w) => n + (WORDS[l]!.has(w) ? 1 : 0), 0);
  const english = hits("English");
  for (const [name, re] of SCRIPTS) {
    const n = text.match(re)?.length ?? 0;
    if (n > 40 && n > text.length * 0.12) return english > 60 ? "English" : name;
  }
  if (words.length < 30) return undefined;
  const [best, n] = Object.keys(WORDS).map((l) => [l, hits(l)] as const).sort((a, b) => b[1] - a[1])[0]!;
  if (n < words.length * 0.08) return undefined;
  return best !== "English" && english > 60 && english > n * 0.5 ? "English" : best;
}

const cut = (s: string) => (s.length > 220 ? s.slice(0, 217).replace(/\s\S*$/, "") + "…" : s);

export function classifyLanguage(title: string, text: string): Language {
  const spoken = new RegExp(`(?<![\\p{L}])(${ANY})[- ](?:[Ss]peak|and English|& English)|(?:[Ff]luent|[Ss]peaking|[Bb]ilingual|[Ww]ith) (${ANY})(?![\\p{L}])|\\((${ANY})(?: [Ss]peak\\w+)?\\)`, "u").exec(title);
  if (spoken) return { s: "needed", l: found(spoken[0]), e: `Job title: ${title}` };
  const own = writtenIn(text);
  if (own && own !== "English") return { s: "needed", l: [own], e: `The ad is written in ${own}.` };

  const needed = new Set<string>(), plus = new Set<string>();
  let e: string | undefined, ePlus: string | undefined, nice = false;
  for (const line of text.split("\n")) {
    if (line.length < 70 && !/[.!?;,]$/.test(line) && !NAME_RES.some(([, r]) => r.test(line))) nice = NICE_HEADER.test(line);
    for (const s of line.split(CLAUSE)) {
      const clean = s.replace(NOT_LANGUAGE, " ");
      if (!ASKS.test(clean) || NOT_NEEDED.test(clean) || EITHER.test(clean) || /\?\s*$|\b(?:courses?|lessons?|classes)\b/i.test(s)) continue;
      if (nice || OPTIONAL.test(clean)) { found(clean).forEach((l) => plus.add(l)); ePlus ??= cut(s.trim()); }
      else { found(clean).forEach((l) => needed.add(l)); e ??= cut(s.trim()); }
    }
  }
  if (needed.size) return { s: "needed", l: [...needed].slice(0, 4), e };
  if (plus.size) return { s: "plus", l: [...plus].slice(0, 4), e: ePlus };
  return own === "English" ? { s: "english" } : { s: "unknown" };
}
const found = (s: string) => NAME_RES.filter(([, r]) => r.test(s)).map(([n]) => n);
