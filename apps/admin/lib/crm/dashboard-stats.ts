/**
 * Tableau de bord d'un commercial : le chiffre d'affaires de ses clients et
 * ses résiliations. Tout le calcul est ici, sans dépendance serveur ; les
 * lectures sont dans `dashboard.ts`.
 *
 * Un client est une fiche en « Signature » ; une résiliation, une fiche en
 * « Résiliation ». Ce que rapporte un client par mois est le prix de son
 * abonnement réel quand la fiche est reliée à un site client ; sinon la
 * formule et la durée notées sur la fiche (0 tant qu'elles ne le sont pas —
 * le tableau le signale).
 */

import { subscriptionPricing, type BillingPeriod, type PlanId } from "@theralys/db/plans";
import { contactMonthlyValue } from "./model";

export type PortfolioSubscription = { plan: PlanId; billingPeriod: BillingPeriod; status: "active" | "trialing" | "past_due" | "canceled" };

export type PortfolioRow = {
  id: string;
  name: string;
  ownerId: string | null;
  stage: "won" | "churned";
  /** Formule et durée notées sur la fiche */
  plan: string | null;
  billingPeriod: string | null;
  /** Dernier changement de case : la date de la résiliation pour une fiche résiliée */
  stageChangedAt: Date;
  /** Première entrée en « Signature », lue dans l'historique (null : fiche créée directement signée, ou historique absent) */
  signedAt: Date | null;
  lostReason: string | null;
  /** Abonnement du site client relié à la fiche, s'il y en a un */
  subscription: PortfolioSubscription | null;
};

export type ValueSource = "subscription" | "contact" | "missing";

/** Revenu mensuel d'un client, et d'où il vient : son abonnement, sa fiche, ou nulle part encore. */
export function portfolioValue(row: Pick<PortfolioRow, "plan" | "billingPeriod" | "subscription">): { monthly: number; source: ValueSource } {
  if (row.subscription) return { monthly: subscriptionPricing(row.subscription).monthlyPrice, source: "subscription" };
  const monthly = contactMonthlyValue(row);
  return { monthly, source: monthly > 0 ? "contact" : "missing" };
}

/** Date de signature d'une fiche : celle de l'historique, sinon son dernier changement de case si elle est encore signée. */
export function signatureDate(row: Pick<PortfolioRow, "stage" | "signedAt" | "stageChangedAt">): Date | null {
  return row.signedAt ?? (row.stage === "won" ? row.stageChangedAt : null);
}

const MONTH_KEY = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" });
const MONTH_LABEL = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });

/** Mois d'un instant, vu de Paris : « 2026-12 ». */
export function monthKey(date: Date): string {
  return MONTH_KEY.format(date).slice(0, 7);
}

/** Les `count` derniers mois, du plus ancien au mois en cours. */
export function lastMonths(now: Date, count: number): { key: string; label: string }[] {
  const [year, month] = monthKey(now).split("-").map(Number) as [number, number];
  return Array.from({ length: count }, (_, index) => {
    const first = new Date(Date.UTC(year, month - 1 - (count - 1 - index), 1));
    return { key: `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}`, label: MONTH_LABEL.format(first) };
  });
}

export type MonthLine = { key: string; label: string; signed: number; signedValue: number; churned: number; churnedValue: number };

export type PortfolioStats = {
  /** Clients en cours (fiches en « Signature ») et ce qu'ils rapportent par mois */
  clients: number;
  monthlyRevenue: number;
  /** Clients dont ni l'abonnement ni la fiche ne disent la formule : leur revenu compte pour 0 */
  missingValue: number;
  /** Signatures depuis le début du mois (résiliées depuis comprises) */
  signedThisMonth: number;
  signedThisMonthValue: number;
  /** Résiliations : en tout, et depuis le début du mois */
  churned: number;
  churnedRevenue: number;
  churnedThisMonth: number;
  churnedThisMonthValue: number;
  /** Part des clients signés qui ont résilié (null : aucune signature) */
  churnRate: number | null;
  months: MonthLine[];
};

/** Chiffres d'un portefeuille (les fiches signées et résiliées d'un commercial, ou de toute l'équipe). */
export function summarizePortfolio(rows: readonly PortfolioRow[], now: Date, monthCount = 6): PortfolioStats {
  const months = lastMonths(now, monthCount).map((month) => ({ ...month, signed: 0, signedValue: 0, churned: 0, churnedValue: 0 }));
  const byKey = new Map(months.map((month) => [month.key, month]));
  const current = monthKey(now);
  const stats: PortfolioStats = { clients: 0, monthlyRevenue: 0, missingValue: 0, signedThisMonth: 0, signedThisMonthValue: 0, churned: 0, churnedRevenue: 0, churnedThisMonth: 0, churnedThisMonthValue: 0, churnRate: null, months };
  for (const row of rows) {
    const { monthly, source } = portfolioValue(row);
    if (row.stage === "won") {
      stats.clients += 1;
      stats.monthlyRevenue += monthly;
      if (source === "missing") stats.missingValue += 1;
    } else {
      stats.churned += 1;
      stats.churnedRevenue += monthly;
      const key = monthKey(row.stageChangedAt);
      const line = byKey.get(key);
      if (line) {
        line.churned += 1;
        line.churnedValue += monthly;
      }
      if (key === current) {
        stats.churnedThisMonth += 1;
        stats.churnedThisMonthValue += monthly;
      }
    }
    const signed = signatureDate(row);
    if (signed) {
      const key = monthKey(signed);
      const line = byKey.get(key);
      if (line) {
        line.signed += 1;
        line.signedValue += monthly;
      }
      if (key === current) {
        stats.signedThisMonth += 1;
        stats.signedThisMonthValue += monthly;
      }
    }
  }
  const everSigned = stats.clients + stats.churned;
  stats.churnRate = everSigned > 0 ? stats.churned / everSigned : null;
  return stats;
}
