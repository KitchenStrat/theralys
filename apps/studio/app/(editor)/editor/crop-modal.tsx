"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ZoomIn, ZoomOut } from "lucide-react";
import { coverPlacement, type ImageFocus } from "@theralys/shared";
import { useDialogFocus } from "@theralys/ui";
import { Button } from "@/components/ds";
import {
  DEFAULT_FOCUS,
  ZOOM_MAX,
  centeredOffset,
  clampOffset,
  coverScale,
  fitSize,
  focusInFrame,
  frameToSource,
  outputSize,
  sourceRect,
  zoomedOffset,
  type Point,
  type Size,
} from "@/lib/editor/crop";
import { HINT, Note } from "./editor-ui";

/** Ce que l'outil rend : la photo recadrée (quand il y avait un fichier à recadrer) et son point à garder visible. */
export type CropResult = { blob?: Blob; focus: ImageFocus };

/** Cadre de l'outil : 320 px de large (une photo entière tient dans 320 × 400). */
const FRAME_W = 320;
const FRAME_MAX_H = 400;

/**
 * Les deux formes extrêmes que prend la photo sur le site : la colonne haute
 * d'un ordinateur (la hauteur suit le texte) et le bandeau large d'un
 * téléphone ou d'une tablette. Entre les deux, tout est moins rogné.
 */
const PREVIEWS: readonly { id: string; label: string; box: Size }[] = [
  { id: "ordinateur", label: "Ordinateur", box: { w: 78, h: 130 } },
  { id: "telephone", label: "Téléphone", box: { w: 150, h: 100 } },
];

/**
 * Cadrage d'une photo de section, en deux gestes :
 *
 * 1. **Cadrer** (photo qu'on vient de choisir) : la photo se déplace et se
 *    zoome derrière un cadre au format de référence ; ce qui est dans le cadre
 *    est enregistré (JPEG, à la résolution utile).
 * 2. **Poser le repère** sur ce qui doit rester visible — le visage, le plus
 *    souvent. Sur le site, la photo remplit un cadre dont la forme change avec
 *    l'écran : elle est donc rognée, et calée sur ce repère pour ne jamais le
 *    couper. Les deux aperçus montrent le résultat dans les cas extrêmes.
 *
 * Avec `source.kind === "url"` (photo déjà en place), seul le repère se règle :
 * la photo est montrée entière, rien n'est renvoyé au serveur d'images.
 */
