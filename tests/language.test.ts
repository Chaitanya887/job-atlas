import { describe, expect, it } from "vitest";
import { classifyLanguage, writtenIn } from "../scraper/classify/language.ts";

const BASE = "We are looking for an engineer to join our team. You will build the services that our customers use and work with people from all over the world. We offer a great place to work and you can grow with us as we build more of the product for all of our users.\n";
const ad = (line: string, title = "Engineer") => classifyLanguage(title, BASE + line);

describe("language needs", () => {
  it.each([
    ["Fluent in German and English.", "German"], ["German language skills (min. C1)", "German"], ["Business-level Japanese is required.", "Japanese"], ["JLPT: Japanese N2 or above", "Japanese"],
    ["Excellent written and spoken Dutch and English", "Dutch"], ["You speak French fluently.", "French"], ["Very good knowledge of German", "German"], ["Native Korean speaker", "Korean"], ["Mandarin is a must", "Chinese"],
    ["Languages: German (C1), English (B2)", "German"], ["Fluent German and English; French is an advantage.", "German"], ["Fluent Dutch, French is a plus", "Dutch"], ["Fluency in Polish and English", "Polish"], ["Proficiency in English and Hebrew", "Hebrew"],
  ])("needed: %s", (t, l) => expect(ad(t)).toMatchObject({ s: "needed", l: [l] }));
  it.each([
    "German is a plus.", "Knowledge of Japanese is an advantage", "Fluent English; French language skills are nice to have", "Speaking Dutch is beneficial but not essential", "Nice to have\nGerman language skills", "Conversational Japanese or willingness to learn",
    "Fluency in an additional language such as Spanish",
  ])("plus: %s", (t) => expect(ad(t).s).toBe("plus"));
  it.each([
    "No Japanese required.", "Japanese language ability is not required.", "You don't need to speak German.", "Fluent in English or German.", "Strong knowledge of the German market.", "You will polish the interface with strong attention to detail.",
    "We offer free German language lessons.", "Excellent English skills", "Language courses for German & English: Learning a new language unites.", "Experience with French customers", "Good understanding of Dutch law", "Do you speak German?", "Professional services for Korean companies",
  ])("English is enough: %s", (t) => expect(ad(t).s).toBe("english"));
  it("reads the title", () => {
    expect(ad("", "German Speaking Developer")).toMatchObject({ s: "needed", l: ["German"] });
    expect(ad("", "Forward Deployed Engineer - Madrid (Spanish-speaking)").s).toBe("needed");
  });
  it("spots ads written in another language", () => {
    expect(writtenIn("Wir suchen eine Person für unser Team, die mit uns die Zukunft gestaltet und die Entwicklung der Software voranbringt. Du bist bei uns richtig, wenn du gerne im Team arbeitest und dich für neue Technik interessierst.")).toBe("German");
    expect(writtenIn("私たちは一緒に働くエンジニアを募集しています。自社サービスの開発を担当していただきます。チームで協力しながら、より良い製品を作りましょう。")).toBe("Japanese");
    expect(writtenIn("Nous recherchons un développeur pour rejoindre notre équipe à Paris. Vous travaillerez avec les équipes produit et vous serez responsable de la qualité du code et des tests dans un environnement agile.")).toBe("French");
    expect(writtenIn(BASE)).toBe("English");
  });
  it("counts an ad given in both languages as English", () => {
    expect(writtenIn(BASE.repeat(3) + "私たちは一緒に働くエンジニアを募集しています。自社サービスの開発を担当していただきます。".repeat(6))).toBe("English");
  });
  it("says unknown when there is nothing to read", () => expect(classifyLanguage("Engineer", "").s).toBe("unknown"));
});
