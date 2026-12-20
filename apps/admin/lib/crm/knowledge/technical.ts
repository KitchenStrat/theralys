/**
 * Ce que l'assistant de l'équipe commerciale sait du FONCTIONNEMENT du
 * produit : hébergement, nom de domaine, éditeur, statistiques et cookies,
 * ce que chaque outil fait — et ce qu'il ne fait pas. C'est sa source pour
 * les questions techniques, à côté des formules et des prix (`product.ts`).
 *
 * Ces faits sont reliés au projet de deux façons :
 * - tout ce qui existe en constante dans le code est lu ici (formules,
 *   quotas, hébergeur des mentions légales, pages légales, sections du site,
 *   limites de lecture d'un site existant) : changer le produit change la
 *   réponse de l'assistant ;
 * - ce qui vit dans une autre application (commande d'un nom de domaine,
 *   Académie, suivi Search Console, validité d'une démo) est écrit dans
 *   `FACTS_FROM_OTHER_APPS`, et `technical.test.ts` relit le code de ces
 *   applications : si le produit change sans que ce fichier suive, le test
 *   échoue.
 *
 * Rien ici n'est une promesse commerciale : seulement ce que le produit fait
 * aujourd'hui. Ce qui n'est pas décidé (délais, sort du nom de domaine en
 * cas de départ…) est listé en fin de texte pour que l'assistant le dise.
 */

import { PLANS, PLAN_SCALE, PLAN_SITE } from "@theralys/db/plans";
import {
  CONSENT_MAX_AGE_MONTHS,
  EXTERNAL_SITE_LIMITS,
  GOOGLE_ADS_ANALYSES_PER_MONTH,
  GOOGLE_KEYWORDS_MAX,
  GOOGLE_MANUAL_SCANS_PER_MONTH,
  GOOGLE_POST_REQUESTS_PER_MONTH,
  HOSTING_PROVIDER,
  LEGAL_PAGES,
  SECTION_LABELS,
  SOCIAL_FORMATS,
  SOCIAL_NEW_ARTICLE_POSTS_MAX,
  SOCIAL_POST_DAYS,
  SOCIAL_REQUESTS_PER_MONTH,
} from "@theralys/shared";

/**
 * Faits qui vivent dans le code d'une autre application (studio, back-office
 * des démos). Chacun est relu dans sa source par `technical.test.ts`.
 */
export const FACTS_FROM_OTHER_APPS = {
  /** Extensions commandées en ligne par le praticien — apps/studio/app/(app)/compte/actions.ts, `ORDERABLE_TLDS` */
  domainExtensions: ["fr", "com", "net", "eu", "org"],
  /** Prix annuel au-delà duquel la commande passe par l'équipe (€) — même fichier, `MAX_PRICE_PER_YEAR_EUR` */
  domainMaxPricePerYear: 30,
  /** L'Académie est-elle ouverte aux clients ? — apps/studio/components/ds/sections.ts, `ACADEMY_OPEN` */
  academyOpen: false,
  /** Validité par défaut du lien d'une démo (jours) — apps/admin/app/(dashboard)/demos/actions.ts, `validityDays` */
  demoValidityDays: 30,
  /** Le suivi des mots-clés dans Google (Search Console) est-il servi aux clients ? — apps/studio/app/(app)/google-visibility-card.tsx (« Bientôt disponible ») */
  searchConsoleOpen: false,
} as const;

/**
 * Date de la dernière révision de ce que sait l'assistant. Une réponse non
 * relue par la direction et rédigée avant cette date est rédigée de nouveau
 * la prochaine fois que la question est posée (`ask.ts`) : elle a pu l'être
 * sans ces faits. À avancer chaque fois que ce fichier change sur le fond.
 */
export const KNOWLEDGE_REVISED_AT = new Date("2026-12-20T19:00:00Z");

