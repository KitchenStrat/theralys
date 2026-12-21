/** Mises en forme partagées par les écrans du CRM (dates d'échéance, montants). Sans dépendance serveur. */

import { parisDayBounds } from "./filters";
import { STAGE_TASKS } from "./model";

const DAY = 86_400_000;

export const euros = (value: number) => `${value.toLocaleString("fr-FR")}\u00a0€`;

const DATE = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
const DATE_YEAR = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", year: "numeric" });
const DATE_TIME = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const YEAR = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric" });

/** « 18 nov. », avec l'année quand ce n'est pas celle en cours. */
export function shortDate(date: Date, now: Date): string {
  return YEAR.format(date) === YEAR.format(now) ? DATE.format(date) : DATE_YEAR.format(date);
}

export function dateTime(date: Date): string {
  return DATE_TIME.format(date);
}

export type DueTone = "danger" | "warning" | "neutral";

const TIME = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });
const PARIS_CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const PARIS_PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

/** Heure d'une échéance, vue de Paris : « 14:30 ». */
export function dueTime(due: Date): string {
  return TIME.format(due);
}

/**
 * Une échéance a-t-elle une heure ? Saisie comme un simple jour, elle est
 * rangée à midi pile, heure de Paris (`dueDateFromInput`) : c'est ce qui la
 * distingue, sans colonne de plus en base. Une heure précisée qui tombe à
 * midi est donc décalée d'une seconde (`dueInstantFromInput`).
 */
export function hasDueTime(due: Date): boolean {
  return !(due.getMilliseconds() === 0 && PARIS_CLOCK.format(due) === "12:00:00");
}

/** Idem pour une tâche : celles que pose le pipeline (rappel, rendez-vous) ont toujours une heure, même à midi. */
export function taskHasTime(due: Date, body: string | null | undefined): boolean {
  return (typeof body === "string" && STAGE_TASKS.includes(body)) || hasDueTime(due);
}

export type DueState = "overdue" | "today" | "upcoming";

/**
 * Où en est une échéance : passée, du jour, à venir (heure de Paris). Avec
 * une heure, elle est passée dès que l'heure l'est ; sans heure, elle reste
 * « du jour » jusqu'à minuit.
 */
export function dueState(due: Date, now: Date, timed = false): DueState {
  const { start, end } = parisDayBounds(now);
  if (due < start) return "overdue";
  if (due >= end) return "upcoming";
  return timed && due < now ? "overdue" : "today";
}

/**
 * Échéance d'une tâche, dite par rapport à aujourd'hui (heure de Paris).
 * `timed` : l'heure a été précisée — elle est dite, et la tâche est en retard
 * dès qu'elle est passée. Ton : `danger` passée, `warning` du jour, `neutral`
 * à venir.
 */
export function dueLabel(due: Date, now: Date, timed = false): { text: string; tone: DueTone } {
  const { start, end } = parisDayBounds(now);
  const at = timed ? ` à ${dueTime(due)}` : "";
  if (due < start) {
    const days = Math.max(1, Math.ceil((start.getTime() - due.getTime()) / DAY));
    return { text: days === 1 ? `en retard depuis hier${timed ? `, ${dueTime(due)}` : ""}` : `en retard de ${days} jours`, tone: "danger" };
  }
  if (due < end) return timed && due < now ? { text: `en retard depuis ${dueTime(due)}`, tone: "danger" } : { text: `aujourd'hui${at}`, tone: "warning" };
  if (due.getTime() < end.getTime() + DAY) return { text: `demain${at}`, tone: "neutral" };
  return { text: `${shortDate(due, now)}${at}`, tone: "neutral" };
}

/** Valeur d'un champ `<input type="date">` pour une date, vue de Paris. */
export function dateInputValue(date: Date): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(date);
}

/**
 * Instant d'une échéance saisie comme un jour (« 2026-11-20 ») : midi à
 * Paris, pour que la tâche tombe ce jour-là quel que soit le fuseau du
 * navigateur.
 */
export function dueDateFromInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const noonUtc = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(noonUtc.getTime())) return null;
  // Décalage de Paris ce jour-là (une ou deux heures)
  const parisHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }).format(noonUtc));
  return new Date(noonUtc.getTime() - (parisHour - 12) * 3_600_000).toISOString();
}

/** Décalage de Paris sur l'UTC à un instant donné, en minutes (60 l'hiver, 120 l'été). */
function parisOffsetMinutes(instant: Date): number {
  const parts = Object.fromEntries(PARIS_PARTS.formatToParts(instant).map((part) => [part.type, part.value]));
  const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return Math.round((wall - instant.getTime()) / 60_000);
}

/**
 * Instant d'une échéance saisie avec son jour et, si elle est précisée, son
 * heure (« 2026-11-20 », « 14:30 »), lus à l'heure de Paris quel que soit le
 * fuseau du navigateur : ce qui est saisi est ce qui s'affiche. Sans heure :
 * midi pile (`dueDateFromInput`). Une heure précisée à midi est décalée d'une
 * seconde, pour rester une échéance « avec heure » (`hasDueTime`).
 */
export function dueInstantFromInput(date: string, time: string): string | null {
  if (time.trim() === "") return dueDateFromInput(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const asUtc = new Date(`${date}T${time}:00Z`);
  if (Number.isNaN(asUtc.getTime())) return null;
  const offset = parisOffsetMinutes(asUtc);
  let instant = new Date(asUtc.getTime() - offset * 60_000);
  // Autour d'un changement d'heure, le décalage de l'instant trouvé peut différer de celui du premier calcul
  const settled = parisOffsetMinutes(instant);
  if (settled !== offset) instant = new Date(asUtc.getTime() - settled * 60_000);
  if (!hasDueTime(instant)) instant = new Date(instant.getTime() + 1000);
  return instant.toISOString();
}
