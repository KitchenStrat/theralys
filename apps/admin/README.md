# @theralys/admin — back office agence

Outil interne : gestion des prospects, génération des sites, suivi des
clients et des publications.

## Structure

- `app/(dashboard)/` — écrans internes derrière l'authentification. La vue
  d'ensemble (`page.tsx`) et « API & coûts » (`couts/`) pilotent l'activité
  et les coûts réels de toutes les API, lus dans le registre `api_usage`
  (`lib/api-usage.ts`, migration 0008).
- `app/(dashboard)/crm/` et `lib/crm/` — le CRM, ouvert à l'admin (tout) et
  aux commerciaux (leurs propres prospects : la portée est dans chaque
  requête, `lib/crm/scope.ts`). Un commercial n'y lit le nom de personne
  d'autre que le sien (`lib/crm/privacy.ts`) : sur une fiche reprise à un
  collègue, l'historique reste mais ses lignes sont signées « un autre
  commercial » (« votre responsable » pour l'admin) ; dans la base de
  questions, commune, la question d'un collègue ne porte pas son nom ; et la
  fiche qu'il reçoit ne transporte pas les rattachements que seul l'admin
  gère (liste importée, demande d'origine, site relié — `forSales`).
  `app/(dashboard)/equipe/` — comptes et
  activité des commerciaux, admin seulement. `app/invitation/` — page publique
  où un commercial choisit son mot de passe. Détail dans le README racine.
  Les treize cases du pipeline et celles qui demandent une date sont dans
  `lib/crm/model.ts` (`CRM_STAGES`, `STAGE_SCHEDULE`) ; la fenêtre de date
  dans `crm/schedule-modal.tsx` ; le tableau de bord d'un commercial dans
  `crm/tableau-de-bord/` (`lib/crm/dashboard.ts`, calculs purs dans
  `lib/crm/dashboard-stats.ts`) ; la section « Tâches », liste et calendrier,
  dans `crm/taches/` (`lib/crm/tasks.ts`, rangement pur dans
  `lib/crm/tasks-view.ts`). Les échéances (avec ou sans heure, du jour,
  passées) se lisent dans `lib/crm/format.ts`. Toute nouvelle page du CRM
  ouverte aux commerciaux s'inscrit dans `lib/staff.ts` (`salesMayOpen`) :
  sans cela, le garde d'entrée les renvoie vers le CRM.
- `app/(dashboard)/crm/questions/` et `lib/crm/knowledge/` — l'assistant du
  CRM et la base commune de questions et d'objections : `ask.ts` (une
  question, de bout en bout), `product.ts`, `technical.ts` et `landing.ts` (ce
  que l'assistant sait : formules et prix, fonctionnement technique, page
  publique), `store.ts` (la base), `model.ts` (rubriques, états, filtres).
  `technical.test.ts` relit les fichiers des autres applications d'où viennent
  les faits techniques : il casse si le produit change sans que
  `technical.ts` suive. Tests
  sur une vraie base : `lib/crm/knowledge/ask.db.test.ts` (ignorés sans
  `ADMIN_TEST_DATABASE_URL`).
- `app/(dashboard)/avis/` et `lib/feedback.ts` — « Avis clients » : ce que
  les praticiens disent du produit depuis leur espace client (« Donner mon
  avis », toutes formules), à lire puis à marquer lu ou pris en compte. Admin
  seulement ; table `product_feedback` (migration 0016).
- `lib/auth.ts` — `requireAdmin` (admin seulement, le défaut de toute page ou
  action) et `requireStaff` (admin ou commercial actif, pour le CRM).
- `app/api/` — dont `api/jobs/tick`, déclenché chaque jour à 6h UTC par le
  cron Vercel (`vercel.json`).

## Développement local

```bash
pnpm --filter @theralys/admin dev   # http://localhost:3001 (depuis la racine)
```

Nécessite Postgres seedé — voir `apps/studio/README.md` pour la mise en
route complète de la stack locale.

## Déploiement

Projet Vercel `harmony-admin`, auto-déployé à chaque push sur `main`
(turbo-ignore). Fonctions en région `cdg1` (Paris).
