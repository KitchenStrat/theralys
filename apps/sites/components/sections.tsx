import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { GoogleReview, Site } from "@theralys/db";

/** Avis tel que lu pour le site public (colonnes d'origine seulement, voir lib/site-data.ts). */
export type PublicReview = Pick<
  GoogleReview,
  "id" | "siteId" | "sourceReviewId" | "authorName" | "authorPhotoUrl" | "rating" | "text" | "reviewedAt" | "syncedAt"
>;
import {
  futureBodyText,
  imageFocusPosition,
  isSectionVisible,
  reviewDateFr,
  sectionIconMarkup,
  SECTION_LABELS,
  specialtyIconFor,
  type Section,
} from "@theralys/shared";
import { cabinetAddressLine, cabinetMapsUrl, visibleCabinets } from "@/lib/cabinets";
import type { EditorRef } from "@/lib/editor-refs";
import { GoogleG, GoogleReviewsCarousel, GoogleStars } from "./google-reviews";
import { Markdown } from "./markdown";
import { RdvButton } from "./rdv-button";

export type SectionContext = {
  site: Site;
  /** Préfixe public des chemins du site (`publicPathPrefix`) : vide sur le domaine d'un client */
  prefix: string;
  reviews: PublicReview[];
  googleRating: number | null;
  googleReviewCount: number | null;
  /** Fiche Google reliée (avis réels) : identifiant, nom, adresse et photo */
  googlePlaceId?: string | null;
  googleBusinessName?: string | null;
  googleAddress?: string | null;
  googlePhotoUrl?: string | null;
  /** Slugs des pages de motifs visibles (gating par formule) — null = tous */
  allowedMotifSlugs?: string[] | null;
  /** Coordonnées extraites de la section contact (réutilisées par le hero) */
  phone?: string | null;
  address?: string | null;
};

/**
 * Rendu d'une liste de sections typées (contenu structuré, jamais de HTML libre).
 *
 * Repères pour l'éditeur du studio (lus par EditorBridge) sur le conteneur de
 * chaque section :
 * - `data-hy-section="<index>"` : section propre à la page (index dans
 *   `page.sections` en base), ou `data-hy-shared="<type>"` : section héritée
 *   de l'accueil (avis, contact d'une page de spécialité) — sans index ;
 * - `data-hy-label` : libellé lisible (SECTION_LABELS) pour l'étiquette de survol ;
 * - `data-hy-hidden="1"` : section masquée, rendue en barre dans l'aperçu.
 *
 * `editorRefs` (même longueur que `sections`, défaut : l'index) dit à quoi
 * chaque section correspond ; `preview` (aperçu de l'éditeur, en-tête
 * `x-hy-preview`) remplace les sections masquées par une barre cliquable au
 * lieu de les retirer comme sur le site public.
 */
export function Sections({
  sections,
  ctx,
  editorRefs,
  preview = false,
}: {
  sections: Section[];
  ctx: SectionContext;
  editorRefs?: EditorRef[];
  preview?: boolean;
}) {
  const contact = sections.find((s): s is Extract<Section, { type: "contact" }> => s.type === "contact");
  const enriched: SectionContext = {
    ...ctx,
    phone: ctx.phone ?? contact?.phone ?? null,
    address: ctx.address ?? contact?.address ?? null,
  };
  // Les fondus entre sections (prevType/nextType) ne regardent que les
  // sections réellement rendues : une section masquée n'est pas une voisine.
  const entries = sections.map((section, i) => ({
    section,
    ref: editorRefs?.[i] ?? { index: i },
    visible: isSectionVisible(section),
  }));
  const rendered = entries.filter((e) => e.visible);
  return (
    <>
      {entries.map((entry, i) => {
        const marker = editorMarker(entry.ref, entry.section);
        if (!entry.visible) {
          if (!preview) return null;
          return <HiddenSectionBar key={`${entry.section.type}-${i}`} marker={marker} section={entry.section} />;
        }
        const at = rendered.indexOf(entry);
        return (
          <div key={`${entry.section.type}-${i}`} {...marker}>
            <SectionRenderer
              section={entry.section}
              ctx={enriched}
              prevType={rendered[at - 1]?.section.type}
              nextType={rendered[at + 1]?.section.type}
            />
          </div>
        );
      })}
    </>
  );
}

type EditorMarker = {
  "data-hy-section"?: number;
  "data-hy-shared"?: Section["type"];
  "data-hy-label": string;
};

/** Attributs `data-hy-*` du conteneur d'une section (cf. doc de `Sections`). */
function editorMarker(ref: EditorRef, section: Section): EditorMarker {
  const label = SECTION_LABELS[section.type];
  return "shared" in ref
    ? { "data-hy-shared": section.type, "data-hy-label": label }
    : { "data-hy-section": ref.index, "data-hy-label": label };
}

/**
 * Aperçu de l'éditeur : une section masquée devient une fine barre. Le clic
 * (capté par EditorBridge) la sélectionne dans le studio, qui propose de la
 * réafficher. Jamais rendue sur le site public ; dans l'aperçu, affichée
 * seulement une fois l'éditeur connecté (classe `hy-editing`).
 */
function HiddenSectionBar({ marker, section }: { marker: EditorMarker; section: Section }) {
  return (
    <div
      {...marker}
      data-hy-hidden="1"
      role="note"
      // Visible seulement quand l'éditeur est connecté (classe `hy-editing`
      // posée par EditorBridge) : avec le cookie d'aperçu, le praticien qui
      // ouvre son site dans le même navigateur ne doit pas voir ces barres
      className="hidden items-center justify-center gap-2 border-y border-dashed border-[var(--site-text)]/15 bg-[var(--site-soft)]/50 px-4 py-2.5 text-center text-sm text-[var(--site-text)]/70 [.hy-editing_&]:flex"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden className="shrink-0">
        <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.3A10.5 10.5 0 0 1 12 5c5 0 9 4.5 10 7-0.4 1-1.3 2.3-2.6 3.5M6.6 6.6C4.1 8.2 2.5 10.6 2 12c1 2.5 5 7 10 7 1.5 0 2.9-.4 4.1-1" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>
        Section masquée : <span className="font-medium">{SECTION_LABELS[section.type]}</span>
      </span>
      <span aria-hidden>—</span>
      <span className="font-semibold text-[var(--site-primary)] underline decoration-current/40 underline-offset-2">
        Afficher
      </span>
    </div>
  );
}

