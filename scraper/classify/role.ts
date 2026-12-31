import type { Role, Seniority } from "../../shared/types.ts";
import { fold } from "./text.ts";

const NOT_TECH = new RegExp([
  "\\b(hockey|football|soccer|basketball|baseball) development\\b|\\b(head|development|cyber ?security) coach\\b|\\btherapist\\b|\\blaser programmer\\b",
  "\\b(business|market\\w*|partner\\w*|sales|property|community) development\\b|\\bassistant engineering manager\\b|\\b(plant|site|facilit\\w+|quality|manufacturing|maintenance) (engineering )?manager\\b|\\bsupplier quality\\b",
  "\\b(sales|pre-?sales|account|marketing|recruit\\w*|talent|sourcer|customer success|customer support|partner(ship)?s?|legal|counsel|paralegal|finance|financial controller|accountant|payroll|procurement|buyer|hr|people|retail|waiter|waitress|kitchen|cook|chef|warehouse|copywriter|teacher|tutor|trainer|instructor|nurse|physician|lawyer)\\b",
  "\\b(mechanical|electrical|civil|structural|chemical|process|manufacturing|production|industrial|hvac|building|maintenance|field service|piping|geotechnical|environmental|acoustic\\w*|optical|optics|thermal|rf|analog|railway|rail|signalling|traction|automotive technician|power systems?|high voltage|hydraulic|marine|naval|aerospace structures|audiovisual|av|quality assurance (manager|specialist|officer|associate)|validation engineer|cqv|gmp)\\b",
  "\\b(business|property|land|real estate|franchise|curriculum|content|product|organi[sz]ational|leadership|personnel|personal|market|community|web content|project|instructional|talent|game economy|formulation|assay|analytical) developer\\b",
  "\\b(product|project|program(me)?|delivery|category|brand|store|shop|office) (manager|owner|lead|director)\\b",
  "\\b(designer|illustrator|3d artist|animator|technical writer|scrum master|agile coach|data entry|data annotat\\w*|data labell?\\w*|data protection|security (guard|officer|agent|receptionist)|sicherheitsmitarbeiter)\\b",
  "vertrieb|einkauf|elektroniker|mechaniker|mechatroniker|instandhalt|bauleiter|konstrukteur|maschinenbau|elektrotechnik|commercial|営業|採用|人事|경영|영업",
].join("|"));

/** People who program cutting machines in a factory. "Software Engineer, CNC" writes software, so such words keep a title. */
const FACTORY = /\b(cnc|machinist|(cam|cmm)[- ]programm(er|ierer)|master ?cam|mazatrol)\b/, WRITES_SOFTWARE = /software|firmware|\b(developer|entwickler\w*|embedded|cloud|devops|data|web|ai|ml|machine learning|full[- ]?stack|back[- ]?end|front[- ]?end)\b/;

