# @theralys/sites — sites publics des praticiens

Rendu multi-tenant des sites clients (ex. `demo.harmony-web.fr`) : chaque
requête est résolue vers un site par son domaine, puis rendue depuis les
sections stockées en base.

## Structure

- `app/[site]/` — pages du site praticien (accueil, pages de spécialité,
  blog) rendues depuis le modèle de sections de `@theralys/shared` ;
  `[legal]/` sert les pages Mentions légales / Confidentialité / Cookies
  générées (`buildLegalPage`), `not-found.tsx` la page introuvable
  thématisée et personnalisable (`theme.notFound`, clé du site lue dans
  l'en-tête `x-hy-site` posé par le middleware), `[...rest]/` renvoie toute
  URL profonde inconnue vers cette 404.
- `components/sections.tsx` — renderer des sections ; les paragraphes
  utilisent `whitespace-pre-line` et le composant `Rich` convertit les
  marqueurs `**gras**` en `<strong>`. Les sections `hidden` ne sont pas
  rendues (barre « Section masquée » dans l'aperçu de l'éditeur seulement) ;
  chaque section porte `data-hy-section` (index dans `page.sections`),
  `data-hy-shared` (section héritée de l'accueil) et `data-hy-label` pour
  l'éditeur du studio (`editor-bridge.tsx`, rendu uniquement dans l'aperçu
  authentifié). Icônes des encarts : `SECTION_ICON_SVG` partagé. Les photos
  de section (accueil, projection, à propos, questions fréquentes) passent
  toutes par `SectionPhoto` : un cadre portrait 4:5 dont la taille ne dépend
  que de l'écran — la moitié de la page sur ordinateur (jusqu'à 600 × 750 px),
  jamais la hauteur du texte —, aux bords fondus dans le fond (`.photo-fade`) ;
  sans photo, le même cadre en dégradé. **Grand écran** (à partir de
  1 536 px de large) : la page passe de 1 280 à 1 536 px de large
  (`--container-7xl` redéfini dans `globals.css`), pour occuper l'écran
  comme elle occupe l'aperçu de l'éditeur, rendu à 1 280 px ; le cadre photo
  y suit la hauteur de la fenêtre (`--hy-photo`, de 480 × 600 à 672 × 840 px)
  pour que le premier écran — photo, titre, texte, boutons — tienne sans
  défiler. En deçà de 1 536 px, la mise en page est celle de l'éditeur. Dans « À propos », la photo et le
  texte forment un bloc de même hauteur (`folded-text.tsx`, `.hy-fold` dans
  `globals.css`) : le texte se replie à la hauteur de la photo et se déroule
  avec « Lire la suite » ; déroulé, la photo suit la lecture sur ordinateur
  (`.hy-follow` : seulement quand elle tient entière à l'écran sous
  l'en-tête ; sur un écran moins haut qu'elle, elle garde sa place).
  Le calage est fait par la mise en page, sans mesure ni saut à l'affichage ;
  sur téléphone, le texte se replie à hauteur fixe. Un texte court ne montre
  aucun bouton ; tout le texte reste dans la page (référencement, lecteurs
  d'écran, affichage sans script). Les repères pratiques (durée, tarif,
  remboursement) restent visibles sous le bloc, sur toute la largeur.
  « Questions fréquentes » avec photo : le titre et les questions d'un côté,
  la photo de l'autre ; le plus court des deux blocs se centre sur l'autre,
  et la photo suit la lecture des questions sur ordinateur (même règle),
  si bien qu'aucun vide ne se creuse quand une réponse s'ouvre. Sans photo :
  le titre à
  gauche, les questions à droite. Un site créé depuis l'admin reçoit une
  photo pour cette section (`apps/admin/lib/generation.ts`), comme pour
  l'accueil, « À propos » et la projection.
  La section Contact, sur fond clair, montre une fiche par
  cabinet (`lib/cabinets.ts` → `sitePlaces` : fiche Google ou adresse du
  contact, puis cabinets supplémentaires), avec des onglets quand il y en a
  plusieurs (`cabinet-tabs.tsx`). `fallback-image.tsx` remplace toute image
  qui ne se charge pas (photo de fiche Google expirée…) par un repli.
- `app/[site]/blog/page.tsx` — liste du blog : filtres par thème (`?theme=`,
  une pastille par spécialité qui a des articles), cartes sur trois colonnes
  (`article-card.tsx`), douze par page (`?page=`) ; logique pure et testée
  dans `lib/blog-list.ts`. L'adresse de référence reste `/blog`.
- `components/site-header.tsx` + `mobile-nav.tsx` — ancres limitées aux
  sections de l'accueil existantes et visibles (`lib/nav.ts`), menu mobile ;
  `site-footer.tsx` — nom du site et boutons de rendez-vous, une carte par
  cabinet (photo, adresse, itinéraire), réseaux sociaux en liste
  (`theme.social`), liens (spécialités, blog, pages légales), texte et
  informations complémentaires (`theme.footer`), « Gérer les cookies ».
- `middleware.ts` — purge puis pose les en-têtes `x-hy-preview` (aperçu de
  l'éditeur, jeton signé) et `x-hy-site` : jamais de confiance aux valeurs
  entrantes.
- `app/api/track/route.ts` — analytics first-party sans cookie : si le
  visiteur n'a pas consenti, un id anonyme journalier est dérivé par
  sha256(secret : jour : IP : user-agent : siteId) — non corrélable d'un
  jour à l'autre ; les user-agents de robots sont ignorés.

## Développement local

```bash
pnpm --filter @theralys/sites dev   # http://localhost:3000 (depuis la racine)
```

Nécessite Postgres seedé — voir `apps/studio/README.md` pour la mise en
route complète de la stack locale.

## Déploiement

Projet Vercel `harmony-sites`, auto-déployé à chaque push sur `main`
(turbo-ignore). Fonctions en région `cdg1` (Paris), au plus près des
visiteurs et praticiens français.