function SectionRenderer({
  section,
  ctx,
  prevType,
  nextType,
}: {
  section: Section;
  ctx: SectionContext;
  prevType?: Section["type"];
  nextType?: Section["type"];
}) {
  switch (section.type) {
    case "hero":
      return <Hero section={section} ctx={ctx} />;
    case "highlights":
      // Suivie de la bande sombre des spécialités : fondu direct, sans
      // repasser par le fond clair (évite le « flash » entre deux sections foncées)
      return <Highlights section={section} mergeBottom={nextType === "specialties"} />;
    case "specialties":
      return <Specialties section={section} ctx={ctx} mergedTop={prevType === "highlights"} />;
    case "future":
      return <Future section={section} ctx={ctx} />;
    case "about":
      return <About section={section} ctx={ctx} />;
    case "reviews":
      return <Reviews section={section} ctx={ctx} />;
    case "process":
      return <Process section={section} ctx={ctx} />;
    case "faq":
      return <Faq section={section} ctx={ctx} />;
    case "contact":
      return <Contact section={section} ctx={ctx} />;
    case "richText":
      return <RichText section={section} />;
    case "cta":
      return <Cta section={section} ctx={ctx} />;
  }
}

// ─── Éléments décoratifs partagés (cf. sites de référence) ───────────────────

/** Petit badge pilule au-dessus des titres de section. */
function Pill({ children, onDark = false }: { children: React.ReactNode; onDark?: boolean }) {
  return (
    <span
      className={
        onDark
          ? "inline-block rounded-[var(--r-pill)] border border-current/30 px-5 py-2 text-[0.85rem] font-medium uppercase tracking-wider opacity-90"
          : "inline-block rounded-[var(--r-pill)] bg-[var(--site-soft)] px-5 py-2 text-[0.85rem] font-medium uppercase tracking-wider text-[var(--site-primary-dark)]"
      }
    >
      {children}
    </span>
  );
}

/** Séparateur décoratif : rangée de losanges pointillés. */
function DotsRow({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`flex items-center justify-center gap-2.5 ${className}`}>
      {Array.from({ length: 17 }).map((_, i) => (
        <span key={i} className="h-1.5 w-1.5 rotate-45 bg-current opacity-30" />
      ))}
    </span>
  );
}

/** Photo aux coins très arrondis (arche) avec repli dégradé sans image. */
function ArchImage({
  url,
  alt,
  arch = "tl",
  className = "",
}: {
  url?: string;
  alt: string;
  arch?: "tl" | "top";
  className?: string;
}) {
  const radius =
    arch === "top"
      ? "rounded-[var(--r-xl)] rounded-t-[var(--r-arch)]"
      : "rounded-[var(--r-xl)] lg:rounded-tl-[var(--r-arch)]";
  if (!url) {
    return (
      <div
        aria-hidden
        className={`${radius} bg-gradient-to-br from-[var(--site-soft)] via-[var(--site-soft)] to-[var(--site-primary)]/30 ${className}`}
      />
    );
  }
  return <img src={url} alt={alt} className={`${radius} object-cover ${className}`} />;
}

/** Bouton téléphone en pilule contour. */
function PhoneButton({ phone, onDark = false }: { phone: string; onDark?: boolean }) {
  return (
    <a
      href={`tel:${phone.replace(/\s/g, "")}`}
      className={
        onDark
          ? "inline-flex items-center justify-center gap-2 rounded-[var(--r-pill)] border border-current/40 max-w-full px-5 py-3.5 text-base font-medium min-[360px]:px-7 min-[360px]:text-[1.05rem] transition-opacity hover:opacity-80"
          : "inline-flex items-center justify-center gap-2 rounded-[var(--r-pill)] border border-[var(--site-primary)]/50 max-w-full px-5 py-3.5 text-base font-medium text-[var(--site-primary)] transition-colors hover:bg-[var(--site-soft)] min-[360px]:px-7 min-[360px]:text-[1.05rem]"
      }
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
      Appeler au {phone}
    </a>
  );
}

/**
 * Icône d'encart par nom (points forts, infos pratiques, badges, cartes de
 * spécialité). Le dessin vient de SECTION_ICON_SVG (@theralys/shared), source
 * unique partagée avec le sélecteur du studio ; repli : cœur si le nom est
 * inconnu. Le balisage interne est une constante du dépôt (jamais une saisie
 * de l'utilisateur) : son injection brute est sûre.
 */
function SectionIcon({
  name,
  size = 28,
  strokeWidth = 1.6,
}: {
  name?: string;
  size?: number;
  strokeWidth?: number;
}) {
  const inner = sectionIconMarkup(name);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden>
      <g dangerouslySetInnerHTML={{ __html: inner }} />
    </svg>
  );
}

/** Seuls ces schémas d'URL sont rendus en lien (jamais javascript: etc.). */
const SAFE_LINK = /^(https?:\/\/|mailto:|tel:|\/|#)/i;

/** [texte](url) → lien ; le texte d'un lien reste brut (pas de gras imbriqué). */
function richLinks(text: string, keyBase: string, links: boolean): ReactNode[] {
  const parts = text.split(/(\[[^\]\n]+\]\([^)\s]+\))/g);
  return parts.map((part, i) => {
    const match = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(part);
    if (!match || !SAFE_LINK.test(match[2] ?? "")) return part;
    const [, label, href] = match;
    // Contexte déjà cliquable (carte <Link>) : pas de <a> imbriqué, libellé seul
    if (!links) return label;
    const external = /^https?:\/\//i.test(href ?? "");
    return (
      <a
        key={`${keyBase}-${i}`}
        href={href}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        className="underline decoration-current/50 underline-offset-2 transition-opacity hover:opacity-75"
      >
        {label}
      </a>
    );
  });
}

/**
 * Rendu inline léger des textes générés : **gras** et [liens](url) — jamais
 * de HTML libre. `strongClass` adapte l'accent au contexte (couleur de marque
 * dans les titres, graisse dans le corps de texte).
 */
function Rich({
  text,
  strongClass = "font-semibold",
  links = true,
}: {
  text: string;
  strongClass?: string;
  /** false : les [liens](url) s'affichent en texte simple (contexte déjà cliquable) */
  links?: boolean;
}) {
  // Gras d'abord (quantificateur paresseux : le contenu peut contenir un
  // « * » isolé), puis liens à l'intérieur de chaque segment.
  const parts = text.split(/(\*\*.+?\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={i} className={strongClass}>
            {richLinks(part.slice(2, -2), `b${i}`, links)}
          </strong>
        ) : (
          richLinks(part, `p${i}`, links)
        ),
      )}
    </>
  );
}

