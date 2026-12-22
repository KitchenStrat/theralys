"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { clsx } from "clsx";
import { ChevronDown, ChevronUp, CircleHelp, ExternalLink, Images, RotateCw, Star, Store } from "lucide-react";
import { Label, Select } from "@theralys/ui";
import {
  GOOGLE_RANK_ABSENT,
  GOOGLE_ZONE_THRESHOLDS,
  scanMeanRank,
  zoneDifficulty,
  type GoogleCompetitor,
  type GoogleZoneLevel,
} from "@theralys/shared";
import { Badge, Button, Card, ProgressBar, Skeleton, formatDelta } from "@/components/ds";
import { formatDayFr } from "@/lib/calendar";
import type { GoogleKeywordView, GoogleScanView } from "@/lib/google/data";
import { radiusLabel } from "@/lib/google/keywords";
import { ZONE_LEVEL_LABELS, competitorStanding, googleImages, oneDecimal, placesLabel } from "@/lib/google/listing";
import { RANK_INK_DARK, RANK_INK_LIGHT, RANK_NONE_COLOR, rankColor, rankInk } from "@/lib/google/rank-colors";
import { formatSyncDate } from "./profile-card";
import { WaitNote } from "./shared";

/** Hauteur du cadre de la carte : la même pour la carte et pour son squelette de chargement. */
const MAP_FRAME = "h-[380px] sm:h-[520px] xl:h-[640px]";
/** Concurrents montrés d'emblée ; les suivants se déplient à la demande. */
const COMPETITORS_SHOWN = 8;

// Leaflet touche `window` : chargé côté client seulement
const VisibilityMap = dynamic(() => import("./visibility-map").then((m) => m.VisibilityMap), {
  ssr: false,
  loading: () => (
    <div role="status" className={clsx("relative w-full overflow-hidden", MAP_FRAME)}>
      <Skeleton className="absolute inset-0 rounded-none" />
      <span className="absolute inset-0 grid place-items-center text-ds-body font-medium text-ds-ink-700">Chargement de la carte…</span>
    </div>
  ),
});

/** Votre fiche, telle que Google l'affiche. */
export type OwnListing = {
  name: string;
  address: string | null;
  rating: number | null;
  votes: number | null;
  /** Photos connues de la fiche (adresses hébergées par Google), la plus fiable d'abord ; celle du relevé passe devant */
  images: (string | null)[];
  /** Lien vers la fiche dans Google Maps (null : fiche de démonstration) */
  googleUrl: string | null;
};

/**
 * Analyse d'un relevé, sur le modèle des outils de suivi local : à gauche le
 * mot-clé affiché, votre fiche (rang moyen, visibilité, difficulté de la zone)
 * et les fiches rencontrées, de la mieux placée à la moins bien placée ; à
 * droite la carte, qui reste à l'écran pendant qu'on parcourt les concurrents.
 * Sur un écran étroit, tout s'empile : mot-clé, fiche, carte, concurrents.
 */