/** Ordered: the first match wins, so specific roles come before general ones. */
const RULES: [Role, RegExp][] = [
  ["management", /\b(engineering manager|head of (software |platform |data |web |mobile |product )?(engineering|development|data|technology|ai|machine learning|data science|infrastructure|security)|(vp|vice president|director)[ ,]+(of )?(software |platform |data |ai )?(engineering|technology|data science)|director of engineering|cto|chief technology officer|(software|data|platform|backend|frontend|mobile|devops|qa|web|application) (engineering|development) manager|(devops|sre) manager|entwicklungsleiter|leiter softwareentwicklung)\b|開発マネージャ|エンジニアリングマネージャ/],
  ["fullstack", /full[- ]?stack|フルスタック|全栈|全端|풀스택/],
  ["frontend", /front[- ]?end|\b(react|angular|vue)(\.?js)?\b(?! native).*\b(engineer|developer|entwickler\w*|dev|desarrollador\w*|developpeu\w*)|\b(ui engineer|javascript (developer|engineer)|web entwickler)\b|フロントエンド|前端|프론트엔드/],
  ["mobile", /\b(ios|android|flutter|react native|swift|mobile)\b.*\b(engineer|developer|entwickler\w*|dev|desarrollador\w*|developpeu\w*|programista|lead|architect)\b|\b(engineer|developer|entwickler\w*|developpeu\w*|desarrollador\w*|programista)\b.*\b(ios|android|flutter|mobile)\b|(ios|android).{0,4}(エンジニア|工程|개발)/],
  ["ml", /\b(machine[- ]learning|deep learning|ml ?ops|ml|ai|artificial intelligence|llm|genai|gen ai|computer vision|nlp|reinforcement learning|ki)\b.*\b(engineer\w*|developer|scientist|researcher|architect|entwickler\w*|specialist|lead|ingenieu\w*|ingeniero|expert)|\b(engineer|developer|scientist|researcher|ingenieur)\b.*\b(machine learning|ml|ai|llm|computer vision|nlp)\b|\bapplied scientist\b|\bresearch engineer\b|機械学習|aiエンジニア|算法工程师|机器学习|머신러닝|ai 엔지니어/],
  ["data-science", /\bdata[- ]?scien\w+|\bdatenwissenschaftler\w*|\bscientifique des donnees|\bcientific\w+ de datos|\bdata analyst|\bquantitative (developer|researcher|analyst)|\bdecision scientist|データサイエン|データアナリスト|数据科学|数据分析|資料科學|데이터 ?(사이언|분석)/],
  ["data-eng", /\b(data|analytics|etl|big data|database|dwh|bi|datenbank) (platform |warehouse |infrastructure |software )?(engineer\w*|developer|architect\w*|administrator|entwickler\w*)|\bdata ingenieur|\bingenieu\w+ (data|donnees)|\bingenier\w+ de datos|\bdba\b|\bdateningenieur|データエンジニア|データ基盤|数据开发|数据工程|資料工程|데이터 ?엔지니어/],
  ["security", /\b(application|product|cloud|cyber|cyber ?security|information|network|it|infrastructure|platform|offensive|software|devsecops|soc|detection)[- ]?(security)? ?(security|cyber\w*|devsecops|soc) ?(\w+ )?(engineer\w*|architect|analyst|researcher|specialist|consultant)|\bsecurity (software |operations |research |platform )?(engineer\w*|architect|analyst|researcher)|\bcyber ?security\b|\b(penetration tester|pentester|ethical hacker|devsecops|red team\w*)\b|セキュリティエンジニア|安全工程师|資安|보안 ?엔지니어/],
  ["devops", /\b(devops|dev ops|sre|site reliability|platform engineer\w*|platform architect|cloud (\w+ )?(engineer\w*|architect|developer)|infrastructure (\w+ )?(engineer\w*|architect|developer)|kubernetes|release engineer|build engineer|production engineer|network engineer|observability engineer|cloud ingenieur)\b|インフラエンジニア|クラウドエンジニア|运维|維運|인프라|데브옵스/],
  ["qa", /\bqa\b.{0,30}\b(engineer\w*|tester|test|automation|lead|analyst|developer|expert)|\b(automation|manual|software|mobile|web|game|senior|junior|lead) qa\b|^qa$|\b(sdet|test automation|automation test\w*|software test\w*|(software )?quality (assurance )?engineer|testautomatisierer|softwaretester\w*|test engineer)\b|テストエンジニア|qaエンジニア|测试(开发)?工程|測試工程|qa ?엔지니어/],
  ["embedded", /\b(embedded|firmware|fpga|rtl|asic|bsp|device driver|kernel)\b.*\b(engineer\w*|developer|entwickler\w*|architect|programmer|ingenieu\w*)|\b(engineer|developer|entwickler\w*|ingenieu\w*)\b.*\b(embedded|firmware|fpga|kernel)\b|\brobotics (software )?engineer|組み込み|嵌入式|韌體|임베디드/],
  ["backend", /back[- ]?end|\bserver[- ]side\b|\b(java|kotlin|golang|go|python|ruby|rails|php|laravel|symfony|scala|node(\.?js)?|\.net|c#|elixir|rust|django|spring|api)\b.{0,30}\b(engineer|developer|entwickler\w*|programmer|dev|desarrollador\w*|developpeu\w*|programista|utvecklare|udvikler|ontwikkelaar|sviluppatore)|\b(engineer|developer|developpeu\w*|desarrollador\w*|programista|entwickler\w*)\b.{0,15}\b(java|kotlin|golang|python|ruby|php|scala|node(\.?js)?|\.net|c#|rust)(?![\w])|バックエンド|サーバーサイド|后端|後端|백엔드|서버 ?개발/],
  ["systems", /\b(systems? (software |platform |integration )?(engineer|architect|programmer|developer|administrator)|distributed systems|compiler engineer|systemadministrator\w*|sysadmin|linux engineer|systemingenieur\w*|performance engineer|storage engineer)\b|システムエンジニア|系统工程|系統工程|시스템 ?엔지니어/],
  ["software", /\b(sde|swe)\b|\b(software|web|application|applications|game|gameplay|engine|graphics|blockchain|solidity|smart contract|c\+\+|unity|unreal|salesforce|sap|abap|low[- ]code|integration|crm|erp)\b.{0,30}\b(engineer\w*|developer\w*|development|programmer|architect\w*|entwickler\w*|entwicklung|ingenieu\w*|ingenier\w*|ontwikkelaar|utvecklare|udvikler|craftsman)|\b(software ?(entwickl|ingenieur|architekt|utveckl|udvikl|ontwikkel)\w*|c\+\+ ?(developer|engineer|entwickler\w*)?|developpeu\w*|desarrollador\w*|programista|programador\w*|programator\w*|sviluppator\w*|programmierer\w*|anwendungsentwickl\w*|webentwickl\w*|fachinformatiker\w*|kehittaja|vyvojar\w*|fejleszto|inzynier oprogramowania|ingenieur logiciel|ingenieur etudes et developpement|ingeniero de software|engenheir\w+ de software|founding engineer|forward deployed engineer|product engineer|member of technical staff|technical lead|tech lead|developer|programmer|ohjelmisto\w+|yazilim \w+|systemutvecklare)\b|ソフトウェア|ウェブエンジニア|webエンジニア|プログラマ|アプリケーションエンジニア|软件|軟體|软体|开发工程师|開發工程師|소프트웨어|개발자/],
];

export function classifyRole(title: string): Role | null {
  const t = fold(title).replace(/\((?:[mwfdxhgnkiv*]\s*[/|,.-]\s*)+[a-z*]+\)/g, " ").replace(/\s+/g, " ");
  if (FACTORY.test(t) && !WRITES_SOFTWARE.test(t)) return null;
  const manager = RULES[0]![1].test(t) && !/data protection|development manager|assistant|plant|facilit|manufactur|maintenance/.test(t.replace(/software development manager/, ""));
  if (!manager && NOT_TECH.test(t)) {
    // "Software Engineer, Payments Marketing" is still software: allow it when the title starts with a clear role.
    const head = t.split(/\s[-–|@]\s|,|\(| for /)[0]!;
    if (NOT_TECH.test(head) || !RULES.some(([, r]) => r.test(head))) return null;
    return RULES.find(([, r]) => r.test(head))![0];
  }
  for (const [role, re] of RULES) if (re.test(t)) return role;
  return null;
}

export function classifySeniority(title: string): Seniority {
  const t = fold(title);
  if (/\b(intern|internship|working student|werkstudent\w*|praktik\w*|stage|stagiaire|apprentice\w*|ausbildung|trainee|alternance|becario|co-?op|thesis)\b|インターン|实习|實習|인턴/.test(t)) return "intern";
  if (/\b(head|director|vp|vice president|cto|chief|principal|staff|lead|manager|teamleiter|leiter)\b|マネージャ|リード/.test(t)) return "lead";
  if (/\b(senior|sr|snr|expert|experienced|confirme|iii|iv)\b|シニア|高级|資深|시니어/.test(t)) return "senior";
  if (/\b(junior|jr|graduate|entry[- ]level|early career|new grad|berufseinsteiger|absolvent\w*|associate|i)\b|新卒|校招|신입/.test(t)) return "junior";
  return "mid";
}

const TECH: [string, RegExp][] = ([
  ["Python", "python"], ["Java", "java"], ["TypeScript", "typescript"], ["JavaScript", "javascript"], ["Go", "golang|go(?=,| and| or|/| \\()"], ["Rust", "rust"], ["C++", "c\\+\\+"], ["C#", "c#"], [".NET", "\\.net"], ["Kotlin", "kotlin"], ["Swift", "swift"], ["Ruby", "ruby|rails"], ["PHP", "php|laravel|symfony"], ["Scala", "scala"], ["Elixir", "elixir"],
  ["React", "react(\\.?js)?"], ["Vue", "vue(\\.?js)?"], ["Angular", "angular"], ["Node.js", "node\\.?js"], ["Next.js", "next\\.?js"], ["Django", "django"], ["Spring", "spring( boot)?"], ["Flutter", "flutter"],
  ["AWS", "aws|amazon web services"], ["GCP", "gcp|google cloud"], ["Azure", "azure"], ["Kubernetes", "kubernetes|k8s"], ["Docker", "docker"], ["Terraform", "terraform"], ["Linux", "linux"],
  ["PostgreSQL", "postgres(ql)?"], ["MySQL", "mysql"], ["MongoDB", "mongodb"], ["Redis", "redis"], ["Kafka", "kafka"], ["Spark", "spark"], ["Snowflake", "snowflake"], ["dbt", "dbt"], ["Airflow", "airflow"], ["GraphQL", "graphql"],
  ["PyTorch", "pytorch"], ["TensorFlow", "tensorflow"], ["LLMs", "llms?"],
] as [string, string][]).map(([n, p]) => [n, new RegExp(`(?<![\\w.])(?:${p})(?![\\w+#])`, "i")]);
export const classifyTech = (text: string) => TECH.filter(([, r]) => r.test(text)).map(([n]) => n).slice(0, 10);

const LEAD = /\btech(?:nical)? lead\b/;
/** Titles that are a tech job only because of the words "technical lead", which other trades use too. */
export const isLooseLead = (title: string) => { const t = fold(title); return LEAD.test(t) && !classifyRole(t.replace(new RegExp(LEAD, "g"), " ")); };
const OTHER_TRADE = /\b(regulat\w*|cmc|pharm\w*|bio\w*|flowcytometry|clean ?room|blast|rail\w*|transit|transport\w*|highway|roadway|coastal|landfills?|sewer|substation|transmission|turbo\w*|mechani\w*|moulds?|molds?|electroni\w*|electrical|high voltage|power (generation|electronics)|heat pump|e-drives|vehicle assembly|service technician|service tech|hardware|package design|memory layout|baseband|radio|satellite|scada|plc|plantations|protection|document management|ppm|photonics|laser|chief engineer|game night|structures)\b/;
const IT_TITLE = /\b(software|platform|cloud|data|ai|digital|web|apps?|api|network\w*|security|cyber\w*|automation|banking|systems?|analytics|informati\w+|iam|uam|robotics|microsoft|dynamics|oracle|sap|salesforce|servicenow)\b/;
const IT_WORDS = ["software (develop|engineer|architect|solution|design|product|deliver|application|system|team|project)\\w*|software ?entwickl\\w*|ohjelmisto\\w*", "(web|mobile|cloud|enterprise|business) app(lication)?s?\\b", "programming", "coding|source code|code review|clean code|codebase", "back-?end|front-?end|full-?stack", "microservices?", "\\bapis?\\b", "devops|ci/cd|continuous integration", "\\bgit(hub|lab)?\\b", "databases?|\\bsql\\b|data ?warehouse|\\betl\\b|data (platform|pipeline|model|engineer|scien|architect)\\w*", "machine learning|artificial intelligence|\\bllms?\\b", "information technology|\\bit (services|consult|infrastructure|system|department|project)\\w*", "computer science|informati(k|que|ca)\\b", "saas", "salesforce|servicenow|\\bsap\\b|oracle|microsoft dynamics|dynamics 365|outsystems|mainframe|cobol", "cyber ?security"].map((w) => new RegExp(w, "i"));
/** Reads the ad of such a job, so a technical lead for road building doesn't count as software. Without a text there is nothing to judge, so it stays. */
export function leadsTech(title: string, text: string): boolean {
  if (text.trim().length < 200) return true;
  const t = fold(title), signs = IT_WORDS.filter((w) => w.test(text)).length;
  if (OTHER_TRADE.test(t)) return signs > 1;
  return signs > 0 || !/\btechnical lead\b/.test(t) || IT_TITLE.test(t) || classifyTech(text).length > 0;
}

/** Work sold by the task: reviewing AI answers, or paid studies. Some of these companies also have real jobs, so both company and title count. */
const TASK_TITLE = /\bai trainers?\b|\bai (model )?training (specialist|expert)\b|\bai evaluation expert\b|\bai task (creation|auditor)\b|\bai annotation specialist\b|\bpaid research\b|\bdata contributor\b|, (\w+ ){0,3}ai (\w+ )?expert\b|\bai language specialist\b/;
const ONLY_TASKS = /^(prolific academic|mindrift|dataannotation|rise data labs|meridial|volga partners)\b/;
const SOME_TASKS = /^(mercor|micro1|handshake|turing|rws|welo|welocalize|innodata|weekday ai|lifted|perle|anyone ai|telus digital|scale ai|outlier|invisible technologies)\b/;
const TASK_WORDS = /\b(ai|llm|agent)( \w+){0,2} (evaluat\w+|data specialist|conversation specialist|red teamer)\b|\bai training\b|\bred team(er|ing| specialist)\b|\brepository validation\b|\b(swe|mle)[ -]bench\b|\bannotat(or|ion) (specialist|expert)\b|\bonline data analyst\b|\bup ?to \$\d+|\bflexible hours\b|\blean 4\b|\bkaggle\b|\(swe\)/;
const TASK_EXPERTS = /^(mercor|micro1|handshake)\b/;
export function isPaidTask(title: string, company: string): boolean {
  const t = fold(title), c = fold(company);
  if (ONLY_TASKS.test(c) || TASK_TITLE.test(t)) return true;
  return SOME_TASKS.test(c) && (TASK_WORDS.test(t) || (TASK_EXPERTS.test(c) && /\b(expert|specialist|evaluator|phd)\b/.test(t)));
}