const BULLET_LINE = /^[-•]\s+/;
const NUMBER_LINE = /^\d{1,2}[.)]\s+/; // 1-2 chiffres : « 1993. Année… » reste du texte

/**
 * Rendu multi-lignes : les suites de lignes « - … » deviennent une vraie
 * liste à puces, « 1. … » une liste numérotée ; le reste garde ses retours à
 * la ligne (whitespace-pre-line). À placer dans un conteneur non-<p>.
 */
function RichBlocks({
  text,
  strongClass,
  markerClass = "marker:text-[var(--site-primary)]",
}: {
  text: string;
  strongClass?: string;
  markerClass?: string;
}) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    // Une liste numérotée ne démarre qu'à « 1. » : « 3) suite » ou
    // « 10. rue de la République » restent du texte ordinaire.
    const kind = BULLET_LINE.test(line) ? "ul" : /^1[.)]\s+/.test(line) ? "ol" : "text";
    const run: string[] = [];
    while (i < lines.length) {
      const current = lines[i] ?? "";
      const currentKind =
        BULLET_LINE.test(current) ? "ul"
        : (run.length > 0 && kind === "ol" ? NUMBER_LINE : /^1[.)]\s+/).test(current) ? "ol"
        : "text";
      if (currentKind !== kind) break;
      run.push(current);
      i++;
    }
    if (kind === "text") {
      blocks.push(
        <span key={blocks.length} className="whitespace-pre-line">
          {run.map((l, j) => (
            <Fragment key={j}>
              <Rich text={l} strongClass={strongClass} />
              {j < run.length - 1 ? "\n" : null}
            </Fragment>
          ))}
        </span>,
      );
    } else {
      const List = kind === "ul" ? "ul" : "ol";
      blocks.push(
        <List
          key={blocks.length}
          className={`my-1.5 space-y-1.5 pl-5 ${markerClass} ${kind === "ul" ? "list-disc" : "list-decimal"}`}
        >
          {run.map((l, j) => (
            <li key={j}>
              <Rich
                text={l.replace(kind === "ul" ? BULLET_LINE : NUMBER_LINE, "")}
                strongClass={strongClass}
              />
            </li>
          ))}
        </List>,
      );
    }
  }
  return <>{blocks}</>;
}

/** Badge chiffré flottant sur la photo du hero (« +300 / Patients accompagnés »). */
function StatBadge({ stat }: { stat: { icon?: string; value: string; label: string } }) {
  return (
    <span className="flex items-center gap-3 rounded-[var(--r-md)] bg-[var(--site-deep)]/90 px-5 py-3 text-[var(--site-on-deep)] shadow-xl shadow-black/25 backdrop-blur-sm">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--site-on-deep)] text-[var(--site-deep)]">
        <SectionIcon name={stat.icon} size={24} />
      </span>
      <span className="min-w-0">
        <span className="block text-xl font-bold leading-tight">{stat.value}</span>
        <span className="block text-xs opacity-85">{stat.label}</span>
      </span>
    </span>
  );
}

/** Lien vers la fiche sur Google Maps (place_id quand une fiche est reliée). */
function googleMapsUrl(ctx: SectionContext, address: string | null): string | null {
  if (!address) return null;
  const query = `${ctx.googleBusinessName ?? ctx.site.name}, ${address}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}${
    ctx.googlePlaceId ? `&query_place_id=${encodeURIComponent(ctx.googlePlaceId)}` : ""
  }`;
}

// ─── Sections ────────────────────────────────────────────────────────────────

