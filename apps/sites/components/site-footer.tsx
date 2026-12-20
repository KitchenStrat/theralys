import Link from "next/link";
import type { Page, Site } from "@theralys/db";
import { FOOTER_SOCIAL_NETWORKS, LEGAL_PAGES } from "@theralys/shared";
import { sitePlaces } from "@/lib/cabinets";
import { hasBlogAccess } from "@/lib/site-data";
import { homePath } from "@/lib/site-paths";
import { FallbackImage } from "./fallback-image";
import { ManageCookiesButton } from "./manage-cookies-button";
import { RdvButton } from "./rdv-button";
import { ArrowUpRight, PhoneButton } from "./sections";

export type FooterGoogleBusiness = {
  name: string | null;
  address: string | null;
  placeId: string | null;
  photoUrl: string | null;
};

function isPublicUrl(value: string | undefined): value is string {
  return typeof value === "string" && /^https?:\/\/\S+$/i.test(value.trim());
}

/** Vignette d'un cabinet sans photo (ou dont la photo ne se charge plus) : un repère de carte. */
function PlaceTile() {
  return (
    <span aria-hidden className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-white/10">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M12 21s-6.5-5.6-6.5-10.4a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z" strokeLinejoin="round" />
        <circle cx="12" cy="10.5" r="2.3" />
      </svg>
    </span>
  );
}

/**
 * Pied de page du template, sur fond sombre :
 * 1. le nom du site et les boutons de rendez-vous ;
 * 2. une carte par cabinet (photo, nom, adresse, lien vers l'itinéraire) et,
 *    à droite, les réseaux sociaux en liste ;
 * 3. les liens des pages, les pages légales, puis les mentions (avertissement,
 *    informations complémentaires, « Site créé avec Harmony »).
 * Toutes les données sont passées depuis le layout (aucune requête ici).
 */
