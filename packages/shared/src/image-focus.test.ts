import { describe, expect, it } from "vitest";
import { coverPlacement, focusAnchor, imageFocusPosition, normalizeImageFocus, visibleRegion } from "./image-focus";

describe("point à garder visible d'une photo", () => {
  it("n'accepte que deux nombres, ramenés entre 0 et 100", () => {
    expect(normalizeImageFocus({ x: 31.4, y: 40 })).toEqual({ x: 31, y: 40 });
    expect(normalizeImageFocus({ x: -5, y: 180 })).toEqual({ x: 0, y: 100 });
    expect(normalizeImageFocus({ x: "31", y: 40 })).toBeUndefined();
    expect(normalizeImageFocus({ x: Number.NaN, y: 40 })).toBeUndefined();
    expect(normalizeImageFocus(null)).toBeUndefined();
    expect(normalizeImageFocus("31% 40%")).toBeUndefined();
  });

  it("cale la photo en écartant le point du centre : il se retrouve vers le milieu de ce que montre le cadre", () => {
    expect(focusAnchor({ x: 50, y: 50 })).toEqual({ x: 50, y: 50 });
    expect(focusAnchor({ x: 31, y: 40 })).toEqual({ x: 12, y: 30 });
    expect(focusAnchor({ x: 20, y: 90 })).toEqual({ x: 0, y: 100 });
    expect(focusAnchor({ x: 75, y: 25 })).toEqual({ x: 100, y: 0 });
  });

  it("donne la position CSS, ou le cadrage d'avant quand aucun point n'est enregistré", () => {
    expect(imageFocusPosition({ x: 31, y: 40 })).toBe("12% 30%");
    expect(imageFocusPosition(undefined)).toBe("center");
    expect(imageFocusPosition(undefined, "top")).toBe("top");
    expect(imageFocusPosition({ x: "a" }, "top")).toBe("top");
  });

  // La photo enregistrée : un portrait 4:5
  const photo = { w: 1600, h: 2000 };
  // Le visage du praticien, à gauche de la photo (le cas signalé)
  const face = { x: 31, y: 40 };

  it("cadre plus étroit que la photo (colonne haute d'un ordinateur) : rognée sur les côtés, le point reste visible", () => {
    const column = { w: 600, h: 1000 };
    const region = visibleRegion(column, photo, face);
    expect(region.top).toBeCloseTo(0);
    expect(region.bottom).toBeCloseTo(1);
    expect(region.right - region.left).toBeCloseTo(0.75);
    expect(region.left).toBeLessThan(0.31);
    expect(region.right).toBeGreaterThan(0.31);
    // Le visage (un tiers de la largeur autour du point) tient en entier : centré, la photo le coupait
    expect(region.left).toBeLessThan(0.31 - 0.17);
    expect(region.right).toBeGreaterThan(0.31 + 0.17);
  });

  it("colonne très étroite (petit ordinateur, texte long) : un grand visage tient encore en entier", () => {
    // Le cas mesuré sur le site : 481 × 1243, la moitié seulement de la largeur de la photo est visible
    const narrow = { w: 481, h: 1243 };
    const region = visibleRegion(narrow, photo, { x: 29, y: 30 });
    expect(region.right - region.left).toBeCloseTo(0.484, 2);
    // Un visage large d'un tiers de la photo, centré sur le point
    expect(region.left).toBeLessThan(0.29 - 0.17);
    expect(region.right).toBeGreaterThan(0.29 + 0.17);
  });

  it("cadre plus large que la photo (bandeau d'un téléphone) : rognée en hauteur, le point reste visible", () => {
    const band = { w: 390, h: 300 };
    const region = visibleRegion(band, photo, face);
    expect(region.left).toBeCloseTo(0);
    expect(region.right).toBeCloseTo(1);
    expect(region.top).toBeLessThan(0.4 - 0.15);
    expect(region.bottom).toBeGreaterThan(0.4 + 0.15);
  });

  it("cadre de même forme que la photo : rien n'est rogné, où que soit le point", () => {
    const same = { w: 400, h: 500 };
    expect(coverPlacement(same, photo, face)).toEqual({ width: 400, height: 500, left: 0, top: 0 });
    expect(visibleRegion(same, photo, { x: 100, y: 0 })).toEqual({ left: 0, right: 1, top: 0, bottom: 1 });
  });

  it("le point reste dans le cadre où qu'il soit, tant que le cadre montre au moins un quart de la photo", () => {
    // Du plus étroit au plus large : colonne qui ne montre que 31 % de la largeur, bandeau qui ne montre que 27 % de la hauteur
    const boxes = [{ w: 300, h: 1200 }, { w: 1200, h: 400 }, { w: 500, h: 500 }, { w: 480, h: 850 }, { w: 481, h: 1243 }, { w: 900, h: 700 }, { w: 768, h: 451 }, { w: 390, h: 292 }];
    const points = [];
    for (let x = 0; x <= 100; x += 5) for (let y = 0; y <= 100; y += 5) points.push({ x, y });
    for (const box of boxes) {
      for (const focus of points) {
        const region = visibleRegion(box, photo, focus);
        expect(focus.x / 100).toBeGreaterThanOrEqual(region.left - 1e-9);
        expect(focus.x / 100).toBeLessThanOrEqual(region.right + 1e-9);
        expect(focus.y / 100).toBeGreaterThanOrEqual(region.top - 1e-9);
        expect(focus.y / 100).toBeLessThanOrEqual(region.bottom + 1e-9);
      }
    }
  });

  it("une photo illisible (taille nulle) ne casse pas le calcul", () => {
    expect(coverPlacement({ w: 100, h: 80 }, { w: 0, h: 0 }, face)).toEqual({ width: 100, height: 80, left: 0, top: 0 });
  });
});
