"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type DragEvent } from "react";
import { clsx } from "clsx";
import { ChevronLeft, ChevronRight, CircleX, Clock, EllipsisVertical, Plus, Trash2, TriangleAlert, Trophy, UserRound, X } from "lucide-react";
import { Button, Input, Label, Modal } from "@theralys/ui";
import type { ContactListRow, PipelineColumn } from "@/lib/crm/data";
import { PIPELINE_COLUMN_LIMIT, filtersHref, type CrmFilters } from "@/lib/crm/filters";
import { dueLabel, euros, taskHasTime, type DueTone } from "@/lib/crm/format";
import { CRM_STAGES, OPEN_STAGES, PIPELINE_VISIBLE_COUNT, STAGE_META, contactMonthlyValue, displayName, stageNeedsSchedule, stageOf, type CrmStage } from "@/lib/crm/model";
import { STAGE_COLOR } from "@/lib/crm/stage-style";
import { deleteContact, restoreFromTrash, setStage } from "./actions";
import { ScheduleModal } from "./schedule-modal";
import { Avatar, StageIcon } from "./ui";
import { useClock } from "./use-clock";

/** Où une carte peut être lâchée : une étape, ou la corbeille. */
type Target = CrmStage | "trash";

/** Message flottant après une action : une suppression s'annule, une affaire gagnée se fête. */
type Notice = { kind: "trash"; id: string; name: string } | { kind: "won"; name: string };

/** En-têtes en chevrons : la suite des étapes se lit comme un seul parcours, de gauche à droite. */
const CHEVRON_FIRST = "polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%)";
const CHEVRON = "polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%, 12px 50%)";

const stageVar = (stage: CrmStage) => ({ "--stage": STAGE_COLOR[stage] }) as CSSProperties;

/**
 * Colonnes telles qu'elles seront une fois les déplacements en cours enregistrés :
 * une carte change de colonne dès qu'on la lâche, sans attendre la réponse du serveur.
 */
export function projectMoves(columns: PipelineColumn[], moves: Record<string, Target>): PipelineColumn[] {
  let board = columns;
  for (const [id, stage] of Object.entries(moves)) {
    const card = board.flatMap((column) => column.cards).find((entry) => entry.id === id);
    if (!card || card.stage === stage) continue;
    const value = contactMonthlyValue(card);
    board = board.map((column) => {
      if (column.stage === card.stage) return { ...column, count: column.count - 1, monthlyValue: column.monthlyValue - value, cards: column.cards.filter((entry) => entry.id !== id) };
      if (column.stage === stage) return { ...column, count: column.count + 1, monthlyValue: column.monthlyValue + value, cards: insertByTask(column.cards, { ...card, stage: column.stage }) };
      return column;
    });
  }
  return board;
}

/** Instant de la prochaine tâche d'une carte ; l'infini quand elle n'en a pas (ces cartes ferment la colonne). */
const taskInstant = (card: ContactListRow) => (card.nextActionAt ? new Date(card.nextActionAt).getTime() : Number.POSITIVE_INFINITY);

/**
 * Range une carte dans une colonne à sa place dans l'ordre des tâches — la
 * plus ancienne échéance en haut, les cartes sans tâche à la fin —, celui
 * dans lequel le serveur rend les colonnes (`pipelineColumns`).
 */
export function insertByTask(cards: ContactListRow[], card: ContactListRow): ContactListRow[] {
  const at = taskInstant(card);
  // Sans tâche, la carte déplacée vient en tête des cartes sans tâche : c'est la plus récemment modifiée
  const index = cards.findIndex((other) => (at === Number.POSITIVE_INFINITY ? taskInstant(other) === at : taskInstant(other) > at));
  return index === -1 ? [...cards, card] : [...cards.slice(0, index), card, ...cards.slice(index)];
}

