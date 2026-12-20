import type { SiteCabinet, SiteTheme } from "@theralys/shared";

/**
 * Cabinets supplémentaires saisis dans les paramètres du studio
 * (praticiens multi-cabinets) : seuls ceux qui ont un nom et une adresse
 * sont affichés (hero, section Contact, pied de page).
 */
export function visibleCabinets(theme: Pick<SiteTheme, "cabinets">): SiteCabinet[] {
  return (theme.cabinets ?? []).filter((c) => c.name.trim() && c.address.trim());
}

/** « 12 rue des Lices, 81000 Albi » — sans la partie ville si elle est vide. */
export function cabinetAddressLine(cabinet: SiteCabinet): string {
  const cityPart = `${cabinet.postalCode} ${cabinet.city}`.trim();
  return cityPart ? `${cabinet.address}, ${cityPart}` : cabinet.address;
}

/** Lien Google Maps construit sur le nom et l'adresse du cabinet. */
export function cabinetMapsUrl(cabinet: SiteCabinet): string {
  const query = [cabinet.name, cabinet.address, `${cabinet.postalCode} ${cabinet.city}`.trim()]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Ville lue dans une adresse française : « 12 rue des Lices, 81000 Albi, France » → « Albi ». */
export function cityOfAddress(address: string | null | undefined): string | null {
  const city = address?.match(/\b\d{5}\s+([^,]+)/)?.[1]?.trim();
  return city || null;
}

/**
 * Un lieu d'exercice du bas de page (section Contact et pied de page) : la
 * fiche Google reliée — ou, à défaut, l'adresse saisie dans la section
 * Contact —, puis les cabinets supplémentaires.
 */
export type SitePlace = {
  /** Libellé de l'onglet : « Cabinet · Albi », ou le nom du cabinet quand deux lieux partagent la ville */
  tab: string;
  /** Titre de la fiche : la ville, sinon le nom */
  title: string;
  name: string;
  address: string | null;
  /** Itinéraire (Google Maps) */
  mapsUrl: string | null;
  /** Recherche de la carte intégrée */
  mapQuery: string | null;
  photoUrl: string | null;
  /** Photo servie par Google : chargée sans référent */
  googlePhoto: boolean;
};

export function sitePlaces(input: {
  siteName: string;
  theme: Pick<SiteTheme, "cabinets">;
  googleName?: string | null;
  googleAddress?: string | null;
  googlePlaceId?: string | null;
  googlePhotoUrl?: string | null;
  /** Adresse de la section Contact (sans fiche Google) */
  contactAddress?: string | null;
  /** Ville du praticien : repli quand l'adresse n'en donne pas */
  city?: string | null;
}): SitePlace[] {
  const extras = visibleCabinets(input.theme);
  const places: (Omit<SitePlace, "tab" | "title"> & { city: string | null })[] = [];

  const mainAddress = input.googleAddress?.trim() || input.contactAddress?.trim() || null;
  // Sans aucune adresse ni cabinet, il reste une fiche : celle des boutons de rendez-vous
  if (mainAddress || extras.length === 0) {
    const name = input.googleName?.trim() || input.siteName;
    const query = mainAddress ? `${name}, ${mainAddress}` : null;
    places.push({
      name,
      address: mainAddress,
      mapsUrl: query
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}${
            input.googlePlaceId ? `&query_place_id=${encodeURIComponent(input.googlePlaceId)}` : ""
          }`
        : null,
      mapQuery: query,
      photoUrl: input.googlePhotoUrl?.trim() || null,
      googlePhoto: true,
      city: cityOfAddress(mainAddress) ?? (input.city?.trim() || null),
    });
  }
  for (const cabinet of extras) {
    const address = cabinetAddressLine(cabinet);
    places.push({
      name: cabinet.name.trim(),
      address,
      mapsUrl: cabinetMapsUrl(cabinet),
      mapQuery: `${cabinet.name.trim()}, ${address}`,
      photoUrl: cabinet.photoUrl?.trim() || null,
      googlePhoto: false,
      city: cabinet.city.trim() || cityOfAddress(address),
    });
  }

  const sameCity = (city: string) => places.filter((p) => p.city?.toLowerCase() === city.toLowerCase()).length;
  return places.map(({ city, ...place }) => ({
    ...place,
    tab: city && sameCity(city) === 1 ? `Cabinet · ${city}` : place.name,
    title: city ?? place.name,
  }));
}
