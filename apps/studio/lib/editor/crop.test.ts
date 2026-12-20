import { describe, expect, it } from "vitest";
import { SITE_PHOTO_ASPECT, centeredOffset, clampOffset, coverScale, fillsFrame, fitSize, focusInFrame, frameToSource, outputSize, sourceRect, zoomedOffset } from "./crop";

// Le cadre de l'outil : un portrait 4:5 de 320 px de large
const frame = { w: 320, h: 400 };
// Une photo de téléphone, en paysage
const landscape = { w: 4000, h: 3000 };
// Une photo en portrait étroit
const tall = { w: 1500, h: 3000 };

describe("cadrage d'une photo", () => {
  it("la photo couvre toujours le cadre, quelle que soit sa forme", () => {
    expect(coverScale(frame, landscape)).toBeCloseTo(400 / 3000);
    expect(coverScale(frame, tall)).toBeCloseTo(320 / 1500);
    expect(coverScale(frame, { w: 0, h: 0 })).toBe(1);
  });

  it("au départ, la photo est centrée — pas calée dans le coin", () => {
    const scale = coverScale(frame, landscape);
    const displayed = { w: landscape.w * scale, h: landscape.h * scale };
    const offset = centeredOffset(frame, displayed);
    expect(offset.y).toBeCloseTo(0);
    expect(offset.x).toBeCloseTo((320 - displayed.w) / 2);
    // Le centre de la photo est au centre du cadre
    expect(frameToSource({ x: 160, y: 200 }, offset, scale).x).toBeCloseTo(2000);
  });

  it("le déplacement s'arrête au bord de la photo : jamais de vide dans le cadre", () => {
    const displayed = { w: 533, h: 400 };
    expect(clampOffset({ x: 50, y: 30 }, frame, displayed)).toEqual({ x: 0, y: 0 });
    expect(clampOffset({ x: -900, y: -900 }, frame, displayed)).toEqual({ x: -213, y: 0 });
    expect(clampOffset({ x: -100, y: 0 }, frame, displayed)).toEqual({ x: -100, y: 0 });
  });

  it("zoomer garde au centre ce qui y était", () => {
    const scale = coverScale(frame, landscape);
    const start = centeredOffset(frame, { w: landscape.w * scale, h: landscape.h * scale });
    const before = frameToSource({ x: 160, y: 200 }, start, scale);
    const zoomed = zoomedOffset(start, scale, scale * 2, frame, landscape);
    const after = frameToSource({ x: 160, y: 200 }, zoomed, scale * 2);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    // Et dézoomer ramène une photo qui couvre encore le cadre
    const back = zoomedOffset({ x: -960, y: -400 }, scale * 3, scale, frame, landscape);
    expect(back.x).toBeLessThanOrEqual(0);
    expect(back.x).toBeGreaterThanOrEqual(320 - landscape.w * scale - 1e-9);
    expect(back.y).toBeCloseTo(0);
  });

  it("la zone retenue est exactement celle du cadre", () => {
    const scale = coverScale(frame, landscape);
    const offset = { x: -100, y: 0 };
    const rect = sourceRect(offset, scale, frame);
    expect(rect.x).toBeCloseTo(750);
    expect(rect.y).toBeCloseTo(0);
    expect(rect.w).toBeCloseTo(2400);
    expect(rect.h).toBeCloseTo(3000);
    expect(rect.w / rect.h).toBeCloseTo(4 / 5);
  });

  it("le point posé sur la photo la suit quand on la déplace", () => {
    const scale = coverScale(frame, landscape);
    const offset = { x: -100, y: 0 };
    // Le praticien touche son visage, à 100 px du bord gauche du cadre et 160 px du haut
    const face = frameToSource({ x: 100, y: 160 }, offset, scale);
    expect(focusInFrame(face, offset, scale, frame)).toEqual({ x: 31, y: 40 });
    // Il déplace ensuite la photo de 60 px vers la droite : le repère suit le visage
    expect(focusInFrame(face, { x: -40, y: 0 }, scale, frame)).toEqual({ x: 50, y: 40 });
    // Sorti du cadre, le point est ramené sur son bord
    expect(focusInFrame(face, { x: -213, y: 0 }, scale, frame)).toEqual({ x: 0, y: 40 });
  });

  it("le fichier produit garde la résolution utile, entre 800 et 1 600 px de large", () => {
    expect(outputSize(2400, 4 / 5)).toEqual({ w: 1600, h: 2000 });
    expect(outputSize(1200, 4 / 5)).toEqual({ w: 1200, h: 1500 });
    expect(outputSize(500, 4 / 5)).toEqual({ w: 800, h: 1000 });
  });

  it("une photo déjà en place s'affiche entière dans l'outil", () => {
    expect(fitSize({ w: 1600, h: 2000 }, { w: 320, h: 400 })).toEqual({ w: 320, h: 400 });
    expect(fitSize({ w: 3000, h: 2000 }, { w: 320, h: 400 })).toEqual({ w: 320, h: 213 });
    expect(fitSize({ w: 1000, h: 3000 }, { w: 320, h: 400 })).toEqual({ w: 133, h: 400 });
    expect(fitSize({ w: 0, h: 0 }, { w: 320, h: 400 })).toEqual({ w: 320, h: 400 });
  });
});

describe("forme du cadre du site", () => {
  it("le cadre de l'outil a la forme du cadre du site", () => {
    expect(frame.w / frame.h).toBe(SITE_PHOTO_ASPECT);
  });

  it("une photo déjà au format du cadre n'a pas de point à régler", () => {
    expect(fillsFrame({ w: 1600, h: 2000 })).toBe(true);
    // Photos d'illustration demandées en 960 × 1152 (5:6) : rognées de 4 % sur les côtés
    expect(fillsFrame({ w: 960, h: 1152 })).toBe(false);
    expect(fillsFrame(landscape)).toBe(false);
    expect(fillsFrame(tall)).toBe(false);
    expect(fillsFrame({ w: 0, h: 0 })).toBe(true);
  });
});
