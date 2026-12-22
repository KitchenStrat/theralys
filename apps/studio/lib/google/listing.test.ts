import { describe, expect, it } from "vitest";
import type { GoogleCompetitor } from "@theralys/shared";
import { competitorStanding, googleListingUrl, oneDecimal, placesLabel, safeGoogleImage } from "./listing";

describe("safeGoogleImage", () => {
  it("garde une photo HTTPS hébergée par Google", () => {
    expect(safeGoogleImage("https://lh5.googleusercontent.com/p/AF1Qip=w408-h306")).toBe("https://lh5.googleusercontent.com/p/AF1Qip=w408-h306");
    expect(safeGoogleImage("https://streetviewpixels-pa.googleapis.com/x")).toBeNull();
    expect(safeGoogleImage("https://lh3.ggpht.com/p/abc")).toBe("https://lh3.ggpht.com/p/abc");
  });

  it("écarte toute autre origine, le HTTP simple et les adresses invalides", () => {
    expect(safeGoogleImage("https://evil.example/photo.jpg")).toBeNull();
    expect(safeGoogleImage("https://googleusercontent.com.evil.example/p.jpg")).toBeNull();
    expect(safeGoogleImage("http://lh5.googleusercontent.com/p/x")).toBeNull();
    expect(safeGoogleImage("javascript:alert(1)")).toBeNull();
    expect(safeGoogleImage("pas une adresse")).toBeNull();
    expect(safeGoogleImage(null)).toBeNull();
    expect(safeGoogleImage(undefined)).toBeNull();
  });
});

describe("googleListingUrl", () => {
  it("construit le lien Google Maps de la fiche, nom et identifiant encodés", () => {
    expect(googleListingUrl("Cabinet Équilibre & Sérénité", "ChIJabc_123-x")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Cabinet%20%C3%89quilibre%20%26%20S%C3%A9r%C3%A9nit%C3%A9&query_place_id=ChIJabc_123-x",
    );
  });

  it("pas de lien sans identifiant réel (fiche de démonstration, identifiant douteux)", () => {
    expect(googleListingUrl("Votre cabinet", "mock-own")).toBeNull();
    expect(googleListingUrl("Votre cabinet", null)).toBeNull();
    expect(googleListingUrl("Votre cabinet", "id avec espace")).toBeNull();
    expect(googleListingUrl("Votre cabinet", "x&y=1")).toBeNull();
  });
});

describe("libellés", () => {
  const base: GoogleCompetitor = { cid: "c", placeId: null, title: "A", rating: 5, votes: 78, category: "Ostéopathe", totalPhotos: 4, isClaimed: true, appearances: 1, avgRank: 2 };

  it("nombres à la française et accords", () => {
    expect(oneDecimal(19.25)).toBe("19,3");
    expect(oneDecimal(5)).toBe("5,0");
    expect(placesLabel(1)).toBe("1 emplacement");
    expect(placesLabel(12)).toBe("12 emplacements");
    expect(placesLabel(0)).toBe("0 emplacement");
  });

  it("relevé en cercles : rang moyen sur tous les emplacements, puis les podiums", () => {
    expect(competitorStanding({ ...base, meanRank: 19.2, found: 3 })).toBe("Rang moyen 19,2 · Top 3 sur 1 emplacement");
    expect(competitorStanding({ ...base, meanRank: 20.6, found: 1, appearances: 0, avgRank: null })).toBe("Rang moyen 20,6 · Top 3 sur 0 emplacement");
  });

  it("relevé plus ancien : les podiums et la place moyenne dans le podium", () => {
    expect(competitorStanding({ ...base, appearances: 12, avgRank: 2.1 })).toBe("Top 3 sur 12 emplacements · place moyenne 2,1");
  });
});
