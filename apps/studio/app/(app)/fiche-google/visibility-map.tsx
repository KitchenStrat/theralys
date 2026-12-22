"use client";

import { useEffect, useRef } from "react";
import { clsx } from "clsx";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { distanceKm, rankTone, type GoogleGridPoint, type GoogleScanGrid } from "@theralys/shared";
import { RANK_INK_DARK, rankColor, rankInk, rankOrdinal } from "@/lib/google/rank-colors";

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = "© OpenStreetMap contributors";
/** Décalage d'apparition par cercle autour du cabinet (ms) : une onde qui part du centre. */
const RING_DELAY_MS = 110;
/** Diamètre d'une pastille (px) : au plus `MAX`, jamais moins de `MIN`, sinon à la mesure de l'écart entre deux emplacements voisins. */
const DOT = { min: 20, max: 46 } as const;

/**
 * Boutons de zoom de Leaflet aux formes du studio : rayon et ombre des cartes, encre du design system, et
 * 44 px au doigt. La feuille de Leaflet est hors couche : seules des déclarations `!important` la dépassent.
 */
const ZOOM_CONTROL = clsx(
  "[&_.leaflet-bar]:overflow-hidden [&_.leaflet-bar]:rounded-ds-sm! [&_.leaflet-bar]:border-0! [&_.leaflet-bar]:shadow-ds-card!",
  "[&_.leaflet-bar_a]:size-9! [&_.leaflet-bar_a]:rounded-none! [&_.leaflet-bar_a]:leading-9! [&_.leaflet-bar_a]:text-ds-ink-800!",
  "pointer-coarse:[&_.leaflet-bar_a]:size-11! pointer-coarse:[&_.leaflet-bar_a]:leading-11!",
);

/**
 * HTML de la pastille : uniquement des nombres, des classes et des couleurs
 * calculées — jamais de donnée fournisseur ici (Leaflet injecte les chaînes en
 * innerHTML). Les styles vivent dans `app/globals.css` (préfixe `vm-`).
 */
function markerHtml(point: GoogleGridPoint, delayMs: number, size: number, home: boolean): string {
  const tone = point.missing ? "missing" : rankTone(point.rank);
  const color = point.missing ? "var(--color-ink-300)" : rankColor(point.rank);
  const label = point.missing ? "?" : point.rank === null ? "20+" : String(point.rank);
  // Chiffre sombre sur les couleurs vives (vert clair, oranges, rouges), où le blanc ne se lit pas
  const darkInk = !point.missing && point.rank !== null && rankInk(point.rank) === "dark";
  const classes = ["vm", `vm-${tone}`, darkInk ? "vm-ink-dark" : "", home ? "vm-center" : ""].filter(Boolean).join(" ");
  const fontSize = Math.max(9, Math.round(size * (label.length >= 3 ? 0.34 : 0.42)));
  const ink = darkInk ? `;--t:${RANK_INK_DARK}` : "";
  return `<span class="${classes}" style="--c:${color};--d:${delayMs}ms;--s:${size}px;--f:${fontSize}px${ink}"><span class="vm-halo"></span><span class="vm-dot">${label}</span></span>`;
}

/** Plus petit écart (px) entre deux emplacements au zoom courant : la place dont dispose une pastille. */
function nearestSpacingPx(m: L.Map, points: GoogleGridPoint[]): number {
  const layer = points.map((p) => m.latLngToLayerPoint([p.lat, p.lng]));
  let nearest = Number.POSITIVE_INFINITY;
  for (let i = 0; i < layer.length; i++) {
    for (let j = i + 1; j < layer.length; j++) {
      const gap = Math.hypot(layer[i]!.x - layer[j]!.x, layer[i]!.y - layer[j]!.y);
      if (gap > 0.5 && gap < nearest) nearest = gap;
    }
  }
  return Number.isFinite(nearest) ? nearest : DOT.max;
}

/** L'emplacement posé sur le cabinet lui-même (le premier d'un relevé en cercles, le centre d'une ancienne grille). */
function isHome(point: GoogleGridPoint, grid: GoogleScanGrid): boolean {
  return distanceKm(point, grid.center) < 0.02;
}