export function ScanAnalysis({
  keywords,
  keyword,
  scan,
  scans,
  own,
  running,
  canScan,
  pending,
  onSelectKeyword,
  onSelectScan,
  onNewScan,
  note,
}: {
  keywords: GoogleKeywordView[];
  keyword: GoogleKeywordView;
  scan: GoogleScanView;
  /** Relevés aboutis du mot-clé, le plus récent d'abord */
  scans: GoogleScanView[];
  own: OwnListing;
  /** Une nouvelle analyse de ce mot-clé est en cours */
  running: boolean;
  /** Quota et budget permettent une nouvelle analyse */
  canScan: boolean;
  pending: boolean;
  onSelectKeyword: (id: string) => void;
  onSelectScan: (id: string) => void;
  onNewScan: () => void;
  /** Retour de la dernière action (erreur ou confirmation) */
  note?: ReactNode;
}) {
  const [help, setHelp] = useState(false);
  const helpId = useId();
  const previous = scans[scans.findIndex((s) => s.id === scan.id) + 1];
  return (
    <section
      aria-label={`Analyse de visibilité pour « ${keyword.keyword} »`}
      data-testid="google-scan-analysis"
      className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] xl:grid-rows-[auto_auto_1fr] xl:gap-x-6"
    >
      <div className="min-w-0 xl:col-start-1 xl:row-start-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Mot-clé affiché" className="flex min-w-0 flex-wrap gap-2">
            {keywords.map((k) => {
              const selected = k.id === keyword.id;
              return (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectKeyword(k.id)}
                  className={clsx(
                    "min-h-10 max-w-full rounded-full px-4 text-ds-body font-semibold ring-1 ds-focus [overflow-wrap:anywhere] pointer-coarse:min-h-11",
                    selected ? "bg-ds-section-tint-2 text-ds-section-ink ring-ds-section-line" : "bg-white text-ds-ink-700 ring-ds-ink-200 hover:bg-ds-ink-50",
                  )}
                >
                  « {k.keyword} »
                </button>
              );
            })}
          </div>
          <Button variant="secondary" size="sm" disabled={pending || !canScan} loading={running} icon={<RotateCw size={16} aria-hidden />} onClick={onNewScan}>
            {running ? "Analyse en cours…" : "Nouvelle analyse"}
          </Button>
        </div>
        {note ? <div className="mt-3">{note}</div> : null}
      </div>

      <OwnCard own={own} scan={scan} previous={previous} className="xl:col-start-1 xl:row-start-2" />

      <Card padding="none" className="min-w-0 overflow-hidden xl:sticky xl:top-6 xl:col-start-2 xl:row-span-3 xl:row-start-1 xl:self-start">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ds-ink-900">Analyse du {formatSyncDate(scan.scannedAt)}</h2>
            <p className="text-ds-meta text-ds-ink-600">
              {placesLabel(scan.points.length)} · {radiusLabel(scan.grid.radius)} · {scan.trigger === "manual" ? "à la demande" : "planifiée"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {scans.length > 1 ? (
              <>
                <Label htmlFor="google-scan-select" className="sr-only">
                  Analyse affichée
                </Label>
                <Select id="google-scan-select" value={scan.id} onChange={(e) => onSelectScan(e.target.value)} className="min-h-10 max-w-52 pointer-coarse:min-h-11">
                  {scans.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatDayFr(s.scannedAt, "day")} · {s.trigger === "manual" ? "à la demande" : "planifiée"}
                    </option>
                  ))}
                </Select>
              </>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={help}
              aria-controls={helpId}
              icon={<CircleHelp size={16} aria-hidden />}
              iconRight={help ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
              onClick={() => setHelp((open) => !open)}
            >
              Comment lire la carte ?
            </Button>
          </div>
        </div>
        {running ? <WaitNote className="px-4 pb-3.5 sm:px-5">Nouvelle analyse en cours, la carte se mettra à jour dans un instant.</WaitNote> : null}
        <div id={helpId} hidden={!help} className="border-t border-ds-ink-200 bg-ds-ink-50 px-4 py-4 sm:px-5">
          <MapHelp keyword={keyword.keyword} scan={scan} />
        </div>
        <VisibilityMap grid={scan.grid} points={scan.points} keyword={keyword.keyword} className={MAP_FRAME} />
        <MapKey />
      </Card>

      <Competitors
        competitors={scan.competitors}
        ranked={scan.competitors.some((c) => c.meanRank !== undefined)}
        renew={{ run: onNewScan, disabled: pending || !canScan, running }}
        className="xl:col-start-1 xl:row-start-3"
      />
    </section>
  );
}

/**
 * Photo d'une fiche. `sources` : les adresses connues, la plus fiable d'abord
 * — si l'une ne se charge pas (photo retirée, lien expiré), la suivante prend
 * le relais. Sans photo utilisable, un pictogramme neutre.
 */
