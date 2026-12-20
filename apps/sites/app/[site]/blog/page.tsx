import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleCard } from "@/components/article-card";
import { blogListHref, blogThemes, parsePage, selectArticles } from "@/lib/blog-list";
import { getMotifTitles, getPublishedArticles, getSiteByKey, hasBlogAccess, siteBaseUrl } from "@/lib/site-data";
import { publicPathPrefix } from "@/lib/site-paths";

type Props = {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ theme?: string | string[]; page?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site: siteKey } = await params;
  const site = await getSiteByKey(siteKey);
  if (!site) return {};
  return {
    title: "Blog",
    description: `Les conseils bien-être de ${site.name}.`,
    // Une seule adresse de référence : les vues filtrées ou paginées montrent les mêmes articles
    alternates: { canonical: `${siteBaseUrl(site)}/blog` },
  };
}

/**
 * Liste du blog : filtres par thème (« Tous » + une pastille par spécialité
 * qui a des articles), grille de cartes sur trois colonnes, pagination. Le
 * thème et la page sont dans l'adresse (`?theme=`, `?page=`) : la page reste
 * rendue par le serveur, partageable, et fonctionne sans JavaScript.
 */
export default async function BlogIndexPage({ params, searchParams }: Props) {
  const { site: siteKey } = await params;
  const site = await getSiteByKey(siteKey);
  if (!site) notFound();
  // Formule sans blog : la rubrique n'existe pas sur le site public
  if (!hasBlogAccess(site)) notFound();
  const [articles, motifs, query] = await Promise.all([getPublishedArticles(site.id), getMotifTitles(site.id), searchParams]);
  const prefix = publicPathPrefix(siteKey);

  const themes = blogThemes(articles, motifs);
  const labels = new Map(motifs.map((motif) => [motif.slug, motif.title]));
  const { items, theme, page, pages } = selectArticles(articles, themes, query.theme, parsePage(query.page));

  const chip = "inline-flex min-h-11 items-center rounded-[var(--r-pill)] px-5 py-2 text-[0.95rem] font-medium transition-colors";
  const chipOn = "bg-[var(--site-primary)] text-white shadow-sm";
  const chipOff = "bg-[var(--site-surface)] text-[var(--site-primary-dark)] ring-1 ring-[var(--site-text)]/10 hover:bg-[var(--site-soft)]";
  const pager =
    "inline-flex min-h-11 items-center rounded-[var(--r-pill)] border border-[var(--site-primary)]/50 px-6 py-2.5 font-medium text-[var(--site-primary)] transition-colors hover:bg-[var(--site-soft)]";

  return (
    <main className="mx-auto max-w-7xl px-4 py-14 lg:py-16">
      <header className="max-w-3xl">
        <h1 className="text-[clamp(2rem,9.6vw,2.6rem)] font-semibold leading-[1.08] sm:text-[3.4rem]">Le blog</h1>
        <p className="mt-4 text-lg opacity-75">Conseils et repères bien-être, publiés régulièrement.</p>
      </header>

      {themes.length > 1 ? (
        <nav aria-label="Filtrer les articles par thème" data-testid="filtres-blog" className="mt-8 flex flex-wrap gap-2">
          <Link
            href={blogListHref(prefix, null)}
            scroll={false}
            aria-current={theme ? undefined : "page"}
            className={`${chip} ${theme ? chipOff : chipOn}`}
          >
            Tous
          </Link>
          {themes.map((item) => (
            <Link
              key={item.slug}
              href={blogListHref(prefix, item.slug)}
              scroll={false}
              aria-current={theme?.slug === item.slug ? "page" : undefined}
              className={`${chip} ${theme?.slug === item.slug ? chipOn : chipOff}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-10 opacity-70">Les premiers articles arrivent bientôt.</p>
      ) : (
        <div className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((article) => (
            <ArticleCard
              key={article.id}
              article={article}
              href={`${prefix}/blog/${article.slug}`}
              theme={article.motifSlug ? labels.get(article.motifSlug) : null}
            />
          ))}
        </div>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages du blog" className="mt-12 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
          {page > 1 ? (
            <Link href={blogListHref(prefix, theme?.slug ?? null, page - 1)} rel="prev" className={pager}>
              Articles plus récents
            </Link>
          ) : null}
          <p className="text-sm opacity-70">
            Page {page} sur {pages}
          </p>
          {page < pages ? (
            <Link href={blogListHref(prefix, theme?.slug ?? null, page + 1)} rel="next" className={pager}>
              Articles plus anciens
            </Link>
          ) : null}
        </nav>
      ) : null}
    </main>
  );
}