/** Teinte d'une carte selon sa prochaine tâche : verte le jour même, rouge quand la tâche est passée. */
const CARD_TONE: Record<DueTone, string> = {
  warning: "border-success-500/45 bg-success-100/70",
  danger: "border-danger-500/45 bg-danger-100/70",
  neutral: "border-cream-200 bg-white",
};

/** Largeur des colonnes : en plein écran, les cases jusqu'à « R1 » tiennent côte à côte ; les suivantes défilent sur le côté. */
const COLUMN_GAP_REM = 0.375;
const COLUMN_WIDTH = `max(12.5rem, calc((100% - ${(PIPELINE_VISIBLE_COUNT - 1) * COLUMN_GAP_REM}rem) / ${PIPELINE_VISIBLE_COUNT}))`;

/**
 * Pipeline : une colonne par case du cycle de vente, de « À contacter » à
 * « Résiliation ». En plein écran, les six premières (jusqu'à « R1 ») sont
 * visibles ; les suivantes se découvrent en faisant défiler le tableau sur le
 * côté (flèches, molette, ou en approchant une carte du bord pendant qu'on la
 * tient). Une affaire avance en glissant sa carte d'une colonne à l'autre ;
 * pendant le geste, des zones apparaissent en bas de l'écran pour la
 * supprimer, la classer « Pas intéressé » ou la signer. Entrer dans « À
 * rappeler 1, 2, 3 » ou « R1 » ouvre une fenêtre pour noter la date et
 * l'heure de la relance ou du rendez-vous. Le menu de la carte fait la même
 * chose au clavier et sur écran tactile. Une carte supprimée part à la
 * corbeille, d'où elle se restaure.
 *
 * `canDelete` : la suppression (zone, menu) n'est proposée qu'à l'admin, et
 * le serveur la refuse à tout autre. `owners` : noms des commerciaux, pour
 * que l'admin lise sur chaque carte qui suit l'affaire (null : rien à dire).
 */
