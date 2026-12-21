/**
 * Section « Tâches » du CRM : rangement des tâches par échéance (liste) et
 * par jour (calendrier). Calculs purs, sans dépendance serveur : les jours
 * sont ceux de Paris, désignés par leur clé « 2026-12-21 ».
 */

import { dateInputValue, dueInstantFromInput, dueState, taskHasTime } from "./format";

/** Une tâche et la fiche à laquelle elle appartient, telle que l'écran la reçoit (dates en ISO). */
export type TaskItem = {
  id: string;
  body: string;
  dueAt: string | null;
  doneAt: string | null;
  contactId: string;
  contactName: string;
  /** Cabinet et ville de la fiche, pour la situer */
  context: string;
  phone: string;
  stage: string;
  ownerId: string | null;
};

// ─── Jours ───────────────────────────────────────────────────────────────────

/** Clé du jour d'un instant, vu de Paris : « 2026-12-21 ». */
export const dayKey = (date: Date): string => dateInputValue(date);

/** Clé d'un jour, `delta` jours plus loin (calcul de calendrier, sans fuseau). */
export function addDays(key: string, delta: number): string {
  const [year, month, day] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + delta)).toISOString().slice(0, 10);
}

/** Rang du jour dans la semaine, lundi en tête : 0 lundi … 6 dimanche. */
export function weekdayIndex(key: string): number {
  return (new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7;
}

// ─── Liste : périodes et groupes ─────────────────────────────────────────────

/** Filtres de la liste, comme les onglets d'échéance de Pipedrive. */
export const TASK_PERIODS = ["todo", "overdue", "today", "tomorrow", "week", "done"] as const;
export type TaskPeriod = (typeof TASK_PERIODS)[number];

export const PERIOD_LABELS: Record<TaskPeriod, string> = {
  todo: "À faire",
  overdue: "En retard",
  today: "Aujourd'hui",
  tomorrow: "Demain",
  week: "Cette semaine",
  done: "Faites",
};

export function isTaskPeriod(value: unknown): value is TaskPeriod {
  return typeof value === "string" && (TASK_PERIODS as readonly string[]).includes(value);
}

/** Groupes de la liste « À faire », dans l'ordre où ils se lisent. */
export const TASK_GROUPS = ["overdue", "today", "tomorrow", "week", "later"] as const;
export type TaskGroup = (typeof TASK_GROUPS)[number];

export const GROUP_LABELS: Record<TaskGroup, string> = {
  overdue: "En retard",
  today: "Aujourd'hui",
  tomorrow: "Demain",
  week: "Cette semaine",
  later: "Plus tard",
};

const dueOf = (task: Pick<TaskItem, "dueAt">) => (task.dueAt ? new Date(task.dueAt) : null);

/** La tâche a-t-elle une heure précisée (et pas seulement un jour) ? */
export function taskTimed(task: Pick<TaskItem, "dueAt" | "body">): boolean {
  const due = dueOf(task);
  return due !== null && taskHasTime(due, task.body);
}

/** État d'une tâche à faire : passée, du jour, à venir. Sans échéance, elle est « à venir ». */
export function taskState(task: Pick<TaskItem, "dueAt" | "body">, now: Date) {
  const due = dueOf(task);
  return due ? dueState(due, now, taskTimed(task)) : "upcoming";
}

/**
 * Groupe d'une tâche à faire. Une tâche à heure dite dont l'heure est passée
 * est « en retard » dès aujourd'hui ; « cette semaine » va jusqu'à dimanche.
 */
export function groupOf(task: Pick<TaskItem, "dueAt" | "body">, now: Date): TaskGroup {
  const due = dueOf(task);
  if (!due) return "later";
  if (taskState(task, now) === "overdue") return "overdue";
  const today = dayKey(now);
  const day = dayKey(due);
  if (day === today) return "today";
  if (day === addDays(today, 1)) return "tomorrow";
  return day <= addDays(today, 6 - weekdayIndex(today)) ? "week" : "later";
}

/** Tâches à faire rangées par groupe, chacune dans l'ordre de ses échéances ; les groupes vides sont omis. */
export function groupTasks<T extends Pick<TaskItem, "dueAt" | "body">>(tasks: T[], now: Date): { group: TaskGroup; tasks: T[] }[] {
  const sorted = [...tasks].sort((a, b) => (dueOf(a)?.getTime() ?? Number.POSITIVE_INFINITY) - (dueOf(b)?.getTime() ?? Number.POSITIVE_INFINITY));
  return TASK_GROUPS.map((group) => ({ group, tasks: sorted.filter((task) => groupOf(task, now) === group) })).filter((entry) => entry.tasks.length > 0);
}

/**
 * Une tâche à faire entre-t-elle dans la période ? « Aujourd'hui » et
 * « Demain » se lisent sur le jour de l'échéance (une tâche de ce matin, déjà
 * passée, est toujours une tâche d'aujourd'hui) ; « Cette semaine » va du
 * lundi au dimanche.
 */
export function inPeriod(task: Pick<TaskItem, "dueAt" | "body">, period: Exclude<TaskPeriod, "done">, now: Date): boolean {
  if (period === "todo") return true;
  const due = dueOf(task);
  if (!due) return false;
  if (period === "overdue") return taskState(task, now) === "overdue";
  const today = dayKey(now);
  const day = dayKey(due);
  if (period === "today") return day === today;
  if (period === "tomorrow") return day === addDays(today, 1);
  const monday = addDays(today, -weekdayIndex(today));
  return day >= monday && day <= addDays(monday, 6);
}

/** Nombre de tâches à faire dans chaque période (les faites sont comptées à part, par l'appelant). */
export function countPeriods(tasks: Pick<TaskItem, "dueAt" | "body">[], now: Date): Record<Exclude<TaskPeriod, "done">, number> {
  const count = (period: Exclude<TaskPeriod, "done">) => tasks.filter((task) => inPeriod(task, period, now)).length;
  return { todo: tasks.length, overdue: count("overdue"), today: count("today"), tomorrow: count("tomorrow"), week: count("week") };
}

// ─── Calendrier ──────────────────────────────────────────────────────────────

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Mois demandé dans l'adresse (« 2026-12 »), sinon le mois en cours à Paris. */
export function parseMonth(value: string | undefined, now: Date): string {
  return value && MONTH.test(value) ? value : dayKey(now).slice(0, 7);
}

/** Le mois d'avant ou d'après : « 2026-12 » + 1 → « 2027-01 ». */
export function shiftMonth(month: string, delta: number): string {
  const [year, index] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, index - 1 + delta, 1)).toISOString().slice(0, 7);
}

