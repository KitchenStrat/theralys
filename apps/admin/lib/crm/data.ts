/**
 * Lectures du CRM : liste filtrée et paginée, compteurs, pipeline, fiche d'un
 * prospect. Réservé au serveur. Chaque lecture reçoit la personne connectée
 * et porte sa portée dans la requête (`scope.ts`) : un commercial ne lit que
 * ses fiches. Tant que les migrations 0011 et 0012 ne sont pas appliquées,
 * `crmState` le dit et la page l'explique.
 */

import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { crmActivities, crmContacts, crmImports, leads, prospects, sites, users, type CrmActivity, type CrmContact, type Database } from "@theralys/db";
import { isMissingTableError } from "@/lib/api-usage";
import { isMissingSchemaError } from "@/lib/pg-errors";
import type { CrmViewer } from "./access";
import { PAGE_SIZE, PIPELINE_COLUMN_LIMIT, UNASSIGNED, parisDayBounds, parisMonthStart, type CrmFilters } from "./filters";
import { CRM_STAGES, LEGACY_STAGES, OPEN_STAGES, STAGE_META, TRASH_PREFIX, contactMonthlyValue, stageFromLeadStatus, type CrmStage } from "./model";
import { cleanMultiline, cleanText, departmentOf, normalizeEmail, normalizePhone, splitFullName } from "./normalize";
import { activityBodyFor, authorIdFor, authorLabel } from "./privacy";
import { contactVisibleTo, visibleTo } from "./scope";
import { NOT_TRASHED, trashCount } from "./trash";

const DAY = 86_400_000;

/**
 * Où en est la base : `needs-crm` tant que les tables du CRM manquent
 * (migration 0011), `needs-sales` tant que manquent le propriétaire d'une
 * fiche, l'auteur d'une ligne d'historique ou les comptes des commerciaux
 * (migration 0012), `ready` ensuite.
 */
export type CrmState = "ready" | "needs-crm" | "needs-sales";

export async function crmState(db: Database): Promise<CrmState> {
  try {
    await db.select({ id: crmContacts.id }).from(crmContacts).limit(1);
    await db.select({ id: crmActivities.id }).from(crmActivities).limit(1);
    await db.select({ id: crmImports.id }).from(crmImports).limit(1);
  } catch (error) {
    if (isMissingTableError(error)) return "needs-crm";
    throw error;
  }
  try {
    // Une seule requête pour les trois ajouts de la migration 0012
    await db.execute(sql`select (select owner_id from crm_contacts limit 1), (select author_id from crm_activities limit 1), (select user_id from crm_reps limit 1)`);
  } catch (error) {
    if (isMissingSchemaError(error)) return "needs-sales";
    throw error;
  }
  return "ready";
}

/** Le CRM est-il utilisable ? (migrations 0011 et 0012 appliquées) */
export async function crmAvailable(db: Database): Promise<boolean> {
  return (await crmState(db)) === "ready";
}

// ─── Reprise des fiches de l'ancien pipeline ─────────────────────────────────

let stagesAdopted = false;

/**
 * Les fiches restées à une étape de l'ancien pipeline (Contacté, Intéressé,
 * Démo envoyée, Rendez-vous, Proposition) passent dans la case qui lui
 * succède (`LEGACY_STAGES`), corbeille comprise, et leur historique le note.
 * Rien n'est perdu : ni la date du dernier changement d'étape, ni les tâches.
 * Sans effet quand il n'en reste aucune ; fait au plus une fois par instance
 * du serveur — aucune écriture ne produit plus ces étapes.
 */
export async function adoptCurrentStages(db: Database): Promise<void> {
  if (stagesAdopted) return;
  const mapping = sql.join(
    Object.entries(LEGACY_STAGES).map(([old, target]) => sql`(${old}, ${target.stage}, ${`Nouveau pipeline : « ${target.label} » devient « ${STAGE_META[target.stage].label} »`})`),
    sql`, `,
  );
  await db.execute(sql`
    with mapping(old_stage, new_stage, note) as (values ${mapping}),
    moved as (
      update crm_contacts c
      set stage = case when c.stage like ${`${TRASH_PREFIX}%`} then ${TRASH_PREFIX} || m.new_stage else m.new_stage end
      from mapping m
      where c.stage = m.old_stage or c.stage = ${TRASH_PREFIX} || m.old_stage
      returning c.id, m.note
    )
    insert into crm_activities (contact_id, kind, body)
    select id, 'system', note from moved
  `);
  stagesAdopted = true;
}

