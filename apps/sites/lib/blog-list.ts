/**
 * Liste du blog d'un site : filtres par thème et pagination. Fonctions pures
 * (la page lit `?theme=` et `?page=` dans l'adresse, rien n'est gardé côté
 * navigateur).
 */

/** Articles par page : quatre rangées de trois cartes sur ordinateur. */
export const BLOG_PAGE_SIZE = 12;

export type BlogTheme = { slug: string; label: string; count: number };

/**
 * Thèmes proposés en filtre : les spécialités du site qui ont au moins un
 * article publié, dans l'ordre des pages de spécialité. Un article rattaché à
 * une spécialité inconnue (page supprimée) reste visible sous « Tous ».
 */
export function blogThemes(
  articles: { motifSlug: string | null }[],
  motifs: { slug: string; title: string }[],
): BlogTheme[] {
  const counts = new Map<string, number>();
  for (const article of articles) {
    if (article.motifSlug) counts.set(article.motifSlug, (counts.get(article.motifSlug) ?? 0) + 1);
  }
  return motifs
    .filter((motif) => counts.has(motif.slug) && motif.title.trim())
    .map((motif) => ({ slug: motif.slug, label: motif.title.trim(), count: counts.get(motif.slug)! }));
}

/** Numéro de page lu dans l'adresse : un entier ≥ 1, sinon la première page. */
export function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d{1,4}$/.test(raw)) return 1;
  return Math.max(1, Number(raw));
}

/**
 * Articles à afficher : ceux du thème demandé (thème inconnu : tous), à la
 * page demandée (bornée à la dernière page).
 */
export function selectArticles<T extends { motifSlug: string | null }>(
  articles: T[],
  themes: BlogTheme[],
  wantedTheme: string | string[] | undefined,
  wantedPage: number,
  pageSize = BLOG_PAGE_SIZE,
): { items: T[]; theme: BlogTheme | null; page: number; pages: number; total: number } {
  const slug = Array.isArray(wantedTheme) ? wantedTheme[0] : wantedTheme;
  const theme = themes.find((t) => t.slug === slug) ?? null;
  const pool = theme ? articles.filter((article) => article.motifSlug === theme.slug) : articles;
  const pages = Math.max(1, Math.ceil(pool.length / pageSize));
  const page = Math.min(Math.max(1, wantedPage), pages);
  return { items: pool.slice((page - 1) * pageSize, page * pageSize), theme, page, pages, total: pool.length };
}

/** Adresse de la liste pour un thème et une page (première page et « Tous » : sans paramètre). */
export function blogListHref(prefix: string, theme: string | null, page = 1): string {
  const params = new URLSearchParams();
  if (theme) params.set("theme", theme);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `${prefix}/blog${query ? `?${query}` : ""}`;
}
