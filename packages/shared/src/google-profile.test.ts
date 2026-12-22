import { describe, expect, it } from "vitest";
import {
  GOOGLE_MONTHLY_BUDGET_USD,
  GOOGLE_RINGS,
  GOOGLE_SCAN_POINTS,
  auditGoogleProfile,
  benchmarkFrom,
  budgetRemainingUsd,
  captionToGoogleSummary,
  distanceKm,
  estimateScanCostUsd,
  findOwnListing,
  gridPoints,
  htmlToPlainText,
  isMockPlaceId,
  isDistinctiveTitle,
  ownListingImage,
  podiumCompetitors,
  rankCompetitors,
  rankTone,
  ringPoints,
  scanMeanRank,
  summarizeScan,
  usageMonthKey,
  zoneDifficulty,
  type GoogleMapsListing,
  type GoogleProfileSnapshot,
} from "./google-profile";

const center = { lat: 43.9289, lng: 2.1464 };

describe("grille de visibilité", () => {
  it("7×7 points centrés, le point central est le cabinet, ±5 km aux coins", () => {
    const points = gridPoints(center, 5);
    expect(points).toHaveLength(49);
    expect(points[24]).toEqual(center);
    expect(distanceKm(center, points[0]!)).toBeCloseTo(Math.sqrt(50), 0);
    expect(points[0]!.lat).toBeGreaterThan(center.lat);
    expect(points[0]!.lng).toBeLessThan(center.lng);
    expect(points[48]!.lat).toBeLessThan(center.lat);
  });

  it("relevé en cercles : le cabinet d'abord, puis 6, 8, 10 et 12 emplacements, du plus proche au plus lointain", () => {
    const points = ringPoints(center, 5);
    expect(points).toHaveLength(37);
    expect(GOOGLE_SCAN_POINTS).toBe(37);
    expect(points[0]).toEqual(center);
    const distances = points.map((point) => distanceKm(center, point));
    let index = 1;
    GOOGLE_RINGS.counts.forEach((count, ring) => {
      for (const distance of distances.slice(index, index + count)) expect(distance).toBeCloseTo(5 * GOOGLE_RINGS.radii[ring]!, 1);
      index += count;
    });
    // Le cercle le plus large est au rayon demandé (à quelques mètres près : la Terre n'est pas plate)
    expect(Math.max(...distances)).toBeCloseTo(5, 1);
    // Premier cercle : il commence plein nord
    expect(points[1]!.lat).toBeGreaterThan(center.lat);
    expect(points[1]!.lng).toBeCloseTo(center.lng, 6);
    // Deuxième cercle : décalé d'un demi-pas, son premier emplacement penche à l'est
    expect(points[7]!.lng).toBeGreaterThan(center.lng);
    // Aucun emplacement en double
    expect(new Set(points.map((point) => `${point.lat},${point.lng}`)).size).toBe(37);
  });

  it("coût estimé d'un relevé ≈ 0,07 $ (37 emplacements) ; budget restant jamais négatif", () => {
    expect(estimateScanCostUsd()).toBeCloseTo(0.074, 3);
    expect(estimateScanCostUsd(49)).toBeCloseTo(0.098, 3);
    expect(budgetRemainingUsd(4.95)).toBeCloseTo(0.05, 4);
    expect(budgetRemainingUsd(7)).toBe(0);
    expect(GOOGLE_MONTHLY_BUDGET_USD).toBe(5);
    expect(usageMonthKey(new Date("2026-10-26T23:30:00Z"))).toBe("2026-10");
  });

  it("résumé : part de visibilité, top 3, rang moyen", () => {
    const points = [1, 2, 3, 8, 15, null].map((rank, i) => ({ lat: i, lng: i, rank, top: [] }));
    const summary = summarizeScan(points);
    expect(summary).toMatchObject({ found: 5, total: 6, top3: 3, top10: 4 });
    expect(summary.missing).toBeUndefined();
    expect(summary.avgRank).toBe(5.8);
    expect(summary.visibility).toBe(Math.round(((20 + 19 + 18 + 13 + 6) / 20 / 6) * 100));
    expect(rankTone(2)).toBe("top");
    expect(rankTone(9)).toBe("good");
    expect(rankTone(14)).toBe("weak");
    expect(rankTone(null)).toBe("none");
  });

  it("rang moyen sur tous les emplacements connus : 21 là où la fiche est absente des 20 premiers", () => {
    const points = [1, 8, null, null].map((rank, i) => ({ lat: i, lng: i, rank, top: [] }));
    expect(scanMeanRank(points)).toBe(12.8);
    expect(scanMeanRank([...points, { lat: 9, lng: 9, rank: null, top: [], missing: true }])).toBe(12.8);
    expect(scanMeanRank([{ lat: 0, lng: 0, rank: null, top: [], missing: true }])).toBeNull();
    expect(scanMeanRank([])).toBeNull();
  });

  it("points en échec (missing) : comptés à part, hors du total et de la visibilité", () => {
    const points = [
      { lat: 0, lng: 0, rank: 1, top: [] },
      { lat: 1, lng: 1, rank: null, top: [] },
      { lat: 2, lng: 2, rank: null, top: [], missing: true },
      { lat: 3, lng: 3, rank: null, top: [], missing: true },
    ];
    const summary = summarizeScan(points);
    expect(summary).toEqual({ found: 1, total: 2, avgRank: 1, top3: 1, top10: 1, visibility: 50, missing: 2 });
    expect(summarizeScan([{ lat: 0, lng: 0, rank: null, top: [], missing: true }])).toEqual({
      found: 0, total: 0, avgRank: null, top3: 0, top10: 0, visibility: 0, missing: 1,
    });
  });
});