function Hero({ section, ctx }: { section: Extract<Section, { type: "hero" }>; ctx: SectionContext }) {
  const showRating =
    section.showGoogleRating && ctx.googleRating !== null && ctx.googleRating > 0;
  const cardAddress = ctx.googleAddress ?? ctx.address ?? null;
  const mapsUrl = googleMapsUrl(ctx, cardAddress);

  const cardInner = (
    <>
      {ctx.googlePhotoUrl ? (
        <img
          src={ctx.googlePhotoUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="h-12 w-12 shrink-0 rounded-full object-cover"
        />
      ) : null}
      <span className="min-w-0">
        <span className="block text-sm font-semibold">
          {ctx.googleBusinessName ?? ctx.site.name}
        </span>
        {cardAddress ? (
          <span className="block max-w-56 truncate text-xs opacity-70">{cardAddress}</span>
        ) : null}
        {showRating ? (
          <span className="flex items-center gap-1.5 text-xs">
            <GoogleStars rating={ctx.googleRating!} />
            <span className="opacity-70">
              {ctx.googleReviewCount ? `${ctx.googleReviewCount} avis Google` : "Avis Google"}
            </span>
          </span>
        ) : null}
      </span>
      {showRating ? <GoogleG className="ml-1 h-5 w-5 shrink-0" /> : null}
    </>
  );
  const googleCard = mapsUrl ? (
    <a
      href={mapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      title="Voir la fiche sur Google Maps"
      className="inline-flex max-w-full items-center gap-3 rounded-[var(--r-md)] bg-[var(--site-surface)] px-5 py-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      {cardInner}
    </a>
  ) : (
    <div className="inline-flex max-w-full items-center gap-3 rounded-[var(--r-md)] bg-[var(--site-surface)] px-5 py-3 shadow-sm">
      {cardInner}
    </div>
  );
  // Cabinets supplémentaires : mêmes cartes, lien Google Maps sur l'adresse
  const cabinets = visibleCabinets(ctx.site.theme);
  const cabinetCards = (
    <div className="mt-8 flex flex-wrap items-stretch gap-3">
      {googleCard}
      {cabinets.map((cabinet, i) => (
        <a
          key={i}
          href={cabinetMapsUrl(cabinet)}
          target="_blank"
          rel="noopener noreferrer"
          title="Voir sur Google Maps"
          className="inline-flex max-w-full items-center gap-3 rounded-[var(--r-md)] bg-[var(--site-surface)] px-5 py-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
        >
          {cabinet.photoUrl ? (
            <img src={cabinet.photoUrl} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
          ) : null}
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{cabinet.name}</span>
            <span className="block max-w-56 truncate text-xs opacity-70">
              {cabinetAddressLine(cabinet)}
            </span>
          </span>
        </a>
      ))}
    </div>
  );

  const content = (
    <>
      {section.badge ? <Pill>{section.badge}</Pill> : null}
      <h1 className="mt-6 text-[clamp(2rem,10.5vw,2.75rem)] font-semibold leading-[1.06] text-[var(--site-primary-dark)] sm:text-[4.3rem]">
        <Rich text={section.title} strongClass="text-[var(--site-primary)]" />
      </h1>
      <div className="mt-7 max-w-xl space-y-4 text-xl opacity-85">
        {section.paragraphs.map((p, i) => (
          <div key={i}>
            <RichBlocks text={p} />
          </div>
        ))}
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <RdvButton siteId={ctx.site.id} bookingUrl={ctx.site.bookingUrl} label={section.ctaLabel} />
        {ctx.phone ? <PhoneButton phone={ctx.phone} /> : null}
      </div>
      {cabinetCards}
    </>
  );

  const stats = section.stats ?? [];

  // Sans photo : mise en page d'origine avec panneau dégradé
  if (!section.imageUrl) {
    return (
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-12 lg:grid-cols-[1.05fr_1fr] lg:py-20">
          <div className="hy-rise">{content}</div>
          <div className="relative">
            <ArchImage url={undefined} alt="" className="h-full max-h-[30rem] min-h-[20rem] w-full lg:min-h-[26rem]" />
            {stats[0] ? (
              <div className="hy-rise absolute left-4 top-6">
                <StatBadge stat={stats[0]} />
              </div>
            ) : null}
            {stats[1] ? (
              <div className="hy-rise absolute bottom-6 right-4" style={{ animationDelay: "0.25s" }}>
                <StatBadge stat={stats[1]} />
              </div>
            ) : null}
          </div>
        </div>
        <DotsRow className="pb-10 text-[var(--site-primary)] lg:pb-12" />
      </section>
    );
  }

  // Avec photo : hero cinématique — image pleine hauteur fondue dans le fond
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="glow h-[26rem] w-[26rem] opacity-50"
        style={{
          right: "-4rem",
          top: "-6rem",
          background: "radial-gradient(circle, color-mix(in srgb, var(--site-primary) 16%, transparent), transparent 70%)",
        }}
      />
      <div aria-hidden className="absolute inset-y-0 left-0 hidden w-[47%] overflow-hidden lg:block">
        <img
          src={section.imageUrl}
          alt=""
          className="hy-kenburns h-full w-full object-cover"
          style={{
            objectPosition: imageFocusPosition(section.imageFocus),
            transformOrigin: imageFocusPosition(section.imageFocus),
            maskImage:
              "linear-gradient(to right, black 96%, transparent 99%), linear-gradient(to bottom, black 96%, transparent 98.5%)",
            WebkitMaskImage:
              "linear-gradient(to right, black 96%, transparent 99%), linear-gradient(to bottom, black 96%, transparent 98.5%)",
            maskComposite: "intersect",
            WebkitMaskComposite: "source-in",
          }}
        />
      </div>
      <div className="relative lg:hidden">
        <img
          src={section.imageUrl}
          alt=""
          className="max-h-[44vh] w-full object-cover"
          style={{
            objectPosition: imageFocusPosition(section.imageFocus, "top"),
            maskImage: "linear-gradient(to bottom, black 96%, transparent 98.5%)",
            WebkitMaskImage: "linear-gradient(to bottom, black 96%, transparent 98.5%)",
          }}
        />
        {stats[0] ? (
          <div className="hy-rise absolute left-4 top-4">
            <StatBadge stat={stats[0]} />
          </div>
        ) : null}
      </div>
      {stats.length > 0 ? (
        <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-[47%] lg:block">
          {stats[0] ? (
            <div className="hy-rise absolute left-10 top-12">
              <StatBadge stat={stats[0]} />
            </div>
          ) : null}
          {stats[1] ? (
            <div className="hy-rise absolute bottom-14 right-6" style={{ animationDelay: "0.25s" }}>
              <StatBadge stat={stats[1]} />
            </div>
          ) : null}
          {stats[2] ? (
            <div className="hy-rise absolute bottom-14 left-10" style={{ animationDelay: "0.4s" }}>
              <StatBadge stat={stats[2]} />
            </div>
          ) : null}
        </div>
      ) : null}
      {/* Le texte démarre après la photo (47 % de la largeur) + une gouttière :
          la colonne suit la largeur de l'écran, pas un conteneur centré, sinon
          les deux se chevauchent entre 1024 et 1600 px. */}
      <div className="relative flex px-4 pb-14 pt-2 lg:min-h-[40rem] lg:items-center lg:py-24 lg:pl-[calc(47%+3rem)] lg:pr-6 xl:pl-[calc(47%+4rem)] xl:pr-10">
        <div className="hy-rise w-full min-w-0 lg:max-w-[46rem]">{content}</div>
      </div>
      <DotsRow className="pb-10 text-[var(--site-primary)] lg:pb-12" />
    </section>
  );
}

/** Bandeau de points forts sur fond coloré, entre le hero et les spécialités. */
function Highlights({
  section,
  mergeBottom = false,
}: {
  section: Extract<Section, { type: "highlights" }>;
  mergeBottom?: boolean;
}) {
  if (section.items.length === 0) return null;
  const cols =
    section.items.length >= 4
      ? "lg:grid-cols-4"
      : section.items.length === 3
        ? "lg:grid-cols-3"
        : "lg:grid-cols-2";
  return (
    <section
      className="relative overflow-hidden pb-14 pt-24 lg:pb-16"
      style={{
        background: mergeBottom
          ? "linear-gradient(to bottom, var(--site-bg), var(--site-primary) 1.25rem, var(--site-primary) calc(100% - 3rem), var(--site-deep))"
          : "linear-gradient(to bottom, var(--site-bg), var(--site-primary) 1.25rem, var(--site-primary) calc(100% - 1.25rem), var(--site-bg))",
      }}
    >
      <div aria-hidden className="wave-bg-light absolute inset-0" />
      <div className={`relative mx-auto grid max-w-7xl gap-7 px-4 sm:grid-cols-2 ${cols}`}>
        {section.items.map((item, i) => (
          <div
            key={i}
            style={{ transitionDelay: `${Math.min(i, 5) * 80}ms` }}
            className="reveal flex flex-col items-center justify-center rounded-[var(--r-md)] bg-[var(--site-bg)] px-7 py-10 text-center text-[var(--site-text)] shadow-lg shadow-black/15"
          >
            <span className="flex h-14 w-14 items-center justify-center text-[var(--site-primary)]">
              <SectionIcon name={item.icon} size={46} strokeWidth={1.9} />
            </span>
            <h3 className="mt-4 text-[1.55rem] font-bold leading-snug">
              <Rich text={item.title} strongClass="text-[var(--site-primary)]" />
            </h3>
            {item.text ? (
              <p className="mt-2.5 text-[1.08rem] leading-relaxed opacity-75">
                <Rich text={item.text} />
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function Specialties({
  section,
  ctx,
  mergedTop = false,
}: {
  section: Extract<Section, { type: "specialties" }>;
  ctx: SectionContext;
  mergedTop?: boolean;
}) {
  // Toutes les spécialités restent affichées quelle que soit la formule ;
  // seules les cartes dont la page secondaire est accessible sont cliquables
  // (au-delà du nombre de pages de la formule : cartes simples, sans lien « En savoir plus »).
  const items = section.items;
  const isLinked = (slug: string) =>
    !ctx.allowedMotifSlugs || ctx.allowedMotifSlugs.includes(slug);
  if (items.length === 0) return null;
  return (
    <section
      id="specialites"
      className={`${mergedTop ? "fade-deep-bottom" : "fade-deep-both"} relative scroll-mt-20 py-20 text-[var(--site-on-deep)] lg:py-24`}
    >
      <div aria-hidden className="wave-bg-light stage-light absolute inset-0" />
      <div className="relative mx-auto max-w-7xl px-4">
        <div className="reveal text-center">
          <Pill onDark>Motifs de consultation</Pill>
          <h2 className="mx-auto mt-5 max-w-2xl text-[clamp(1.9rem,9.6vw,2.6rem)] font-semibold leading-[1.08] sm:text-[3.4rem]">
            <Rich text={section.title} strongClass="font-black" />
          </h2>
          <DotsRow className="mt-6" />
          {section.intro ? (
            <p className="mx-auto mt-5 max-w-2xl text-xl opacity-80">
              <Rich text={section.intro} />
            </p>
          ) : null}
        </div>
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, index) => {
            const inner = (
              <>
                <span
                  aria-hidden
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--site-soft)] text-[var(--site-primary)]"
                >
                  <SectionIcon name={item.icon ?? specialtyIconFor(item.title, index)} size={32} />
                </span>
                <h3 className="mt-6 text-2xl font-semibold group-hover:text-[var(--site-primary)]">
                  <Rich text={item.title} strongClass="text-[var(--site-primary)]" links={false} />
                </h3>
                <p className="mt-3 text-[1.05rem] leading-relaxed opacity-75">
                  <Rich text={item.excerpt} links={false} />
                </p>
              </>
            );
            const cardClass =
              "reveal group rounded-[var(--r-lg)] bg-[var(--site-bg)] p-10 text-[var(--site-text)] shadow-lg shadow-black/10";
            const delay = { transitionDelay: `${Math.min(index, 5) * 70}ms` };
            return isLinked(item.slug) ? (
              <Link
                key={item.slug}
                href={`${ctx.prefix}/motifs/${item.slug}`}
                style={delay}
                className={`${cardClass} transition-transform hover:-translate-y-1`}
              >
                {inner}
                <span className="mt-6 inline-block text-[1.05rem] font-medium text-[var(--site-primary)]">
                  En savoir plus →
                </span>
              </Link>
            ) : (
              <div key={item.slug} style={delay} className={cardClass}>
                {inner}
              </div>
            );
          })}
        </div>
        <div className="mt-12 text-center">
          <RdvButton siteId={ctx.site.id} bookingUrl={ctx.site.bookingUrl} />
        </div>
      </div>
    </section>
  );
}

/** Projection positive : liste à puces à gauche, photo de séance fondue à droite. */
function Future({ section, ctx }: { section: Extract<Section, { type: "future" }>; ctx: SectionContext }) {
  return (
    <section className="relative scroll-mt-20 overflow-hidden">
      <div
        aria-hidden
        className="glow h-80 w-80 opacity-40"
        style={{
          left: "-5rem",
          bottom: "-4rem",
          background: "radial-gradient(circle, color-mix(in srgb, var(--site-primary) 18%, transparent), transparent 70%)",
        }}
      />
      {section.imageUrl ? (
        <>
          <div className="relative lg:hidden">
            <img
              src={section.imageUrl}
              alt=""
              className="max-h-[44vh] w-full object-cover"
              style={{
                objectPosition: imageFocusPosition(section.imageFocus),
                maskImage: "linear-gradient(to bottom, black 96%, transparent 99%)",
                WebkitMaskImage: "linear-gradient(to bottom, black 96%, transparent 99%)",
              }}
            />
          </div>
          <div aria-hidden className="absolute inset-y-0 right-0 hidden w-[44%] overflow-hidden lg:block">
            <img
              src={section.imageUrl}
              alt=""
              className="h-full w-full object-cover"
              style={{
                objectPosition: imageFocusPosition(section.imageFocus),
                maskImage:
                  "linear-gradient(to left, black 96%, transparent 99%), linear-gradient(to bottom, black 97%, transparent 99%), linear-gradient(to top, black 97%, transparent 99%)",
                WebkitMaskImage:
                  "linear-gradient(to left, black 96%, transparent 99%), linear-gradient(to bottom, black 97%, transparent 99%), linear-gradient(to top, black 97%, transparent 99%)",
                maskComposite: "intersect",
                WebkitMaskComposite: "source-in",
              }}
            />
          </div>
        </>
      ) : null}
      <div className="relative mx-auto flex max-w-7xl px-4 py-12 lg:min-h-[42rem] lg:items-center lg:py-24">
        <div className="reveal lg:w-[55%] lg:pr-8">
          {section.badge ? <Pill>{section.badge}</Pill> : null}
          <h2 className="mt-5 text-[clamp(1.9rem,9.6vw,2.6rem)] font-semibold leading-[1.08] sm:text-[3.4rem]">
            <Rich text={section.title} strongClass="text-[var(--site-primary)]" />
          </h2>
          <div className="mt-6 text-[1.1rem] leading-relaxed opacity-90 [&_ul]:my-4 [&_ul]:space-y-3 [&_ol]:my-4 [&_ol]:space-y-3">
            <RichBlocks text={futureBodyText(section)} />
          </div>
          <div className="mt-9">
            <RdvButton siteId={ctx.site.id} bookingUrl={ctx.site.bookingUrl} label={section.ctaLabel} />
          </div>
        </div>
      </div>
    </section>
  );
}

function About({ section, ctx }: { section: Extract<Section, { type: "about" }>; ctx: SectionContext }) {
  // Avec photo : portrait plein hauteur fondu à gauche (comme le hero)
  if (section.imageUrl) {
    return (
      <section id="a-propos" className="wave-bg relative scroll-mt-20 overflow-hidden">
        <div
          aria-hidden
          className="glow h-96 w-96 opacity-50"
          style={{
            right: "-6rem",
            top: "10%",
            background: "radial-gradient(circle, color-mix(in srgb, var(--site-primary) 22%, transparent), transparent 70%)",
          }}
        />
        <div className="relative lg:hidden">
          <img
            src={section.imageUrl}
            alt=""
            className="max-h-[44vh] w-full object-cover"
            style={{
              objectPosition: imageFocusPosition(section.imageFocus, "top"),
              maskImage: "linear-gradient(to bottom, black 96%, transparent 99%)",
              WebkitMaskImage: "linear-gradient(to bottom, black 96%, transparent 99%)",
            }}
          />
        </div>
        <div aria-hidden className="absolute inset-y-0 left-0 hidden w-[44%] overflow-hidden lg:block">
          <img
            src={section.imageUrl}
            alt=""
            className="h-full w-full object-cover"
            style={{
              objectPosition: imageFocusPosition(section.imageFocus),
              maskImage:
                "linear-gradient(to right, black 96%, transparent 99%), linear-gradient(to bottom, black 97%, transparent 99%), linear-gradient(to top, black 97%, transparent 99%)",
              WebkitMaskImage:
                "linear-gradient(to right, black 96%, transparent 99%), linear-gradient(to bottom, black 97%, transparent 99%), linear-gradient(to top, black 97%, transparent 99%)",
              maskComposite: "intersect",
              WebkitMaskComposite: "source-in",
            }}
          />
        </div>
        <div className="relative mx-auto flex max-w-7xl px-4 py-12 lg:min-h-[42rem] lg:items-center lg:justify-end lg:py-24">
          <div className="reveal lg:w-[55%] lg:pl-8">
            <Pill>Votre praticien·ne</Pill>
            <h2 className="mt-5 text-[clamp(1.9rem,9.6vw,2.6rem)] font-semibold leading-[1.08] sm:text-[3.4rem]"><Rich text={section.title} strongClass="text-[var(--site-primary)]" /></h2>
            <div className="mt-7 space-y-4 text-xl opacity-85">
              {section.paragraphs.map((p, i) => (
                <div key={i} className="leading-relaxed">
                  <RichBlocks text={p} />
                </div>
              ))}
            </div>
            {section.infoCards && section.infoCards.length > 0 ? (
              <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {section.infoCards.map((card, i) => (
                  <div
                    key={i}
                    style={{ transitionDelay: `${Math.min(i, 4) * 80}ms` }}
                    className="reveal rounded-[var(--r-md)] bg-[var(--site-soft)]/60 p-6 text-center"
                  >
                    <span className="mx-auto flex h-11 w-11 items-center justify-center text-[var(--site-primary)]">
                      <SectionIcon name={card.icon} size={30} />
                    </span>
                    <h3 className="mt-2.5 text-lg font-bold">
                      <Rich text={card.title} strongClass="text-[var(--site-primary)]" />
                    </h3>
                    <div className="mt-1.5 text-[0.95rem] leading-relaxed opacity-80">
                      <RichBlocks text={card.text} />
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <RdvButton siteId={ctx.site.id} bookingUrl={ctx.site.bookingUrl} />
              {ctx.phone ? <PhoneButton phone={ctx.phone} /> : null}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Sans photo : mise en page d'origine avec panneau dégradé
  return (
    <section id="a-propos" className="wave-bg relative scroll-mt-20 overflow-hidden py-20 lg:py-24">
      <div
        aria-hidden
        className="glow h-96 w-96 opacity-50"
        style={{
          right: "-6rem",
          top: "10%",
          background: "radial-gradient(circle, color-mix(in srgb, var(--site-primary) 22%, transparent), transparent 70%)",
        }}
      />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="reveal">
          <Pill>Votre praticien·ne</Pill>
          <h2 className="mt-5 text-[clamp(1.9rem,9.6vw,2.6rem)] font-semibold leading-[1.08] sm:text-[3.4rem]"><Rich text={section.title} strongClass="text-[var(--site-primary)]" /></h2>
          <div className="mt-7 space-y-4 text-xl opacity-85">
            {section.paragraphs.map((p, i) => (
              <div key={i} className="leading-relaxed">
                <RichBlocks text={p} />
              </div>
            ))}
          </div>
          {section.infoCards && section.infoCards.length > 0 ? (
            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {section.infoCards.map((card, i) => (
                <div
                  key={i}
                  style={{ transitionDelay: `${Math.min(i, 4) * 80}ms` }}
                  className="reveal rounded-[var(--r-md)] bg-[var(--site-soft)]/60 p-6 text-center"
                >
                  <span className="mx-auto flex h-11 w-11 items-center justify-center text-[var(--site-primary)]">
                    <SectionIcon name={card.icon} size={30} />
                  </span>
                  <h3 className="mt-2.5 text-lg font-bold">
                    <Rich text={card.title} strongClass="text-[var(--site-primary)]" />
                  </h3>
                  <div className="mt-1.5 text-[0.95rem] leading-relaxed opacity-80">
                    <RichBlocks text={card.text} />
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <RdvButton siteId={ctx.site.id} bookingUrl={ctx.site.bookingUrl} />
            {ctx.phone ? <PhoneButton phone={ctx.phone} /> : null}
          </div>
        </div>
        <div className="reveal" style={{ transitionDelay: "120ms" }}>
          <ArchImage url={section.imageUrl} alt="" arch="top" className="mx-auto aspect-[4/5] w-full max-w-[28rem]" />
        </div>
      </div>
    </section>
  );
}

function Reviews({
  section,
  ctx,
}: {
  section: Extract<Section, { type: "reviews" }>;
  ctx: SectionContext;
}) {
  if (ctx.reviews.length === 0) return null;
  const businessName = ctx.googleBusinessName ?? ctx.site.name;
  const now = new Date();
  const cards = ctx.reviews.slice(0, 8).map((review) => ({
    id: review.id,
    authorName: review.authorName,
    authorPhotoUrl: review.authorPhotoUrl,
    rating: review.rating,
    dateLabel: review.reviewedAt ? reviewDateFr(review.reviewedAt, now) : null,
    text: review.text,
  }));
  return (
    <section id="avis" className="relative scroll-mt-20 overflow-hidden py-20">
      <div
        aria-hidden
        className="glow h-80 w-[36rem] opacity-40"
        style={{
          left: "20%",
          bottom: "-8rem",
          background: "radial-gradient(circle, color-mix(in srgb, var(--site-primary) 18%, transparent), transparent 70%)",
        }}
      />
      <div className="relative mx-auto max-w-7xl px-4">
        <div className="grid items-start gap-6 lg:grid-cols-[19rem_1fr]">
          <div className="reveal rounded-[var(--r-lg)] bg-[var(--site-surface)] p-7 shadow-sm">
            <div className="flex items-center gap-3.5">
              {ctx.googlePhotoUrl ? (
                <img
                  src={ctx.googlePhotoUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 shrink-0 rounded-full object-cover shadow-sm"
                />
              ) : null}
              <p className="text-lg font-semibold leading-snug">{businessName}</p>
            </div>
            {ctx.googleRating ? (
              <>
                <p className="mt-3 flex items-center gap-2">
                  <span className="text-4xl font-bold">{ctx.googleRating}</span>
                  <GoogleStars rating={ctx.googleRating} className="text-[1.2rem]" />
                </p>
                <p className="mt-1 text-sm opacity-70">
                  {ctx.googleReviewCount ? `${ctx.googleReviewCount} avis Google` : "Avis Google"}
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm opacity-70">
                <Rich text={section.title} />
              </p>
            )}
            {ctx.googlePlaceId ? (
              <a
                href={`https://search.google.com/local/writereview?placeid=${encodeURIComponent(ctx.googlePlaceId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-block rounded-[var(--r-pill)] border border-current/25 px-5 py-2 text-sm font-medium transition hover:bg-[var(--site-soft)] pointer-coarse:py-3"
              >
                Écrire un avis
              </a>
            ) : null}
            {section.intro ? (
              <p className="mt-4 text-sm opacity-75">
                <Rich text={section.intro} />
              </p>
            ) : null}
          </div>
          <div className="reveal min-w-0">
            <GoogleReviewsCarousel reviews={cards} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Process({ section, ctx }: { section: Extract<Section, { type: "process" }>; ctx: SectionContext }) {
  return (
    <section id="deroulement" className="fade-soft relative scroll-mt-20 py-20 lg:py-24">
      <div aria-hidden className="wave-bg absolute inset-0" />
      <div className="relative mx-auto max-w-6xl px-4">
        <div className="reveal text-center">
          <Pill>À quoi s&apos;attendre ?</Pill>
          <h2 className="mx-auto mt-5 max-w-2xl text-[clamp(1.9rem,9.6vw,2.6rem)] font-semibold leading-[1.08] sm:text-[3.4rem]"><Rich text={section.title} strongClass="text-[var(--site-primary)]" /></h2>
          <DotsRow className="mt-6 text-[var(--site-primary)]" />
        </div>
        <ol className="mt-14 grid gap-7 lg:grid-cols-2">
          {section.steps.map((step, i) => (
            <li
              key={i}
              className="reveal flex overflow-hidden rounded-[var(--r-lg)] border border-[var(--site-primary)]/30 bg-[var(--site-surface)]/70"
              style={{ transitionDelay: `${Math.min(i, 3) * 90}ms` }}
            >
              <span
                aria-hidden
                className="flex w-16 shrink-0 items-center justify-center border-r border-[var(--site-primary)]/30 text-6xl font-semibold text-[var(--site-primary)] sm:w-28 sm:text-8xl"
                style={{ fontFamily: "var(--site-font-heading)" }}
              >
                {i + 1}
              </span>
              <span className="min-w-0 p-5 sm:p-8">
                <h3 className="text-xl font-semibold sm:text-2xl">
                  <Rich text={step.title} strongClass="text-[var(--site-primary)]" />
                </h3>
                <div className="mt-3 text-[1.05rem] leading-relaxed opacity-80">
                  <RichBlocks text={step.description} />
                </div>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-14 text-center">
          <RdvButton siteId={ctx.site.id} bookingUrl={ctx.site.bookingUrl} />
        </div>
      </div>
    </section>
  );
}

function Faq({ section, ctx }: { section: Extract<Section, { type: "faq" }>; ctx: SectionContext }) {
  return (
    <section id="questions" className="scroll-mt-20 py-20 lg:py-24">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 lg:grid-cols-[0.75fr_1.25fr]">
        <div className="reveal">
          <Pill>Vos questions</Pill>
          <h2 className="mt-5 text-[clamp(1.9rem,9.6vw,2.6rem)] font-semibold leading-[1.08] sm:text-[3.4rem]"><Rich text={section.title} strongClass="text-[var(--site-primary)]" /></h2>
          <p className="mt-4 opacity-75">
            Une autre question ? Le plus simple est d&apos;en parler directement.
          </p>
          <div className="mt-6">
            <RdvButton siteId={ctx.site.id} bookingUrl={ctx.site.bookingUrl} />
          </div>
        </div>
        <div className="space-y-3">
          {section.items.map((item, i) => (
            <details
              key={i}
              style={{ transitionDelay: `${Math.min(i, 5) * 60}ms` }}
              className="reveal group overflow-hidden rounded-[var(--r-md)] open:bg-[var(--site-surface)] open:shadow-sm"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--r-md)] bg-[var(--site-primary)] px-7 py-6 text-lg font-medium text-white transition-colors group-open:rounded-b-none group-open:bg-[var(--site-soft)] group-open:text-[var(--site-text)] hover:bg-[var(--site-primary-dark)] group-open:hover:bg-[var(--site-soft)]">
                <span className="min-w-0">
                  <Rich text={item.question} strongClass="font-black" />
                </span>
                <span aria-hidden className="shrink-0 transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <div className="px-7 py-6 text-[1.05rem] leading-relaxed opacity-80">
                <RichBlocks text={item.answer} />
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Contact({
  section,
  ctx,
}: {
  section: Extract<Section, { type: "contact" }>;
  ctx: SectionContext;
}) {
  // Fiche Google reliée → carte et lien centrés sur la fiche ; sinon l'adresse
  const address = ctx.googleAddress ?? section.address ?? null;
  const placeName = ctx.googleBusinessName ?? ctx.site.name;
  const mapQuery = address ? `${placeName}, ${address}` : null;
  const mapsUrl = googleMapsUrl(ctx, address);
  const cabinets = visibleCabinets(ctx.site.theme);

  return (
    <section
      id="contact"
      className="fade-deep-top relative scroll-mt-20 py-20 text-[var(--site-on-deep)] lg:py-24"
    >
      <div aria-hidden className="wave-bg-light stage-light absolute inset-0" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="reveal">
          {mapQuery ? (
            <iframe
              title="Carte d'accès au cabinet"
              src={`https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=14&hl=fr&output=embed`}
              className="h-64 w-full rounded-[var(--r-lg)] border-0 bg-white/5 sm:h-72"
              loading="lazy"
              allowFullScreen
              // Seule l'origine part vers Google : jamais l'adresse complète, qui peut porter un jeton d'aperçu
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : null}
          <DotsRow className="mt-9 justify-start! text-[var(--site-primary)]" />
          <p className="mt-9 text-2xl font-semibold">
            {(mapsUrl ? 1 : 0) + cabinets.length > 1 ? "Les cabinets" : "Le cabinet"}
          </p>
          {mapsUrl ? (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex w-full max-w-md items-center gap-4 rounded-[var(--r-lg)] bg-[var(--site-surface)] p-4 pr-6 text-[var(--site-text)] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              {ctx.googlePhotoUrl ? (
                <img
                  src={ctx.googlePhotoUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 shrink-0 rounded-[var(--r-md)] object-cover"
                />
              ) : (
                <span
                  aria-hidden
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--site-soft)] text-[var(--site-primary-dark)]"
                >
                  <SectionIcon name="carte" />
                </span>
              )}
              <span className="min-w-0">
                <span className="block font-semibold text-[var(--site-primary-dark)]">{placeName}</span>
                {address ? <span className="mt-0.5 block text-sm opacity-75">{address}</span> : null}
                <span className="mt-1 block text-xs font-medium text-[var(--site-primary)]">
                  Voir sur Google Maps ↗
                </span>
              </span>
            </a>
          ) : null}
          {cabinets.map((cabinet, i) => (
            <a
              key={i}
              href={cabinetMapsUrl(cabinet)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex w-full max-w-md items-center gap-4 rounded-[var(--r-lg)] bg-[var(--site-surface)] p-4 pr-6 text-[var(--site-text)] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              {cabinet.photoUrl ? (
                <img
                  src={cabinet.photoUrl}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-[var(--r-md)] object-cover"
                />
              ) : (
                <span
                  aria-hidden
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--site-soft)] text-[var(--site-primary-dark)]"
                >
                  <SectionIcon name="carte" />
                </span>
              )}
              <span className="min-w-0">
                <span className="block font-semibold text-[var(--site-primary-dark)]">{cabinet.name}</span>
                <span className="mt-0.5 block text-sm opacity-75">{cabinetAddressLine(cabinet)}</span>
                <span className="mt-1 block text-xs font-medium text-[var(--site-primary)]">
                  Voir sur Google Maps ↗
                </span>
              </span>
            </a>
          ))}
        </div>
        <div className="reveal" style={{ transitionDelay: "120ms" }}>
          <h2 className="text-[clamp(1.9rem,9.6vw,2.6rem)] font-semibold leading-[1.08] sm:text-[3.4rem]"><Rich text={section.title} strongClass="font-black" /></h2>
          <p className="mt-4 text-lg opacity-85">Prendre rendez-vous en ligne ou par téléphone :</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <RdvButton siteId={ctx.site.id} bookingUrl={ctx.site.bookingUrl} />
            {section.phone ? <PhoneButton phone={section.phone} onDark /> : null}
          </div>
          {section.email || section.hours?.length || section.note ? (
            <div className="mt-6 space-y-1.5 text-[0.95rem] opacity-80">
              {section.email ? (
                <p>
                  <a href={`mailto:${section.email}`} className="underline">
                    {section.email}
                  </a>
                </p>
              ) : null}
              {section.hours?.map((h) => (
                <p key={h.label}>
                  {h.label} : {h.value}
                </p>
              ))}
              {section.note ? (
                <p>
                  <Rich text={section.note} />
                </p>
              ) : null}
            </div>
          ) : null}
          {section.infoCards?.length ? (
            <div className="mt-9 grid gap-4 sm:grid-cols-2">
              {section.infoCards.map((card, i) => (
                <div
                  key={i}
                  className="rounded-[var(--r-lg)] bg-[var(--site-surface)] p-7 text-center text-[var(--site-text)] shadow-sm"
                >
                  <span className="inline-flex text-[var(--site-primary-dark)]">
                    <SectionIcon name={card.icon} size={34} />
                  </span>
                  <p className="mt-3 text-xl font-semibold">
                    <Rich text={card.title} strongClass="text-[var(--site-primary)]" />
                  </p>
                  <p className="mt-1.5 text-sm opacity-75">
                    <Rich text={card.text} />
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function RichText({ section }: { section: Extract<Section, { type: "richText" }> }) {
  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      {section.title ? (
        <h2 className="mb-4 text-3xl font-semibold">
          <Rich text={section.title} strongClass="text-[var(--site-primary)]" />
        </h2>
      ) : null}
      <Markdown content={section.body} />
    </section>
  );
}

function Cta({ section, ctx }: { section: Extract<Section, { type: "cta" }>; ctx: SectionContext }) {
  return (
    <section className="mx-auto max-w-5xl px-4 py-14">
      <div className="reveal wave-bg-light rounded-[var(--r-xl)] bg-[var(--site-primary)] px-8 py-16 text-center text-white shadow-xl shadow-black/10">
        <h2 className="mx-auto max-w-2xl text-[clamp(1.75rem,8.4vw,2.2rem)] font-semibold leading-[1.15] sm:text-[2.6rem]"><Rich text={section.title} strongClass="font-black" /></h2>
        {section.body ? (
          <div className="mx-auto mt-5 max-w-2xl text-xl opacity-90 [&_ol]:mx-auto [&_ol]:w-fit [&_ol]:text-left [&_ul]:mx-auto [&_ul]:w-fit [&_ul]:text-left">
            <RichBlocks text={section.body} markerClass="marker:text-current" />
          </div>
        ) : null}
        <div className="mt-9">
          <RdvButton
            siteId={ctx.site.id}
            bookingUrl={ctx.site.bookingUrl}
            label={section.buttonLabel}
            className="inline-flex items-center justify-center rounded-[var(--r-pill)] bg-white px-8 py-3.5 text-[1.05rem] font-medium text-[var(--site-primary)] transition-opacity hover:opacity-90"
          />
        </div>
      </div>
    </section>
  );
}
