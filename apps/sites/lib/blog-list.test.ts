import { describe, expect, it } from "vitest";
import { BLOG_PAGE_SIZE, blogListHref, blogThemes, parsePage, selectArticles } from "./blog-list";

const MOTIFS = [
  { slug: "stress", title: "Gestion du stress" },
  { slug: "sommeil", title: "Sommeil et récupération" },
  { slug: "confiance", title: "Confiance en soi" },
];

const article = (id: number, motifSlug: string | null) => ({ id, motifSlug });

describe("blogThemes", () => {
  it("ne garde que les spécialités qui ont un article, dans l'ordre des pages", () => {
    const themes = blogThemes([article(1, "sommeil"), article(2, "stress"), article(3, "sommeil"), article(4, null)], MOTIFS);
    expect(themes).toEqual([
      { slug: "stress", label: "Gestion du stress", count: 1 },
      { slug: "sommeil", label: "Sommeil et récupération", count: 2 },
    ]);
  });

  it("ignore un article rattaché à une spécialité inconnue", () => {
    expect(blogThemes([article(1, "page-supprimee")], MOTIFS)).toEqual([]);
  });
});

describe("parsePage", () => {
  it("lit un entier positif, sinon la première page", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage(["2", "9"])).toBe(2);
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-2")).toBe(1);
    expect(parsePage("2e3")).toBe(1);
    expect(parsePage("abc")).toBe(1);
  });
});

describe("selectArticles", () => {
  const articles = Array.from({ length: 27 }, (_, i) => article(i + 1, i % 3 === 0 ? "stress" : "sommeil"));
  const themes = blogThemes(articles, MOTIFS);

  it("pagine tous les articles sans thème", () => {
    const first = selectArticles(articles, themes, undefined, 1);
    expect(first).toMatchObject({ theme: null, page: 1, pages: 3, total: 27 });
    expect(first.items).toHaveLength(BLOG_PAGE_SIZE);
    expect(selectArticles(articles, themes, undefined, 3).items.map((a) => a.id)).toEqual([25, 26, 27]);
  });

  it("filtre par thème", () => {
    const picked = selectArticles(articles, themes, "stress", 1);
    expect(picked.theme?.slug).toBe("stress");
    expect(picked.total).toBe(9);
    expect(picked.pages).toBe(1);
    expect(picked.items.every((a) => a.motifSlug === "stress")).toBe(true);
  });

  it("montre tout pour un thème inconnu et borne la page", () => {
    expect(selectArticles(articles, themes, "inconnu", 1)).toMatchObject({ theme: null, total: 27 });
    expect(selectArticles(articles, themes, undefined, 99).page).toBe(3);
    expect(selectArticles([], [], undefined, 4)).toMatchObject({ items: [], page: 1, pages: 1, total: 0 });
  });
});

describe("blogListHref", () => {
  it("n'ajoute que les paramètres utiles", () => {
    expect(blogListHref("/claire", null)).toBe("/claire/blog");
    expect(blogListHref("", "stress")).toBe("/blog?theme=stress");
    expect(blogListHref("", "stress", 2)).toBe("/blog?theme=stress&page=2");
    expect(blogListHref("/claire", null, 3)).toBe("/claire/blog?page=3");
  });
});