const listing = (rank: number, title: string, cid: string, votes = 10): GoogleMapsListing => ({
  rank,
  title,
  placeId: null,
  cid,
  rating: 4.8,
  votes,
  category: "Sophrologue",
  totalPhotos: 12,
  isClaimed: true,
});

describe("concurrents", () => {
  it("le cabinet est reconnu par cid, place_id puis titre normalisé", () => {
    const l = [listing(1, "Cabinet Équilibre", "c1"), listing(2, "Claire Dupont — Sophrologue", "c2")];
    expect(findOwnListing(l, { cid: "c2" })?.rank).toBe(2);
    expect(findOwnListing(l, { title: "claire dupont" })?.rank).toBe(2);
    expect(findOwnListing(l, { title: "Inconnu" })).toBeNull();
  });

  it("titre : égalité normalisée toujours, inclusion seulement avec deux mots significatifs", () => {
    const l = [listing(1, "Pause Zen Thérapies", "c1"), listing(2, "Zen", "c2"), listing(3, "Espace Respire — Albi", "c3")];
    // Un seul mot : égalité stricte uniquement (pas d'attribution par inclusion)
    expect(findOwnListing(l, { title: "Zen" })?.rank).toBe(2);
    expect(findOwnListing([l[0]!], { title: "Zen" })).toBeNull();
    expect(findOwnListing(l, { title: "Le Zen" })).toBeNull();
    // Deux mots de ≥ 3 lettres : inclusion acceptée
    expect(findOwnListing(l, { title: "Espace Respire" })?.rank).toBe(3);
    expect(findOwnListing(l, { title: "Pause zen" })?.rank).toBe(1);
    expect(isDistinctiveTitle("le zen")).toBe(false);
    expect(isDistinctiveTitle("claire dupont")).toBe(true);
    expect(isDistinctiveTitle("")).toBe(false);
  });

  it("classe toutes les fiches rencontrées, hors le cabinet, de la mieux placée à la moins bien placée", () => {
    const own = { cid: "own" };
    const p1 = [listing(1, "A", "a", 40), listing(2, "Moi", "own"), listing(3, "B", "b", 20), listing(4, "C", "c")];
    const p2 = [listing(1, "B", "b", 20), listing(2, "A", "a", 40), listing(3, "C", "c", 5), listing(9, "D", "d", 3)];
    const competitors = rankCompetitors([p1, null, p2], own);
    expect(competitors.map((c) => c.title)).toEqual(["A", "B", "C", "D"]);
    // A : 1re puis 2e sur les deux emplacements connus (le point en échec ne compte pas)
    expect(competitors[0]).toMatchObject({ appearances: 2, avgRank: 1.5, found: 2, meanRank: 1.5 });
    expect(competitors[1]).toMatchObject({ appearances: 2, avgRank: 2, found: 2, meanRank: 2 });
    // C : 4e puis 3e — un seul podium
    expect(competitors[2]).toMatchObject({ appearances: 1, avgRank: 3, found: 2, meanRank: 3.5 });
    // D : 9e sur un emplacement, absente de l'autre (comptée 21) — aucun podium
    expect(competitors[3]).toMatchObject({ appearances: 0, avgRank: null, found: 1, meanRank: 15 });
    expect(rankCompetitors([p1, null, p2], own, 2).map((c) => c.title)).toEqual(["A", "B"]);
    expect(rankCompetitors([null, null], own)).toEqual([]);
  });

  it("adresse et photo : la première rencontrée est gardée, une fiche répétée ne compte qu'une fois", () => {
    const bare = listing(2, "A", "a", 40);
    const full = { ...listing(1, "A", "a", 40), address: "3 rue Haute, 81000 Albi", image: "https://lh5.googleusercontent.com/p/x" };
    const [a] = rankCompetitors([[bare, { ...bare, rank: 5 }], [full]], {});
    expect(a).toMatchObject({ address: "3 rue Haute, 81000 Albi", image: "https://lh5.googleusercontent.com/p/x", found: 2, meanRank: 1.5 });
  });

  it("photo de la fiche du cabinet : la première rencontrée là où elle apparaît dans le relevé", () => {
    const own = { cid: "own" };
    const photo = "https://lh5.googleusercontent.com/p/ma-fiche";
    const without = [listing(1, "A", "a"), listing(2, "Moi", "own")];
    const withPhoto = [listing(1, "A", "a"), { ...listing(4, "Moi", "own"), image: photo }];
    expect(ownListingImage([without, null, withPhoto], own)).toBe(photo);
    // La photo d'un concurrent n'est jamais prise pour celle du cabinet
    expect(ownListingImage([[{ ...listing(1, "A", "a"), image: "https://lh5.googleusercontent.com/p/autre" }, listing(2, "Moi", "own")]], own)).toBeNull();
    expect(ownListingImage([[listing(1, "A", "a")], null], own)).toBeNull();
    expect(ownListingImage([], own)).toBeNull();
  });

  it("podium : seules les fiches qui tiennent une des 3 premières places, les plus présentes d'abord", () => {
    const own = { cid: "own" };
    const p1 = [listing(1, "A", "a", 40), listing(2, "Moi", "own"), listing(3, "B", "b", 20), listing(4, "C", "c")];
    const p2 = [listing(1, "B", "b", 20), listing(2, "A", "a", 40), listing(3, "C", "c", 5), listing(9, "D", "d", 3)];
    const podium = podiumCompetitors(rankCompetitors([p1, null, p2], own));
    expect(podium.map((c) => c.title)).toEqual(["A", "B", "C"]);
    expect(benchmarkFrom(podium).medianVotes).toBe(20);
    expect(podiumCompetitors(podium, 2).map((c) => c.title)).toEqual(["A", "B"]);
    // Un relevé plus ancien ne porte que son podium : il ressort tel quel
    const older = [{ ...listing(1, "X", "x", 12), placeId: null, appearances: 5, avgRank: 1.4 }];
    expect(podiumCompetitors(older)).toEqual(older);
  });

  it("difficulté de la zone : les avis des fiches du podium, pondérés par les podiums tenus", () => {
    const fiche = (votes: number | null, appearances: number) => ({ ...listing(1, `F${votes}`, `f${votes}-${appearances}`, votes ?? 0), votes, placeId: null, appearances, avgRank: appearances > 0 ? 2 : null });
    // 78 avis sur 3 podiums, 12 avis sur 1 podium : médiane 78
    expect(zoneDifficulty([fiche(78, 3), fiche(12, 1)])).toMatchObject({ level: "elevee", medianVotes: 78 });
    expect(zoneDifficulty([fiche(25, 2), fiche(40, 2)])).toMatchObject({ level: "moyenne", medianVotes: 33 });
    expect(zoneDifficulty([fiche(8, 4), fiche(300, 0)])).toMatchObject({ level: "faible", medianVotes: 8 });
    // Jauge : un tiers par niveau, jamais vide, jamais au-delà de 100
    expect(zoneDifficulty([fiche(60, 1)])!.score).toBe(67);
    expect(zoneDifficulty([fiche(20, 1)])!.score).toBe(33);
    expect(zoneDifficulty([fiche(0, 1)])!.score).toBe(6);
    expect(zoneDifficulty([fiche(900, 1)])!.score).toBe(100);
    // Sans fiche de podium au nombre d'avis connu : pas de difficulté affichée
    expect(zoneDifficulty([fiche(null, 2), fiche(50, 0)])).toBeNull();
    expect(zoneDifficulty([])).toBeNull();
  });
});

