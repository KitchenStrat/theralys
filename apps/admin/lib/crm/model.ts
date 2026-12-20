/**
 * Modèle du CRM : étapes du cycle de vente, provenances, types d'activité et
 * champs d'un prospect. Module sans dépendance serveur : il sert aussi bien
 * aux pages qu'aux composants du navigateur.
 */

import { OFFERED_PLANS, planPrice, type BillingPeriod, type PlanId } from "@theralys/db/plans";

// ─── Étapes du cycle de vente ────────────────────────────────────────────────

/**
 * Les cases du pipeline, dans l'ordre où elles se lisent de gauche à droite.
 * L'étape est enregistrée en texte (`crm_contacts.stage`) : `new`, `lost` et
 * `won` gardent leur identifiant d'origine (valeur par défaut de la colonne,
 * conversion d'une démo en client) ; leur libellé, lui, suit le pipeline.
 */
export const CRM_STAGES = ["new", "callback1", "callback2", "callback3", "lost", "r1", "r1_cancelled", "r2", "r2_cancelled", "r3", "r3_cancelled", "won", "churned"] as const;
export type CrmStage = (typeof CRM_STAGES)[number];

/** Étapes en cours : l'affaire n'est ni refusée, ni signée, ni résiliée. */
export const OPEN_STAGES: readonly CrmStage[] = ["new", "callback1", "callback2", "callback3", "r1", "r1_cancelled", "r2", "r2_cancelled", "r3", "r3_cancelled"];

/** Nombre de cases que le pipeline montre d'emblée en plein écran : jusqu'à « R1 » ; les suivantes défilent sur le côté. */
export const PIPELINE_VISIBLE_COUNT = CRM_STAGES.indexOf("r1") + 1;

export type StageTone = "neutral" | "info" | "primary" | "warning" | "success" | "danger";

export const STAGE_META: Record<CrmStage, { label: string; hint: string; tone: StageTone }> = {
  new: { label: "À contacter", hint: "Prospect entré dans le CRM, pas encore joint", tone: "neutral" },
  callback1: { label: "À rappeler 1", hint: "Premier rappel à passer, à la date et à l'heure notées", tone: "info" },
  callback2: { label: "À rappeler 2", hint: "Deuxième rappel à passer, à la date et à l'heure notées", tone: "info" },
  callback3: { label: "À rappeler 3", hint: "Troisième rappel à passer, à la date et à l'heure notées", tone: "info" },
  lost: { label: "Pas intéressé", hint: "Le prospect ne souhaite pas donner suite", tone: "danger" },
  r1: { label: "R1", hint: "Premier rendez-vous pris, à la date et à l'heure notées", tone: "primary" },
  r1_cancelled: { label: "R1 annulé", hint: "Le premier rendez-vous a été annulé", tone: "warning" },
  r2: { label: "R2", hint: "Deuxième rendez-vous", tone: "primary" },
  r2_cancelled: { label: "R2 annulé", hint: "Le deuxième rendez-vous a été annulé", tone: "warning" },
  r3: { label: "R3", hint: "Troisième rendez-vous", tone: "primary" },
  r3_cancelled: { label: "R3 annulé", hint: "Le troisième rendez-vous a été annulé", tone: "warning" },
  won: { label: "Signature", hint: "Abonnement signé : le prospect est client", tone: "success" },
  churned: { label: "Résiliation", hint: "Le client a résilié son abonnement", tone: "danger" },
};

export function isCrmStage(value: unknown): value is CrmStage {
  return typeof value === "string" && (CRM_STAGES as readonly string[]).includes(value);
}

/**
 * Étapes de l'ancien pipeline (À contacter, Contacté, Intéressé, Démo
 * envoyée, Rendez-vous, Proposition, Client, Perdu) et la case où leurs
 * fiches se retrouvent. « À contacter », « Client » et « Perdu » ont gardé
 * leur identifiant : seules ces cinq-là sont à reprendre (`data.ts`,
 * `adoptCurrentStages`).
 */
export const LEGACY_STAGES: Record<string, { stage: CrmStage; label: string }> = {
  contacted: { stage: "callback1", label: "Contacté" },
  qualified: { stage: "callback1", label: "Intéressé" },
  demo: { stage: "callback1", label: "Démo envoyée" },
  meeting: { stage: "r1", label: "Rendez-vous" },
  proposal: { stage: "r2", label: "Proposition" },
};

// ─── Date à noter à l'entrée dans une case ───────────────────────────────────

/**
 * Cases où l'on note une date et une heure quand une fiche y entre : un
 * rappel à passer, ou le premier rendez-vous. La date devient la prochaine
 * tâche de la fiche (`task`), visible sur sa carte. Le jour où les
 * rendez-vous viendront de Calendly, c'est cette même tâche que
 * l'intégration écrira (`changeStage`, option `scheduledAt`).
 */
export const STAGE_SCHEDULE: Partial<Record<CrmStage, { kind: "callback" | "meeting"; task: string; title: string; question: string }>> = {
  callback1: { kind: "callback", task: "Rappel 1", title: "À rappeler 1", question: "Quand rappeler ce prospect ?" },
  callback2: { kind: "callback", task: "Rappel 2", title: "À rappeler 2", question: "Quand rappeler ce prospect ?" },
  callback3: { kind: "callback", task: "Rappel 3", title: "À rappeler 3", question: "Quand rappeler ce prospect ?" },
  r1: { kind: "meeting", task: "Rendez-vous R1", title: "R1", question: "Quand a lieu le rendez-vous ?" },
};

/** Tâches posées par une case : elles se referment quand la fiche change de case. */
export const STAGE_TASKS: readonly string[] = Object.values(STAGE_SCHEDULE).map((entry) => entry.task);

