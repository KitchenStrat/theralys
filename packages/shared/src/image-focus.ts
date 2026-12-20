/**
 * Le point à garder visible d'une photo de section.
 *
 * Une photo cadrée dans l'éditeur n'est pas affichée dans un cadre de forme
 * fixe : sur le site, elle remplit une colonne dont la hauteur suit le texte
 * (ordinateur) ou un bandeau large (téléphone). Selon l'écran, elle est donc
 * rognée sur les côtés ou en hauteur. Le point choisi par le praticien — son
 * visage, le plus souvent — reste visible dans tous les cas : la photo est
 * calée dessus (`object-position`).
 *
 * Le calage n'est pas la simple recopie du point. `object-position: 30%`
 * place le point « 30 % » de la photo à 30 % du cadre : il est visible, mais
 * près du bord, et un visage un peu large y est entamé. On pousse donc le
 * calage vers le bord le plus proche (`focusAnchor`) : le point se retrouve
 * vers le milieu de ce que montre le cadre, avec de la place autour de lui.
 * Il reste visible tant que le cadre montre au moins un quart de la photo —
 * ce qui est toujours le cas sur le site.
 *
 * Coordonnées en pourcentage de la photo enregistrée : `x` de gauche (0) à
 * droite (100), `y` de haut (0) en bas (100).
 */
export type ImageFocus = { x: number; y: number };

const clampPercent = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

/** Un point lisible (deux nombres finis), ramené entre 0 et 100 et arrondi ; sinon rien. */
export function normalizeImageFocus(value: unknown): ImageFocus | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { x, y } = value as { x?: unknown; y?: unknown };
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return { x: clampPercent(x), y: clampPercent(y) };
}

/** De combien le calage s'écarte du centre, par rapport au point : 2 amène le point vers le milieu du cadre visible. */
const ANCHOR_SPREAD = 2;

/**
 * Le calage de la photo pour un point donné, en pourcentages : le point,
 * écarté du centre (`ANCHOR_SPREAD`) et borné. Un point au centre donne un
 * calage au centre ; un point au quart gauche cale la photo sur son bord
 * gauche.
 */
export function focusAnchor(focus: ImageFocus): ImageFocus {
  const spread = (value: number) => clampPercent(50 + (value - 50) * ANCHOR_SPREAD);
  return { x: spread(focus.x), y: spread(focus.y) };
}

/**
 * La position CSS (`object-position`, `transform-origin`) qui cale la photo
 * sur son point. Sans point enregistré : `fallback` (le cadrage d'avant, par
 * exemple `"center"` ou `"top"`).
 */
export function imageFocusPosition(focus: unknown, fallback = "center"): string {
  const point = normalizeImageFocus(focus);
  if (!point) return fallback;
  const anchor = focusAnchor(point);
  return `${anchor.x}% ${anchor.y}%`;
}

export type Size = { w: number; h: number };

/**
 * Où se place une photo de taille `image` dans un cadre `box` qu'elle remplit
 * entièrement (`object-fit: cover`), calée sur `focus` : sa taille affichée et
 * son décalage (négatif ou nul) par rapport au coin du cadre. C'est le calcul
 * du navigateur, refait ici pour les aperçus de l'outil de cadrage.
 */
export function coverPlacement(box: Size, image: Size, focus: ImageFocus): { width: number; height: number; left: number; top: number } {
  if (image.w <= 0 || image.h <= 0) return { width: box.w, height: box.h, left: 0, top: 0 };
  const scale = Math.max(box.w / image.w, box.h / image.h);
  const width = image.w * scale;
  const height = image.h * scale;
  const anchor = focusAnchor(focus);
  return { width, height, left: (box.w - width) * (anchor.x / 100), top: (box.h - height) * (anchor.y / 100) };
}

/**
 * La part de la photo qui reste visible dans le cadre, en fractions de la
 * photo (0 à 1) : de `left` à `right`, de `top` à `bottom`.
 */
export function visibleRegion(box: Size, image: Size, focus: ImageFocus): { left: number; right: number; top: number; bottom: number } {
  const placed = coverPlacement(box, image, focus);
  return {
    left: (0 - placed.left) / placed.width,
    right: (box.w - placed.left) / placed.width,
    top: (0 - placed.top) / placed.height,
    bottom: (box.h - placed.top) / placed.height,
  };
}
