/**
 * Fiches Google affichées dans l'analyse de visibilité (la vôtre et celles des
 * concurrents) : photo, lien vers la fiche et libellés. Fonctions pures,
 * testées — les adresses viennent d'un tiers et sont filtrées ici avant d'être
 * rendues.
 */

import { isMockPlaceId, type GoogleCompetitor, type GoogleZoneLevel } from "@theralys/shared";

/** Hôtes d'images Google acceptés (et leurs sous-domaines). */
const IMAGE_HOSTS = ["googleusercontent.com", "ggpht.com", "gstatic.com", "google.com"] as const;

/** Photo d'une fiche : une adresse HTTPS hébergée par Google, sinon null (jamais une autre origine). */
export function safeGoogleImage(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return parsed.protocol === "https:" && IMAGE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`)) ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Lien vers la fiche dans Google Maps (format documenté des « Maps URLs » :
 * recherche par nom, précisée par l'identifiant de la fiche). Null sans
 * identifiant réel : une fiche de démonstration n'existe pas chez Google.
 */
export function googleListingUrl(name: string, placeId: string | null | undefined): string | null {
  if (!placeId || isMockPlaceId(placeId) || !/^[A-Za-z0-9_-]{3,200}$/.test(placeId)) return null;
  const query = name.trim() === "" ? "fiche" : name.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}&query_place_id=${encodeURIComponent(placeId)}`;
}

/** « 19,3 », « 5,0 » : un chiffre après la virgule, à la française. */
export function oneDecimal(value: number): string {
  return value.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** « 1 emplacement », « 12 emplacements ». */
export function placesLabel(count: number): string {
  return `${count} emplacement${count > 1 ? "s" : ""}`;
}

/**
 * Ce que le relevé dit d'un concurrent, en une ligne. Relevé en cercles :
 * son rang moyen sur tous les emplacements et ses podiums. Relevé plus
 * ancien (podium seul) : ses podiums et sa place moyenne dans le podium.
 */
export function competitorStanding(competitor: GoogleCompetitor): string {
  if (competitor.meanRank !== undefined) {
    return `Rang moyen ${oneDecimal(competitor.meanRank)} · Top 3 sur ${placesLabel(competitor.appearances)}`;
  }
  const average = competitor.avgRank === null ? "" : ` · place moyenne ${oneDecimal(competitor.avgRank)}`;
  return `Top 3 sur ${placesLabel(competitor.appearances)}${average}`;
}

export const ZONE_LEVEL_LABELS: Record<GoogleZoneLevel, string> = { faible: "Faible", moyenne: "Moyenne", elevee: "Élevée" };
