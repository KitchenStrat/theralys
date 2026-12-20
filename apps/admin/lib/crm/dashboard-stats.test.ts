import { describe, expect, it } from "vitest";
import { PLAN_COMPLETE, PLAN_SCALE, PLAN_SITE, planPrice } from "@theralys/db/plans";
import { lastMonths, monthKey, portfolioValue, signatureDate, summarizePortfolio, type PortfolioRow } from "./dashboard-stats";

const NOW = new Date("2026-12-20T10:00:00Z");
const site = planPrice(PLAN_SITE, "annual")!;
const scaleMonthly = planPrice(PLAN_SCALE, "monthly")!;
const complete = planPrice(PLAN_COMPLETE, "annual")!;

let serial = 0;
function row(overrides: Partial<PortfolioRow>): PortfolioRow {
  serial += 1;
  return { id: `fiche-${serial}`, name: `Client ${serial}`, ownerId: "julie", stage: "won", plan: null, billingPeriod: null, stageChangedAt: new Date("2026-12-05T09:00:00Z"), signedAt: null, lostReason: null, subscription: null, ...overrides };
}

describe("revenu mensuel d'un client", () => {
  it("vient de son abonnement quand la fiche est reliée à son site, quoi que dise la fiche", () => {
    expect(portfolioValue({ plan: PLAN_SITE, billingPeriod: "annual", subscription: { plan: PLAN_SCALE, billingPeriod: "monthly", status: "active" } })).toEqual({ monthly: scaleMonthly, source: "subscription" });
  });

  it("sinon de la formule et de la durée notées sur la fiche (annuel par défaut)", () => {
    expect(portfolioValue({ plan: PLAN_SITE, billingPeriod: null, subscription: null })).toEqual({ monthly: site, source: "contact" });
  });

  it("et vaut 0, signalé, tant que rien ne le dit", () => {
    expect(portfolioValue({ plan: null, billingPeriod: null, subscription: null })).toEqual({ monthly: 0, source: "missing" });
    expect(portfolioValue({ plan: "inconnue", billingPeriod: "annual", subscription: null })).toEqual({ monthly: 0, source: "missing" });
  });
});

describe("mois, vus de Paris", () => {
  it("un instant de fin de mois en temps universel tombe dans le mois suivant à Paris", () => {
    expect(monthKey(new Date("2026-11-30T23:30:00Z"))).toBe("2026-12");
    expect(monthKey(new Date("2026-11-30T22:30:00Z"))).toBe("2026-11");
  });

  it("les six derniers mois, du plus ancien au mois en cours, en passant l'année", () => {
    expect(lastMonths(new Date("2027-02-10T10:00:00Z"), 6).map((month) => month.key)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(lastMonths(NOW, 2).map((month) => month.label)).toEqual(["novembre 2026", "décembre 2026"]);
  });
});

describe("date de signature", () => {
  it("celle de l'historique ; sinon le dernier changement de case d'une fiche encore signée", () => {
    const moved = new Date("2026-12-05T09:00:00Z");
    const signed = new Date("2026-10-02T09:00:00Z");
    expect(signatureDate({ stage: "won", signedAt: signed, stageChangedAt: moved })).toBe(signed);
    expect(signatureDate({ stage: "won", signedAt: null, stageChangedAt: moved })).toBe(moved);
    // Une fiche résiliée sans trace de sa signature : la date de résiliation n'est pas celle de la signature
    expect(signatureDate({ stage: "churned", signedAt: null, stageChangedAt: moved })).toBeNull();
  });
});

describe("chiffres d'un portefeuille", () => {
  it("portefeuille vide : tout à zéro, pas de taux", () => {
    const stats = summarizePortfolio([], NOW);
    expect(stats).toMatchObject({ clients: 0, monthlyRevenue: 0, missingValue: 0, signedThisMonth: 0, churned: 0, churnedRevenue: 0, churnRate: null });
    expect(stats.months).toHaveLength(6);
    expect(stats.months.at(-1)).toEqual({ key: "2026-12", label: "décembre 2026", signed: 0, signedValue: 0, churned: 0, churnedValue: 0 });
  });

  it("chiffre d'affaires des clients, signatures et résiliations du mois, taux de résiliation", () => {
    const rows = [
      // Trois clients : un abonnement réel, une formule notée, un sans rien
      row({ subscription: { plan: PLAN_COMPLETE, billingPeriod: "annual", status: "active" }, signedAt: new Date("2026-12-02T09:00:00Z") }),
      row({ plan: PLAN_SITE, signedAt: new Date("2026-10-15T09:00:00Z"), stageChangedAt: new Date("2026-10-15T09:00:00Z") }),
      row({ stageChangedAt: new Date("2026-12-10T09:00:00Z") }),
      // Deux résiliations : une ce mois-ci (signée en octobre), une en novembre (signature inconnue)
      row({ stage: "churned", plan: PLAN_SITE, signedAt: new Date("2026-10-20T09:00:00Z"), stageChangedAt: new Date("2026-12-12T09:00:00Z") }),
      row({ stage: "churned", subscription: { plan: PLAN_SCALE, billingPeriod: "monthly", status: "canceled" }, stageChangedAt: new Date("2026-11-08T09:00:00Z") }),
    ];
    const stats = summarizePortfolio(rows, NOW);
    expect(stats.clients).toBe(3);
    expect(stats.monthlyRevenue).toBe(complete + site);
    expect(stats.missingValue).toBe(1);
    // Signées en décembre : l'abonnement du 2 et la fiche sans date passée en « Signature » le 10
    expect(stats.signedThisMonth).toBe(2);
    expect(stats.signedThisMonthValue).toBe(complete);
    expect(stats.churned).toBe(2);
    expect(stats.churnedRevenue).toBe(site + scaleMonthly);
    expect(stats.churnedThisMonth).toBe(1);
    expect(stats.churnedThisMonthValue).toBe(site);
    expect(stats.churnRate).toBeCloseTo(2 / 5);
    const month = (key: string) => stats.months.find((line) => line.key === key)!;
    expect(month("2026-10")).toMatchObject({ signed: 2, signedValue: 2 * site, churned: 0 });
    expect(month("2026-11")).toMatchObject({ signed: 0, churned: 1, churnedValue: scaleMonthly });
    expect(month("2026-12")).toMatchObject({ signed: 2, signedValue: complete, churned: 1, churnedValue: site });
  });

  it("ce qui date d'avant les six mois compte dans les totaux, pas dans le détail mensuel", () => {
    const stats = summarizePortfolio([row({ plan: PLAN_SITE, signedAt: new Date("2025-03-01T09:00:00Z") }), row({ stage: "churned", plan: PLAN_SITE, signedAt: new Date("2025-03-01T09:00:00Z"), stageChangedAt: new Date("2026-01-10T09:00:00Z") })], NOW);
    expect(stats.clients).toBe(1);
    expect(stats.churned).toBe(1);
    expect(stats.months.every((line) => line.signed === 0 && line.churned === 0)).toBe(true);
  });
});
