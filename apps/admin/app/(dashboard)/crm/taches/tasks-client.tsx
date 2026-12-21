"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { clsx } from "clsx";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, ListTodo } from "lucide-react";
import { Card } from "@theralys/ui";
import { UNASSIGNED } from "@/lib/crm/filters";
import { dueLabel, dueTime, shortDate } from "@/lib/crm/format";
import { stageOf } from "@/lib/crm/model";
import { formatPhone } from "@/lib/crm/normalize";
import { GROUP_LABELS, PERIOD_LABELS, TASK_PERIODS, dayKey, groupTasks, inPeriod, monthLabel, shiftMonth, taskState, taskTimed, tasksByDay, type TaskItem, type TaskPeriod } from "@/lib/crm/tasks-view";
import type { RepOption } from "@/lib/crm/team";
import { completeTask } from "../actions";
import { StagePill } from "../ui";
import { useClock } from "../use-clock";

type View = "liste" | "calendrier";

type Props = {
  admin: boolean;
  reps: RepOption[];
  owner: string | null;
  view: View;
  period: TaskPeriod;
  /** Mois affiché par le calendrier : « 2026-12 » */
  month: string;
  /** Semaines de ce mois, du lundi au dimanche (clés de jour) */
  weeks: string[][];
  /** Toutes les tâches à faire, la plus ancienne échéance d'abord */
  open: TaskItem[];
  /** Dernières tâches faites (période « Faites ») */
  done: TaskItem[];
  /** Tâches du mois affiché, faites ou non (calendrier) */
  monthTasks: TaskItem[];
  counts: Record<TaskPeriod, number>;
  /** La liste des tâches à faire a atteint sa limite : les plus lointaines ne sont pas montrées */
  truncated: boolean;
  nowIso: string;
};

/** Teinte d'une tâche : rouge passée, verte du jour, grise faite. */
const TONE = {
  overdue: "border-danger-500/40 bg-danger-100/60",
  today: "border-success-500/40 bg-success-100/60",
  upcoming: "border-cream-200 bg-white",
  done: "border-cream-200 bg-cream-50",
} as const;

/** Mêmes teintes pour une tâche dans une case du calendrier : un liseré dit l'état, le texte reste lisible. */
const CHIP = {
  overdue: "border-danger-500 bg-danger-100 text-ink-900",
  today: "border-success-500 bg-success-100 text-ink-900",
  upcoming: "border-primary-400 bg-primary-50 text-ink-900",
  done: "border-cream-300 bg-cream-100 text-ink-500 line-through",
} as const;

const DOT = { overdue: "bg-danger-500", today: "bg-success-500", upcoming: "bg-primary-500", done: "bg-ink-300" } as const;

const WEEKDAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const WEEKDAYS_LONG = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const DAY_TITLE = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const dayTitle = (key: string) => DAY_TITLE.format(new Date(`${key}T12:00:00Z`));

const plural = (count: number, one: string, many: string) => `${count.toLocaleString("fr-FR")} ${count > 1 ? many : one}`;

/**
 * Section « Tâches » : toutes les tâches à la suite, groupées par échéance
 * (en retard, aujourd'hui, demain, cette semaine, plus tard), ou sur un
 * calendrier mensuel. Une tâche se coche ici comme sur la fiche ; son nom de
 * prospect ouvre la fiche. Les tâches se planifient depuis une fiche, ou en
 * rangeant une carte dans « À rappeler » ou « R1 ».
 */