/** Oublie que la reprise a été faite (tests). */
export function resetStageAdoption(): void {
  stagesAdopted = false;
}

// ─── Reprise des demandes de la vitrine et des démos ─────────────────────────

/**
 * Les demandes de démo de la vitrine et les démos créées s'inscrivent dans la
 * table `leads`. Chacune est reprise une fois dans le CRM (`leadId`) ; ensuite
 * c'est la fiche du CRM qui fait foi. Sans effet quand tout est déjà repris.
 */
export async function syncLeadsIntoCrm(db: Database): Promise<number> {
  // Une démo créée depuis une fiche du CRM : sa ligne `leads` se rattache à cette fiche plutôt que d'en créer une autre
  await db.execute(sql`
    update crm_contacts c set lead_id = l.id
    from leads l
    where c.lead_id is null and c.prospect_id is not null and l.prospect_id = c.prospect_id
      and not exists (select 1 from crm_contacts x where x.lead_id = l.id)
  `);
  const pending = await db
    .select({ lead: leads, prospect: prospects })
    .from(leads)
    .leftJoin(prospects, eq(leads.prospectId, prospects.id))
    .leftJoin(crmContacts, eq(crmContacts.leadId, leads.id))
    .where(isNull(crmContacts.id))
    .orderBy(asc(leads.createdAt))
    .limit(500);
  if (pending.length === 0) return 0;
  const prospectIds = pending.map((row) => row.prospect?.id).filter((id): id is string => Boolean(id));
  const siteRows = prospectIds.length > 0 ? await db.select({ id: sites.id, prospectId: sites.prospectId }).from(sites).where(inArray(sites.prospectId, prospectIds)) : [];
  const siteByProspect = new Map(siteRows.map((row) => [row.prospectId, row.id]));
  const values = pending.map(({ lead, prospect }) => {
    const name = prospect ? { firstName: prospect.firstName, lastName: prospect.lastName } : splitFullName(lead.name);
    // Demande de la vitrine : la note commence par « Métier à Ville » quand le formulaire les donnait
    const hint = !prospect && lead.notes ? /^([^—,;]{2,60}?) à ([^—,;]{2,60}?)(?: —|[,;]|$)/.exec(lead.notes) : null;
    return {
      firstName: cleanText(name.firstName, 80),
      lastName: cleanText(name.lastName, 80),
      company: cleanText(prospect?.googleBusinessName ?? "", 160),
      profession: cleanText(prospect?.profession ?? hint?.[1] ?? "", 120),
      city: cleanText(prospect?.city ?? hint?.[2] ?? "", 120),
      address: prospect?.googleAddress ? cleanText(prospect.googleAddress, 200) : null,
      email: normalizeEmail(lead.email) || null,
      phone: normalizePhone(lead.phone) || null,
      source: cleanText(lead.source, 60) || "landing",
      stage: stageFromLeadStatus(lead.status),
      notes: cleanMultiline(lead.notes, 4000) || null,
      leadId: lead.id,
      prospectId: prospect?.id ?? null,
      siteId: prospect ? (siteByProspect.get(prospect.id) ?? null) : null,
      createdAt: lead.createdAt,
      updatedAt: lead.createdAt,
      stageChangedAt: lead.createdAt,
    };
  });
  const inserted = await db.insert(crmContacts).values(values).onConflictDoNothing().returning({ id: crmContacts.id });
  return inserted.length;
}

// ─── Filtres ─────────────────────────────────────────────────────────────────

const SEARCHABLE = sql`(${crmContacts.firstName} || ' ' || ${crmContacts.lastName} || ' ' || ${crmContacts.company} || ' ' || ${crmContacts.profession} || ' ' || ${crmContacts.city} || ' ' || coalesce(${crmContacts.email}, '') || ' ' || coalesce(${crmContacts.postalCode}, '') || ' ' || coalesce(${crmContacts.website}, ''))`;