export function stageNeedsSchedule(stage: CrmStage): boolean {
  return stage in STAGE_SCHEDULE;
}

/** Corbeille : une fiche supprimée garde son étape d'origine derrière ce préfixe (voir `trash.ts`). */
export const TRASH_PREFIX = "trash:";

export function isTrashed(stage: string): boolean {
  return stage.startsWith(TRASH_PREFIX);
}

/** Étape d'une fiche, qu'elle soit ou non à la corbeille. */
export function stageOf(stage: string): CrmStage {
  const own = isTrashed(stage) ? stage.slice(TRASH_PREFIX.length) : stage;
  if (isCrmStage(own)) return own;
  // Une fiche encore à une étape de l'ancien pipeline se lit dans sa nouvelle case
  return LEGACY_STAGES[own]?.stage ?? "new";
}

/**
 * Étape du CRM pour un statut de la table `leads` (demandes de la vitrine,
 * démos créées). Une démo envoyée appelle un rappel ; un rendez-vous pris
 * est un R1.
 */
export function stageFromLeadStatus(status: string): CrmStage {
  if (status === "demo_sent") return "callback1";
  if (status === "meeting") return "r1";
  if (status === "won") return "won";
  if (status === "lost") return "lost";
  return "new";
}

// ─── Provenances ─────────────────────────────────────────────────────────────

/** Provenances connues ; une liste importée peut porter n'importe quel autre libellé. */
export const SOURCE_LABELS: Record<string, string> = {
  manual: "Saisie manuelle",
  import: "Liste importée",
  landing: "Demande sur la vitrine",
  simulator: "Estimation du simulateur",
  demo: "Démo créée",
  referral: "Parrainage",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

// ─── Activités ───────────────────────────────────────────────────────────────

/** Activités que l'on saisit à la main sur une fiche. */
export const LOGGABLE_KINDS = ["note", "call", "email", "meeting"] as const;
export type LoggableKind = (typeof LOGGABLE_KINDS)[number];

export const ACTIVITY_KINDS = [...LOGGABLE_KINDS, "task", "stage", "system"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const ACTIVITY_LABELS: Record<ActivityKind, string> = {
  note: "Note",
  call: "Appel",
  email: "E-mail",
  meeting: "Rendez-vous",
  task: "Tâche",
  stage: "Changement d'étape",
  system: "CRM",
};

/** Un appel, un e-mail ou un rendez-vous compte comme un contact avec le prospect. */
export function isContactKind(kind: string): boolean {
  return kind === "call" || kind === "email" || kind === "meeting";
}

// ─── Champs d'un prospect ────────────────────────────────────────────────────

export const CONTACT_TEXT_FIELDS = ["firstName", "lastName", "company", "profession", "email", "phone", "website", "address", "postalCode", "city", "notes"] as const;
export type ContactTextField = (typeof CONTACT_TEXT_FIELDS)[number];

/** Longueur maximale de chaque champ texte (saisie comme import). */
export const FIELD_MAX: Record<ContactTextField, number> = {
  firstName: 80,
  lastName: 80,
  company: 160,
  profession: 120,
  email: 200,
  phone: 30,
  website: 300,
  address: 200,
  postalCode: 12,
  city: 120,
  notes: 4000,
};

export const MAX_TAGS = 12;
export const MAX_TAG_LENGTH = 40;
export const MAX_EXTRA_FIELDS = 20;
export const MAX_EXTRA_VALUE = 300;

/** Un prospect tel qu'il sort d'un fichier ou d'un formulaire, avant enregistrement. */
export type ContactDraft = {
  firstName: string;
  lastName: string;
  company: string;
  profession: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  postalCode: string;
  city: string;
  notes: string;
  tags: string[];
  /** Étape lue dans le fichier, si une colonne la donnait */
  stage?: CrmStage;
  /** Provenance lue dans le fichier, si une colonne la donnait */
  source?: string;
  extra: Record<string, string>;
};

export function emptyDraft(): ContactDraft {
  return { firstName: "", lastName: "", company: "", profession: "", email: "", phone: "", website: "", address: "", postalCode: "", city: "", notes: "", tags: [], extra: {} };
}

/** Nom affiché d'un prospect : la personne, sinon le cabinet, sinon ce qu'on a pour le joindre. */
export function displayName(contact: { firstName: string; lastName: string; company: string; email?: string | null; phone?: string | null }): string {
  const person = [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim();
  return person || contact.company || contact.email || contact.phone || "Prospect sans nom";
}

// ─── Valeur d'un prospect ────────────────────────────────────────────────────

// Les trois choix de l'offre : formule Site, formule Scale, ou les deux (valeurs de `OFFERED_PLANS`)
const PLAN_IDS: readonly string[] = OFFERED_PLANS;
const PERIOD_IDS: readonly string[] = ["monthly", "quarterly", "annual", "triennial"];

/**
 * Revenu mensuel qu'un prospect représenterait s'il signait : le prix de la
 * ou des formules envisagées sur la durée envisagée (annuel par défaut), lu
 * dans la définition de l'offre. 0 tant qu'aucune formule n'est renseignée.
 */
export function contactMonthlyValue(contact: { plan: string | null; billingPeriod: string | null }): number {
  if (!contact.plan || !PLAN_IDS.includes(contact.plan)) return 0;
  const period = contact.billingPeriod && PERIOD_IDS.includes(contact.billingPeriod) ? (contact.billingPeriod as BillingPeriod) : "annual";
  return planPrice(contact.plan as PlanId, period) ?? 0;
}

export function isPlanInterest(value: unknown): value is PlanId {
  return typeof value === "string" && PLAN_IDS.includes(value);
}

export function isPeriodInterest(value: unknown): value is BillingPeriod {
  return typeof value === "string" && PERIOD_IDS.includes(value);
}