export function TasksClient({ admin, reps, owner, view, period, month, weeks, open, done, monthTasks, counts, truncated, nowIso }: Props) {
  const router = useRouter();
  const now = useClock(useMemo(() => new Date(nowIso), [nowIso]));
  const [working, startWork] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Tâches cochées ou décochées dont la réponse du serveur est attendue : elles changent d'état tout de suite
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  useEffect(() => setFlipped({}), [open, done, monthTasks]);
  const today = dayKey(now);
  const [selected, setSelected] = useState<string | null>(null);
  // Le jour ouvert par défaut : aujourd'hui, s'il est dans le mois affiché
  const shownDay = selected ?? (weeks.some((week) => week.includes(today)) ? today : null);

  const repNames = useMemo(() => new Map(reps.map((rep) => [rep.id, rep.name])), [reps]);
  const showOwner = admin && !owner && reps.length > 0;
  const ownerName = (task: TaskItem) => (showOwner ? (task.ownerId ? (repNames.get(task.ownerId) ?? "Compte supprimé") : "Non attribué") : null);
  const isDone = (task: TaskItem) => flipped[task.id] ?? task.doneAt !== null;

  const href = (next: { view?: View; period?: TaskPeriod; month?: string | null; owner?: string | null }) => {
    const params = new URLSearchParams();
    const nextView = next.view ?? view;
    const nextPeriod = next.period ?? period;
    const nextMonth = next.month === undefined ? month : next.month;
    const nextOwner = next.owner === undefined ? owner : next.owner;
    if (nextView === "calendrier") params.set("vue", "calendrier");
    if (nextView === "liste" && nextPeriod !== "todo") params.set("periode", nextPeriod);
    if (nextView === "calendrier" && nextMonth && nextMonth !== today.slice(0, 7)) params.set("mois", nextMonth);
    if (nextOwner) params.set("commercial", nextOwner);
    const query = params.toString();
    return query ? `/crm/taches?${query}` : "/crm/taches";
  };

  const toggle = (task: TaskItem, nextDone: boolean) => {
    setFlipped((current) => ({ ...current, [task.id]: nextDone }));
    startWork(async () => {
      const result = await completeTask({ id: task.id, done: nextDone });
      if (result.ok) setError(null);
      else {
        setError(result.error);
        setFlipped((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== task.id)));
      }
      router.refresh();
    });
  };

  const chip = "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11";
  const chipOn = "border-primary-500 bg-primary-500 text-white";
  const chipOff = "border-cream-300 bg-white text-ink-700 hover:border-primary-300 hover:text-primary-700";

  // ── Liste ──
  const listed = period === "done" ? done.filter((task) => isDone(task)) : open.filter((task) => !isDone(task) && inPeriod(task, period, now));
  const groups = period === "done" ? [] : groupTasks(listed, now);

  // ── Calendrier ──
  const byDay = useMemo(() => tasksByDay(monthTasks), [monthTasks]);
  const stateOf = (task: TaskItem) => (isDone(task) ? "done" : taskState(task, now));
  const dayTasks = shownDay ? (byDay.get(shownDay) ?? []) : [];

  const line = (task: TaskItem) => <TaskLine key={task.id} task={task} done={isDone(task)} now={now} owner={ownerName(task)} busy={working} onToggle={toggle} />;

  return (
    <div data-touch data-testid="crm-tasks">
      <Link href="/crm" className="inline-flex items-center text-sm font-medium text-primary-700 underline-offset-4 hover:underline pointer-coarse:min-h-11">
        ← {admin ? "Tous les prospects" : "Mes prospects"}
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Tâches</h1>
          <p className="mt-1 text-sm text-ink-500">{admin ? "Les relances, les rendez-vous et les actions planifiées de l'équipe, dans l'ordre." : "Vos relances, vos rendez-vous et vos actions planifiées, dans l'ordre."}</p>
        </div>
        {/* Liste ou calendrier */}
        <nav aria-label="Affichage des tâches" className="inline-flex rounded-full border border-cream-300 bg-white p-1">
          {(
            [
              ["liste", "Liste", ListTodo],
              ["calendrier", "Calendrier", CalendarDays],
            ] as const
          ).map(([value, label, Icon]) => (
            <Link
              key={value}
              href={href({ view: value })}
              aria-current={view === value ? "page" : undefined}
              className={clsx("inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11", view === value ? "bg-primary-500 text-white" : "text-ink-700 hover:text-primary-700")}
            >
              <Icon size={15} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </div>

      {admin && reps.length > 0 ? (
        <nav aria-label="Choisir un commercial" className="mt-4 flex flex-wrap gap-2">
          <Link href={href({ owner: null })} aria-current={owner ? undefined : "page"} className={clsx(chip, owner ? chipOff : chipOn)}>
            Toute l&apos;équipe
          </Link>
          {reps.map((rep) => (
            <Link key={rep.id} href={href({ owner: rep.id })} aria-current={owner === rep.id ? "page" : undefined} className={clsx(chip, owner === rep.id ? chipOn : chipOff)}>
              {rep.name}
              {rep.disabled ? " (désactivé)" : ""}
            </Link>
          ))}
          <Link href={href({ owner: UNASSIGNED })} aria-current={owner === UNASSIGNED ? "page" : undefined} className={clsx(chip, owner === UNASSIGNED ? chipOn : chipOff)}>
            Non attribué
          </Link>
        </nav>
      ) : null}

      {error ? (
        <p role="alert" className="mt-4 rounded-xl border border-danger-500/40 bg-danger-100 px-4 py-3 text-sm text-ink-900">
          {error}
        </p>
      ) : null}

      {view === "liste" ? (
        <>
          <nav aria-label="Période" className="mt-4 flex flex-wrap gap-2">
            {TASK_PERIODS.map((value) => (
              <Link key={value} href={href({ period: value })} aria-current={period === value ? "page" : undefined} className={clsx(chip, period === value ? chipOn : chipOff)}>
                {PERIOD_LABELS[value]}
                <span className={clsx("rounded-full px-1.5 text-xs tabular-nums", period === value ? "bg-white/25" : value === "overdue" && counts.overdue > 0 ? "bg-danger-100 text-danger-500" : "bg-cream-100 text-ink-700")}>{counts[value].toLocaleString("fr-FR")}</span>
              </Link>
            ))}
          </nav>

          {listed.length === 0 ? (
            <Card className="mt-4 p-8 text-center">
              <p className="text-base font-semibold text-ink-900">{period === "done" ? "Aucune tâche faite pour l'instant." : period === "todo" ? "Aucune tâche à faire." : `Aucune tâche : ${PERIOD_LABELS[period].toLowerCase()}.`}</p>
              <p className="mt-1 text-sm text-ink-500">Une tâche se planifie depuis la fiche d&apos;un prospect, ou en rangeant sa carte dans « À rappeler » ou « R1 ».</p>
            </Card>
          ) : period === "done" ? (
            <ul data-testid="crm-tasks-done" className="mt-4 space-y-2">
              {listed.map(line)}
            </ul>
          ) : (
            <div className="mt-4 space-y-6">
              {groups.map(({ group, tasks }) => (
                <section key={group} data-group={group} aria-label={`${GROUP_LABELS[group]} : ${plural(tasks.length, "tâche", "tâches")}`}>
                  <h2 className={clsx("flex items-center gap-2 text-sm font-semibold", group === "overdue" ? "text-danger-500" : group === "today" ? "text-success-500" : "text-ink-900")}>
                    {GROUP_LABELS[group]}
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-ink-700 tabular-nums ring-1 ring-cream-300">{tasks.length.toLocaleString("fr-FR")}</span>
                  </h2>
                  <ul className="mt-2 space-y-2">{tasks.map(line)}</ul>
                </section>
              ))}
            </div>
          )}
          {truncated && period !== "done" ? <p className="mt-4 text-sm text-ink-500">Seules les {open.length.toLocaleString("fr-FR")} tâches aux échéances les plus proches sont listées.</p> : null}
          {period === "done" && counts.done > done.length ? <p className="mt-4 text-sm text-ink-500">Les {done.length.toLocaleString("fr-FR")} dernières tâches faites sont listées, sur {counts.done.toLocaleString("fr-FR")}.</p> : null}
        </>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Link href={href({ month: shiftMonth(month, -1) })} aria-label="Mois précédent" className="grid h-9 w-9 place-items-center rounded-full border border-cream-300 bg-white text-ink-700 transition hover:border-primary-300 hover:text-primary-700 pointer-coarse:h-11 pointer-coarse:w-11">
                <ChevronLeft size={17} aria-hidden />
              </Link>
              <h2 data-testid="crm-tasks-month" className="min-w-[10.5rem] text-center text-lg font-semibold text-ink-900 first-letter:uppercase">
                {monthLabel(month)}
              </h2>
              <Link href={href({ month: shiftMonth(month, 1) })} aria-label="Mois suivant" className="grid h-9 w-9 place-items-center rounded-full border border-cream-300 bg-white text-ink-700 transition hover:border-primary-300 hover:text-primary-700 pointer-coarse:h-11 pointer-coarse:w-11">
                <ChevronRight size={17} aria-hidden />
              </Link>
            </div>
            {month !== today.slice(0, 7) ? (
              <Link href={href({ month: null })} className={clsx(chip, chipOff)}>
                Revenir à aujourd&apos;hui
              </Link>
            ) : null}
          </div>

          <Card className="mt-3 overflow-hidden p-0">
            <div className="grid grid-cols-7 border-b border-cream-200 bg-cream-50 text-center text-xs font-medium tracking-wide text-ink-500 uppercase" aria-hidden>
              {WEEKDAYS.map((name) => (
                <div key={name} className="px-1 py-2">
                  {name}
                </div>
              ))}
            </div>
            <div data-testid="crm-tasks-calendar" className="grid grid-cols-7">
              {weeks.flat().map((key, index) => {
                const tasks = byDay.get(key) ?? [];
                const inMonth = key.slice(0, 7) === month;
                const states = tasks.map(stateOf);
                const pending = states.filter((state) => state !== "done").length;
                // Une pastille par jour sur téléphone : elle prend la couleur de ce qui presse le plus
                const worst = states.includes("overdue") ? "overdue" : states.includes("today") ? "today" : states.includes("upcoming") ? "upcoming" : "done";
                return (
                  <button
                    key={key}
                    type="button"
                    data-day={key}
                    aria-pressed={shownDay === key}
                    aria-label={`${WEEKDAYS_LONG[index % 7]} ${dayTitle(key).replace(/^\S+\s/, "")} : ${tasks.length === 0 ? "aucune tâche" : plural(tasks.length, "tâche", "tâches")}`}
                    onClick={() => setSelected(key)}
                    className={clsx(
                      "flex min-h-[4.25rem] flex-col items-stretch gap-1 border-r border-b border-cream-200 p-1.5 text-left transition-colors sm:min-h-[7.5rem] sm:p-2 [&:nth-child(7n)]:border-r-0",
                      inMonth ? "bg-white" : "bg-cream-50",
                      shownDay === key ? "ring-2 ring-primary-400 ring-inset" : "hover:bg-primary-50",
                    )}
                  >
                    <span className={clsx("grid h-6 w-6 place-items-center self-start rounded-full text-xs font-semibold tabular-nums", key === today ? "bg-primary-500 text-white" : inMonth ? "text-ink-900" : "text-ink-500")}>{Number(key.slice(8))}</span>
                    {/* Grand écran : les trois premières tâches du jour, l'heure quand elle est précisée */}
                    <span className="hidden min-w-0 flex-col gap-1 sm:flex">
                      {tasks.slice(0, 3).map((task) => (
                        <span key={task.id} title={`${task.body} — ${task.contactName}`} className={clsx("truncate rounded-r border-l-2 px-1.5 py-0.5 text-[0.7rem] leading-tight", CHIP[stateOf(task)])}>
                          {taskTimed(task) ? <span className="font-semibold tabular-nums">{dueTime(new Date(task.dueAt!))} </span> : null}
                          {task.contactName}
                        </span>
                      ))}
                      {tasks.length > 3 ? <span className="px-1.5 text-[0.7rem] font-medium text-ink-500">+ {plural(tasks.length - 3, "autre", "autres")}</span> : null}
                    </span>
                    {/* Téléphone : le nombre de tâches du jour */}
                    {tasks.length > 0 ? <span className={clsx("grid h-5 min-w-5 place-items-center self-start rounded-full px-1 text-[0.7rem] font-semibold text-white tabular-nums sm:hidden", DOT[worst])}>{pending > 0 ? pending : tasks.length}</span> : null}
                  </button>
                );
              })}
            </div>
          </Card>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-500">
            {(
              [
                ["today", "Aujourd'hui"],
                ["overdue", "En retard"],
                ["upcoming", "À venir"],
                ["done", "Faite"],
              ] as const
            ).map(([state, label]) => (
              <span key={state} className="inline-flex items-center gap-1.5">
                <span aria-hidden className={clsx("h-2.5 w-2.5 rounded-full", DOT[state])} />
                {label}
              </span>
            ))}
          </p>

          <section data-testid="crm-tasks-day" className="mt-5" aria-live="polite">
            {shownDay ? (
              <>
                <h2 className="text-sm font-semibold text-ink-900 first-letter:uppercase">
                  {dayTitle(shownDay)}
                  <span className="ml-2 font-normal text-ink-500">{dayTasks.length === 0 ? "aucune tâche" : plural(dayTasks.length, "tâche", "tâches")}</span>
                </h2>
                {dayTasks.length > 0 ? <ul className="mt-2 space-y-2">{dayTasks.map(line)}</ul> : null}
              </>
            ) : (
              <p className="text-sm text-ink-500">Choisissez un jour pour voir ses tâches.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** Une tâche : case à cocher, ce qu'il y a à faire, le prospect (lien vers sa fiche), son étape, l'échéance. */
function TaskLine({ task, done, now, owner, busy, onToggle }: { task: TaskItem; done: boolean; now: Date; owner: string | null; busy: boolean; onToggle: (task: TaskItem, done: boolean) => void }) {
  const due = task.dueAt ? new Date(task.dueAt) : null;
  const timed = taskTimed(task);
  const state = done ? "done" : taskState(task, now);
  const label = due ? dueLabel(due, now, timed) : null;
  return (
    <li data-task={task.id} data-state={state} className={clsx("flex items-start gap-3 rounded-xl border px-3 py-2.5", TONE[state])}>
      <label className="grid shrink-0 place-items-center pointer-coarse:-my-2 pointer-coarse:-ml-2 pointer-coarse:h-11 pointer-coarse:w-11">
        <input
          type="checkbox"
          checked={done}
          disabled={busy}
          onChange={() => onToggle(task, !done)}
          aria-label={done ? `Remettre « ${task.body} » (${task.contactName}) à faire` : `Marquer « ${task.body} » (${task.contactName}) comme fait`}
          className="mt-0.5 h-4 w-4 accent-primary-600 pointer-coarse:mt-0"
        />
      </label>
      <div className="min-w-0 flex-1">
        <p className={clsx("text-sm font-medium break-words", done ? "text-ink-500 line-through" : "text-ink-900")}>{task.body}</p>
        <p className="mt-0.5 text-xs text-ink-500">
          <Link href={`/crm/${task.contactId}`} prefetch={false} className="font-semibold text-primary-700 underline-offset-4 hover:underline pointer-coarse:inline-block pointer-coarse:py-2">
            {task.contactName}
          </Link>
          {task.context ? ` · ${task.context}` : ""}
          {owner ? ` · ${owner}` : ""}
        </p>
      </div>
      <StagePill stage={stageOf(task.stage)} className="mt-0.5 hidden shrink-0 md:inline-flex" />
      <div className="shrink-0 text-right">
        {done ? (
          <p className="text-xs text-ink-500">{task.doneAt ? `faite le ${shortDate(new Date(task.doneAt), now)}` : "faite"}</p>
        ) : label ? (
          <p className={clsx("inline-flex items-center gap-1 text-xs", label.tone === "danger" ? "font-semibold text-danger-500" : label.tone === "warning" ? "font-semibold text-success-500" : "text-ink-700")}>
            {/* L'horloge accompagne l'heure : un retard de plusieurs jours ne la redit pas */}
            {timed && /\d{2}:\d{2}/.test(label.text) ? <Clock size={12} strokeWidth={2.4} aria-hidden /> : null}
            {label.text}
          </p>
        ) : null}
        {task.phone ? (
          <a href={`tel:${task.phone}`} className="block text-xs whitespace-nowrap text-ink-500 underline-offset-4 hover:text-primary-700 hover:underline pointer-coarse:py-2">
            {formatPhone(task.phone)}
          </a>
        ) : null}
      </div>
    </li>
  );
}