function ListingPhoto({ sources, size = "md" }: { sources: readonly (string | null | undefined)[]; size?: "md" | "lg" }) {
  const candidates = googleImages(sources);
  const key = candidates.join(" ");
  const [skipped, setSkipped] = useState(0);
  const image = useRef<HTMLImageElement>(null);
  const safe = candidates[skipped];
  // D'autres sources (autre analyse affichée) : on repart de la première
  useEffect(() => setSkipped(0), [key]);
  // Une photo déjà en échec avant que la page ne soit interactive n'émet plus d'événement : on le constate à l'arrivée
  useEffect(() => {
    const element = image.current;
    if (element && element.complete && element.naturalWidth === 0) setSkipped((count) => count + 1);
  }, [safe]);
  const box = size === "lg" ? "size-16" : "size-14";
  if (!safe) {
    return (
      <span aria-hidden className={clsx("grid shrink-0 place-items-center rounded-ds-sm bg-ds-ink-100 text-ds-ink-500", box)}>
        <Store size={size === "lg" ? 26 : 22} />
      </span>
    );
  }
  return (
    <img
      ref={image}
      src={safe}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setSkipped((count) => count + 1)}
      className={clsx("shrink-0 rounded-ds-sm bg-ds-ink-100 object-cover", box)}
    />
  );
}

/** Note d'une fiche : une étoile, la note et le nombre d'avis. */
function Rating({ rating, votes }: { rating: number | null; votes: number | null }) {
  if (rating === null) return null;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap ds-tnum">
      <Star size={15} aria-hidden className="shrink-0 fill-ds-warning-500 text-ds-warning-700" />
      <span>
        <span className="sr-only">Note : </span>
        {oneDecimal(rating)}
        <span className="sr-only"> sur 5</span>
        {votes !== null ? ` (${votes.toLocaleString("fr-FR")} avis)` : ""}
      </span>
    </span>
  );
}

/** Pastille « Rang moyen », à la couleur de la carte pour ce rang. */
function MeanRankBadge({ value }: { value: number }) {
  const rounded = Math.round(value);
  const absent = rounded >= GOOGLE_RANK_ABSENT;
  const background = absent ? RANK_NONE_COLOR : rankColor(rounded);
  const color = absent || rankInk(rounded) === "light" ? RANK_INK_LIGHT : RANK_INK_DARK;
  return (
    <span data-testid="google-mean-rank" className="inline-flex shrink-0 items-center rounded-full px-3 py-1 text-ds-meta font-bold whitespace-nowrap ds-tnum" style={{ background, color }}>
      Rang moyen {oneDecimal(value)}
    </span>
  );
}

const ZONE_FILL: Record<GoogleZoneLevel, string> = { faible: "bg-ds-success-600", moyenne: "bg-ds-warning-500", elevee: "bg-ds-danger-600" };

