import type { ImageFocus } from "@theralys/shared";

/**
 * Géométrie de l'outil de cadrage (`crop-modal.tsx`) : une photo déplacée et
 * zoomée derrière un cadre de forme imposée ou, pour une photo déjà en place
 * d'une autre forme, un point à garder visible posé dessus. Fonctions pures —
 * le composant ne fait que les appeler.
 *
 * Trois repères : les pixels de la photo d'origine (« source »), les pixels
 * du cadre à l'écran, et les pourcentages de la photo produite (`ImageFocus`).
 * `offset` est la position du coin de la photo affichée par rapport au coin
 * du cadre (négative ou nulle) ; `scale` le rapport écran / source.
 */

export type Size = { w: number; h: number };
export type Point = { x: number; y: number };

/**
 * Forme du cadre des photos de section sur le site (portrait 4:5, cf.
 * `SectionPhoto` dans apps/sites) : le cadre de l'outil a la même, ce qu'il
 * montre est donc ce que le site affiche.
 */
export const SITE_PHOTO_ASPECT = 4 / 5;

/**
 * Une photo a-t-elle déjà la forme du cadre (à 3 % près) ? Si oui, le site la
 * montre entière : aucun point d'intérêt à régler.
 */
export function fillsFrame(natural: Size, aspect = SITE_PHOTO_ASPECT): boolean {
  if (natural.w <= 0 || natural.h <= 0) return true;
  return Math.abs(natural.w / natural.h - aspect) / aspect <= 0.03;
}

/** Le zoom va du plein cadre (1) à trois fois plus près. */
export const ZOOM_MAX = 3;
/** Point proposé tant que le praticien n'en a pas posé : au milieu, un peu au-dessus du centre (un visage). */
export const DEFAULT_FOCUS: ImageFocus = { x: 50, y: 38 };
/** Largeur du fichier produit : la résolution de la zone retenue, sans descendre sous 800 px ni dépasser 1 600 px. */
export const OUTPUT_MIN = 800;
export const OUTPUT_MAX = 1600;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Échelle minimale pour que la photo couvre tout le cadre. */
export function coverScale(frame: Size, natural: Size): number {
  if (natural.w <= 0 || natural.h <= 0) return 1;
  return Math.max(frame.w / natural.w, frame.h / natural.h);
}

/** Décalage borné : la photo affichée (`displayed`) couvre toujours le cadre, sans bord vide. */
export function clampOffset(offset: Point, frame: Size, displayed: Size): Point {
  return {
    x: clamp(offset.x, Math.min(0, frame.w - displayed.w), 0),
    y: clamp(offset.y, Math.min(0, frame.h - displayed.h), 0),
  };
}

/** Position de départ : la photo centrée dans le cadre. */
export function centeredOffset(frame: Size, displayed: Size): Point {
  return clampOffset({ x: (frame.w - displayed.w) / 2, y: (frame.h - displayed.h) / 2 }, frame, displayed);
}

/**
 * Décalage après un changement de zoom : ce qui était au centre du cadre y
 * reste (zoomer ne fait pas glisser la photo vers un coin).
 */
export function zoomedOffset(offset: Point, fromScale: number, toScale: number, frame: Size, natural: Size): Point {
  const center = { x: (frame.w / 2 - offset.x) / fromScale, y: (frame.h / 2 - offset.y) / fromScale };
  const next = { x: frame.w / 2 - center.x * toScale, y: frame.h / 2 - center.y * toScale };
  return clampOffset(next, frame, { w: natural.w * toScale, h: natural.h * toScale });
}

/** Un point du cadre (pixels d'écran) rapporté à la photo d'origine (pixels source). */
export function frameToSource(point: Point, offset: Point, scale: number): Point {
  return { x: (point.x - offset.x) / scale, y: (point.y - offset.y) / scale };
}

/**
 * Un point de la photo d'origine rapporté à la photo produite, en
 * pourcentages. Sorti du cadre (la photo a été déplacée depuis), il est ramené
 * sur son bord.
 */
export function focusInFrame(source: Point, offset: Point, scale: number, frame: Size): ImageFocus {
  return {
    x: Math.round(clamp(((source.x * scale + offset.x) / frame.w) * 100, 0, 100)),
    y: Math.round(clamp(((source.y * scale + offset.y) / frame.h) * 100, 0, 100)),
  };
}

/** La zone de la photo d'origine que le cadre retient, en pixels source. */
export function sourceRect(offset: Point, scale: number, frame: Size): { x: number; y: number; w: number; h: number } {
  return { x: -offset.x / scale, y: -offset.y / scale, w: frame.w / scale, h: frame.h / scale };
}

/**
 * Taille du fichier produit pour une zone retenue large de `sourceWidth`
 * pixels : sa résolution d'origine, bornée — assez pour un grand écran, sans
 * gonfler une petite photo ni envoyer un fichier énorme.
 */
export function outputSize(sourceWidth: number, aspect: number): Size {
  const w = Math.round(clamp(sourceWidth, OUTPUT_MIN, OUTPUT_MAX));
  return { w, h: Math.round(w / aspect) };
}

/** La plus grande taille de même forme que `natural` qui tient dans `max` (une photo entière, non recadrée). */
export function fitSize(natural: Size, max: Size): Size {
  if (natural.w <= 0 || natural.h <= 0) return max;
  const scale = Math.min(max.w / natural.w, max.h / natural.h);
  return { w: Math.round(natural.w * scale), h: Math.round(natural.h * scale) };
}
