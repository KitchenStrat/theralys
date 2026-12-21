import { redirect } from "next/navigation";
import { getDb } from "@theralys/db";
import { requireStaff } from "@/lib/auth";
import type { CrmViewer } from "@/lib/crm/access";
import { adoptCurrentStages, crmAvailable } from "@/lib/crm/data";
import { UNASSIGNED, isUuid } from "@/lib/crm/filters";
import { countDoneTasks, loadDoneTasks, loadOpenTasks, loadTasksBetween, OPEN_TASKS_LIMIT } from "@/lib/crm/tasks";
import { countPeriods, isTaskPeriod, monthGrid, monthRange, parseMonth } from "@/lib/crm/tasks-view";
import { listRepOptions } from "@/lib/crm/team";
import { TasksClient } from "./tasks-client";

export const metadata = { title: "Tâches" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Section « Tâches » du CRM : toutes les relances, les rendez-vous et les
 * actions planifiées, à la suite (liste) ou jour par jour (calendrier). Un
 * commercial n'y voit que les tâches de ses fiches — la portée est dans la
 * requête (`lib/crm/tasks.ts`) ; l'admin voit toute l'équipe ou choisit un
 * commercial.
 */
export default async function TasksPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff();
  const viewer: CrmViewer = { id: user.id, role: user.role };
  const admin = viewer.role === "admin";
  const db = getDb();
  if (!(await crmAvailable(db))) redirect("/crm");
  await adoptCurrentStages(db);

  const params = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const reps = admin ? await listRepOptions(db) : [];
  const wanted = one(params.commercial);
  const owner = admin && wanted && (wanted === UNASSIGNED || (isUuid(wanted) && reps.some((rep) => rep.id === wanted))) ? wanted : null;
  const view = one(params.vue) === "calendrier" ? "calendrier" : "liste";
  const wantedPeriod = one(params.periode);
  const period = isTaskPeriod(wantedPeriod) ? wantedPeriod : "todo";
  const now = new Date();
  const month = parseMonth(one(params.mois), now);

  // Les compteurs des périodes portent toujours sur toutes les tâches à faire
  const open = await loadOpenTasks(db, viewer, owner);
  const counts = { ...countPeriods(open, now), done: await countDoneTasks(db, viewer, owner) };
  const done = view === "liste" && period === "done" ? await loadDoneTasks(db, viewer, owner) : [];
  const range = monthRange(month);
  const monthTasks = view === "calendrier" ? await loadTasksBetween(db, viewer, owner, range.from, range.to) : [];

  return (
    <TasksClient
      admin={admin}
      reps={reps}
      owner={owner}
      view={view}
      period={period}
      month={month}
      weeks={monthGrid(month)}
      open={open}
      done={done}
      monthTasks={monthTasks}
      counts={counts}
      truncated={open.length >= OPEN_TASKS_LIMIT}
      nowIso={now.toISOString()}
    />
  );
}