export function PipelineBoard({
  columns,
  now,
  filters,
  canDelete,
  owners,
  onAdd,
}: {
  columns: PipelineColumn[];
  now: Date;
  filters: CrmFilters;
  canDelete: boolean;
  owners: Record<string, string> | null;
  onAdd: (stage: CrmStage) => void;
}) {
  const router = useRouter();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<Target | null>(null);
  const [, startMove] = useTransition();
  const [moves, setMoves] = useState<Record<string, Target>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [landed, setLanded] = useState<string | null>(null);
  const [party, setParty] = useState(0);
  const [lost, setLost] = useState<{ id: string; name: string } | null>(null);
  const [reason, setReason] = useState("");
  // Les cartes se teintent d'après l'heure qu'il est, pas celle du chargement de la page
  const clock = useClock(now);
  // Carte en attente de sa date : elle ne change de case qu'une fois la date notée
  const [scheduling, setScheduling] = useState<{ id: string; name: string; stage: CrmStage } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollEdge, setScrollEdge] = useState<{ start: boolean; end: boolean }>({ start: true, end: false });
  const timers = useRef<{ notice?: ReturnType<typeof setTimeout>; landed?: ReturnType<typeof setTimeout>; party?: ReturnType<typeof setTimeout>; scroll?: ReturnType<typeof setTimeout> }>({});
  /** Destination du défilement lancé par une flèche, tant qu'il est en cours. */
  const scrollGoal = useRef<number | null>(null);

  // Un déplacement confirmé par le serveur (la carte y est à sa nouvelle étape, ou a quitté le tableau) n'a plus à être simulé
  useEffect(() => {
    setMoves((current) => {
      const stages = new Map(columns.flatMap((column) => column.cards).map((card) => [card.id, card.stage]));
      const pending = Object.entries(current).filter(([id, stage]) => stages.has(id) && stages.get(id) !== stage);
      return pending.length === Object.keys(current).length ? current : Object.fromEntries(pending);
    });
  }, [columns]);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      clearTimeout(pending.notice);
      clearTimeout(pending.landed);
      clearTimeout(pending.party);
      clearTimeout(pending.scroll);
    };
  }, []);

  const board = useMemo(() => projectMoves(columns, moves), [columns, moves]);
  const open = board.filter((column) => OPEN_STAGES.includes(column.stage));
  const openCount = open.reduce((total, column) => total + column.count, 0);
  const openValue = open.reduce((total, column) => total + column.monthlyValue, 0);
  const signed = board.find((column) => column.stage === "won");

  /** Où en est le défilement latéral : sert à griser les flèches en bout de course. */
  const readScroll = () => {
    const element = scroller.current;
    if (!element) return;
    setScrollEdge({ start: element.scrollLeft <= 2, end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 2 });
  };
  useEffect(readScroll, [columns]);
  /**
   * Fait défiler le tableau d'un écran de cases, vers les étapes suivantes ou
   * précédentes. Deux clics rapprochés s'additionnent : le second part de la
   * destination du premier, pas de la position atteinte en cours de route.
   */
  const scrollBy = (direction: 1 | -1) => {
    const element = scroller.current;
    if (!element) return;
    const from = scrollGoal.current ?? element.scrollLeft;
    const goal = Math.max(0, Math.min(element.scrollWidth - element.clientWidth, from + direction * element.clientWidth * 0.9));
    scrollGoal.current = goal;
    element.scrollTo({ left: goal, behavior: "smooth" });
    // Le défilement arrivé (ou repris à la main), la prochaine flèche repart de la position réelle
    clearTimeout(timers.current.scroll);
    timers.current.scroll = setTimeout(() => (scrollGoal.current = null), 1200);
  };

  /** Affiche un message flottant, qui s'efface de lui-même. */
  const announce = (next: Notice) => {
    clearTimeout(timers.current.notice);
    setNotice(next);
    timers.current.notice = setTimeout(() => setNotice(null), next.kind === "won" ? 4500 : 10_000);
  };
  const forget = (id: string) => setMoves((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));

  const move = (card: ContactListRow, stage: CrmStage, options: { lostReason?: string; scheduledAt?: string } = {}) => {
    setMoves((current) => ({ ...current, [card.id]: stage }));
    if (stage === "won") {
      // Une affaire gagnée se fête : confettis et message, sans attendre le serveur
      announce({ kind: "won", name: displayName(card) });
      clearTimeout(timers.current.party);
      setParty((count) => count + 1);
      timers.current.party = setTimeout(() => setParty(0), 1600);
    } else if (stage !== "lost") {
      clearTimeout(timers.current.landed);
      setLanded(card.id);
      timers.current.landed = setTimeout(() => setLanded(null), 800);
    }
    startMove(async () => {
      const result = await setStage({ id: card.id, stage, lostReason: options.lostReason, scheduledAt: options.scheduledAt });
      if (!result.ok) {
        setError(result.error);
        forget(card.id);
      } else setError(null);
      router.refresh();
    });
  };
  const remove = (card: ContactListRow) => {
    setMoves((current) => ({ ...current, [card.id]: "trash" }));
    startMove(async () => {
      const result = await deleteContact(card.id);
      if (result.ok) {
        setError(null);
        announce({ kind: "trash", id: card.id, name: displayName(card) });
      } else {
        setError(result.error);
        forget(card.id);
      }
      router.refresh();
    });
  };
  const restore = (id: string) => {
    setNotice(null);
    forget(id);
    startMove(async () => {
      const result = await restoreFromTrash({ ids: [id] });
      setError(result.ok ? null : result.error);
      router.refresh();
    });
  };
  const request = (card: ContactListRow, stage: Target) => {
    if (card.stage === stage) return;
    if (stage === "trash") {
      if (canDelete) remove(card);
    } else if (stage === "lost") {
      setReason("");
      setLost({ id: card.id, name: displayName(card) });
    } else if (stageNeedsSchedule(stage)) {
      // « À rappeler » et « R1 » : la date de la relance ou du rendez-vous d'abord
      setScheduling({ id: card.id, name: displayName(card), stage });
    } else move(card, stage);
  };

  /** Gestes communs aux colonnes et aux zones « Supprimer », « Pas intéressé » et « Signature ». */
  const target = (stage: Target) => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      // Seules nos cartes se déposent ici (elles portent leur identifiant en texte)
      if (!dragging && !event.dataTransfer.types.includes("text/plain")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setOver(stage);
      // Près d'un bord du tableau, la carte tenue le fait défiler vers les cases cachées
      const element = scroller.current;
      if (element && stage !== "trash") {
        const bounds = element.getBoundingClientRect();
        if (event.clientX > bounds.right - 90) element.scrollLeft += 24;
        else if (event.clientX < bounds.left + 90) element.scrollLeft -= 24;
      }
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      // Passer d'un enfant à l'autre de la même zone n'est pas en sortir
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      setOver((current) => (current === stage ? null : current));
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      const id = event.dataTransfer.getData("text/plain") || dragging;
      const card = board.flatMap((column) => column.cards).find((entry) => entry.id === id);
      setOver(null);
      setDragging(null);
      if (card) request(card, stage);
    },
  });
  const held = dragging ? board.flatMap((column) => column.cards).find((card) => card.id === dragging) : undefined;

  return (
    <div>
      {error ? (
        <p role="alert" className="mb-3 text-sm text-danger-500">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="text-sm text-ink-700">
          <span className="font-semibold text-ink-900">
            {openCount.toLocaleString("fr-FR")} affaire{openCount > 1 ? "s" : ""} en cours
          </span>
          {openValue > 0 ? <span className="tabular-nums"> · {euros(openValue)} par mois</span> : null}
          {signed && signed.count > 0 ? (
            <span className="tabular-nums">
              {" "}
              · {signed.count.toLocaleString("fr-FR")} signature{signed.count > 1 ? "s" : ""}
            </span>
          ) : null}
        </p>
        {/* Les cases après « R1 » sont sur le côté : ces flèches y mènent */}
        <div className="flex items-center gap-2 text-sm text-ink-700" role="group" aria-label="Faire défiler les étapes">
          <span className="hidden sm:inline">{scrollEdge.end ? "Étapes précédentes" : `Étapes suivantes : ${STAGE_META[CRM_STAGES[PIPELINE_VISIBLE_COUNT]!].label} à ${STAGE_META[CRM_STAGES[CRM_STAGES.length - 1]!].label}`}</span>
          <button type="button" onClick={() => scrollBy(-1)} disabled={scrollEdge.start} aria-label="Étapes précédentes" className="grid h-9 w-9 place-items-center rounded-full border border-cream-300 bg-white text-ink-700 transition hover:border-primary-300 hover:text-primary-700 disabled:opacity-40 disabled:hover:border-cream-300 disabled:hover:text-ink-700 pointer-coarse:h-11 pointer-coarse:w-11">
            <ChevronLeft size={17} aria-hidden />
          </button>
          <button type="button" onClick={() => scrollBy(1)} disabled={scrollEdge.end} aria-label="Étapes suivantes" className="grid h-9 w-9 place-items-center rounded-full border border-cream-300 bg-white text-ink-700 transition hover:border-primary-300 hover:text-primary-700 disabled:opacity-40 disabled:hover:border-cream-300 disabled:hover:text-ink-700 pointer-coarse:h-11 pointer-coarse:w-11">
            <ChevronRight size={17} aria-hidden />
          </button>
        </div>
      </div>

      {/* Répartition des affaires en cours entre les étapes : les colonnes, juste dessous, en sont la légende */}
      {openCount > 0 ? (
        <div className="crm-funnel mt-2.5" role="img" aria-label={`Répartition des affaires en cours : ${open.filter((column) => column.count > 0).map((column) => `${STAGE_META[column.stage].label} ${column.count}`).join(", ")}`}>
          {open
            .filter((column) => column.count > 0)
            .map((column, index) => (
              <span key={column.stage} title={`${STAGE_META[column.stage].label} : ${column.count.toLocaleString("fr-FR")} affaire${column.count > 1 ? "s" : ""} (${Math.round((column.count / openCount) * 100)} %)`} style={{ ...stageVar(column.stage), flexGrow: column.count, "--i": index } as CSSProperties} />
            ))}
        </div>
      ) : null}

      {/* Le tableau sort de la colonne centrale et prend la largeur de l'écran : les six premières cases (jusqu'à
          « R1 ») y tiennent côte à côte, les sept suivantes défilent sur le côté */}
      <div ref={scroller} onScroll={readScroll} data-testid="crm-pipeline" className="mx-[calc((100%-100vw)/2+1.5rem)] mt-3 overflow-x-auto scroll-smooth pb-4">
        <div className="flex gap-1.5">
          {board.map((column, index) => {
            const meta = STAGE_META[column.stage];
            const isOver = over === column.stage && held !== undefined && held.stage !== column.stage;
            return (
              <section key={column.stage} data-stage={column.stage} aria-label={`${meta.label} : ${column.count} affaire${column.count > 1 ? "s" : ""}`} {...target(column.stage)} style={{ ...stageVar(column.stage), flex: `0 0 ${COLUMN_WIDTH}` }} className="flex min-w-0 flex-col">
                <header className={clsx("relative bg-white pt-2.5 pr-6 pb-3", index === 0 ? "pl-4" : "pl-7")} style={{ clipPath: index === 0 ? CHEVRON_FIRST : CHEVRON }}>
                  <div className="flex items-center gap-2">
                    <StageIcon stage={column.stage} />
                    <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-900" title={meta.hint}>
                      {meta.label}
                    </h2>
                    <button
                      type="button"
                      onClick={() => onAdd(column.stage)}
                      aria-label={`Ajouter une affaire à l'étape ${meta.label}`}
                      title="Ajouter une affaire ici"
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink-500 transition hover:rotate-90 hover:bg-primary-50 hover:text-primary-700 focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:outline-none pointer-coarse:-my-2.5 pointer-coarse:h-11 pointer-coarse:w-11"
                    >
                      <Plus size={15} strokeWidth={2.5} aria-hidden />
                    </button>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-500 tabular-nums">
                    {euros(column.monthlyValue)} ·{" "}
                    <span key={column.count} className="crm-count">
                      {column.count.toLocaleString("fr-FR")}
                    </span>{" "}
                    affaire{column.count > 1 ? "s" : ""}
                  </p>
                  <span aria-hidden className="crm-col-bar" />
                </header>
                <ul data-over={isOver ? "" : undefined} className="crm-col-body mt-1.5 flex min-h-[26rem] flex-1 flex-col gap-2 rounded-xl p-2">
                  {isOver ? (
                    <li aria-hidden className="crm-slot rounded-lg px-3 py-3 text-center text-xs font-medium">
                      Déposer ici
                    </li>
                  ) : null}
                  {column.cards.map((card, row) => (
                    <PipelineCard
                      key={card.id}
                      card={card}
                      now={clock}
                      column={index}
                      row={row}
                      canDelete={canDelete}
                      owner={owners ? (card.ownerId ? (owners[card.ownerId] ?? "Compte supprimé") : "Non attribué") : null}
                      dragging={dragging === card.id}
                      landed={landed === card.id}
                      onDragStart={() => setDragging(card.id)}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      onMove={(stage) => request(card, stage)}
                    />
                  ))}
                  {column.count > column.cards.length ? (
                    <li>
                      <Link href={filtersHref({ ...filters, view: "liste", stages: [column.stage], page: 1 })} className="block rounded-lg px-3 py-2 text-center text-xs font-medium text-primary-700 hover:bg-white">
                        Voir les {column.count.toLocaleString("fr-FR")} affaires (les {PIPELINE_COLUMN_LIMIT} premières sont affichées)
                      </Link>
                    </li>
                  ) : null}
                </ul>
              </section>
            );
          })}
        </div>
      </div>

      {/* Pendant qu'une carte est tenue : la lâcher ici la supprime ou clôt l'affaire */}
      {dragging ? (
        <div className="crm-dropbar fixed inset-x-0 bottom-0 z-40 flex gap-3 border-t border-cream-200 bg-white/95 p-3 shadow-[0_-8px_24px_rgba(15,23,42,0.1)] backdrop-blur">
          {canDelete ? (
            <div
              {...target("trash")}
              data-drop="trash"
              data-over={over === "trash" ? "" : undefined}
              className={clsx("crm-dropzone flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-dashed py-4 text-sm font-semibold", over === "trash" ? "border-ink-900 bg-ink-900 text-white" : "border-ink-300 bg-cream-100 text-ink-700")}
            >
              <Trash2 size={17} aria-hidden />
              Supprimer
            </div>
          ) : null}
          <div
            {...target("lost")}
            data-drop="lost"
            data-over={over === "lost" ? "" : undefined}
            className={clsx("crm-dropzone flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-dashed py-4 text-sm font-semibold", over === "lost" ? "border-danger-500 bg-danger-500 text-white" : "border-danger-500/60 bg-danger-100 text-danger-500")}
          >
            <CircleX size={17} aria-hidden />
            {STAGE_META.lost.label}
          </div>
          <div
            {...target("won")}
            data-drop="won"
            data-over={over === "won" ? "" : undefined}
            className={clsx("crm-dropzone flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-dashed py-4 text-sm font-semibold", over === "won" ? "border-success-500 bg-success-500 text-white" : "border-success-500/60 bg-success-100 text-success-500")}
          >
            <Trophy size={17} aria-hidden />
            {STAGE_META.won.label}
          </div>
        </div>
      ) : null}

      {party > 0 ? <Confetti key={party} /> : null}

      {/* Message flottant : il ne décale pas le tableau, et s'efface de lui-même */}
      {notice ? (
        <div className={clsx("pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4", dragging ? "bottom-28" : "bottom-6")}>
          <div
            role="status"
            style={stageVar(notice.kind === "won" ? "won" : "new")}
            className="crm-toast pointer-events-auto flex max-w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-cream-200 bg-white py-2.5 pr-2.5 pl-3 text-sm text-ink-900 shadow-pop"
          >
            {notice.kind === "won" ? (
              <>
                <span className="crm-pop crm-ring rounded-full">
                  <StageIcon stage="won" size="md" />
                </span>
                <span>
                  <span className="block font-semibold">Affaire signée</span>
                  <span className="block text-ink-700">{notice.name} passe en client.</span>
                </span>
              </>
            ) : (
              <>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream-100 text-ink-700">
                  <Trash2 size={17} aria-hidden />
                </span>
                <span>{notice.name} est à la corbeille.</span>
                <button type="button" onClick={() => restore(notice.id)} className="rounded font-semibold text-primary-700 underline underline-offset-4 hover:text-primary-900">
                  Annuler
                </button>
                <Link href="/crm/corbeille" className="inline-flex items-center text-ink-700 underline underline-offset-4 hover:text-primary-700 pointer-coarse:min-h-11">
                  Voir la corbeille
                </Link>
              </>
            )}
            <button type="button" onClick={() => setNotice(null)} aria-label="Fermer ce message" className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-cream-100 pointer-coarse:h-11 pointer-coarse:w-11">
              <X size={15} aria-hidden />
            </button>
          </div>
        </div>
      ) : null}

      <Modal
        open={lost !== null}
        onClose={() => setLost(null)}
        title={`Classer « ${STAGE_META.lost.label} »`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setLost(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const card = lost ? board.flatMap((column) => column.cards).find((entry) => entry.id === lost.id) : undefined;
                if (card) move(card, "lost", { lostReason: reason.trim() || undefined });
                setLost(null);
              }}
            >
              Classer « {STAGE_META.lost.label} »
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-700">{lost?.name} ne donne pas suite. Vous pourrez remettre l&apos;affaire en jeu en déplaçant sa carte.</p>
        <div className="mt-4">
          <Label htmlFor="crm-lost-reason">Motif (facultatif)</Label>
          <Input id="crm-lost-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Trop cher, pas le moment, a choisi un concurrent…" maxLength={200} />
        </div>
      </Modal>

      <ScheduleModal
        stage={scheduling?.stage ?? null}
        subject={scheduling?.name ?? ""}
        onCancel={() => setScheduling(null)}
        onConfirm={(scheduledAt) => {
          const card = scheduling ? board.flatMap((column) => column.cards).find((entry) => entry.id === scheduling.id) : undefined;
          if (card && scheduling) move(card, scheduling.stage, { scheduledAt });
          setScheduling(null);
        }}
      />
    </div>
  );
}

function PipelineCard({
  card,
  now,
  column,
  row,
  canDelete,
  owner,
  dragging,
  landed,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  card: ContactListRow;
  now: Date;
  column: number;
  row: number;
  canDelete: boolean;
  /** Qui suit l'affaire, pour l'admin ; null quand il n'y a rien à dire (commercial, ou équipe sans commerciaux) */
  owner: string | null;
  dragging: boolean;
  landed: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (target: Target) => void;
}) {
  const name = displayName(card);
  const dueAt = card.nextActionAt ? new Date(card.nextActionAt) : null;
  // Une échéance dont l'heure est précisée (relance, rendez-vous, tâche à heure dite) la montre sur la carte
  const timed = dueAt !== null && taskHasTime(dueAt, card.nextAction);
  const due = dueAt ? dueLabel(dueAt, now, timed) : null;
  const value = contactMonthlyValue(card);
  const context = [card.company && card.company !== name ? card.company : "", card.profession, card.city].filter(Boolean).join(" · ");
  return (
    <li
      draggable
      data-dragging={dragging ? "" : undefined}
      data-landed={landed ? "" : undefined}
      // La cascade d'arrivée ne concerne que le haut de chaque colonne : au-delà, les cartes sont là d'emblée
      style={{ "--col": column, "--row": Math.min(row, 8) } as CSSProperties}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", card.id);
        event.dataTransfer.effectAllowed = "move";
        // L'état change à l'image suivante : modifier la carte pendant « dragstart » ferait avorter le glisser dans Chrome
        requestAnimationFrame(onDragStart);
      }}
      onDragEnd={onDragEnd}
      // Verte : la tâche est pour aujourd'hui. Rouge : elle est passée
      data-due={due?.tone === "warning" ? "today" : due?.tone === "danger" ? "overdue" : undefined}
      className={clsx("crm-card group relative cursor-grab rounded-lg border p-3 shadow-sm active:cursor-grabbing", CARD_TONE[due?.tone ?? "neutral"])}
    >
      <div className="flex items-start gap-2.5">
        <Avatar contact={card} />
        <div className="min-w-0 flex-1 pr-5">
          {/* Toute la carte ouvre la fiche */}
          <Link
            href={`/crm/${card.id}`}
            prefetch={false}
            draggable={false}
            className="block text-sm leading-snug font-semibold text-ink-900 after:absolute after:inset-0 after:rounded-lg group-hover:text-primary-700 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary-400"
          >
            {name}
          </Link>
          {context ? <p className="mt-0.5 truncate text-xs text-ink-500">{context}</p> : null}
          {owner ? (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-500">
              <UserRound size={12} aria-hidden className="shrink-0" />
              <span className="sr-only">Suivi par </span>
              <span className="truncate">{owner}</span>
            </p>
          ) : null}
        </div>
      </div>
      {card.doNotContact ? <p className="mt-1.5 text-xs font-medium text-danger-500">Ne pas contacter</p> : null}
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-cream-100 pt-2">
        <span className="text-xs font-semibold text-ink-900 tabular-nums">{value > 0 ? `${euros(value)}/mois` : ""}</span>
        <TaskStatus due={due} task={card.nextAction} timed={timed} />
      </div>

      <label className="absolute top-1.5 right-1.5 z-10 grid h-7 w-7 place-items-center rounded-md text-ink-500 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 hover:bg-cream-100 [@media(hover:none)]:opacity-100 pointer-coarse:top-0 pointer-coarse:right-0 pointer-coarse:h-11 pointer-coarse:w-11">
        <span className="sr-only">Déplacer {name} vers une autre étape</span>
        <EllipsisVertical size={16} aria-hidden />
        {/* La colonne dit déjà l'étape : le menu ne propose que les autres */}
        <select
          value=""
          onChange={(event) => {
            if (event.target.value) onMove(event.target.value as Target);
          }}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          <option value="">Déplacer vers…</option>
          {CRM_STAGES.filter((stage) => stage !== stageOf(card.stage)).map((stage) => (
            <option key={stage} value={stage}>
              {STAGE_META[stage].label}
            </option>
          ))}
          {canDelete ? <option value="trash">Supprimer</option> : null}
        </select>
      </label>
    </li>
  );
}