const snapshot: GoogleProfileSnapshot = {
  source: "dataforseo",
  fetchedAt: "2026-10-26T10:00:00Z",
  placeId: "p",
  cid: "c",
  title: "Claire Dupont Sophrologue",
  description: "x".repeat(300),
  category: "Sophrologue",
  additionalCategories: ["Praticien bien-être"],
  address: "12 rue des Lilas, Albi",
  phone: "05 63 00 00 00",
  website: "https://claire-dupont.harmony-web.fr",
  isClaimed: true,
  rating: 4.9,
  votes: 40,
  ratingDistribution: null,
  totalPhotos: 15,
  hasHours: true,
  hours: null,
  attributes: ["Sur rendez-vous", "Accès PMR", "Carte bancaire"],
  bookOnlineUrl: "https://rdv.example",
  mainImage: null,
  location: center,
};
const now = new Date("2026-10-26T12:00:00Z");

describe("audit déterministe", () => {
  it("fiche complète → score 100, grade A, aucune action", () => {
    const audit = auditGoogleProfile({
      snapshot,
      benchmark: null,
      reviews: [{ rating: 5, reviewedAt: "2026-10-01", ownerReply: "Merci" }],
      reviewsHaveOwnerReplies: true,
      site: { url: "https://claire-dupont.harmony-web.fr", hasBookingUrl: true },
      now,
    });
    expect(audit.score).toBe(100);
    expect(audit.grade).toBe("A");
    expect(audit.actions).toEqual([]);
    expect(audit.checks.every((c) => c.status === "ok")).toBe(true);
  });

  it("fiche pauvre → actions triées par impact, contrôles inconnus hors calcul", () => {
    const audit = auditGoogleProfile({
      snapshot: {
        ...snapshot,
        source: "places",
        description: null,
        phone: null,
        website: "https://doctolib.fr/x",
        isClaimed: null,
        totalPhotos: 2,
        hasHours: false,
        additionalCategories: [],
        votes: 4,
        rating: 4.2,
        bookOnlineUrl: null,
        attributes: [],
      },
      benchmark: benchmarkFrom([{ ...listing(1, "A", "a", 60), placeId: null, appearances: 3, avgRank: 1 }]),
      reviews: [],
      reviewsHaveOwnerReplies: false,
      site: { url: "https://claire-dupont.harmony-web.fr", hasBookingUrl: false },
      now,
    });
    expect(audit.score).toBeLessThan(50);
    expect(audit.grade).toBe("D");
    expect(audit.checks.find((c) => c.id === "claimed")?.status).toBe("unknown");
    expect(audit.checks.find((c) => c.id === "description")?.status).toBe("unknown");
    expect(audit.checks.find((c) => c.id === "attributes")?.status).toBe("unknown");
    expect(audit.checks.find((c) => c.id === "website")?.status).toBe("warn");
    const ids = audit.actions.map((a) => a.id);
    expect(ids.slice(0, 4)).toEqual(expect.arrayContaining(["add-phone", "add-hours", "get-reviews", "link-website"]));
    const impacts = audit.actions.map((a) => a.impact);
    const order = { fort: 0, moyen: 1, faible: 2 };
    expect(impacts.map((i) => order[i])).toEqual([...impacts.map((i) => order[i])].sort());
    expect(audit.actions.find((a) => a.id === "get-reviews")?.title).toBe("Obtenez 56 avis de plus");
  });

  it("site web de la fiche — site hébergé : comparé à l'adresse hébergée, textes « votre site Harmony », adresse recommandée dans le plan d'action", () => {
    const base = { snapshot, benchmark: null, reviews: [], reviewsHaveOwnerReplies: false, now };
    const site = { url: "https://claire-dupont.harmony-web.fr", hasBookingUrl: true };
    const linked = auditGoogleProfile({ ...base, site });
    expect(linked.checks.find((c) => c.id === "website")).toEqual({ id: "website", label: "Site web", status: "ok", points: 8, maxPoints: 8, detail: "Lien vers votre site Harmony (claire-dupont.harmony-web.fr)." });
    expect(linked.actions.some((a) => a.id === "link-website")).toBe(false);
    const elsewhere = auditGoogleProfile({ ...base, snapshot: { ...snapshot, website: "https://www.cabinet-dupont.fr/" }, site });
    expect(elsewhere.checks.find((c) => c.id === "website")).toMatchObject({ status: "warn", points: 5, detail: "Lien vers cabinet-dupont.fr, pas vers votre site Harmony." });
    expect(elsewhere.actions.find((a) => a.id === "link-website")).toEqual({
      id: "link-website",
      title: "Reliez la fiche à votre site Harmony",
      why: "Le lien envoie les visiteurs Google vers vos pages de spécialité et votre prise de rendez-vous.",
      how: "Fiche → Modifier le profil → Site web : https://claire-dupont.harmony-web.fr",
      impact: "fort",
      effort: "5 min",
    });
    // Drapeau à faux : comme absent
    expect(auditGoogleProfile({ ...base, site: { ...site, external: false } })).toEqual(linked);
  });

  it("site web de la fiche — site du client comme référence : comparé à son adresse, textes neutres « votre site », son adresse recommandée", () => {
    const base = { benchmark: null, reviews: [], reviewsHaveOwnerReplies: false, now };
    const site = { url: "https://www.cabinet-dupont.fr", hasBookingUrl: true, external: true };
    // La fiche pointe encore vers le site hébergé : ce n'est plus le bon site
    const hostedLink = auditGoogleProfile({ ...base, snapshot, site });
    expect(hostedLink.checks.find((c) => c.id === "website")).toMatchObject({ status: "warn", points: 5, detail: "Lien vers claire-dupont.harmony-web.fr, pas vers votre site." });
    const action = hostedLink.actions.find((a) => a.id === "link-website")!;
    expect(action.title).toBe("Reliez la fiche à votre site");
    expect(action.how).toBe("Fiche → Modifier le profil → Site web : https://www.cabinet-dupont.fr");
    // La fiche pointe vers le site du client (avec ou sans « www », page intérieure comprise) : acquis
    for (const website of ["https://www.cabinet-dupont.fr", "https://cabinet-dupont.fr/", "http://cabinet-dupont.fr/contact"]) {
      const own = auditGoogleProfile({ ...base, snapshot: { ...snapshot, website }, site });
      expect(own.checks.find((c) => c.id === "website")).toMatchObject({ status: "ok", points: 8, detail: "Lien vers votre site (cabinet-dupont.fr)." });
      expect(own.actions.some((a) => a.id === "link-website")).toBe(false);
    }
    // Aucun site sur la fiche : même détail que pour un site hébergé, action au libellé neutre
    const none = auditGoogleProfile({ ...base, snapshot: { ...snapshot, website: null }, site });
    expect(none.checks.find((c) => c.id === "website")).toMatchObject({ status: "missing", detail: "Aucun site web sur la fiche." });
    expect(none.actions.find((a) => a.id === "link-website")?.title).toBe("Reliez la fiche à votre site");
    // Jamais la marque pour le site du client, dans aucun texte de l'audit
    for (const audit of [hostedLink, none]) {
      expect(JSON.stringify([audit.checks, audit.actions])).not.toContain("Harmony");
    }
    // Le reste de l'audit ne dépend pas du site de référence
    const hosted = auditGoogleProfile({ ...base, snapshot: { ...snapshot, website: null }, site: { url: "https://claire-dupont.harmony-web.fr", hasBookingUrl: true } });
    expect(none.score).toBe(hosted.score);
    expect(none.checks.filter((c) => c.id !== "website")).toEqual(hosted.checks.filter((c) => c.id !== "website"));
  });

  it("un nom bourré de mots-clés est signalé", () => {
    const audit = auditGoogleProfile({
      snapshot: { ...snapshot, title: "Sophrologue Albi - Stress - Sommeil - Claire Dupont | Hypnose" },
      benchmark: null,
      reviews: [],
      reviewsHaveOwnerReplies: false,
      site: { url: "https://claire-dupont.harmony-web.fr", hasBookingUrl: true },
      now,
    });
    expect(audit.checks.find((c) => c.id === "title")?.status).toBe("warn");
    expect(audit.actions.some((a) => a.id === "clean-title")).toBe(true);
  });
});

