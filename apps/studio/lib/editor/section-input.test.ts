import { describe, expect, it } from "vitest";
import type { Section } from "@theralys/shared";
import { mergeSectionInput } from "./section-input";

const hero: Section = {
  type: "hero",
  title: "Retrouvez votre équilibre",
  paragraphs: ["Un accompagnement sur mesure."],
  imageUrl: "http://ancien-stockage.exemple/portrait.jpg",
  stats: [{ icon: "coeur", value: "+300", label: "Patients accompagnés" }],
};

const contact: Section = { type: "contact", title: "Contact", phone: "06 12 34 56 78", email: "claire@exemple.fr" };

function merged(current: Section, incoming: unknown): Section {
  const result = mergeSectionInput(current, incoming);
  if (!result.ok) throw new Error("fusion refusée");
  return result.section;
}

describe("mergeSectionInput", () => {
  it("remplace les champs connus et garde ceux que l'éditeur n'envoie pas", () => {
    const next = merged(hero, { type: "hero", title: "Nouveau titre", paragraphs: ["Un", "Deux"] });
    expect(next).toMatchObject({ title: "Nouveau titre", paragraphs: ["Un", "Deux"], imageUrl: hero.type === "hero" ? hero.imageUrl : "" });
    expect((next as { stats?: unknown[] }).stats).toHaveLength(1);
  });

  it("écarte toute clé inconnue, sans refuser l'enregistrement", () => {
    const next = merged(contact, { type: "contact", title: "Me joindre", onclick: "alert(1)", __proto__: { admin: true }, body: "<script>" });
    expect(next).toEqual({ type: "contact", title: "Me joindre", phone: "06 12 34 56 78", email: "claire@exemple.fr" });
  });

  it("refuse un champ du mauvais type : un objet à la place d'un texte ferait planter le site", () => {
    expect(mergeSectionInput(contact, { type: "contact", phone: {} }).ok).toBe(false);
    expect(mergeSectionInput(hero, { type: "hero", paragraphs: "un seul texte" }).ok).toBe(false);
    expect(mergeSectionInput(hero, { type: "hero", stats: [{ value: { n: 3 }, label: "x" }] }).ok).toBe(false);
    expect(mergeSectionInput(hero, "hero").ok).toBe(false);
    expect(mergeSectionInput(hero, [hero]).ok).toBe(false);
  });

  it("ancien contenu généré : un nombre à la place d'un texte est écrit en texte, pas refusé", () => {
    const next = merged(hero, { type: "hero", stats: [{ value: 300, label: "Patients accompagnés" }], title: 2026 });
    expect(next).toMatchObject({ title: "2026", stats: [{ value: "300", label: "Patients accompagnés" }] });
    // Un objet ou un tableau à la place d'un texte reste refusé
    expect(mergeSectionInput(hero, { type: "hero", title: ["a"] }).ok).toBe(false);
  });

  it("refuse les contenus démesurés", () => {
    expect(mergeSectionInput(hero, { type: "hero", title: "x".repeat(301) }).ok).toBe(false);
    expect(mergeSectionInput(hero, { type: "hero", paragraphs: Array.from({ length: 31 }, () => "x") }).ok).toBe(false);
    expect(mergeSectionInput({ type: "faq", title: "FAQ", items: [] }, { type: "faq", items: Array.from({ length: 41 }, () => ({ question: "q", answer: "a" })) }).ok).toBe(false);
  });

  it("n'accepte une image qu'en https, en chemin du site ou en photo embarquée — ou telle qu'elle était", () => {
    // Inchangée : l'adresse déjà enregistrée passe, même d'un format qu'on n'accepterait plus
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "http://ancien-stockage.exemple/portrait.jpg" }).ok).toBe(true);
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "https://stockage.exemple/photo.webp" }).ok).toBe(true);
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "/photos/cabinet.jpg" }).ok).toBe(true);
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "data:image/webp;base64,AAAA" }).ok).toBe(true);
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "" }).ok).toBe(true);
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "javascript:alert(1)" }).ok).toBe(false);
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "data:image/svg+xml;base64,AAAA" }).ok).toBe(false);
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "https://x.fr/a.jpg\"><script>" }).ok).toBe(false);
    expect(mergeSectionInput(hero, { type: "hero", imageUrl: "http://autre.exemple/a.jpg" }).ok).toBe(false);
  });

  it("images des cartes de spécialités : même règle, carte par carte", () => {
    const specialties: Section = {
      type: "specialties",
      title: "Mes spécialités",
      items: [{ slug: "mal-de-dos", title: "Mal de dos", excerpt: "…", imageUrl: "http://ancien/dos.jpg" }],
    };
    const item = { slug: "mal-de-dos", title: "Mal de dos", excerpt: "…" };
    expect(mergeSectionInput(specialties, { type: "specialties", items: [{ ...item, imageUrl: "http://ancien/dos.jpg" }] }).ok).toBe(true);
    expect(mergeSectionInput(specialties, { type: "specialties", items: [{ ...item, imageUrl: "ftp://x/dos.jpg" }] }).ok).toBe(false);
    expect(mergeSectionInput(specialties, { type: "specialties", items: [{ ...item, slug: "../admin" }] }).ok).toBe(false);
  });

  it("un type différent laisse la section enregistrée intacte", () => {
    expect(merged(hero, { type: "contact", title: "Autre" })).toBe(hero);
  });

  it("visibilité : `hidden: true` masque, tout le reste rend visible", () => {
    expect(merged(hero, { type: "hero", hidden: true }).hidden).toBe(true);
    const visible = merged({ ...hero, hidden: true } as Section, { type: "hero", hidden: "oui" });
    expect("hidden" in visible).toBe(false);
    expect("hidden" in merged({ ...hero, hidden: true } as Section, { type: "hero" })).toBe(false);
  });

  it("un champ vidé arrive `null` : il vaut « inchangé », pas une erreur", () => {
    expect(merged(contact, { type: "contact", note: null, title: "Contact" })).toEqual(contact);
  });

  describe("point à garder visible de la photo", () => {
    const framed: Section = { ...hero, imageFocus: { x: 31, y: 40 } } as Section;
    const focusOf = (section: Section) => (section as { imageFocus?: unknown }).imageFocus;
    const imageOf = (section: Section) => (section as { imageUrl?: string }).imageUrl;

    it("est enregistré avec la photo, arrondi et borné", () => {
      expect(focusOf(merged(hero, { ...hero, imageFocus: { x: 31.4, y: 40 } }))).toEqual({ x: 31, y: 40 });
      expect(mergeSectionInput(hero, { ...hero, imageFocus: { x: 131, y: 40 } }).ok).toBe(false);
      expect(mergeSectionInput(hero, { ...hero, imageFocus: "31% 40%" }).ok).toBe(false);
    });

    it("reste en place tant que l'éditeur le renvoie avec la même photo", () => {
      expect(focusOf(merged(framed, { ...framed, title: "Autre titre" }))).toEqual({ x: 31, y: 40 });
      // Envoi partiel, sans l'état de la photo : rien ne bouge
      expect(focusOf(merged(framed, { type: "hero", title: "Autre titre" }))).toEqual({ x: 31, y: 40 });
    });

    it("tombe quand la photo est remplacée sans nouveau point, et suit la nouvelle photo quand il y en a un", () => {
      const replaced = merged(framed, { type: "hero", imageUrl: "https://stockage.exemple/autre.jpg" });
      expect(imageOf(replaced)).toBe("https://stockage.exemple/autre.jpg");
      expect(focusOf(replaced)).toBeUndefined();
      expect(focusOf(merged(framed, { type: "hero", imageUrl: "https://stockage.exemple/autre.jpg", imageFocus: { x: 60, y: 20 } }))).toEqual({ x: 60, y: 20 });
    });

    it("tombe quand la photo est retirée — et la photo retirée ne revient pas", () => {
      // L'éditeur envoie un texte vide pour une photo retirée
      const emptied = merged(framed, { ...framed, imageUrl: "", imageFocus: { x: 31, y: 40 } });
      expect(emptied).not.toHaveProperty("imageUrl");
      expect(focusOf(emptied)).toBeUndefined();
      // Tel qu'il arrive réellement : le point, non défini, n'est même pas dans l'envoi
      const sent = JSON.parse(JSON.stringify({ ...framed, imageUrl: "", imageFocus: undefined }));
      const removed = merged(framed, sent);
      expect(removed).not.toHaveProperty("imageUrl");
      expect(focusOf(removed)).toBeUndefined();
      expect(imageOf(removed)).toBeUndefined();
    });

    it("n'existe que sur les sections à photo", () => {
      expect(merged(contact, { ...contact, imageFocus: { x: 1, y: 2 } })).toEqual(contact);
    });
  });

  describe("questions fréquentes : photo facultative", () => {
    const faq: Section = { type: "faq", title: "Vos questions", items: [{ question: "Combien de séances ?", answer: "Cela dépend." }] };

    it("s'enregistre avec son point, comme sur les autres sections à photo", () => {
      const next = merged(faq, { ...faq, imageUrl: "https://stockage.exemple/cabinet.jpg", imageFocus: { x: 40, y: 30 } });
      expect(next).toMatchObject({ imageUrl: "https://stockage.exemple/cabinet.jpg", imageFocus: { x: 40, y: 30 } });
      expect((next as { items: unknown[] }).items).toHaveLength(1);
    });

    it("se retire sans laisser de trace, et refuse une adresse qui n'est pas une image du site", () => {
      const withPhoto = merged(faq, { ...faq, imageUrl: "https://stockage.exemple/cabinet.jpg", imageFocus: { x: 40, y: 30 } });
      const removed = merged(withPhoto, JSON.parse(JSON.stringify({ ...withPhoto, imageUrl: "", imageFocus: undefined })));
      expect(removed).toEqual(faq);
      expect(mergeSectionInput(faq, { ...faq, imageUrl: "javascript:alert(1)" }).ok).toBe(false);
    });
  });

  describe("à propos : pastille au-dessus du titre", () => {
    const about: Section = { type: "about", title: "Qui suis-je", paragraphs: ["Sophrologue à Albi."] };

    it("garde le libellé saisi ; vidé, il laisse la place à l'accord automatique", () => {
      const custom = merged(about, { ...about, badge: "Votre sophrologue" });
      expect(custom).toMatchObject({ badge: "Votre sophrologue" });
      expect((merged(custom, { ...custom, badge: "" }) as { badge?: string }).badge ?? "").toBe("");
    });

    it("refuse un libellé démesuré", () => {
      expect(mergeSectionInput(about, { ...about, badge: "x".repeat(5000) }).ok).toBe(false);
    });
  });
});
