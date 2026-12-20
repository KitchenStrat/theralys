import Link from "next/link";
import { redirect } from "next/navigation";
import { clsx } from "clsx";
import { Trophy, TrendingDown, UserMinus, Wallet } from "lucide-react";
import { getDb } from "@theralys/db";
import { BILLING_PERIOD_LABELS, PLANS } from "@theralys/db/plans";
import { Card } from "@theralys/ui";
import { requireStaff } from "@/lib/auth";
import type { CrmViewer } from "@/lib/crm/access";
import { loadPortfolio, syncChurnedContacts } from "@/lib/crm/dashboard";
import { portfolioValue, signatureDate, summarizePortfolio, type PortfolioRow } from "@/lib/crm/dashboard-stats";
import { adoptCurrentStages, crmAvailable } from "@/lib/crm/data";
import { UNASSIGNED, isUuid } from "@/lib/crm/filters";
import { euros, shortDate } from "@/lib/crm/format";
import { STAGE_META, isPeriodInterest, isPlanInterest } from "@/lib/crm/model";
import { STAGE_COLOR } from "@/lib/crm/stage-style";
import { listRepOptions } from "@/lib/crm/team";
import { Stat } from "../../equipe/ui";

export const metadata = { title: "Tableau de bord commercial" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const SOURCE_LABEL = { subscription: "Abonnement", contact: "Fiche", missing: "À renseigner" } as const;

/** Formule et durée d'un client : celles de son abonnement, sinon celles notées sur sa fiche. */
function offerOf(row: PortfolioRow): { plan: string; period: string } {
  const plan = row.subscription?.plan ?? (isPlanInterest(row.plan) ? row.plan : null);
  const period = row.subscription?.billingPeriod ?? (isPeriodInterest(row.billingPeriod) ? row.billingPeriod : null);
  return { plan: plan ? PLANS[plan].label : "—", period: plan ? BILLING_PERIOD_LABELS[period ?? "annual"] : "—" };
}

/**
 * Tableau de bord d'un commercial : le chiffre d'affaires de ses clients
 * (fiches en « Signature ») et ses résiliations (fiches en « Résiliation »),
 * mois par mois. Un commercial n'y voit que ses propres clients — la portée
 * est dans la requête (`lib/crm/scope.ts`), l'adresse n'y change rien.
 * L'admin choisit un commercial, ou regarde toute l'équipe.
 */
export default async function SalesDashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff();
  const viewer: CrmViewer = { id: user.id, role: user.role };
  const admin = viewer.role === "admin";
  const db = getDb();
  if (!(await crmAvailable(db))) redirect("/crm");
  await adoptCurrentStages(db);
  // Un abonnement résilié fait passer son client en « Résiliation » ; un échec ici ne ferme pas le tableau
  await syncChurnedContacts(db, viewer).catch((error) => console.error(`[crm] résiliations non reprises : ${error instanceof Error ? error.message.slice(0, 160) : "erreur"}`));

  const params = await searchParams;
  const wanted = Array.isArray(params.commercial) ? params.commercial[0] : params.commercial;
  const reps = admin ? await listRepOptions(db) : [];
  const owner = admin && wanted && (wanted === UNASSIGNED || (isUuid(wanted) && reps.some((rep) => rep.id === wanted))) ? wanted : null;
  const now = new Date();
  const rows = await loadPortfolio(db, viewer, owner);
  const stats = summarizePortfolio(rows, now);
  const clients = rows.filter((row) => row.stage === "won");
  const churned = rows.filter((row) => row.stage === "churned");
  const repNames = new Map(reps.map((rep) => [rep.id, rep.name]));
  const showOwner = admin && !owner && reps.length > 0;
  const subject = admin ? (owner === UNASSIGNED ? "Fiches non attribuées" : owner ? (repNames.get(owner) ?? "Commercial") : "Toute l'équipe") : null;

  const chip = "inline-flex min-h-9 items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11";
  const chipOn = "border-primary-500 bg-primary-500 text-white";
  const chipOff = "border-cream-300 bg-white text-ink-700 hover:border-primary-300 hover:text-primary-700";
  const cell = "px-3 py-2.5";
  const head = "px-3 py-2.5 text-left text-xs font-medium tracking-wide text-ink-500 uppercase";

  return (
    <div data-touch data-testid="crm-dashboard">
      <Link href="/crm" className="inline-flex items-center text-sm font-medium text-primary-700 underline-offset-4 hover:underline pointer-coarse:min-h-11">
        ← {admin ? "Tous les prospects" : "Mes prospects"}
      </Link>
      <div className="mt-3">
        <h1 className="text-2xl font-bold">{admin ? "Tableau de bord commercial" : "Mon tableau de bord"}</h1>
        <p className="mt-1 text-sm text-ink-500">
          {admin ? "Le chiffre d'affaires des clients signés et les résiliations, par commercial." : "Le chiffre d'affaires de vos clients et vos résiliations."}
        </p>
      </div>

      {admin && reps.length > 0 ? (
        <nav aria-label="Choisir un commercial" className="mt-4 flex flex-wrap gap-2">
          <Link href="/crm/tableau-de-bord" aria-current={owner ? undefined : "page"} className={clsx(chip, owner ? chipOff : chipOn)}>
            Toute l&apos;équipe
          </Link>
          {reps.map((rep) => (
            <Link key={rep.id} href={`/crm/tableau-de-bord?commercial=${rep.id}`} aria-current={owner === rep.id ? "page" : undefined} className={clsx(chip, owner === rep.id ? chipOn : chipOff)}>
              {rep.name}
              {rep.disabled ? " (désactivé)" : ""}
            </Link>
          ))}
          <Link href={`/crm/tableau-de-bord?commercial=${UNASSIGNED}`} aria-current={owner === UNASSIGNED ? "page" : undefined} className={clsx(chip, owner === UNASSIGNED ? chipOn : chipOff)}>
            Non attribué
          </Link>
        </nav>
      ) : null}
      {subject ? <p className="mt-3 text-sm font-semibold text-ink-900">{subject}</p> : null}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          icon={Wallet}
          color={STAGE_COLOR.won}
          label="Chiffre d'affaires mensuel"
          value={euros(stats.monthlyRevenue)}
          hint={`${stats.clients.toLocaleString("fr-FR")} client${stats.clients > 1 ? "s" : ""} · ${euros(stats.monthlyRevenue * 12)} sur 12 mois`}
        />
        <Stat icon={Trophy} color={STAGE_COLOR.r2} label="Signatures ce mois" value={stats.signedThisMonth.toLocaleString("fr-FR")} hint={stats.signedThisMonthValue > 0 ? `+ ${euros(stats.signedThisMonthValue)} par mois` : "depuis le 1er"} />
        <Stat
          icon={UserMinus}
          color={STAGE_COLOR.churned}
          label="Résiliations ce mois"
          value={stats.churnedThisMonth.toLocaleString("fr-FR")}
          hint={stats.churnedThisMonthValue > 0 ? `− ${euros(stats.churnedThisMonthValue)} par mois` : "depuis le 1er"}
          tone={stats.churnedThisMonth > 0 ? "danger" : undefined}
        />
        <Stat
          icon={TrendingDown}
          color={STAGE_COLOR.lost}
          label="Résiliations en tout"
          value={stats.churned.toLocaleString("fr-FR")}
          hint={stats.churnRate === null ? "aucune signature pour l'instant" : `${Math.round(stats.churnRate * 100)} % des clients signés · ${euros(stats.churnedRevenue)} par mois perdus`}
        />
      </div>

      {stats.missingValue > 0 ? (
        <p role="status" className="mt-4 rounded-2xl border border-warning-500/40 bg-warning-100 px-4 py-3 text-sm text-ink-900">
          {stats.missingValue.toLocaleString("fr-FR")} client{stats.missingValue > 1 ? "s n'ont" : " n'a"} ni abonnement relié ni formule notée : {stats.missingValue > 1 ? "ils comptent" : "il compte"} pour 0 € dans le chiffre d&apos;affaires. Notez la formule et la durée sur{" "}
          {stats.missingValue > 1 ? "leur fiche" : "sa fiche"} (bouton « Modifier »).
        </p>
      ) : null}

      <Card className="mt-6 overflow-x-auto p-0">
        <h2 className="px-4 pt-4 text-base font-semibold text-ink-900">Mois par mois</h2>
        <table className="mt-2 w-full min-w-[40rem] text-sm">
          <thead>
            <tr className="border-b border-cream-200">
              <th scope="col" className={head}>
                Mois
              </th>
              <th scope="col" className={clsx(head, "text-right")}>
                Signatures
              </th>
              <th scope="col" className={clsx(head, "text-right")}>
                Chiffre signé / mois
              </th>
              <th scope="col" className={clsx(head, "text-right")}>
                Résiliations
              </th>
              <th scope="col" className={clsx(head, "text-right")}>
                Chiffre perdu / mois
              </th>
              <th scope="col" className={clsx(head, "text-right")}>
                Solde
              </th>
            </tr>
          </thead>
          <tbody>
            {[...stats.months].reverse().map((month) => {
              const net = month.signedValue - month.churnedValue;
              return (
                <tr key={month.key} className="border-b border-cream-200 last:border-0">
                  <th scope="row" className={clsx(cell, "text-left font-medium text-ink-900 first-letter:uppercase")}>
                    {month.label}
                  </th>
                  <td className={clsx(cell, "text-right tabular-nums")}>{month.signed.toLocaleString("fr-FR")}</td>
                  <td className={clsx(cell, "text-right tabular-nums")}>{euros(month.signedValue)}</td>
                  <td className={clsx(cell, "text-right tabular-nums", month.churned > 0 && "font-medium text-danger-500")}>{month.churned.toLocaleString("fr-FR")}</td>
                  <td className={clsx(cell, "text-right tabular-nums")}>{euros(month.churnedValue)}</td>
                  <td className={clsx(cell, "text-right font-semibold tabular-nums", net < 0 ? "text-danger-500" : "text-ink-900")}>
                    {net > 0 ? "+ " : net < 0 ? "− " : ""}
                    {euros(Math.abs(net))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Card className="mt-6 overflow-x-auto p-0">
        <h2 className="px-4 pt-4 text-base font-semibold text-ink-900">
          {admin ? "Clients" : "Mes clients"} <span className="font-normal text-ink-500">· {clients.length.toLocaleString("fr-FR")}</span>
        </h2>
        {clients.length === 0 ? (
          <p className="px-4 pt-2 pb-4 text-sm text-ink-700">Aucun client pour l&apos;instant : une fiche déplacée dans « {STAGE_META.won.label} » apparaît ici.</p>
        ) : (
          <table data-testid="crm-dashboard-clients" className="mt-2 w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-cream-200">
                <th scope="col" className={head}>
                  Client
                </th>
                {showOwner ? (
                  <th scope="col" className={head}>
                    Commercial
                  </th>
                ) : null}
                <th scope="col" className={head}>
                  Formule
                </th>
                <th scope="col" className={head}>
                  Durée
                </th>
                <th scope="col" className={clsx(head, "text-right")}>
                  Par mois
                </th>
                <th scope="col" className={head}>
                  Signé le
                </th>
                <th scope="col" className={head}>
                  Source du montant
                </th>
              </tr>
            </thead>
            <tbody>
              {clients.map((row) => {
                const value = portfolioValue(row);
                const offer = offerOf(row);
                const signed = signatureDate(row);
                return (
                  <tr key={row.id} className="border-b border-cream-200 last:border-0">
                    <td className={cell}>
                      <Link href={`/crm/${row.id}`} prefetch={false} className="font-medium text-ink-900 underline-offset-4 hover:text-primary-700 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
                        {row.name}
                      </Link>
                    </td>
                    {showOwner ? <td className={clsx(cell, "text-ink-700")}>{row.ownerId ? (repNames.get(row.ownerId) ?? "Compte supprimé") : "Non attribué"}</td> : null}
                    <td className={clsx(cell, "text-ink-700")}>{offer.plan}</td>
                    <td className={clsx(cell, "text-ink-700")}>{offer.period}</td>
                    <td className={clsx(cell, "text-right font-semibold tabular-nums", value.source === "missing" ? "text-ink-500" : "text-ink-900")}>{euros(value.monthly)}</td>
                    <td className={clsx(cell, "whitespace-nowrap text-ink-700")}>{signed ? shortDate(signed, now) : "—"}</td>
                    <td className={clsx(cell, value.source === "missing" ? "font-medium text-danger-500" : "text-ink-500")}>
                      {SOURCE_LABEL[value.source]}
                      {row.subscription?.status === "past_due" ? " · paiement en retard" : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card className="mt-6 overflow-x-auto p-0">
        <h2 className="px-4 pt-4 text-base font-semibold text-ink-900">
          Résiliations <span className="font-normal text-ink-500">· {churned.length.toLocaleString("fr-FR")}</span>
        </h2>
        {churned.length === 0 ? (
          <p className="px-4 pt-2 pb-4 text-sm text-ink-700">Aucune résiliation. Un client qui résilie se déplace dans « {STAGE_META.churned.label} » ; un abonnement résilié y passe de lui-même.</p>
        ) : (
          <table data-testid="crm-dashboard-churned" className="mt-2 w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-cream-200">
                <th scope="col" className={head}>
                  Client
                </th>
                {showOwner ? (
                  <th scope="col" className={head}>
                    Commercial
                  </th>
                ) : null}
                <th scope="col" className={head}>
                  Formule
                </th>
                <th scope="col" className={clsx(head, "text-right")}>
                  Perdu par mois
                </th>
                <th scope="col" className={head}>
                  Signé le
                </th>
                <th scope="col" className={head}>
                  Résilié le
                </th>
              </tr>
            </thead>
            <tbody>
              {churned.map((row) => {
                const value = portfolioValue(row);
                const signed = signatureDate(row);
                return (
                  <tr key={row.id} className="border-b border-cream-200 last:border-0">
                    <td className={cell}>
                      <Link href={`/crm/${row.id}`} prefetch={false} className="font-medium text-ink-900 underline-offset-4 hover:text-primary-700 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
                        {row.name}
                      </Link>
                    </td>
                    {showOwner ? <td className={clsx(cell, "text-ink-700")}>{row.ownerId ? (repNames.get(row.ownerId) ?? "Compte supprimé") : "Non attribué"}</td> : null}
                    <td className={clsx(cell, "text-ink-700")}>{offerOf(row).plan}</td>
                    <td className={clsx(cell, "text-right font-semibold tabular-nums text-danger-500")}>{euros(value.monthly)}</td>
                    <td className={clsx(cell, "whitespace-nowrap text-ink-700")}>{signed ? shortDate(signed, now) : "—"}</td>
                    <td className={clsx(cell, "whitespace-nowrap text-ink-700")}>{shortDate(row.stageChangedAt, now)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <p className="mt-4 text-xs text-ink-500">
        Montants TTC par mois. Le montant d&apos;un client vient de son abonnement quand sa fiche est reliée à son site ; sinon de la formule et de la durée notées sur sa fiche.
      </p>
    </div>
  );
}