describe("texte d'un post Google", () => {
  it("retire hashtags, ligne « bio » et borne la longueur", () => {
    const caption = "Un conseil simple.\n\nRespirez trois fois.\n\nPour prendre rendez-vous, le lien est dans ma bio.\n\n#Sophrologie #Albi #Bienetre";
    expect(captionToGoogleSummary(caption, "Pour prendre rendez-vous, le lien est dans ma bio.")).toBe(
      "Un conseil simple.\n\nRespirez trois fois.",
    );
    expect(captionToGoogleSummary("a".repeat(2000), "")).toHaveLength(1500);
  });
});

describe("isMockPlaceId", () => {
  it("reconnaît les identifiants du mock Places", () => {
    expect(isMockPlaceId("mock-jonathan-lespinasse-1")).toBe(true);
    expect(isMockPlaceId("ChIJN1t_tDeuEmsRUsoyG83frY4")).toBe(false);
    expect(isMockPlaceId(null)).toBe(false);
  });
});

describe("htmlToPlainText", () => {
  it("convertit les <br> de Google en sauts de ligne et retire les autres balises", () => {
    expect(htmlToPlainText("Merci pour votre retour.<br>Je suis ravi.<br><br>À bientôt &amp; merci 🙏")).toBe(
      "Merci pour votre retour.\nJe suis ravi.\n\nÀ bientôt & merci 🙏",
    );
    expect(htmlToPlainText("<p>Un</p><p>Deux</p>")).toBe("Un\n\nDeux");
    expect(htmlToPlainText("Texte <b>gras</b> &quot;cité&quot;")).toBe('Texte gras "cité"');
    expect(htmlToPlainText(null)).toBe("");
  });
});