function likePattern(token: string): string {
  return `%${token.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function departmentCondition(department: string): SQL | undefined {
  if (department === "2A") return and(gte(crmContacts.postalCode, "20000"), lt(crmContacts.postalCode, "20200"), sql`${crmContacts.postalCode} ~ '^[0-9]{5}$'`);
  if (department === "2B") return and(gte(crmContacts.postalCode, "20200"), lt(crmContacts.postalCode, "21000"), sql`${crmContacts.postalCode} ~ '^[0-9]{5}$'`);
  return and(ilike(crmContacts.postalCode, `${department}%`), sql`${crmContacts.postalCode} ~ '^[0-9]{5}$'`);
}

/**
 * Condition SQL d'un jeu de filtres, bornée à ce que la personne a le droit
 * de voir. `ignoreStages` sert aux compteurs par étape.
 */
export function buildWhere(viewer: CrmViewer, filters: CrmFilters, now: Date, options: { ignoreStages?: boolean } = {}): SQL | undefined {
  // Les fiches à la corbeille ne paraissent nulle part ailleurs que dans la corbeille ; un commercial ne voit que les siennes
  const conditions: (SQL | undefined)[] = [NOT_TRASHED, visibleTo(viewer)];
  // Filtre « Commercial » : réservé à l'admin (la portée d'un commercial ne se choisit pas dans l'adresse)
  if (viewer.role === "admin" && filters.owner) conditions.push(filters.owner === UNASSIGNED ? isNull(crmContacts.ownerId) : eq(crmContacts.ownerId, filters.owner));
  for (const token of filters.q.split(/\s+/).filter(Boolean).slice(0, 5)) {
    const digits = token.replace(/\D/g, "");
    const phoneDigits = digits.length >= 4 ? (digits.startsWith("0") ? digits.slice(1) : digits) : "";
    conditions.push(phoneDigits ? or(sql`${SEARCHABLE} ilike ${likePattern(token)}`, ilike(crmContacts.phone, likePattern(phoneDigits))) : sql`${SEARCHABLE} ilike ${likePattern(token)}`);
  }
  if (!options.ignoreStages && filters.stages.length > 0) conditions.push(inArray(crmContacts.stage, filters.stages));
  if (filters.source) conditions.push(eq(crmContacts.source, filters.source));
  if (filters.profession) conditions.push(sql`lower(${crmContacts.profession}) = lower(${filters.profession})`);
  if (filters.city) conditions.push(sql`lower(${crmContacts.city}) = lower(${filters.city})`);
  if (filters.department) conditions.push(departmentCondition(filters.department));
  if (filters.tag) conditions.push(sql`${crmContacts.tags} @> ${JSON.stringify([filters.tag])}::jsonb`);
  if (filters.importId) conditions.push(eq(crmContacts.importId, filters.importId));
  if (filters.reach === "email") conditions.push(isNotNull(crmContacts.email));
  if (filters.reach === "phone") conditions.push(isNotNull(crmContacts.phone));
  if (filters.reach === "both") conditions.push(and(isNotNull(crmContacts.email), isNotNull(crmContacts.phone)));
  if (filters.reach === "none") conditions.push(and(isNull(crmContacts.email), isNull(crmContacts.phone)));
  const { start, end } = parisDayBounds(now);
  if (filters.action === "overdue") conditions.push(lt(crmContacts.nextActionAt, start));
  if (filters.action === "today") conditions.push(and(gte(crmContacts.nextActionAt, start), lt(crmContacts.nextActionAt, end)));
  if (filters.action === "week") conditions.push(and(gte(crmContacts.nextActionAt, start), lt(crmContacts.nextActionAt, new Date(start.getTime() + 7 * DAY))));
  if (filters.action === "none") conditions.push(and(isNull(crmContacts.nextActionAt), inArray(crmContacts.stage, [...OPEN_STAGES])));
  if (filters.created) conditions.push(gte(crmContacts.createdAt, new Date(now.getTime() - Number(filters.created) * DAY)));
  if (filters.touched === "never") conditions.push(isNull(crmContacts.lastContactAt));
  if (filters.touched === "30" || filters.touched === "90") conditions.push(lt(crmContacts.lastContactAt, new Date(now.getTime() - Number(filters.touched) * DAY)));
  if (filters.plan === "none") conditions.push(isNull(crmContacts.plan));
  else if (filters.plan) conditions.push(eq(crmContacts.plan, filters.plan));
  if (filters.dnc === "only") conditions.push(eq(crmContacts.doNotContact, true));
  if (filters.dnc === "hide") conditions.push(eq(crmContacts.doNotContact, false));
  const present = conditions.filter((condition): condition is SQL => condition !== undefined);
  return present.length > 0 ? and(...present) : undefined;
}

const STAGE_RANK = sql`case ${crmContacts.stage} ${sql.join(
  CRM_STAGES.map((stage, index) => sql`when ${stage} then ${index}`),
  sql` `,
)} else 99 end`;

function orderBy(sort: CrmFilters["sort"]): SQL[] {
  if (sort === "name") return [sql`lower(${crmContacts.lastName} || ' ' || ${crmContacts.firstName} || ' ' || ${crmContacts.company})`, desc(crmContacts.createdAt)];
  if (sort === "updated") return [desc(crmContacts.updatedAt)];
  if (sort === "action") return [sql`${crmContacts.nextActionAt} asc nulls last`, desc(crmContacts.createdAt)];
  if (sort === "stage") return [STAGE_RANK, desc(crmContacts.createdAt)];
  return [desc(crmContacts.createdAt), desc(crmContacts.id)];
}

// ─── Liste ───────────────────────────────────────────────────────────────────

export type ContactListRow = Pick<
  CrmContact,
  "id" | "firstName" | "lastName" | "company" | "profession" | "email" | "phone" | "city" | "postalCode" | "source" | "stage" | "tags" | "plan" | "billingPeriod" | "doNotContact" | "nextActionAt" | "nextAction" | "lastContactAt" | "createdAt" | "siteId" | "ownerId"
>;

const LIST_COLUMNS = {
  id: crmContacts.id,
  firstName: crmContacts.firstName,
  lastName: crmContacts.lastName,
  company: crmContacts.company,
  profession: crmContacts.profession,
  email: crmContacts.email,
  phone: crmContacts.phone,
  city: crmContacts.city,
  postalCode: crmContacts.postalCode,
  source: crmContacts.source,
  stage: crmContacts.stage,
  tags: crmContacts.tags,
  plan: crmContacts.plan,
  billingPeriod: crmContacts.billingPeriod,
  doNotContact: crmContacts.doNotContact,
  nextActionAt: crmContacts.nextActionAt,
  nextAction: crmContacts.nextAction,
  lastContactAt: crmContacts.lastContactAt,
  createdAt: crmContacts.createdAt,
  siteId: crmContacts.siteId,
  ownerId: crmContacts.ownerId,
};

export async function listContacts(db: Database, viewer: CrmViewer, filters: CrmFilters, now: Date): Promise<{ rows: ContactListRow[]; total: number; page: number; pageCount: number }> {
  const where = buildWhere(viewer, filters, now);
  const [count] = await db.select({ total: sql<number>`count(*)::int` }).from(crmContacts).where(where);
  const total = count?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);
  const rows = await db
    .select(LIST_COLUMNS)
    .from(crmContacts)
    .where(where)
    .orderBy(...orderBy(filters.sort))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return { rows, total, page, pageCount };
}

/** Identifiants de tous les prospects qui répondent aux filtres, dans la portée de la personne (actions groupées). */
export async function matchingIds(db: Database, viewer: CrmViewer, filters: CrmFilters, now: Date, limit = 20_000): Promise<string[]> {
  const rows = await db.select({ id: crmContacts.id }).from(crmContacts).where(buildWhere(viewer, filters, now)).limit(limit);
  return rows.map((row) => row.id);
}

export type StageSummary = { stage: CrmStage; count: number; monthlyValue: number };

/** Nombre de prospects et valeur mensuelle par étape, pour les filtres donnés (étape mise à part). */
export async function stageSummary(db: Database, viewer: CrmViewer, filters: CrmFilters, now: Date): Promise<StageSummary[]> {
  const rows = await db
    .select({ stage: crmContacts.stage, plan: crmContacts.plan, billingPeriod: crmContacts.billingPeriod, count: sql<number>`count(*)::int` })
    .from(crmContacts)
    .where(buildWhere(viewer, filters, now, { ignoreStages: true }))
    .groupBy(crmContacts.stage, crmContacts.plan, crmContacts.billingPeriod);
  return CRM_STAGES.map((stage) => {
    const own = rows.filter((row) => row.stage === stage);
    return { stage, count: own.reduce((total, row) => total + row.count, 0), monthlyValue: own.reduce((total, row) => total + row.count * contactMonthlyValue(row), 0) };
  });
}

// ─── Pipeline ────────────────────────────────────────────────────────────────

export type PipelineColumn = StageSummary & { cards: ContactListRow[] };

export async function pipelineColumns(db: Database, viewer: CrmViewer, filters: CrmFilters, now: Date): Promise<PipelineColumn[]> {
  const summary = await stageSummary(db, viewer, filters, now);
  const base = buildWhere(viewer, filters, now, { ignoreStages: true });
  // Une colonne par case du pipeline, de « À contacter » à « Résiliation »
  const columns = await Promise.all(
    CRM_STAGES.map(async (stage) => {
      const cards = await db
        .select(LIST_COLUMNS)
        .from(crmContacts)
        .where(and(base, eq(crmContacts.stage, stage)))
        .orderBy(sql`${crmContacts.nextActionAt} asc nulls last`, desc(crmContacts.updatedAt))
        .limit(PIPELINE_COLUMN_LIMIT);
      return { ...summary.find((entry) => entry.stage === stage)!, cards };
    }),
  );
  return columns;
}

// ─── Critères proposés dans les filtres ──────────────────────────────────────

export type Facet = { value: string; count: number };
export type ImportSummary = { id: string; filename: string; format: string; source: string; createdAt: Date; contacts: number; totalRows: number; createdCount: number; updatedCount: number; skippedCount: number };

export type CrmFacets = { sources: Facet[]; professions: Facet[]; cities: Facet[]; departments: Facet[]; tags: Facet[]; imports: ImportSummary[] };

/** Listes importées, la plus récente d'abord, avec ce qu'il en reste dans le CRM. */
function listImports(db: Database): Promise<ImportSummary[]> {
  return db
    .select({
      id: crmImports.id,
      filename: crmImports.filename,
      format: crmImports.format,
      source: crmImports.source,
      createdAt: crmImports.createdAt,
      totalRows: crmImports.totalRows,
      createdCount: crmImports.createdCount,
      updatedCount: crmImports.updatedCount,
      skippedCount: crmImports.skippedCount,
      // Table nommée en toutes lettres : dans la sous-requête, « id » seul désignerait la colonne de crm_contacts
      contacts: sql<number>`(select count(*)::int from crm_contacts c where c.import_id = "crm_imports"."id" and c.stage not like 'trash:%')`,
    })
    .from(crmImports)
    .orderBy(desc(crmImports.createdAt))
    .limit(60);
}

/** Critères proposés : ceux des fiches que la personne voit. Les listes importées ne sont proposées qu'à l'admin. */
export async function loadFacets(db: Database, viewer: CrmViewer): Promise<CrmFacets> {
  const count = sql<number>`count(*)::int`;
  const living = and(NOT_TRASHED, visibleTo(viewer));
  const [sources, professions, cities, postalCodes, tags, imports] = await Promise.all([
    db.select({ value: crmContacts.source, count }).from(crmContacts).where(living).groupBy(crmContacts.source).orderBy(desc(count)).limit(60),
    db
      .select({ value: sql<string>`min(${crmContacts.profession})`, count })
      .from(crmContacts)
      .where(and(living, sql`${crmContacts.profession} <> ''`))
      .groupBy(sql`lower(${crmContacts.profession})`)
      .orderBy(desc(count))
      .limit(150),
    db
      .select({ value: sql<string>`min(${crmContacts.city})`, count })
      .from(crmContacts)
      .where(and(living, sql`${crmContacts.city} <> ''`))
      .groupBy(sql`lower(${crmContacts.city})`)
      .orderBy(desc(count))
      .limit(300),
    db
      .select({ value: sql<string>`left(${crmContacts.postalCode}, 3)`, count })
      .from(crmContacts)
      .where(and(living, sql`${crmContacts.postalCode} ~ '^[0-9]{5}$'`))
      .groupBy(sql`left(${crmContacts.postalCode}, 3)`),
    db.execute<{ value: string; count: number }>(
      sql`select t.tag as value, count(*)::int as count from crm_contacts c, jsonb_array_elements_text(c.tags) as t(tag) where c.stage not like 'trash:%' ${viewer.role === "admin" ? sql`` : sql`and c.owner_id = ${viewer.id}`} group by t.tag order by count(*) desc, t.tag limit 120`,
    ),
    viewer.role === "admin" ? listImports(db) : Promise.resolve<ImportSummary[]>([]),
  ]);
  // Départements : regroupés d'après les trois premiers chiffres du code postal (Corse et outre-mer compris)
  const byDepartment = new Map<string, number>();
  for (const row of postalCodes) {
    const department = departmentOf(`${row.value}00`);
    if (department) byDepartment.set(department, (byDepartment.get(department) ?? 0) + row.count);
  }
  return {
    sources,
    professions,
    cities,
    departments: [...byDepartment.entries()].map(([value, total]) => ({ value, count: total })).sort((a, b) => a.value.localeCompare(b.value, "fr", { numeric: true })),
    tags: tags.rows.map((row) => ({ value: String(row.value), count: Number(row.count) })),
    imports,
  };
}

// ─── Indicateurs ─────────────────────────────────────────────────────────────

export type CrmKpis = { trashed: number; total: number; open: number; overdue: number; dueToday: number; wonThisMonth: number; addedThisWeek: number; openMonthlyValue: number; winRate: number | null };

/** Une affaire signée le reste dans les comptes, même si le client a résilié depuis. */
const SIGNED = sql`${crmContacts.stage} in ('won', 'churned')`;

/** Indicateurs du CRM, sur les fiches que la personne voit. La corbeille n'est comptée que pour l'admin. */
export async function loadKpis(db: Database, viewer: CrmViewer, now: Date): Promise<CrmKpis> {
  const scope = visibleTo(viewer);
  const { start, end } = parisDayBounds(now);
  const monthStart = parisMonthStart(now);
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      open: sql<number>`count(*) filter (where ${inArray(crmContacts.stage, [...OPEN_STAGES])})::int`,
      overdue: sql<number>`count(*) filter (where ${crmContacts.nextActionAt} < ${start})::int`,
      dueToday: sql<number>`count(*) filter (where ${crmContacts.nextActionAt} >= ${start} and ${crmContacts.nextActionAt} < ${end})::int`,
      wonThisMonth: sql<number>`count(*) filter (where ${crmContacts.stage} = 'won' and ${crmContacts.stageChangedAt} >= ${monthStart})::int`,
      addedThisWeek: sql<number>`count(*) filter (where ${crmContacts.createdAt} >= ${new Date(now.getTime() - 7 * DAY)})::int`,
      won: sql<number>`count(*) filter (where ${SIGNED})::int`,
      lost: sql<number>`count(*) filter (where ${crmContacts.stage} = 'lost')::int`,
    })
    .from(crmContacts)
    .where(and(NOT_TRASHED, scope));
  const trashed = viewer.role === "admin" ? await trashCount(db) : 0;
  const valued = await db
    .select({ plan: crmContacts.plan, billingPeriod: crmContacts.billingPeriod, count: sql<number>`count(*)::int` })
    .from(crmContacts)
    .where(and(inArray(crmContacts.stage, [...OPEN_STAGES]), isNotNull(crmContacts.plan), scope))
    .groupBy(crmContacts.plan, crmContacts.billingPeriod);
  const closed = (row?.won ?? 0) + (row?.lost ?? 0);
  return {
    trashed,
    total: row?.total ?? 0,
    open: row?.open ?? 0,
    overdue: row?.overdue ?? 0,
    dueToday: row?.dueToday ?? 0,
    wonThisMonth: row?.wonThisMonth ?? 0,
    addedThisWeek: row?.addedThisWeek ?? 0,
    openMonthlyValue: valued.reduce((total, entry) => total + entry.count * contactMonthlyValue(entry), 0),
    winRate: closed > 0 ? (row?.won ?? 0) / closed : null,
  };
}

// ─── Fiche ───────────────────────────────────────────────────────────────────

/**
 * Une ligne d'historique et la personne qui l'a inscrite (null : avant le
 * suivi des auteurs, ou compte supprimé). Pour un commercial, `authorName`
 * n'est un nom que pour ses propres lignes : celles d'un autre portent son
 * rôle (« un autre commercial », « votre responsable »), et `authorId` y est
 * vide (cf. `privacy.ts`).
 */
export type ContactActivity = CrmActivity & { authorName: string | null };

export type ContactDetail = {
  contact: CrmContact;
  activities: ContactActivity[];
  site: { id: string; slug: string; name: string; type: string; status: string } | null;
  importName: string | null;
  /** Commercial à qui la fiche est attribuée */
  ownerName: string | null;
};

/**
 * La fiche telle qu'un commercial la reçoit : tout ce qu'il travaille, sans
 * les rattachements internes que seul l'admin gère (liste importée, demande
 * d'origine, fiche praticien, site relié).
 */
export function forSales(contact: CrmContact): CrmContact {
  return { ...contact, importId: null, leadId: null, prospectId: null, siteId: null };
}

/**
 * La fiche d'un prospect, si la personne a le droit de la voir : celle d'un
 * autre est introuvable pour un commercial. Sa propre fiche ne lui apporte
 * que ce qui est à lui : l'historique y est complet (c'est la mémoire de la
 * relation), mais les lignes écrites par d'autres n'en donnent ni le nom ni
 * l'identifiant ; la liste importée et le site relié, affaires de l'admin,
 * ne sont lus que pour l'admin.
 */
export async function loadContact(db: Database, viewer: CrmViewer, id: string): Promise<ContactDetail | null> {
  const [found] = await db.select().from(crmContacts).where(contactVisibleTo(viewer, id)).limit(1);
  if (!found) return null;
  const admin = viewer.role === "admin";
  // Liste importée, demande d'origine, fiche praticien et site relié : des rattachements que seul l'admin gère
  const contact = admin ? found : forSales(found);
  const [activities, siteRows, importRows, ownerRows] = await Promise.all([
    db
      .select({ activity: crmActivities, authorName: users.name, authorRole: users.role })
      .from(crmActivities)
      .leftJoin(users, eq(users.id, crmActivities.authorId))
      .where(eq(crmActivities.contactId, id))
      .orderBy(desc(crmActivities.createdAt))
      .limit(300),
    contact.siteId ? db.select({ id: sites.id, slug: sites.slug, name: sites.name, type: sites.type, status: sites.status }).from(sites).where(eq(sites.id, contact.siteId)).limit(1) : Promise.resolve([]),
    contact.importId ? db.select({ filename: crmImports.filename }).from(crmImports).where(eq(crmImports.id, contact.importId)).limit(1) : Promise.resolve([]),
    contact.ownerId ? db.select({ name: users.name }).from(users).where(eq(users.id, contact.ownerId)).limit(1) : Promise.resolve([]),
  ]);
  // Pour un commercial, le propriétaire de la fiche, c'est lui : son nom sert à reconnaître ses propres attributions
  const ownerName = ownerRows[0]?.name ?? null;
  return {
    contact,
    activities: activities.map(({ activity, authorName, authorRole }) => ({
      ...activity,
      body: activityBodyFor(viewer, activity, ownerName),
      authorId: authorIdFor(viewer, activity.authorId),
      authorName: authorLabel(viewer, { id: activity.authorId, name: authorName, role: authorRole }),
    })),
    site: siteRows[0] ?? null,
    importName: importRows[0]?.filename ?? null,
    ownerName,
  };
}

/**
 * Recopie sur la fiche sa prochaine tâche ouverte (la plus proche), pour que
 * la liste se filtre et se trie sans relire l'historique.
 */
export async function refreshNextAction(db: Database, contactId: string): Promise<void> {
  const [next] = await db
    .select({ dueAt: crmActivities.dueAt, body: crmActivities.body })
    .from(crmActivities)
    .where(and(eq(crmActivities.contactId, contactId), eq(crmActivities.kind, "task"), isNull(crmActivities.doneAt), isNotNull(crmActivities.dueAt)))
    .orderBy(asc(crmActivities.dueAt))
    .limit(1);
  await db
    .update(crmContacts)
    .set({ nextActionAt: next?.dueAt ?? null, nextAction: next ? cleanText(next.body, 200) : null })
    .where(eq(crmContacts.id, contactId));
}
