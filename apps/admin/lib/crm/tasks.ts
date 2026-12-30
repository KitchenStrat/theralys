/**
 * Lectures de la section « Tâches » : les tâches (relances, rendez-vous,
 * actions planifiées) des fiches que la personne a le droit de voir — les
 * siennes pour un commercial ; pour l'admin, celles d'un commercial, des
 * fiches non attribuées ou de toute l'équipe. La portée est dans chaque
 * requête : l'adresse n'y change rien. Réservé au serveur ; le rangement par
 * échéance et par jour est dans `tasks-view.ts`.
 */

import { and, asc, desc, eq, gte, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { crmActivities, crmContacts, type Database } from "@theralys/db";
import type { CrmViewer } from "./access";
import { UNASSIGNED } from "./filters";
import { displayName } from "./model";
import { visibleTo } from "./scope";
import type { TaskItem } from "./tasks-view";
import { NOT_TRASHED } from "./trash";

/** Au-delà, la liste ne montre plus tout : les plus anciennes échéances d'abord, ce sont elles qui pressent. */
export const OPEN_TASKS_LIMIT = 1000;
/** Tâches faites montrées : les dernières cochées. */
export const DONE_TASKS_LIMIT = 200;
/** Tâches d'un mois de calendrier. */
const MONTH_TASKS_LIMIT = 2000;

type Reader = Pick<Database, "select">;

const COLUMNS = {
  id: crmActivities.id,
  body: crmActivities.body,
  dueAt: crmActivities.dueAt,
  doneAt: crmActivities.doneAt,
  contactId: crmContacts.id,
  firstName: crmContacts.firstName,
  lastName: crmContacts.lastName,
  company: crmContacts.company,
  city: crmContacts.city,
  phone: crmContacts.phone,
  stage: crmContacts.stage,
  ownerId: crmContacts.ownerId,
};

type Row = { id: string; body: string; dueAt: Date | null; doneAt: Date | null; contactId: string; firstName: string; lastName: string; company: string; city: string; phone: string | null; stage: string; ownerId: string | null };

function toItem(row: Row): TaskItem {
  const name = displayName(row);
  return {
    id: row.id,
    body: row.body,
    dueAt: row.dueAt ? row.dueAt.toISOString() : null,
    doneAt: row.doneAt ? row.doneAt.toISOString() : null,
    contactId: row.contactId,
    contactName: name,
    context: [row.company && row.company !== name ? row.company : "", row.city].filter(Boolean).join(" · "),
    phone: row.phone ?? "",
    stage: row.stage,
    ownerId: row.ownerId,
  };
}

/**
 * Tâches visibles : celles des fiches hors corbeille que la personne voit.
 * `owner` (admin seulement) : un commercial, `UNASSIGNED` pour les fiches que
 * personne ne suit, ou rien pour toute l'équipe.
 */
export function taskScope(viewer: CrmViewer, owner: string | null) {
  const ownerScope = viewer.role === "admin" && owner ? (owner === UNASSIGNED ? isNull(crmContacts.ownerId) : eq(crmContacts.ownerId, owner)) : undefined;
  return and(eq(crmActivities.kind, "task"), NOT_TRASHED, visibleTo(viewer), ownerScope);
}

const tasks = (db: Reader) => db.select(COLUMNS).from(crmActivities).innerJoin(crmContacts, eq(crmContacts.id, crmActivities.contactId));

/** Tâches à faire, la plus ancienne échéance d'abord. */
export async function loadOpenTasks(db: Reader, viewer: CrmViewer, owner: string | null): Promise<TaskItem[]> {
  const rows = await tasks(db)
    .where(and(taskScope(viewer, owner), isNull(crmActivities.doneAt)))
    .orderBy(sql`${crmActivities.dueAt} asc nulls last`, asc(crmActivities.createdAt))
    .limit(OPEN_TASKS_LIMIT);
  return rows.map(toItem);
}

/** Tâches faites, la dernière cochée d'abord. */
export async function loadDoneTasks(db: Reader, viewer: CrmViewer, owner: string | null): Promise<TaskItem[]> {
  const rows = await tasks(db)
    .where(and(taskScope(viewer, owner), isNotNull(crmActivities.doneAt)))
    .orderBy(desc(crmActivities.doneAt))
    .limit(DONE_TASKS_LIMIT);
  return rows.map(toItem);
}

/** Nombre de tâches faites (la liste, elle, n'en montre que les dernières). */
export async function countDoneTasks(db: Reader, viewer: CrmViewer, owner: string | null): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(crmActivities)
    .innerJoin(crmContacts, eq(crmContacts.id, crmActivities.contactId))
    .where(and(taskScope(viewer, owner), isNotNull(crmActivities.doneAt)));
  return row?.total ?? 0;
}

/** Tâches, faites ou non, dont l'échéance tombe entre deux instants : celles d'un mois de calendrier. */
export async function loadTasksBetween(db: Reader, viewer: CrmViewer, owner: string | null, from: Date, to: Date): Promise<TaskItem[]> {
  const rows = await tasks(db)
    .where(and(taskScope(viewer, owner), gte(crmActivities.dueAt, from), lt(crmActivities.dueAt, to)))
    .orderBy(asc(crmActivities.dueAt), asc(crmActivities.createdAt))
    .limit(MONTH_TASKS_LIMIT);
  return rows.map(toItem);
}