/** Infobulle construite en DOM (textContent) : le nom du concurrent vient de Google Maps, jamais interpolé dans du HTML. */
function tooltipFor(point: GoogleGridPoint, home: boolean): HTMLElement {
  const root = document.createElement("span");
  root.className = "vm-tip-body";
  if (home) {
    const here = document.createElement("span");
    here.className = "vm-tip-sub";
    here.textContent = "Votre cabinet";
    root.appendChild(here);
  }
  const title = document.createElement("strong");
  title.textContent = point.missing ? "Pas de réponse pour cet emplacement" : point.rank === null ? "Au-delà de la 20e place" : `${rankOrdinal(point.rank)} place`;
  root.appendChild(title);
  if (point.top[0] && !point.missing) {
    const leader = document.createElement("span");
    leader.className = "vm-tip-sub";
    leader.textContent = point.rank === 1 ? "Votre fiche est en tête ici" : `1er ici : ${point.top[0].title}`;
    root.appendChild(leader);
  }
  return root;
}

/**
 * Carte Leaflet (tuiles OpenStreetMap rendues en gris clair) des emplacements
 * d'un relevé : chaque emplacement porte une grande pastille pleine, cernée
 * d'un halo de sa couleur, où se lit la place de la fiche — vert en tête,
 * orange, rouge, bordeaux au-delà de la 20e place. L'emplacement du cabinet
 * se reconnaît à son cerne sombre. Les pastilles apparaissent en onde
 * depuis le cabinet. Les relevés en cercles comme les anciennes grilles
 * carrées s'affichent : seule la position des points change. Rendue côté
 * client seulement (import dynamique `ssr: false` par l'appelant) : aucun
 * autre module ne doit importer ce fichier statiquement (Leaflet lit `window`
 * au chargement).
 */
export function VisibilityMap({
  grid,
  points,
  keyword,
  className,
}: {
  grid: GoogleScanGrid;
  points: GoogleGridPoint[];
  keyword: string;
  /** Hauteur du cadre (classes utilitaires) : la même que le squelette de chargement */
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!container.current || map.current) return;
    const m = L.map(container.current, { scrollWheelZoom: false, attributionControl: true, zoomControl: false, zoomSnap: 0.25 });
    L.control.zoom({ position: "topright", zoomInTitle: "Zoomer", zoomOutTitle: "Dézoomer" }).addTo(m);
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 18 }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const group = layer.current;
    if (!m || !group) return;
    const bounds = L.latLngBounds(points.length > 0 ? points.map((p) => [p.lat, p.lng] as [number, number]) : [[grid.center.lat, grid.center.lng]]);
    m.fitBounds(bounds.pad(0.1), { animate: false });

    // Première apparition animée (onde depuis le cabinet) ; les redessins au zoom sont immédiats
    let animate = true;
    const render = () => {
      group.clearLayers();
      // Un peu moins que l'écart entre voisins : les pastilles ne se touchent pas, le cerne du cabinet a sa place
      const size = Math.round(Math.max(DOT.min, Math.min(DOT.max, nearestSpacingPx(m, points) * 0.86)));
      points.forEach((point, index) => {
        const home = isHome(point, grid);
        // Du cabinet vers l'extérieur : quatre temps sur le rayon du relevé
        const ring = Math.min(4, Math.round((distanceKm(point, grid.center) / Math.max(grid.radiusKm, 0.1)) * 4));
        const delay = animate ? ring * RING_DELAY_MS + (index % 3) * 30 : 0;
        const icon = L.divIcon({ html: markerHtml(point, delay, size, home), className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
        const place = point.missing ? "Emplacement sans réponse" : point.rank === null ? "Au-delà de la 20e place" : `${rankOrdinal(point.rank)} place`;
        // Les meilleures places passent au-dessus de leurs voisines, le cabinet au-dessus de tout
        const order = home ? 2000 : point.missing || point.rank === null ? 0 : 1000 - point.rank * 10;
        L.marker([point.lat, point.lng], { icon, keyboard: false, alt: home ? `Votre cabinet : ${place}` : place, riseOnHover: true, zIndexOffset: order })
          .bindTooltip(tooltipFor(point, home), { className: "vm-tip", direction: "auto", offset: [size / 2 + 8, 0], opacity: 1 })
          .addTo(group);
      });
      animate = false;
    };
    render();
    m.on("zoomend", render);
    return () => {
      m.off("zoomend", render);
    };
  }, [grid, points]);

  return (
    <div
      ref={container}
      role="region"
      aria-label={`Carte de visibilité pour « ${keyword} » : ${points.length} emplacements sur ${grid.radiusKm} km autour du cabinet`}
      className={clsx(
        // `isolate` : les calques de Leaflet (z-index jusqu'à 1000) restent sous les barres collantes et les fenêtres du studio
        "vm-map isolate w-full overflow-hidden bg-ds-ink-100",
        ZOOM_CONTROL,
        className,
      )}
    />
  );
}