function OwnCard({ own, scan, previous, className }: { own: OwnListing; scan: GoogleScanView; previous: GoogleScanView | undefined; className?: string }) {
  const zoneId = useId();
  const meanRank = scanMeanRank(scan.points);
  const summary = scan.summary;
  const difficulty = zoneDifficulty(scan.competitors);
  const delta = summary && previous?.summary ? summary.visibility - previous.summary.visibility : null;
  return (
    <Card className={clsx("min-w-0", className)}>
      <div className="flex items-start gap-3.5">
        <ListingPhoto sources={[scan.summary?.image, ...own.images]} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <h2 className="min-w-0 font-ds-voice text-lg/6 font-bold text-ds-ink-900 text-balance [overflow-wrap:anywhere]">{own.name}</h2>
            {meanRank !== null ? <MeanRankBadge value={meanRank} /> : null}
          </div>
          {own.address ? <p className="mt-1 truncate text-ds-meta text-ds-ink-600">{own.address}</p> : null}
          <p className="mt-1 text-ds-meta text-ds-ink-700">
            <Rating rating={own.rating} votes={own.votes} />
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-4">
        {summary ? (
          <div>
            <ProgressBar
              label="Visibilité de l'entreprise"
              value={summary.visibility}
              max={100}
              valueText={`${summary.visibility} %`}
            />
            <p className="mt-2 text-ds-meta text-ds-ink-600">
              Dans les 3 premiers sur {summary.top3} des {placesLabel(summary.total)}
              {delta !== null ? ` · ${formatDelta(delta, Math.abs(delta) < 2 ? "point" : "points")} depuis l'analyse du ${formatDayFr(previous!.scannedAt)}` : ""}
            </p>
          </div>
        ) : null}
        {difficulty ? (
          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-ds-body">
              <span id={zoneId} className="font-medium text-ds-ink-800">
                Difficulté de la zone
              </span>
              <span data-testid="google-zone-level" className="font-semibold text-ds-ink-900">
                {ZONE_LEVEL_LABELS[difficulty.level]}
              </span>
            </div>
            <div
              role="meter"
              aria-labelledby={zoneId}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={difficulty.score}
              aria-valuetext={ZONE_LEVEL_LABELS[difficulty.level]}
              className="h-2.5 overflow-hidden rounded-full bg-ds-ink-100"
            >
              <span className={clsx("block h-full rounded-full", ZONE_FILL[difficulty.level])} style={{ width: `${difficulty.score}%` }} />
            </div>
            <p className="mt-2 text-ds-meta text-ds-ink-600">
              Les fiches des 3 premières places ont {difficulty.medianVotes.toLocaleString("fr-FR")} avis en médiane.
            </p>
          </div>
        ) : null}
      </div>

      {own.googleUrl ? (
        <a
          href={own.googleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-ds-sm text-ds-body font-semibold text-ds-brand-700 underline decoration-current/40 underline-offset-4 ds-focus hover:decoration-current pointer-coarse:min-h-11"
        >
          Ouvrir dans Google
          <ExternalLink size={16} aria-hidden />
          <span className="sr-only"> (nouvel onglet)</span>
        </a>
      ) : null}
    </Card>
  );
}

/**
 * Les fiches rencontrées sur la carte. Relevé en cercles (`ranked`) : toutes,
 * de la mieux placée à la moins bien placée. Relevé plus ancien : celles du
 * podium seulement, les plus présentes d'abord.
 */
function Competitors({
  competitors,
  ranked,
  renew,
  className,
}: {
  competitors: GoogleCompetitor[];
  ranked: boolean;
  /** Relancer une analyse, proposé quand celle affichée date d'avant les photos */
  renew: { run: () => void; disabled: boolean; running: boolean };
  className?: string;
}) {
  const [all, setAll] = useState(false);
  const listId = useId();
  if (competitors.length === 0) return null;
  const hidden = competitors.length - COMPETITORS_SHOWN;
  return (
    <div className={clsx("min-w-0", className)} data-testid="google-competitors">
      <h2 className="font-ds-display text-lg/7 font-bold text-ds-ink-900">Concurrents ({competitors.length})</h2>
      <p className="mt-1 text-ds-meta text-ds-ink-600">
        {ranked
          ? "Toutes les fiches rencontrées sur la carte, de la mieux placée à la moins bien placée."
          : "Les fiches le plus souvent dans les 3 premières places sur cette analyse."}
      </p>
      {!ranked ? (
        <div data-testid="google-older-analysis" className="mt-3 rounded-ds-md bg-ds-section-tint p-3.5 ring-1 ring-ds-section-line/60">
          <p className="flex items-start gap-2.5 text-ds-body text-ds-section-ink">
            <Images size={18} aria-hidden className="mt-0.5 shrink-0 text-ds-section-accent" />
            <span>
              Cette analyse date d&apos;avant la nouvelle carte : elle ne garde ni la photo ni l&apos;adresse des fiches. Relancez-en une pour voir
              toutes les fiches rencontrées, avec leur photo Google.
            </span>
          </p>
          <Button size="sm" className="mt-3" disabled={renew.disabled} loading={renew.running} icon={<RotateCw size={16} aria-hidden />} onClick={renew.run}>
            {renew.running ? "Analyse en cours…" : "Nouvelle analyse"}
          </Button>
        </div>
      ) : null}
      <ol id={listId} className="mt-4 space-y-3">
        {competitors.map((c, index) => (
          <li
            key={c.cid ?? c.placeId ?? `${c.title}-${index}`}
            hidden={!all && index >= COMPETITORS_SHOWN}
            className="flex items-start gap-3 rounded-ds-md bg-white p-3.5 ring-1 ring-ds-ink-200 [&[hidden]]:hidden"
          >
            <ListingPhoto sources={[c.image]} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2">
                <Badge tone="brand" className="shrink-0 ds-tnum">
                  Rang {index + 1}
                </Badge>
                <span className="min-w-0 truncate text-base font-semibold text-ds-ink-900">{c.title}</span>
              </p>
              {c.address ? <p className="mt-1 truncate text-ds-meta text-ds-ink-600">{c.address}</p> : null}
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-ds-meta text-ds-ink-600">
                {c.category ? <span className="min-w-0 truncate">{c.category}</span> : null}
                <Rating rating={c.rating} votes={c.votes} />
              </p>
              <p className="mt-0.5 text-ds-meta text-ds-ink-600 ds-tnum">{competitorStanding(c)}</p>
            </div>
          </li>
        ))}
      </ol>
      {hidden > 0 ? (
        <Button
          variant="secondary"
          size="sm"
          className="mt-4"
          aria-expanded={all}
          aria-controls={listId}
          iconRight={all ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
          onClick={() => setAll((open) => !open)}
        >
          {all ? "Réduire la liste" : `Voir les ${competitors.length} concurrents`}
        </Button>
      ) : null}
    </div>
  );
}

/** Les quatre familles de pastilles, sous la carte : la couleur et ses places, jamais la couleur seule. */
const KEY: { id: string; color: string; ink: string; sample: string; text: string }[] = [
  { id: "top", color: rankColor(1), ink: RANK_INK_LIGHT, sample: "1", text: "1 à 3" },
  { id: "good", color: rankColor(7), ink: RANK_INK_DARK, sample: "7", text: "4 à 10" },
  { id: "weak", color: rankColor(15), ink: RANK_INK_DARK, sample: "15", text: "11 à 20" },
  { id: "none", color: RANK_NONE_COLOR, ink: RANK_INK_LIGHT, sample: "20+", text: "au-delà de la 20e place" },
];

function KeyDot({ color, ink, sample }: { color: string; ink: string; sample: string }) {
  return (
    <span
      aria-hidden
      className="grid size-7 shrink-0 place-items-center rounded-full text-[0.625rem] font-bold ds-tnum"
      style={{ background: color, color: ink, boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 30%, transparent)` }}
    >
      {sample}
    </span>
  );
}

/** L'emplacement du cabinet dans la légende : une pastille cernée de sombre, comme sur la carte. */
function HomeDot() {
  return <span aria-hidden className="block size-6 shrink-0 rounded-full bg-ds-ink-200 shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--color-ink-900)]" />;
}

function MapKey() {
  return (
    <ul aria-label="Légende" className="flex flex-wrap items-center gap-x-5 gap-y-2.5 px-4 py-3.5 text-ds-meta text-ds-ink-700 sm:px-5">
      {KEY.map((entry) => (
        <li key={entry.id} className="flex items-center gap-2.5">
          <KeyDot color={entry.color} ink={entry.ink} sample={entry.sample} />
          {entry.text}
        </li>
      ))}
      <li className="flex items-center gap-2.5">
        <span className="grid size-7 place-items-center">
          <HomeDot />
        </span>
        votre cabinet
      </li>
    </ul>
  );
}

/** « Comment lire la carte ? » : ce que mesure l'analyse et comment se calculent les chiffres de la fiche. */
function MapHelp({ keyword, scan }: { keyword: string; scan: GoogleScanView }) {
  const rings = scan.grid.layout === "rings";
  return (
    <div className="space-y-3 text-ds-body text-ds-ink-700">
      <p>
        Nous interrogeons Google Maps pour « {keyword} » depuis {placesLabel(scan.points.length)}
        {rings ? " : votre cabinet, puis quatre cercles autour de lui" : ", répartis en grille autour de votre cabinet"}, jusqu&apos;à{" "}
        {scan.grid.radiusKm.toLocaleString("fr-FR")} km. Chaque pastille porte la place de votre fiche à cet endroit : 1 veut dire que vous y êtes en tête.
      </p>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        <HelpRow swatch={<KeyDot color={rankColor(1)} ink={RANK_INK_LIGHT} sample="1" />}>
          <strong className="font-semibold text-ds-ink-900">Vert, 1 à 3</strong> : parmi les 3 fiches que Google met en avant.
        </HelpRow>
        <HelpRow swatch={<KeyDot color={rankColor(7)} ink={RANK_INK_DARK} sample="7" />}>
          <strong className="font-semibold text-ds-ink-900">Orange, 4 à 10</strong> : dans les 10 premières.
        </HelpRow>
        <HelpRow swatch={<KeyDot color={rankColor(15)} ink={RANK_INK_DARK} sample="15" />}>
          <strong className="font-semibold text-ds-ink-900">Rouge, 11 à 20</strong> : entre la 11e et la 20e place.
        </HelpRow>
        <HelpRow swatch={<KeyDot color={RANK_NONE_COLOR} ink={RANK_INK_LIGHT} sample="20+" />}>
          <strong className="font-semibold text-ds-ink-900">Bordeaux, 20+</strong> : au-delà de la 20e place.
        </HelpRow>
        <HelpRow swatch={<span aria-hidden className="block size-7 rounded-full border-2 border-dashed border-ds-ink-450 bg-white" />}>
          <strong className="font-semibold text-ds-ink-900">Pointillés, « ? »</strong> : pas de réponse pour cet emplacement.
        </HelpRow>
        <HelpRow swatch={<HomeDot />}>
          <strong className="font-semibold text-ds-ink-900">Cerne sombre</strong> : l&apos;emplacement de votre cabinet.
        </HelpRow>
      </ul>
      <dl className="space-y-2 border-t border-ds-ink-200 pt-3">
        <HelpTerm term="Rang moyen">
          la moyenne de votre place sur tous les emplacements. Au-delà de la 20e place, un emplacement compte pour {GOOGLE_RANK_ABSENT}.
        </HelpTerm>
        <HelpTerm term="Visibilité de l'entreprise">100 % = première place partout, 0 % = absente des 20 premières partout.</HelpTerm>
        <HelpTerm term="Difficulté de la zone">
          d&apos;après le nombre d&apos;avis des fiches que Google place dans les 3 premières autour de vous. Moins de {GOOGLE_ZONE_THRESHOLDS.moyenne} avis en
          médiane : faible. De {GOOGLE_ZONE_THRESHOLDS.moyenne} à {GOOGLE_ZONE_THRESHOLDS.elevee - 1} : moyenne. {GOOGLE_ZONE_THRESHOLDS.elevee} et plus : élevée.
        </HelpTerm>
      </dl>
    </div>
  );
}

function HelpRow({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 text-ds-meta text-ds-ink-700">
      <span className="grid w-8 shrink-0 place-items-center">{swatch}</span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function HelpTerm({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="text-ds-meta text-ds-ink-700">
      <dt className="inline font-semibold text-ds-ink-900">{term} : </dt>
      <dd className="inline">{children}</dd>
    </div>
  );
}