export function SiteFooter({
  site,
  prefix,
  motifPages,
  google,
  phone,
  contactAddress,
  city,
}: {
  site: Site;
  /** Préfixe public des chemins du site (`publicPathPrefix`) : vide sur le domaine d'un client */
  prefix: string;
  /** Pages de spécialité activées */
  motifPages: Pick<Page, "id" | "slug" | "title">[];
  /** Fiche Google reliée (cabinet principal) */
  google: FooterGoogleBusiness | null;
  /** Téléphone de la section Contact de l'accueil */
  phone: string | null;
  /** Adresse de la section Contact de l'accueil (sans fiche Google) */
  contactAddress?: string | null;
  /** Ville du praticien */
  city?: string | null;
}) {
  const home = homePath(prefix);
  const footer = site.theme.footer ?? {};
  const text = footer.text?.trim();
  const details = footer.details?.trim();
  // Mêmes lieux que la section Contact ; une carte par lieu qui a une adresse
  const places = sitePlaces({
    siteName: site.name,
    theme: site.theme,
    googleName: google?.name,
    googleAddress: google?.address,
    googlePlaceId: google?.placeId,
    googlePhotoUrl: google?.photoUrl,
    contactAddress,
    city,
  }).filter((place) => place.address);
  const social = FOOTER_SOCIAL_NETWORKS.filter((n) => isPublicUrl(site.theme.social?.[n.key]));
  const cookieBanner = site.theme.tracking?.cookieBanner !== false;

  const link = "opacity-85 transition-opacity hover:opacity-100";
  // Au doigt, un lien fait au moins 40 px de haut
  const tap = "inline-block pointer-coarse:py-2.5";

  return (
    <footer className="bg-[var(--site-deep)] pb-8 pt-14 text-[var(--site-on-deep)]">
      <div className="mx-auto max-w-7xl px-4">
        {/* Nom du site et rendez-vous */}
        <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-6">
          <div className="min-w-0">
            <p
              className="text-[clamp(1.8rem,8vw,2.4rem)] font-semibold leading-tight sm:text-[2.8rem]"
              style={{ fontFamily: "var(--site-font-heading)" }}
            >
              {site.name}
            </p>
            {text ? <p className="mt-3 max-w-2xl text-[0.95rem] leading-relaxed opacity-85">{text}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <RdvButton siteId={site.id} bookingUrl={site.bookingUrl} />
            {phone ? <PhoneButton phone={phone} onDark /> : null}
          </div>
        </div>

        {/* Cabinets et réseaux sociaux */}
        {places.length > 0 || social.length > 0 ? (
          <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_auto] lg:gap-16">
            <ul data-testid="pied-cabinets" className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {places.map((place, i) => (
                <li key={i}>
                  <a
                    href={place.mapsUrl ?? "#contact"}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Voir l'itinéraire sur Google Maps"
                    className="group flex h-full items-center gap-4 rounded-[var(--r-lg)] bg-white/[0.06] p-3 pr-4 ring-1 ring-white/10 transition hover:bg-white/[0.11]"
                  >
                    {place.photoUrl ? (
                      <FallbackImage
                        src={place.photoUrl}
                        referrerPolicy={place.googlePhoto ? "no-referrer" : undefined}
                        className="h-16 w-16 shrink-0 rounded-[var(--r-md)] object-cover"
                        fallback={<PlaceTile />}
                      />
                    ) : (
                      <PlaceTile />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold leading-snug">{place.name}</span>
                      <span className="mt-0.5 block text-sm leading-snug opacity-75">{place.address}</span>
                    </span>
                    <span
                      aria-hidden
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-current/30 transition group-hover:bg-[var(--site-on-deep)] group-hover:text-[var(--site-deep)]"
                    >
                      <ArrowUpRight />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            {social.length > 0 ? (
              <ul aria-label="Réseaux sociaux" className="flex flex-wrap gap-x-8 lg:block lg:min-w-40">
                {social.map((network) => (
                  <li key={network.key}>
                    <a
                      href={site.theme.social![network.key]!.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 text-lg font-medium underline-offset-4 opacity-90 transition hover:underline hover:opacity-100"
                    >
                      <ArrowUpRight size={18} />
                      {network.label}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {/* Pages du site, puis pages légales */}
        <nav aria-label="Pied de page" className="mt-12 border-t border-white/10 pt-7">
          <ul className="flex flex-wrap gap-x-7 gap-y-2 text-[0.95rem] pointer-coarse:gap-y-0">
            <li>
              <Link href={home} className={`${link} ${tap}`}>
                Accueil
              </Link>
            </li>
            {motifPages.map((page) => (
              <li key={page.id}>
                <Link href={`${prefix}/motifs/${page.slug}`} className={`${link} ${tap}`}>
                  {page.title}
                </Link>
              </li>
            ))}
            {hasBlogAccess(site) ? (
              <li>
                <Link href={`${prefix}/blog`} className={`${link} ${tap}`}>
                  Blog
                </Link>
              </li>
            ) : null}
          </ul>
          <ul className="mt-4 flex flex-wrap gap-x-7 gap-y-2 text-sm pointer-coarse:mt-1 pointer-coarse:gap-y-0">
            {LEGAL_PAGES.map((page) => (
              <li key={page.slug}>
                <Link href={`${prefix}/${page.slug}`} className={`${link} ${tap}`}>
                  {page.title}
                </Link>
              </li>
            ))}
            {cookieBanner ? (
              <li>
                <ManageCookiesButton className={`${link} ${tap} underline decoration-current/40 underline-offset-2`} />
              </li>
            ) : null}
          </ul>
        </nav>

        <div className="mt-8 border-t border-white/10 pt-6 text-sm opacity-70">
          <p className="max-w-3xl leading-relaxed">
            Ce site présente une activité de bien-être qui ne se substitue ni à un avis médical ni à un suivi
            par un professionnel de santé.
          </p>
          {details ? <p className="mt-3 whitespace-pre-line leading-relaxed">{details}</p> : null}
          <p className="mt-3">
            © {new Date().getFullYear()} {site.name} · Site créé avec{" "}
            <a
              href="https://harmony-web.fr"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:opacity-100"
            >
              Harmony
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
