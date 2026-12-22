"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { clsx } from "clsx";
import { ChevronRight, Eye, Info, MapPinned, Plus, Radar, Search, Trash2, TriangleAlert } from "lucide-react";
import { FieldHint, Input, Label, Select } from "@theralys/ui";
import {
  GOOGLE_GRID_RADII,
  GOOGLE_KEYWORDS_MAX,
  GOOGLE_MANUAL_SCANS_PER_MONTH,
  GOOGLE_SCAN_POINTS,
  estimateScanCostUsd,
  type GoogleGridRadius,
} from "@theralys/shared";
import type { GoogleBudget } from "@theralys/jobs";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  GenerationProgress,
  InlineSuccess,
  ProgressBar,
  ProgressRing,
  type TimedStep,
} from "@/components/ds";
import { formatDayFr } from "@/lib/calendar";
import type { GoogleKeywordView, GoogleProfileData } from "@/lib/google/data";
import { KEYWORD_MAX, radiusLabel } from "@/lib/google/keywords";
import type { ScanUsage } from "@/lib/google/scans";
import { GoogleVisibilityCard } from "../google-visibility-card";
import { addGoogleKeyword, removeGoogleKeyword, scanGoogleKeyword } from "./actions";
import { ScanAnalysis, type OwnListing } from "./scan-analysis";
import { ErrorNote, WaitNote } from "./shared";

export type { OwnListing };