const MONTH_NAME = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });

/** « décembre 2026 » */
export function monthLabel(month: string): string {
  return MONTH_NAME.format(new Date(`${month}-01T12:00:00Z`));
}

/** Semaines du mois, du lundi au dimanche : les jours des mois voisins complètent la première et la dernière. */
export function monthGrid(month: string): string[][] {
  const first = `${month}-01`;
  const weeks: string[][] = [];
  let monday = addDays(first, -weekdayIndex(first));
  do {
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(monday, index)));
    monday = addDays(monday, 7);
  } while (monday.slice(0, 7) === month);
  return weeks;
}

/** Instants (minuit à Paris) qui bornent la grille d'un mois : du premier lundi affiché au lendemain du dernier dimanche. */
export function monthRange(month: string): { from: Date; to: Date } {
  const weeks = monthGrid(month);
  const midnight = (key: string) => new Date(dueInstantFromInput(key, "00:00")!);
  return { from: midnight(weeks[0]![0]!), to: midnight(addDays(weeks.at(-1)![6]!, 1)) };
}

/** Tâches rangées par jour (clé du jour de l'échéance, à Paris), chacune dans l'ordre de ses heures. */
export function tasksByDay<T extends Pick<TaskItem, "dueAt">>(tasks: T[]): Map<string, T[]> {
  const days = new Map<string, T[]>();
  for (const task of [...tasks].sort((a, b) => (dueOf(a)?.getTime() ?? 0) - (dueOf(b)?.getTime() ?? 0))) {
    const due = dueOf(task);
    if (!due) continue;
    const key = dayKey(due);
    days.set(key, [...(days.get(key) ?? []), task]);
  }
  return days;
}
