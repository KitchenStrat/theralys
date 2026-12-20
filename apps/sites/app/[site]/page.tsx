import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { HeroSection } from "@theralys/shared";
import { Sections } from "@/components/sections";
import { findSection } from "@/lib/page-sections";
import {
  getHomePage,
  getMotifPages,
  getProspect,
  getReviews,
  getSiteByKey,
  siteBaseUrl,
} from "@/lib/site-data";
import { localBusinessJsonLd, serializeJsonLd } from "@/lib/seo";
import { publicPathPrefix } from "@/lib/site-paths";

type Props = { params: Promise<{ site: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site: siteKey } = await params;
  const site = await getSiteByKey(siteKey);
  if (!site) return {};
  const home = await getHomePage(site.id);
  const title = home?.metaTitle ?? site.name;
  const description = home?.metaDescription ?? undefined;
  const base = siteBaseUrl(site);
  // Image de l'aperçu du lien : choisie dans le studio, sinon photo du hero
  const hero = home?.sections.find((s): s is HeroSection => s.type === "hero");
  const rawImage =
    site.theme.shareImageUrl && /^(https?:\/\/|\/)/.test(site.theme.shareImageUrl)
      ? site.theme.shareImageUrl
      : hero?.imageUrl;
  const imageUrl = rawImage ? new URL(rawImage, base).toString() : undefined;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: base },
    openGraph: {
      title,
      description,
      type: "website",
      url: base,
      siteName: site.name,
      locale: "fr_FR",
      images: imageUrl ? [{ url: imageUrl }] : undefined,
    },
    twitter: imageUrl ? { card: "summary_large_image" } : undefined,
  };
}

export default async function HomePage({ params }: Props) {
  const { site: siteKey } = await params;
  const site = await getSiteByKey(siteKey);
  if (!site) notFound();
  const home = await getHomePage(site.id);
  if (!home) notFound();
  // Aperçu depuis l'éditeur du studio (jeton signé `?apercu=`, vérifié par le
  // middleware) : les sections masquées s'affichent en barre « Section masquée »
  const preview = (await headers()).get("x-hy-preview") === site.id;

  const [reviews, prospect, motifPages] = await Promise.all([
    getReviews(site.id),
    getProspect(site.prospectId),
    getMotifPages(site),
  ]);

  const googleRating =
    prospect?.googleRating ?? (reviews.length > 0 ? averageRating(reviews) : null);
  const googleReviewCount = prospect?.googleReviewCount ?? (reviews.length || null);

  const contact = findSection(home.sections, "contact");
  const jsonLd = localBusinessJsonLd({
    site,
    prospect,
    url: siteBaseUrl(site),
    ratingValue: googleRating,
    reviewCount: googleReviewCount,
    telephone: contact?.phone ?? null,
    email: contact?.email ?? null,
  });

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      {/* Accueil : chaque section porte son index dans page.sections (refs = identité) */}
      <Sections
        sections={home.sections}
        preview={preview}
        ctx={{
          site,
          prefix: publicPathPrefix(siteKey),
          reviews,
          googleRating,
          googleReviewCount,
          googlePlaceId: prospect?.googlePlaceId ?? null,
          googleBusinessName: prospect?.googleBusinessName ?? null,
          googleAddress: prospect?.googleAddress ?? null,
          googlePhotoUrl: prospect?.googlePhotoUrl ?? null,
          gender: prospect?.gender ?? null,
          city: prospect?.city ?? null,
          allowedMotifSlugs: motifPages.map((p) => p.slug),
        }}
      />
    </main>
  );
}

function averageRating(reviews: { rating: number }[]): number {
  const avg = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
  return Math.round(avg * 10) / 10;
}
