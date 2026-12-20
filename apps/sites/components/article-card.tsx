import Link from "next/link";
import { formatDateFr } from "@theralys/shared";
import type { ArticleSummary } from "@/lib/site-data";
import { FallbackImage } from "./fallback-image";

/**
 * Carte d'un article dans la liste du blog : grande image,
 * thème, titre, extrait, puis « date · durée de lecture » et un bouton rond.
 * Toute la carte est cliquable (le lien du titre s'étend sur la carte).
 */
export function ArticleCard({
  article,
  href,
  theme,
}: {
  article: Pick<ArticleSummary, "title" | "excerpt" | "imageUrl" | "publishedAt" | "readingTimeMin">;
  href: string;
  /** Nom de la spécialité rattachée */
  theme?: string | null;
}) {
  return (
    <article
      data-testid="carte-article"
      className="group relative flex h-full flex-col overflow-hidden rounded-[var(--r-lg)] bg-[var(--site-surface)] shadow-sm ring-1 ring-[var(--site-text)]/5 transition duration-300 hover:-translate-y-1 hover:shadow-lg focus-within:ring-2 focus-within:ring-[var(--site-primary)]"
    >
      <div className="aspect-[4/3] overflow-hidden bg-gradient-to-br from-[var(--site-soft)] to-[var(--site-primary)]/25">
        {article.imageUrl ? (
          <FallbackImage
            src={article.imageUrl}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-6">
        {theme ? (
          <p className="text-[0.8rem] font-semibold uppercase tracking-wider text-[var(--site-primary)]">{theme}</p>
        ) : null}
        <h2 className="mt-2 text-xl font-semibold leading-snug">
          <Link href={href} className="outline-none after:absolute after:inset-0">
            {article.title}
          </Link>
        </h2>
        {article.excerpt ? (
          <p className="mt-2.5 line-clamp-3 text-[0.95rem] leading-relaxed opacity-75">{article.excerpt}</p>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <p className="text-sm opacity-60">
            {article.publishedAt ? `${formatDateFr(article.publishedAt)} · ` : null}
            {article.readingTimeMin} min de lecture
          </p>
          <span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--site-primary)]/40 text-[var(--site-primary)] transition-colors group-hover:border-[var(--site-primary)] group-hover:bg-[var(--site-primary)] group-hover:text-white"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      </div>
    </article>
  );
}