const list = (items: readonly string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}`);

/** Le fonctionnement du produit, en clair, tel qu'il part dans le prompt de l'assistant. */
export function technicalFacts(): string {
  const site = PLANS[PLAN_SITE];
  const scale = PLANS[PLAN_SCALE];
  const facts = FACTS_FROM_OTHER_APPS;
  const sections = list(Object.values(SECTION_LABELS).map((label) => `« ${label} »`));
  const legal = list(LEGAL_PAGES.map((page) => page.title.toLowerCase()));
  const extensions = list(facts.domainExtensions.map((extension) => `.${extension}`));
  return [
    "HÉBERGEMENT ET NOM DE DOMAINE (formule Site)",
    `- Le site est hébergé par Harmony chez ${HOSTING_PROVIDER.name} (${HOSTING_PROVIDER.address}) : c'est l'hébergeur nommé dans les mentions légales de chaque site. Ne jamais dire que le site ou les données sont hébergés en France.`,
    "- La connexion sécurisée (https) est fournie automatiquement avec le nom de domaine.",
    site.hostingAndDomain
      ? `- Le nom de domaine est compris. Le praticien le choisit et le commande lui-même dans son espace (« Mon compte »), sans rien payer en plus : extensions ${extensions}, pour un nom au tarif courant (jusqu'à ${facts.domainMaxPricePerYear} € par an), un nom par site, une fois l'abonnement actif. Une autre extension ou un nom plus cher passe par l'équipe Harmony.`
      : "- Le nom de domaine n'est pas compris.",
    "- Un praticien qui possède déjà un nom de domaine peut demander à le garder depuis son espace : le rattachement est fait à la main par l'équipe Harmony, il n'est pas instantané.",
    "",
    "LE SITE (formule Site)",
    `- L'accueil se compose de sections : ${sections}. S'y ajoutent jusqu'à ${site.maxMotifPages} pages de spécialités, le blog et ${LEGAL_PAGES.length} pages légales générées (${legal}).`,
    "- Le praticien modifie lui-même son site dans un éditeur en ligne, sans rien installer : textes, photos (avec recadrage), couleurs, polices, sections affichées ou masquées, pages de spécialités (ajout, renommage, désactivation), titre et description de chaque page pour Google, logo, lien de prise de rendez-vous, téléphone, cabinets, réseaux sociaux, informations légales. L'aperçu se fait en ordinateur, tablette et mobile ; chaque enregistrement est en ligne aussitôt.",
    "- Le site s'affiche sur ordinateur, tablette et téléphone. Il est en français uniquement.",
    "- Prise de rendez-vous : Harmony n'a pas d'agenda. Le bouton « Prendre Rendez-Vous » ouvre le lien du praticien (Doctolib, Calendly, Crenolib… ou son numéro de téléphone). Il n'y a pas de synchronisation avec ces services.",
    "- Avis Google : ils s'affichent sur le site et se mettent à jour automatiquement depuis la fiche Google du praticien. Aucun avis n'est inventé sur le site d'un client.",
    "- Référencement : chaque page a son titre et sa description, le site déclare l'activité locale à Google et fournit son plan de site. Aucune position dans Google n'est promise.",
    "",
    "STATISTIQUES ET COOKIES",
    "- Les statistiques sont mesurées par Harmony : visites, clics sur le bouton de rendez-vous et sur le téléphone, avec leur provenance. Sans accord du visiteur, aucun cookie n'est déposé (comptage anonyme) ; avec son accord, un cookie de mesure propre au site. Ne pas dire « site sans aucun cookie ».",
    `- Un bandeau cookies est inclus (« Accepter » / « Continuer sans accepter »), le choix est gardé ${CONSENT_MAX_AGE_MONTHS} mois. Le praticien peut le désactiver dans ses réglages : c'est alors sa responsabilité.`,
    "- Le praticien peut brancher Google Analytics, Google Tag Manager, le suivi de conversion Google Ads et le Pixel Meta avec ses propres identifiants ; ils ne se chargent qu'après accord du visiteur.",
    facts.searchConsoleOpen ? "- Le suivi des mots-clés dans Google (Search Console) est disponible." : "- Le suivi des mots-clés dans Google (Search Console) n'est pas encore disponible pour les clients : ne pas le promettre.",
    "",
    "BLOG (formule Site)",
    `- ${site.blogArticlesPerWeek} articles par semaine (${site.blogArticlesPerYear} par an), rédigés par une intelligence artificielle (modèles Claude, de la société Anthropic) à partir des spécialités du praticien. La formule Scale seule ne comprend pas le blog.`,
    "- Des règles de marketing éthique s'appliquent à chaque texte : pas de promesse de guérison, pas de vocabulaire médical, pas de garantie de résultat.",
    "- Deux réglages : publication automatique, ou validation par le praticien avant publication. Il peut relire, corriger, changer l'image, reprogrammer, refuser ou retirer un article, et régler la voix (je, nous ou on ; tutoiement ou vouvoiement ; ton).",
    "- Les photos viennent d'une banque d'images libre de droits (Pexels) ; à défaut, d'une image générée par intelligence artificielle.",
    "",
    "RÉSEAUX SOCIAUX (formule Scale)",
    scale.socialMedia
      ? `- Des contenus prêts à poster pour Instagram, Facebook et LinkedIn : visuel (${SOCIAL_FORMATS.length} formats : image, carrousel, story), légende et hashtags. ${SOCIAL_POST_DAYS.length} par semaine par défaut (jours réglables), jusqu'à ${SOCIAL_NEW_ARTICLE_POSTS_MAX} annonces de nouvel article par mois, et ${SOCIAL_REQUESTS_PER_MONTH} demandes sur mesure par mois.`
      : "- Non compris.",
    "- Harmony ne publie rien à la place du praticien : il télécharge le visuel, copie la légende et publie lui-même. Il n'y a pas de connexion à ses comptes.",
    "",
    "FICHE GOOGLE (formule Scale)",
    `- Audit de la fiche avec note et plan d'action, carte de visibilité dans Google Maps (${GOOGLE_KEYWORDS_MAX} mots-clés suivis, ${GOOGLE_MANUAL_SCANS_PER_MONTH} analyses à la demande par mois, en plus des analyses automatiques), avis avec réponses suggérées, posts Google prêts à publier (dont ${GOOGLE_POST_REQUESTS_PER_MONTH} sur mesure par mois).`,
    "- Tout est en lecture seule : Harmony ne modifie pas la fiche et n'y publie rien ; le praticien copie et publie lui-même.",
    "",
    "GOOGLE ADS ET META ADS (formule Scale)",
    `- Harmony ne crée ni ne gère de compte publicitaire. Sont préparés : le diagnostic (« est-ce pertinent pour vous ? », ${GOOGLE_ADS_ANALYSES_PER_MONTH} analyses Google Ads par mois), les mots-clés, les annonces, les visuels et un plan pas à pas. Le praticien paramètre et diffuse lui-même, depuis ses propres comptes.`,
    "- Le budget publicitaire n'est pas compris : il est réglé directement à Google ou à Meta.",
    "",
    "PRATICIEN QUI A DÉJÀ UN SITE (formule Scale seule)",
    `- Il connecte son site par son adresse. Harmony en lit jusqu'à ${EXTERNAL_SITE_LIMITS.maxPages} pages publiques, en respectant les règles d'accès du site, et en tire une fiche (présentation, spécialités, coordonnées) que le praticien corrige ; les outils s'appuient ensuite dessus. Le site est relu tous les ${EXTERNAL_SITE_LIMITS.refreshDays} jours.`,
    "- Harmony ne modifie pas ce site. Pour les statistiques, le praticien y colle un petit code de mesure, sans cookie.",
    "",
    "ACADÉMIE",
    facts.academyOpen ? "- L'Académie est ouverte aux clients de la formule Scale." : "- L'Académie est prévue dans la formule Scale mais n'est pas encore ouverte : ne pas la présenter comme disponible.",
    "",
    "DÉMONSTRATION PERSONNALISÉE",
    `- La démo est un vrai site, généré pour le praticien en quelques minutes à partir de son activité, consultable par un lien valable ${facts.demoValidityDays} jours par défaut. Elle montre l'offre complète (Site et Scale). Les avis qu'elle affiche peuvent être des exemples tant que la fiche Google n'est pas reliée.`,
    "- À la souscription, la démo devient le site du client ; le passage est fait par l'équipe Harmony.",
    "",
    "COMPTE ET SÉCURITÉ",
    "- Chaque praticien a son espace, protégé par un mot de passe que personne ne peut lire (il est stocké sous forme d'empreinte), avec un nombre limité de tentatives de connexion. Chaque compte ne voit que son propre site.",
    "",
    "CE QUE CES FAITS NE DISENT PAS (répondre que c'est à faire préciser, sans rien supposer)",
    "- Le délai de mise en ligne, les horaires et délais du support, ce que deviennent le nom de domaine et les contenus en cas de départ, les modalités de résiliation au-delà de l'engagement, toute garantie de résultat ou de performance.",
  ].join("\n");
}
