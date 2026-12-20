import { describe, expect, it } from "vitest";
import { cityOfAddress, sitePlaces } from "./cabinets";

describe("cityOfAddress", () => {
  it("lit la ville après le code postal", () => {
    expect(cityOfAddress("12 rue des Lices, 81000 Albi, France")).toBe("Albi");
    expect(cityOfAddress("3 place du Marché, 14550 Blainville-sur-Orne")).toBe("Blainville-sur-Orne");
  });

  it("ne devine rien sans code postal", () => {
    expect(cityOfAddress("12 rue des Lices")).toBeNull();
    expect(cityOfAddress(null)).toBeNull();
    expect(cityOfAddress("")).toBeNull();
  });
});

describe("sitePlaces", () => {
  const cabinets = [
    { name: "Cabinet du Parc", address: "5 avenue du Parc", postalCode: "14100", city: "Lisieux" },
    { name: "Maison de santé", address: "2 rue Haute", postalCode: "14123", city: "Cormelles-le-Royal" },
  ];

  it("met la fiche Google en premier, puis les cabinets, avec un onglet par ville", () => {
    const places = sitePlaces({
      siteName: "Claire Dupont",
      theme: { cabinets },
      googleName: "Claire Dupont Sophrologue",
      googleAddress: "12 rue des Lices, 81000 Albi, France",
      googlePlaceId: "place-1",
      googlePhotoUrl: "https://exemple.test/photo.jpg",
    });
    expect(places.map((p) => p.tab)).toEqual(["Cabinet · Albi", "Cabinet · Lisieux", "Cabinet · Cormelles-le-Royal"]);
    expect(places.map((p) => p.title)).toEqual(["Albi", "Lisieux", "Cormelles-le-Royal"]);
    expect(places[0]).toMatchObject({ name: "Claire Dupont Sophrologue", googlePhoto: true, photoUrl: "https://exemple.test/photo.jpg" });
    expect(places[0]!.mapsUrl).toContain("query_place_id=place-1");
    expect(places[1]).toMatchObject({ name: "Cabinet du Parc", address: "5 avenue du Parc, 14100 Lisieux", googlePhoto: false, photoUrl: null });
    expect(places[1]!.mapQuery).toBe("Cabinet du Parc, 5 avenue du Parc, 14100 Lisieux");
  });

  it("nomme l'onglet d'après le cabinet quand deux lieux partagent la ville", () => {
    const places = sitePlaces({
      siteName: "Claire Dupont",
      theme: { cabinets: [{ name: "Cabinet des Lices", address: "40 rue des Lices", postalCode: "81000", city: "Albi" }] },
      googleAddress: "12 rue des Lices, 81000 Albi",
    });
    expect(places.map((p) => p.tab)).toEqual(["Claire Dupont", "Cabinet des Lices"]);
    expect(places.map((p) => p.title)).toEqual(["Albi", "Albi"]);
  });

  it("se rabat sur l'adresse du contact, puis sur la ville du praticien", () => {
    const withContact = sitePlaces({ siteName: "Claire Dupont", theme: {}, contactAddress: "12 rue des Lices", city: "Albi" });
    expect(withContact).toHaveLength(1);
    expect(withContact[0]).toMatchObject({ title: "Albi", address: "12 rue des Lices", tab: "Cabinet · Albi" });
    expect(withContact[0]!.mapsUrl).not.toContain("query_place_id");
  });

  it("garde une fiche sans adresse quand le site n'a aucun lieu", () => {
    const places = sitePlaces({ siteName: "Claire Dupont", theme: {} });
    expect(places).toEqual([
      { tab: "Claire Dupont", title: "Claire Dupont", name: "Claire Dupont", address: null, mapsUrl: null, mapQuery: null, photoUrl: null, googlePhoto: true },
    ]);
  });

  it("n'ajoute pas de fiche principale vide quand seuls des cabinets sont saisis", () => {
    const places = sitePlaces({ siteName: "Claire Dupont", theme: { cabinets }, city: "Albi" });
    expect(places.map((p) => p.name)).toEqual(["Cabinet du Parc", "Maison de santé"]);
  });

  it("ignore les cabinets incomplets", () => {
    const places = sitePlaces({
      siteName: "Claire Dupont",
      theme: { cabinets: [{ name: "", address: "5 avenue du Parc", postalCode: "14100", city: "Lisieux" }] },
      googleAddress: "12 rue des Lices, 81000 Albi",
    });
    expect(places).toHaveLength(1);
  });
});