const usd = (value: number) => `${value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;

/** Étapes d'une analyse lancée à la main : la dernière dure jusqu'à la réponse du serveur. */
const SCAN_STEPS: TimedStep[] = [
  { label: "Recherche sur Google Maps depuis chaque emplacement", seconds: 20 },
  { label: "Repérage de votre fiche dans les résultats", seconds: 8 },
  { label: "Calcul de votre part de visibilité", seconds: 8 },
];

export function VisibilityTab({
  linked,
  keywords,
  scanUsage,
  budget,
  own,
  searchVisibility,
  onLinkRequest,
}: {
  linked: boolean;
  keywords: GoogleKeywordView[];
  scanUsage: ScanUsage;
  budget: GoogleBudget;
  own: OwnListing;
  /** Carte « Visibilité Google » (Search Console), en tête de l'onglet */
  searchVisibility: GoogleProfileData["searchVisibility"];
  /** Fiche non reliée : ramène au champ de recherche de l'écran d'accueil */
  onLinkRequest?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [scanning, setScanning] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedKeywordId, setSelectedKeywordId] = useState<string | null>(null);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);

  // Mot-clé sélectionné : celui choisi s'il existe encore, sinon le premier relevé, sinon le premier
  const keyword = useMemo(() => {
    const chosen = keywords.find((k) => k.id === selectedKeywordId);
    return chosen ?? keywords.find((k) => k.scans.some((s) => s.status === "done")) ?? keywords[0] ?? null;
  }, [keywords, selectedKeywordId]);
  const doneScans = useMemo(() => keyword?.scans.filter((s) => s.status === "done") ?? [], [keyword]);
  const scan = doneScans.find((s) => s.id === selectedScanId) ?? doneScans[0] ?? null;
  const running = keyword?.scans.find((s) => s.status === "running") ?? null;
  const canScan = scanUsage.remaining > 0 && budget.remainingUsd >= estimateScanCostUsd();

  function runScan(keywordId: string) {
    setError(null);
    setMessage(null);
    setScanning(keywordId);
    startTransition(async () => {
      const result = await scanGoogleKeyword(keywordId);
      setScanning(null);
      if (result.error) {
        setError(result.error);
        return;
      }
      setSelectedKeywordId(keywordId);
      setSelectedScanId(result.scanId ?? null);
      setMessage(result.message ?? "Analyse terminée.");
      router.refresh();
    });
  }

  function remove(keywordId: string) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await removeGoogleKeyword(keywordId);
      setRemoving(null);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (selectedKeywordId === keywordId) setSelectedKeywordId(null);
      router.refresh();
    });
  }

  const canAdd = keywords.length < GOOGLE_KEYWORDS_MAX;
  // Premier mot-clé : le formulaire est l'action de l'onglet, dans la carte des mots-clés. Ensuite il passe sous la carte.
  const firstKeyword = keywords.length === 0;
  const scanningHere = keyword !== null && scanning === keyword.id;
  // Retour de la dernière action : près de l'analyse quand il y en a une, sinon dans la carte des mots-clés
  const note = error ? <ErrorNote>{error}</ErrorNote> : message ? <InlineSuccess>{message}</InlineSuccess> : null;
  const analysed = keyword !== null && scan !== null;

  return (
    <div className="space-y-6">
      <GoogleVisibilityCard gscAccess available={searchVisibility.available} connected={searchVisibility.connected} visibility={searchVisibility.visibility} />

      {keyword && scan ? (
        <ScanAnalysis
          keywords={keywords}
          keyword={keyword}
          scan={scan}
          scans={doneScans}
          own={own}
          running={Boolean(running) || scanningHere}
          canScan={canScan}
          pending={pending}
          onSelectKeyword={(id) => {
            setSelectedKeywordId(id);
            setSelectedScanId(null);
          }}
          onSelectScan={setSelectedScanId}
          onNewScan={() => runScan(keyword.id)}
          note={note}
        />
      ) : null}

      <div
        className={clsx(
          "grid grid-cols-1 gap-6 xl:items-start",
          analysed ? "xl:grid-cols-2" : "xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:grid-rows-[auto_1fr]",
        )}
      >
        <Card>
          <CardHeader
            icon={Search}
            title="Mots-clés suivis"
            action={
              <Badge tone="section">
                {keywords.length} / {GOOGLE_KEYWORDS_MAX}
                <span className="sr-only"> mots-clés suivis</span>
              </Badge>
            }
          />
          <p className="mt-3 text-ds-body text-ds-ink-600">
            Les recherches que tapent vos futurs patients, par exemple « sophrologue albi ». Chaque analyse interroge Google Maps
            depuis {GOOGLE_SCAN_POINTS} emplacements autour de votre cabinet.
          </p>

          {firstKeyword ? (
            <p className="mt-5 flex items-start gap-2.5 rounded-ds-md bg-ds-section-tint px-4 py-3 text-ds-body font-medium text-ds-section-ink">
              <Info size={18} aria-hidden className="mt-0.5 shrink-0 text-ds-section-accent" />
              Ajoutez un premier mot-clé pour commencer.
            </p>
          ) : (
            <ul className="mt-5 space-y-3" aria-label="Mots-clés suivis">
              {keywords.map((k) => {
                const selected = keyword?.id === k.id;
                const isScanning = scanning === k.id || k.scans.some((s) => s.status === "running");
                const lastVisibility = k.scans.find((s) => s.status === "done")?.summary?.visibility ?? null;
                return (
                  <li
                    key={k.id}
                    className={clsx(
                      "rounded-ds-md p-3 ring-1 sm:p-3.5",
                      selected ? "bg-ds-section-tint ring-ds-section-line" : "bg-white ring-ds-ink-200",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedKeywordId(k.id);
                        setSelectedScanId(null);
                      }}
                      aria-pressed={selected}
                      className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-ds-sm text-left ds-focus"
                    >
                      <KeywordGauge visibility={lastVisibility} onTint={selected} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-semibold text-ds-ink-900 [overflow-wrap:anywhere]">{k.keyword}</span>
                        <span className="block text-ds-meta text-ds-ink-600">
                          {radiusLabel(k.radius)}
                          {k.lastScannedAt ? ` · analysé le ${formatDayFr(k.lastScannedAt)}` : " · jamais analysé"}
                        </span>
                        {lastVisibility !== null ? <span className="sr-only"> — part de visibilité : {lastVisibility} %</span> : null}
                      </span>
                      {selected ? (
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-ds-meta font-semibold text-ds-section-accent">
                          <Eye size={16} aria-hidden />
                          <span className="max-sm:sr-only">Sur la carte</span>
                        </span>
                      ) : (
                        <ChevronRight size={18} aria-hidden className="shrink-0 text-ds-ink-400" />
                      )}
                    </button>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending || !canScan}
                        loading={isScanning}
                        icon={<Radar size={16} aria-hidden />}
                        onClick={() => runScan(k.id)}
                        aria-label={`Lancer une analyse pour « ${k.keyword} »`}
                      >
                        {isScanning ? "Analyse en cours…" : "Lancer une analyse"}
                      </Button>
                      {removing === k.id ? (
                        <>
                          <Button size="sm" variant="danger" disabled={pending} onClick={() => remove(k.id)}>
                            Retirer
                          </Button>
                          <Button size="sm" variant="quiet" onClick={() => setRemoving(null)}>
                            Garder
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="quiet"
                          disabled={pending}
                          onClick={() => setRemoving(k.id)}
                          aria-label={`Retirer « ${k.keyword} »`}
                        >
                          <Trash2 size={16} aria-hidden className="block" />
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {firstKeyword ? <AddKeywordForm disabled={pending || !linked} primary onLinkRequest={linked ? undefined : onLinkRequest} /> : null}
          {!canAdd ? (
            <p className="mt-4 text-ds-meta text-ds-ink-600">
              Vous suivez déjà {GOOGLE_KEYWORDS_MAX} mots-clés : retirez-en un pour en ajouter un autre.
            </p>
          ) : null}

          <div className="mt-5 space-y-3.5 border-t border-ds-ink-200 pt-4">
            <ProgressBar
              size="sm"
              label={
                <>
                  Analyses à la demande restantes ce mois-ci :{" "}
                  <strong className="font-semibold text-ds-ink-900">
                    {scanUsage.remaining} sur {GOOGLE_MANUAL_SCANS_PER_MONTH}
                  </strong>
                </>
              }
              value={scanUsage.remaining}
              max={GOOGLE_MANUAL_SCANS_PER_MONTH}
              valueText={`${scanUsage.remaining} sur ${GOOGLE_MANUAL_SCANS_PER_MONTH}`}
              hideValueText
            />
            <ProgressBar
              size="sm"
              label={
                <>
                  Budget restant : <strong className="font-semibold text-ds-ink-900">{usd(budget.remainingUsd)}</strong> sur{" "}
                  {usd(budget.budgetUsd)}
                </>
              }
              value={budget.remainingUsd}
              max={Math.max(budget.budgetUsd, 0.01)}
              valueText={`${usd(budget.remainingUsd)} sur ${usd(budget.budgetUsd)}`}
              hideValueText
            />
            {!canScan && !firstKeyword ? (
              <p className="flex items-start gap-2 text-ds-meta font-medium text-ds-warning-900">
                <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-ds-warning-700" />
                {scanUsage.remaining === 0
                  ? `Vous avez utilisé vos ${GOOGLE_MANUAL_SCANS_PER_MONTH} analyses du mois. Les analyses planifiées continuent.`
                  : "Le budget mensuel de votre fiche est atteint. Les analyses reprendront le mois prochain."}
              </p>
            ) : null}
            <p className="text-ds-meta text-ds-ink-600">
              Une analyse ≈ {usd(estimateScanCostUsd())}, comprise dans votre formule. Les mots-clés suivis sont aussi analysés
              automatiquement toutes les deux semaines.
            </p>
          </div>
          {!analysed && note ? <div className="mt-4">{note}</div> : null}
        </Card>

        {!analysed ? (
          <Card padding="none" className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1">
            {!keyword ? (
              <EmptyState as="h2" icon={MapPinned} title="Votre carte de visibilité">
                Ajoutez un mot-clé, puis lancez une analyse : vous verrez où votre fiche apparaît sur Google Maps, emplacement par
                emplacement autour de votre cabinet. Une analyse ≈ {usd(estimateScanCostUsd())}, comprise dans votre formule.
              </EmptyState>
            ) : scanningHere ? (
              <div className="p-5 sm:p-6">
                <GenerationProgress
                  as="h2"
                  icon={Radar}
                  title={`Analyse en cours pour « ${keyword.keyword} »`}
                  steps={SCAN_STEPS}
                  running
                  hint="La carte s'affichera ici dès que l'analyse sera terminée."
                />
              </div>
            ) : running ? (
              <EmptyState as="h2" icon={MapPinned} title={`« ${keyword.keyword} » n'a pas encore été analysé`}>
                <WaitNote className="justify-center text-left">Analyse en cours, la carte s&apos;affichera dans un instant.</WaitNote>
              </EmptyState>
            ) : (
              <EmptyState
                as="h2"
                icon={MapPinned}
                title={`« ${keyword.keyword} » n'a pas encore été analysé`}
                action={
                  <Button disabled={pending || !canScan} icon={<Radar size={18} aria-hidden />} onClick={() => runScan(keyword.id)}>
                    Lancer une analyse
                  </Button>
                }
              >
                Lancez une première analyse pour voir votre position depuis {GOOGLE_SCAN_POINTS} emplacements : votre cabinet, puis
                quatre cercles autour de lui ({radiusLabel(keyword.radius)}). Une analyse ≈ {usd(estimateScanCostUsd())}, comprise dans
                votre formule.
              </EmptyState>
            )}
          </Card>
        ) : null}

        {!firstKeyword && canAdd ? (
          <Card className="xl:self-start">
            <CardHeader icon={Plus} title="Suivre un autre mot-clé" as="h2" />
            <AddKeywordForm disabled={pending || !linked} onLinkRequest={linked ? undefined : onLinkRequest} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}

/** Dernière part de visibilité d'un mot-clé, en anneau (décoratif : le chiffre est aussi dit dans le libellé du bouton). */
function KeywordGauge({ visibility, onTint }: { visibility: number | null; onTint: boolean }) {
  if (visibility === null) {
    return (
      <span
        aria-hidden
        className="grid size-[3.25rem] shrink-0 place-items-center rounded-full border-2 border-dashed border-ds-ink-300 text-ds-body font-semibold text-ds-ink-600"
      >
        —
      </span>
    );
  }
  return (
    <span aria-hidden className="shrink-0">
      <ProgressRing
        value={visibility}
        label="Part de visibilité"
        size={52}
        thickness={5}
        className={onTint ? "[--ds-ring-track:white]" : undefined}
      >
        <span className="text-ds-meta font-bold text-ds-ink-900 ds-tnum">{visibility} %</span>
      </ProgressRing>
    </span>
  );
}

function AddKeywordForm({
  disabled,
  primary = false,
  onLinkRequest,
}: {
  disabled: boolean;
  /** Premier mot-clé : c'est l'action principale de l'onglet */
  primary?: boolean;
  onLinkRequest?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [keyword, setKeyword] = useState("");
  const [radius, setRadius] = useState<GoogleGridRadius>("ville");
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await addGoogleKeyword({ keyword, radius });
      if (result.error) {
        setError(result.error);
        return;
      }
      setKeyword("");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <div className="sm:col-span-2">
        <Label htmlFor="google-keyword">Ajouter un mot-clé</Label>
        <Input
          id="google-keyword"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="Ex. : sophrologue albi"
          maxLength={KEYWORD_MAX}
          minLength={3}
          required
          disabled={disabled || pending}
          className="min-h-11"
        />
      </div>
      <div className="min-w-0">
        <Label htmlFor="google-radius">Rayon</Label>
        <Select
          id="google-radius"
          value={radius}
          onChange={(e) => setRadius(e.target.value as GoogleGridRadius)}
          disabled={disabled || pending}
          className="min-h-11"
        >
          {GOOGLE_GRID_RADII.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label} ({r.km} km)
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Button
          type="submit"
          variant={primary ? "primary" : "secondary"}
          disabled={disabled || keyword.trim().length < 3}
          loading={pending}
          icon={<Plus size={18} aria-hidden />}
        >
          Ajouter
        </Button>
      </div>
      {!disabled ? (
        <div className="sm:col-span-2">
          <FieldHint>Minuscules et espaces simples ; un mot-clé retiré peut être réactivé avec son historique.</FieldHint>
        </div>
      ) : (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ds-meta text-ds-ink-600 sm:col-span-2">
          Reliez d&apos;abord votre fiche Google.
          {onLinkRequest ? (
            <button type="button" onClick={onLinkRequest} className="min-h-9 rounded-ds-sm font-semibold text-ds-brand-700 underline ds-focus pointer-coarse:min-h-11">
              Retrouver ma fiche
            </button>
          ) : null}
        </p>
      )}
      {error ? <ErrorNote className="sm:col-span-2">{error}</ErrorNote> : null}
    </form>
  );
}
