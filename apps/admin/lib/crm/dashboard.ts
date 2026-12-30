/**
 * Lectures du tableau de bord commercial : les fiches signées et résiliées
 * que la personne a le droit de voir (les siennes pour un commercial ; pour
 * l'admin, celles d'un commercial ou de toute l'équipe), avec l'abonnement
 * du site client relié et la date de signature lue dans l'historique.
 * Réservé au serveur. Le calcul est dans `dashboard-stats.ts`.
 */

import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { crmActivities, crmContacts, subscriptions, type Database } from "@theralys/db";
import type { CrmViewer } from "./access";
import type { PortfolioRow } from "./dashboard-stats";
import { UNASSIGNED } from "./filters";
import { STAGE_META, displayName } from "./model";
import { visibleTo } from "./scope";
import { NOT_TRASHED } from "./trash";
import { changeStage } from "./write";

/** Au-delà, le tableau ne liste plus tout (les chiffres, eux, portent sur ce qui est lu). */
const PORTFOLIO_LIMIT = 2000;

/** Libellés sous lesquels l'historique a noté une signature : celui du pipeline, et « Client » de l'ancien. */
const SIGNED_LABELS = [STAGE_META.won.label, "Client"];

/**
 * Portefeuille d'un commercial. `owner` (admin seulement) : un commercial,
 * `UNASSIGNED` pour les fiches que personne ne suit, ou rien pour toute
 * l'équipe. La portée d'un commercial est dans la requête : il ne lit que
 * ses fiches, quoi que dise l'adresse.
 */
export function portfolioScope(viewer: CrmViewer, owner: string | null): SQL | undefined {
  const chosen = viewer.role === "admin" && owner ? (owner === UNASSIGNED ? isNull(crmContacts.ownerId) : eq(crmContacts.ownerId, owner)) : undefined;
  return and(NOT_TRASHED, visibleTo(viewer), chosen, inArray(crmContacts.stage, ["won", "churned"]));
}

export async function loadPortfolio(db: Pick<Database, "select">, viewer: CrmViewer, owner: string | null): Promise<PortfolioRow[]> {
  const rows = await db
    .select({
      id: crmContacts.id,
      firstName: crmContacts.firstName,
      lastName: crmContacts.lastName,
      company: crmContacts.company,
      email: crmContacts.email,
      phone: crmContacts.phone,
      ownerId: crmContacts.ownerId,
      stage: crmContacts.stage,
      plan: crmContacts.plan,
      billingPeriod: crmContacts.billingPeriod,
      stageChangedAt: crmContacts.stageChangedAt,
      lostReason: crmContacts.lostReason,
      subscriptionPlan: subscriptions.plan,
      subscriptionPeriod: subscriptions.billingPeriod,
      subscriptionStatus: subscriptions.status,
    })
    .from(crmContacts)
    .leftJoin(subscriptions, eq(subscriptions.siteId, crmContacts.siteId))
    .where(portfolioScope(viewer, owner))
    .orderBy(desc(crmContacts.stageChangedAt))
    .limit(PORTFOLIO_LIMIT);
  if (rows.length === 0) return [];
  // Date de la première signature : la ligne « … → Signature » la plus ancienne de l'historique de chaque fiche
  const signed = await db
    .select({ contactId: crmActivities.contactId, at: sql<Date | string | null>`min(${crmActivities.createdAt})` })
    .from(crmActivities)
    .where(
      and(
        eq(crmActivities.kind, "stage"),
        inArray(
          crmActivities.contactId,
          rows.map((row) => row.id),
        ),
        or(...SIGNED_LABELS.map((label) => sql`${crmActivities.body} like ${`%→ ${label}%`}`)),
      ),
    )
    .groupBy(crmActivities.contactId);
  const signedAt = new Map(signed.map((row) => [row.contactId, row.at ? new Date(row.at) : null]));
  return rows.map((row) => ({
    id: row.id,
    name: displayName(row),
    ownerId: row.ownerId,
    stage: row.stage === "churned" ? "churned" : "won",
    plan: row.plan,
    billingPeriod: row.billingPeriod,
    stageChangedAt: row.stageChangedAt,
    signedAt: signedAt.get(row.id) ?? null,
    lostReason: row.lostReason,
    subscription: row.subscriptionPlan && row.subscriptionPeriod && row.subscriptionStatus ? { plan: row.subscriptionPlan, billingPeriod: row.subscriptionPeriod, status: row.subscriptionStatus } : null,
  }));
}

/**
 * Un client dont l'abonnement est résilié passe de lui-même en
 * « Résiliation » : les fiches signées, reliées à un site dont l'abonnement
 * est annulé, changent de case au nom de la personne connectée, dans sa
 * portée. Renvoie le nombre de fiches déplacées.
 */
export async function syncChurnedContacts(db: Database, viewer: CrmViewer): Promise<number> {
  const rows = await db
    .select({ id: crmContacts.id })
    .from(crmContacts)
    .innerJoin(subscriptions, eq(subscriptions.siteId, crmContacts.siteId))
    .where(and(eq(crmContacts.stage, "won"), eq(subscriptions.status, "canceled"), visibleTo(viewer)))
    .limit(500);
  if (rows.length === 0) return 0;
  return changeStage(
    db,
    viewer,
    rows.map((row) => row.id),
    "churned",
    { note: "abonnement résilié" },
  );
}
