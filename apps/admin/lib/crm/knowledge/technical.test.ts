import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLANS, PLAN_SITE } from "@theralys/db/plans";
import { EXTERNAL_SITE_LIMITS, HOSTING_PROVIDER, LEGAL_PAGES, SOCIAL_REQUESTS_PER_MONTH } from "@theralys/shared";
import { FACTS_FROM_OTHER_APPS, KNOWLEDGE_REVISED_AT, technicalFacts } from "./technical";

/** Fichier du dépôt, lu depuis la racine : les faits de l'assistant sont vérifiés dans le code qu'ils décrivent. */
const source = (path: string) => readFileSync(new URL(`../../../../../${path}`, import.meta.url), "utf8");

describe("faits techniques de l'assistant : reliés au produit", () => {
  const facts = technicalFacts();

  it("reprend les chiffres de la définition du produit, sans les recopier", () => {
    const site = PLANS[PLAN_SITE];
    expect(facts).toContain(`${site.blogArticlesPerWeek} articles par semaine (${site.blogArticlesPerYear} par an)`);
    expect(facts).toContain(`jusqu'à ${site.maxMotifPages} pages de spécialités`);
    expect(facts).toContain(`${SOCIAL_REQUESTS_PER_MONTH} demandes sur mesure par mois`);
    expect(facts).toContain(`jusqu'à ${EXTERNAL_SITE_LIMITS.maxPages} pages publiques`);
    expect(facts).toContain(`${LEGAL_PAGES.length} pages légales générées (mentions légales, politique de confidentialité et politique de cookies)`);
  });

  it("nomme l'hébergeur des mentions légales, et interdit de dire « hébergé en France »", () => {
    expect(facts).toContain(`${HOSTING_PROVIDER.name} (${HOSTING_PROVIDER.address})`);
    expect(facts).toContain("Ne jamais dire que le site ou les données sont hébergés en France");
  });

  it("dit ce que le produit ne fait pas : publier, gérer les campagnes, prendre les rendez-vous", () => {
    expect(facts).toContain("Harmony ne publie rien à la place du praticien");
    expect(facts).toContain("Harmony ne crée ni ne gère de compte publicitaire");
    expect(facts).toContain("Le budget publicitaire n'est pas compris");
    expect(facts).toContain("Harmony n'a pas d'agenda");
    expect(facts).toContain("Harmony ne modifie pas la fiche et n'y publie rien");
    expect(facts).toContain("n'est pas encore ouverte : ne pas la présenter comme disponible");
    expect(facts).toContain("n'est pas encore disponible pour les clients : ne pas le promettre");
  });

  it("liste ce qu'il ne sait pas, pour que l'assistant le dise au lieu de supposer", () => {
    expect(facts).toContain("CE QUE CES FAITS NE DISENT PAS");
    expect(facts).toContain("Le délai de mise en ligne");
  });

  it("tient dans la place que lui laisse le prompt", () => {
    expect(facts.length).toBeLessThan(9_000);
    expect(KNOWLEDGE_REVISED_AT.getTime()).toBeLessThanOrEqual(Date.now());
  });
});

/**
 * Garde-fou : chaque fait écrit dans `FACTS_FROM_OTHER_APPS`, et chaque
 * affirmation de fonctionnement que rien ne porte en constante, est relu dans
 * le code qu'il décrit. Si l'un de ces tests échoue, le produit a changé :
 * mettre `technical.ts` à jour (et avancer `KNOWLEDGE_REVISED_AT`).
 */
describe("faits techniques de l'assistant : toujours vrais dans le code", () => {
  it("commande d'un nom de domaine : extensions et prix plafond (studio, Mon compte)", () => {
    const code = source("apps/studio/app/(app)/compte/actions.ts");
    const extensions = /const ORDERABLE_TLDS = new Set\(\[([^\]]*)\]\)/.exec(code)?.[1]?.match(/[a-z]+/g) ?? [];
    expect(extensions).toEqual([...FACTS_FROM_OTHER_APPS.domainExtensions]);
    expect(Number(/const MAX_PRICE_PER_YEAR_EUR = (\d+)/.exec(code)?.[1])).toBe(FACTS_FROM_OTHER_APPS.domainMaxPricePerYear);
    // Un nom déjà possédé : une demande, traitée par l'équipe
    expect(code).toContain("requestExternalDomain");
  });

  it("Académie : ouverte ou non (studio)", () => {
    const open = /export const ACADEMY_OPEN: boolean = (true|false)/.exec(source("apps/studio/components/ds/sections.ts"))?.[1];
    expect(open).toBe(String(FACTS_FROM_OTHER_APPS.academyOpen));
  });

  it("validité par défaut du lien d'une démo (back-office)", () => {
    const days = /validityDays: z\.coerce\.number\(\)\.int\(\)\.min\(1\)\.max\(365\)\.default\((\d+)\)/.exec(source("apps/admin/app/(dashboard)/demos/actions.ts"))?.[1];
    expect(Number(days)).toBe(FACTS_FROM_OTHER_APPS.demoValidityDays);
  });

  it("suivi Search Console : pas encore servi aux clients (studio)", () => {
    expect(source("apps/studio/app/(app)/google-visibility-card.tsx").includes("Bientôt disponible")).toBe(!FACTS_FROM_OTHER_APPS.searchConsoleOpen);
  });

  it("le produit ne publie pas et ne gère pas de campagne à la place du praticien (studio)", () => {
    const readme = source("apps/studio/README.md").replace(/\s+/g, " ");
    expect(readme).toContain("Harmony ne publie pas à la place du praticien");
    expect(readme).toContain("Harmony ne pilote pas de compte Google Ads");
    expect(readme).toContain("Harmony ne pilote pas de compte publicitaire Meta");
    // Aucun code de publication sur les comptes du praticien : seule la bibliothèque publicitaire de Meta est lue
    expect(source("packages/providers/src/meta/index.ts")).toContain("ads_archive");
  });

  it("prise de rendez-vous : un lien externe, pas d'agenda (base, bouton du site)", () => {
    expect(source("packages/db/src/schema.ts")).toContain("lien RDV externe");
    expect(source("apps/sites/components/rdv-button.tsx")).toContain("bookingUrl");
  });

  it("blog : rédigé par les modèles Claude, publication automatique ou sur validation", () => {
    expect(source("packages/ai/src/anthropic.ts")).toMatch(/claude-/);
    expect(source("packages/db/src/schema.ts")).toContain('pgEnum("blog_publication_mode", ["auto", "manual"])');
  });

  it("photos du blog : banque d'images d'abord, image générée à défaut", () => {
    expect(source("packages/ai/src/stock.ts")).toContain("api.pexels.com");
  });

  it("mots de passe stockés sous forme d'empreinte (scrypt)", () => {
    expect(source("apps/studio/lib/auth.ts")).toContain("scrypt");
  });

  it("langue : français uniquement", () => {
    expect(source("apps/admin/app/(dashboard)/demos/actions.ts")).toContain('z.literal("fr")');
  });
});