/** Prochaine tâche de l'affaire, d'un coup d'œil : en retard, pour aujourd'hui, prévue, ou aucune. */
function TaskStatus({ due, task, timed }: { due: { text: string; tone: DueTone } | null; task: string | null; timed: boolean }) {
  if (!due) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-warning-500" title="Aucune tâche prévue">
        <TriangleAlert size={15} strokeWidth={2.4} aria-hidden />
        <span className="sr-only">Aucune tâche prévue</span>
      </span>
    );
  }
  const label = [task, due.text].filter(Boolean).join(" · ");
  return (
    <span className={clsx("inline-flex min-w-0 items-center gap-1.5 text-xs", due.tone === "danger" ? "font-medium text-danger-500" : due.tone === "warning" ? "font-medium text-success-500" : "text-ink-500")} title={label}>
      {/* L'horloge accompagne l'heure : un retard de plusieurs jours ne la redit pas */}
      {timed && /\d{2}:\d{2}/.test(due.text) ? <Clock size={12} strokeWidth={2.4} aria-hidden className="shrink-0" /> : null}
      <span className="truncate">{due.text}</span>
      <span aria-hidden className={clsx("grid h-4 w-4 shrink-0 place-items-center rounded-full text-white", due.tone === "danger" ? "bg-danger-500" : due.tone === "warning" ? "bg-success-500" : "bg-ink-300")}>
        <ChevronRight size={11} strokeWidth={3.2} />
      </span>
    </span>
  );
}

const CONFETTI_COLORS = ["#16a34a", "#0e97dd", "#6a5fd6", "#d2559f", "#b98300", "#d9641c"];

/** Gerbe de confettis depuis la zone « Gagné » : une seconde, puis plus rien. Absente en mouvement réduit. */
function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 26 }, (_, index) => {
        const angle = Math.PI * (0.15 + 0.7 * Math.random());
        const reach = 140 + Math.random() * 220;
        return {
          color: CONFETTI_COLORS[index % CONFETTI_COLORS.length]!,
          dx: `${Math.round(Math.cos(angle) * reach)}px`,
          dy: `${Math.round(-Math.sin(angle) * reach)}px`,
          rot: `${Math.round(Math.random() * 720 - 360)}deg`,
          delay: `${Math.round(Math.random() * 120)}ms`,
        };
      }),
    [],
  );
  return (
    <div aria-hidden className="crm-confetti right-[18%] bottom-16">
      {pieces.map((piece, index) => (
        <i key={index} style={{ "--stage": piece.color, "--dx": piece.dx, "--dy": piece.dy, "--rot": piece.rot, "--delay": piece.delay } as CSSProperties} />
      ))}
    </div>
  );
}