export function CropModal({
  source,
  onCancel,
  onConfirm,
}: {
  source: { kind: "file"; file: File; /** Rapport largeur/hauteur du cadre (ex. 4/5 pour un portrait) */ aspect: number } | { kind: "url"; url: string; focus?: ImageFocus };
  onCancel: () => void;
  onConfirm: (result: CropResult) => void;
}) {
  const cropping = source.kind === "file";
  const file = source.kind === "file" ? source.file : null;
  const givenUrl = source.kind === "url" ? source.url : null;

  const [url, setUrl] = useState<string | null>(givenUrl);
  const [decodeError, setDecodeError] = useState(false);
  const [natural, setNatural] = useState<Size | null>(null);
  const [zoom, setZoom] = useState(1); // multiplicateur au-dessus du plein cadre
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  // Le repère, en pixels de la photo d'origine : il suit la photo quand on la déplace. `null` : pas encore posé.
  const [focusPoint, setFocusPoint] = useState<Point | null>(null);
  const [exporting, setExporting] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ kind: "photo" | "marker"; startX: number; startY: number; base: Point; moved: boolean } | null>(null);

  // Fenêtre de dialogue : le focus y entre à l'ouverture, Tab y boucle, il revient au bouton
  // d'origine à la fermeture ; Échap annule, comme le bouton « Annuler ».
  const titleId = useId();
  const hintId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, dialogRef);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  // Lecture de la photo. Fichier : création + révocation de l'adresse locale dans le même effet (sinon le
  // double-montage du mode strict de React révoque une adresse encore utilisée).
  useEffect(() => {
    const objectUrl = file ? URL.createObjectURL(file) : null;
    const src = objectUrl ?? givenUrl;
    if (!src) return;
    setUrl(src);
    setDecodeError(false);
    setNatural(null);
    const img = new Image();
    img.onload = () => setNatural({ w: img.naturalWidth, h: img.naturalHeight });
    // Format illisible par le navigateur (HEIC d'iPhone…) : message clair
    img.onerror = () => setDecodeError(true);
    img.src = src;
    return () => {
      img.onload = null;
      img.onerror = null;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, givenUrl]);

  // Le cadre : au format imposé pour un recadrage ; à la forme de la photo quand elle est montrée entière
  const frame: Size = cropping
    ? { w: FRAME_W, h: Math.round(FRAME_W / source.aspect) }
    : natural
      ? fitSize(natural, { w: FRAME_W, h: FRAME_MAX_H })
      : { w: FRAME_W, h: FRAME_MAX_H };
  const baseScale = natural ? coverScale(frame, natural) : 1;
  const scale = baseScale * (cropping ? zoom : 1);
  const displayed: Size = natural ? { w: natural.w * scale, h: natural.h * scale } : { w: 0, h: 0 };

  // À l'arrivée de la photo : centrée dans le cadre ; le repère reprend celui déjà enregistré (photo en place)
  const initialFocus = source.kind === "url" ? source.focus : undefined;
  useEffect(() => {
    if (!natural) return;
    const start = coverScale(frame, natural);
    setZoom(1);
    setOffset(cropping ? centeredOffset(frame, { w: natural.w * start, h: natural.h * start }) : { x: 0, y: 0 });
    setFocusPoint(initialFocus ? { x: (initialFocus.x / 100) * natural.w, y: (initialFocus.y / 100) * natural.h } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural]);

  const focus: ImageFocus = natural && focusPoint ? focusInFrame(focusPoint, offset, scale, frame) : DEFAULT_FOCUS;

  /** Position d'un pointeur dans le cadre, bornée à ses bords. */
  function inFrame(event: { clientX: number; clientY: number }): Point {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return { x: frame.w / 2, y: frame.h / 2 };
    return { x: Math.min(frame.w, Math.max(0, event.clientX - rect.left)), y: Math.min(frame.h, Math.max(0, event.clientY - rect.top)) };
  }
  function placeMarker(point: Point) {
    if (natural) setFocusPoint(frameToSource(point, offset, scale));
  }

  function changeZoom(next: number) {
    if (!natural) return;
    setOffset((previous) => zoomedOffset(previous, baseScale * zoom, baseScale * next, frame, natural));
    setZoom(next);
  }

  // Sur la photo : glisser la déplace (recadrage), un simple appui pose le repère. Photo entière : l'appui et le
  // glissement posent tous deux le repère.
  function onPhotoDown(event: React.PointerEvent) {
    if (!natural) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { kind: cropping ? "photo" : "marker", startX: event.clientX, startY: event.clientY, base: offset, moved: false };
    if (!cropping) placeMarker(inFrame(event));
  }
  function onMarkerDown(event: React.PointerEvent) {
    if (!natural) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { kind: "marker", startX: event.clientX, startY: event.clientY, base: offset, moved: true };
  }
  function onMove(event: React.PointerEvent) {
    const current = gesture.current;
    if (!current) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) current.moved = true;
    if (current.kind === "marker") placeMarker(inFrame(event));
    else if (current.moved) setOffset(clampOffset({ x: current.base.x + dx, y: current.base.y + dy }, frame, displayed));
  }
  function onUp(event: React.PointerEvent) {
    const current = gesture.current;
    gesture.current = null;
    if (current?.kind === "photo" && !current.moved) placeMarker(inFrame(event));
  }

  // Au clavier : les flèches déplacent la photo (cadre) ou le repère (bouton du repère)
  function onPhotoKey(event: React.KeyboardEvent) {
    const step = event.shiftKey ? 40 : 10;
    const move = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[event.key];
    if (!move || !cropping || !natural) return;
    event.preventDefault();
    setOffset((previous) => clampOffset({ x: previous.x + move[0]!, y: previous.y + move[1]! }, frame, displayed));
  }
  function onMarkerKey(event: React.KeyboardEvent) {
    const step = event.shiftKey ? 10 : 2;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!move || !natural) return;
    event.preventDefault();
    event.stopPropagation();
    placeMarker({
      x: Math.min(frame.w, Math.max(0, ((focus.x + move[0]!) / 100) * frame.w)),
      y: Math.min(frame.h, Math.max(0, ((focus.y + move[1]!) / 100) * frame.h)),
    });
  }

  async function confirm() {
    if (!natural || !url) return;
    if (!cropping) {
      onConfirm({ focus });
      return;
    }
    setExporting(true);
    try {
      const zone = sourceRect(offset, scale, frame);
      const out = outputSize(zone.w, frame.w / frame.h);
      const canvas = document.createElement("canvas");
      canvas.width = out.w;
      canvas.height = out.h;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas indisponible");
      const img = new Image();
      img.src = url;
      await img.decode();
      context.imageSmoothingQuality = "high";
      // La zone de la photo d'origine que montre le cadre, et elle seule
      context.drawImage(img, zone.x, zone.y, zone.w, zone.h, 0, 0, out.w, out.h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
      if (!blob) throw new Error("export impossible");
      onConfirm({ blob, focus });
    } catch {
      setDecodeError(true);
    } finally {
      setExporting(false);
    }
  }

  const markerLeft = (focus.x / 100) * frame.w;
  const markerTop = (focus.y / 100) * frame.h;

  return (
    // Le cadre fait 320 px de large (mesure du recadrage) : sous 352 px d'écran, la fenêtre va de bord à bord
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ds-brand-950/50 min-[352px]:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid="cadrage"
        className="max-h-full w-full max-w-sm overflow-y-auto bg-white px-4 py-5 shadow-ds-pop focus:outline-none min-[352px]:rounded-ds-card sm:max-w-[41rem] sm:px-6"
      >
        <h2 id={titleId} className="font-ds-display text-lg/7 font-bold text-ds-ink-900">
          {cropping ? "Cadrez votre photo" : "Ajustez le cadrage"}
        </h2>
        <p id={hintId} className={`mt-0.5 ${HINT}`}>
          {cropping ? "Faites glisser la photo et réglez le zoom. Puis touchez ce qui doit toujours rester visible : votre visage, par exemple." : "Touchez ce qui doit toujours rester visible sur la photo : votre visage, par exemple."}
        </p>
        {decodeError ? (
          <Note tone="danger" role="alert" className="mt-3">
            {cropping ? (
              <>
                Ce format d&apos;image n&apos;est pas lisible par votre navigateur (souvent le cas des photos iPhone en HEIC). Convertissez la photo en JPEG ou PNG, ou
                envoyez-la-vous par e-mail/WhatsApp qui la convertit automatiquement, puis réessayez.
              </>
            ) : (
              <>Cette photo ne s&apos;affiche pas. Téléversez-la de nouveau pour la cadrer.</>
            )}
          </Note>
        ) : null}

        <div className="mt-4 sm:flex sm:items-start sm:gap-6">
          <div className="-mx-4 flex shrink-0 flex-col items-center sm:mx-0">
            <div
              ref={frameRef}
              role="group"
              tabIndex={cropping ? 0 : -1}
              aria-label={cropping ? "Photo à cadrer : les flèches du clavier la déplacent" : "Photo"}
              aria-describedby={hintId}
              data-testid="cadrage-cadre"
              className={`relative shrink-0 touch-none overflow-hidden bg-ds-ink-100 ring-1 ring-ds-ink-200 select-none ds-focus min-[352px]:rounded-ds-md ${cropping ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"}`}
              style={{ width: frame.w, height: frame.h }}
              onPointerDown={onPhotoDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={() => (gesture.current = null)}
              onKeyDown={onPhotoKey}
            >
              {natural && url ? (
                <>
                  <img src={url} alt="" draggable={false} className="pointer-events-none absolute max-w-none select-none" style={{ width: displayed.w, height: displayed.h, left: offset.x, top: offset.y }} />
                  {/* Le repère : 44 px de prise au doigt, un anneau lisible sur une photo claire comme sombre */}
                  <button
                    type="button"
                    aria-label="Repère : ce qui reste toujours visible. Les flèches du clavier le déplacent."
                    data-testid="cadrage-repere"
                    data-focus={`${focus.x},${focus.y}`}
                    className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none place-items-center rounded-full ds-focus"
                    style={{ left: markerLeft, top: markerTop }}
                    onPointerDown={onMarkerDown}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onKeyDown={onMarkerKey}
                  >
                    <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-white/15 shadow-[0_0_0_1.5px_rgb(8_24_40/0.65),0_2px_8px_rgb(0_0_0/0.35)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_0_1.5px_rgb(8_24_40/0.65)]" />
                    </span>
                  </button>
                </>
              ) : null}
            </div>
            {cropping ? (
              <div className="mt-4 flex w-full items-center gap-3 px-4 text-ds-ink-600 sm:px-0" style={{ maxWidth: frame.w + 32 }}>
                <ZoomOut size={18} aria-hidden className="shrink-0" />
                <input
                  type="range"
                  aria-label="Zoom"
                  min={1}
                  max={ZOOM_MAX}
                  step={0.01}
                  value={zoom}
                  onChange={(event) => changeZoom(Number(event.target.value))}
                  className="h-6 w-full cursor-pointer accent-ds-brand-600 pointer-coarse:h-11"
                />
                <ZoomIn size={18} aria-hidden className="shrink-0" />
              </div>
            ) : null}
          </div>

          {/* Ce que le site montrera : la photo remplit un cadre dont la forme dépend de l'écran */}
          <div className="mt-5 min-w-0 sm:mt-0" data-testid="cadrage-apercus">
            <h3 className="text-ds-meta font-semibold text-ds-ink-800">Sur votre site</h3>
            <p className={`mt-1 ${HINT}`}>La photo s&apos;adapte à l&apos;écran : elle est rognée sur les côtés ou en hauteur. Ce que désigne le repère reste toujours visible.</p>
            <ul className="mt-3 flex items-end gap-4">
              {PREVIEWS.map((preview) => {
                // La photo retenue (le cadre) remplit l'aperçu, calée sur le repère — le calcul du navigateur sur le site
                const placed = coverPlacement(preview.box, frame, focus);
                const ratio = placed.width / frame.w;
                return (
                  <li key={preview.id}>
                    <div
                      data-testid={`cadrage-apercu-${preview.id}`}
                      className="relative overflow-hidden rounded-ds-sm bg-ds-ink-100 ring-1 ring-ds-ink-200"
                      style={{ width: preview.box.w, height: preview.box.h }}
                    >
                      {natural && url ? (
                        <img
                          src={url}
                          alt=""
                          draggable={false}
                          className="pointer-events-none absolute max-w-none select-none"
                          style={{ width: displayed.w * ratio, height: displayed.h * ratio, left: placed.left + offset.x * ratio, top: placed.top + offset.y * ratio }}
                        />
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-ds-meta text-ds-ink-600">{preview.label}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="quiet" onClick={onCancel}>
            Annuler
          </Button>
          <Button type="button" icon={<Check size={18} aria-hidden />} onClick={confirm} disabled={!natural} loading={exporting}>
            Valider le cadrage
          </Button>
        </div>
      </div>
    </div>
  );
}
