import { describe, expect, it } from "vitest";
import type { GoogleCompetitor } from "@theralys/shared";
import { competitorStanding, googleImages, googleListingUrl, oneDecimal, placesLabel, safeGoogleImage } from "./listing";

describe("safeGoogleImage", () => {
  it("garde une photo HTTPS hébergée par Google", () => {
    expect(safeGoogleImage("https://lh5.googleusercontent.com/p/AF1Qip=w408-h306")).toBe("https://lh5.googleusercontent.com/p/AF1Qip=w408-h306");
    expect(safeGoogleImage("https://lh3.ggpht.com/p/abc")).toBe("https://lh3.ggpht.com/p/abc");
    expect(safeGoogleImage("https://lh3.googleusercontent.com/place-photos/AJnk2c=s1600-w400")).toBe("https://lh3.googleusercontent.com/place-photos/AJnk2c=s1600-w400");
  });

  it("garde la vignette Street View d'une fiche sans photo à elle (cet hôte précis seulement)", () => {
    const thumbnail = "https://streetviewpixels-pa.googleapis.com/v1/thumbnail?panoid=abc&w=408&h=240";
    expect(safeGoogleImage(thumbnail)).toBe(thumbnail);
    expect(safeGoogleImage("https://autre.googleapis.com/v1/thumbnail?panoid=abc")).toBeNull();
    expect(safeGoogleImage("https://storage.googleapis.com/seau/photo.jpg")).toBeNull();
  });

  it("garde l'image embarquée d'une fiche de démonstration, jamais un autre document embarqué", () => {
    const svg = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>";
    expect(safeGoogleImage(svg)).toBe(svg);
    expect(safeGoogleImage("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(safeGoogleImage("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeGoogleImage("data:application/pdf;base64,AAAA")).toBeNull();
  });

  it("plusieurs sources : les photos utilisables, dans l'ordre, sans doublon", () => {
    const a = "https://lh5.googleusercontent.com/p/a";
    const b = "https://lh3.googleusercontent.com/place-photos/b";
    expect(googleImages([undefined, a, null, "https://evil.example/x.jpg", b, a])).toEqual([a, b]);
    expect(googleImages([null, undefined])).toEqual([]);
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
