"use client";

import { useEffect, useId, useState } from "react";
import { Button, Input, Label, Modal } from "@theralys/ui";
import { STAGE_META, STAGE_SCHEDULE, type CrmStage } from "@/lib/crm/model";

const pad = (value: number) => String(value).padStart(2, "0");
const dateValue = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Un jour à venir, à une heure ronde, dans le fuseau de la personne. */
function dayAt(daysAhead: number, hour: number): { date: string; time: string } {
  const day = new Date();
  day.setDate(day.getDate() + daysAhead);
  return { date: dateValue(day), time: `${pad(hour)}:00` };
}

const SHORTCUTS: { label: string; value: () => { date: string; time: string } }[] = [
  { label: "Demain 9 h", value: () => dayAt(1, 9) },
  { label: "Demain 14 h", value: () => dayAt(1, 14) },
  { label: "Dans 3 jours", value: () => dayAt(3, 9) },
  { label: "Dans une semaine", value: () => dayAt(7, 9) },
];

/** Instant d'une date et d'une heure saisies, lues dans le fuseau de la personne ; null si l'une manque ou n'est pas lisible. */
export function scheduledInstant(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const instant = new Date(`${date}T${time}:00`);
  return Number.isNaN(instant.getTime()) ? null : instant.toISOString();
}

/**
 * Fenêtre ouverte quand une fiche entre dans une case qui demande une date :
 * « À rappeler 1, 2, 3 » (date et heure de la relance) et « R1 » (date et
 * heure du rendez-vous). Valider déplace la fiche et note la date ; annuler
 * la laisse où elle était. `subject` : le nom du prospect, ou « 12 prospects »
 * pour une action groupée.
 */
export function ScheduleModal({ stage, subject, busy = false, onCancel, onConfirm }: { stage: CrmStage | null; subject: string; busy?: boolean; onCancel: () => void; onConfirm: (iso: string) => void }) {
  const schedule = stage ? STAGE_SCHEDULE[stage] : undefined;
  const dateId = useId();
  const timeId = useId();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [error, setError] = useState<string | null>(null);

  // À l'ouverture : un rappel se propose pour le lendemain matin ; un rendez-vous se saisit
  useEffect(() => {
    if (!schedule) return;
    const start = schedule.kind === "callback" ? dayAt(1, 9) : { date: "", time: "" };
    setDate(start.date);
    setTime(start.time);
    setError(null);
  }, [schedule, stage]);

  const callback = schedule?.kind === "callback";
  const submit = () => {
    const instant = scheduledInstant(date, time);
    if (!instant) {
      setError(callback ? "Notez la date et l'heure de la relance." : "Notez la date et l'heure du rendez-vous.");
      return;
    }
    onConfirm(instant);
  };

  return (
    <Modal
      open={schedule !== undefined}
      onClose={onCancel}
      title={stage ? `${STAGE_META[stage].label} : ${callback ? "date de la relance" : "date du rendez-vous"}` : ""}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Annuler
          </Button>
          <Button onClick={submit} disabled={busy}>
            {callback ? "Noter la relance" : "Noter le rendez-vous"}
          </Button>
        </>
      }
    >
      <form
        data-testid="crm-schedule"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <p className="text-sm text-ink-700">
          {subject} {callback ? "passe dans" : "passe en"} « {stage ? STAGE_META[stage].label : ""} ». {schedule?.question}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={dateId}>Date</Label>
            <Input id={dateId} type="date" value={date} required onChange={(event) => setDate(event.target.value)} />
          </div>
          <div>
            <Label htmlFor={timeId}>Heure</Label>
            <Input id={timeId} type="time" step={300} value={time} required onChange={(event) => setTime(event.target.value)} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Dates rapides">
          {SHORTCUTS.map((shortcut) => (
            <button
              key={shortcut.label}
              type="button"
              onClick={() => {
                const next = shortcut.value();
                setDate(next.date);
                setTime(next.time);
                setError(null);
              }}
              className="rounded-full border border-cream-300 bg-white px-3 py-1.5 text-sm font-medium text-ink-700 transition-colors hover:border-primary-300 hover:text-primary-700 pointer-coarse:min-h-11"
            >
              {shortcut.label}
            </button>
          ))}
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-danger-500">
            {error}
          </p>
        ) : null}
        <p className="mt-3 text-xs text-ink-500">La date s&apos;affiche sur la carte du prospect et dans ses tâches. Elle se referme d&apos;elle-même quand la fiche change de case.</p>
        {/* Entrée valide le formulaire */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>
          Valider
        </button>
      </form>
    </Modal>
  );
}
