# Wood Depot : plateforme commerciale et optimisation 3D

- **Statut :** validé le 27/12/2026 (Q1 à Q6 selon les recommandations), en cours sur la branche `feat/plateforme-commerciale`
- **Base vérifiée :** commit `236048a` (27/12/2026), typecheck OK, 34 tests OK
- **Sources :** mesures 3D faites dans le navigateur et deux audits externes, revérifiés dans le code

## Objectif

Un client trouve un produit, l'ajoute au panier et envoie une demande de devis **enregistrée**, sans passer par la 3D. Le propriétaire gère son catalogue et ses demandes sans toucher au code. La 3D reste l'atout du site et devient plus légère.

**Hors périmètre :** ERP, comptabilité, achats, paiement en ligne, modèles GLB pour les planches.

## Constats

### À corriger, confirmés dans le code

| Constat | Où | Étape |
| --- | --- | --- |
| En passant par l'accueil, le dépôt perd relief du bois, rayons de lumière et lucarnes transparentes | `materials.ts:65` et `:171` | 1.1 |
| Ombres recalculées à chaque image alors que la scène est fixe | `DepotExperience.tsx` | 1.2 |
| `orders` et `site_content` sans RLS ; insertion de devis ouverte à tous, sans contrôle | `schema.sql` | 2.1 |
| Base vide ou en panne : les produits de démo restent affichés. Ils apparaissent aussi pendant le chargement | `catalogStore.ts` | 2.2 |
| Adresse, horaires, logo et couverture jamais lus ; catégories toujours locales | `catalogRepository.ts` | 2.3 |
| Prix lu mais type forcé à `on_quote`, et « Sur devis » écrit en dur dans l'interface | `catalogRepository.ts:44`, `ProductCard`, `ProductInspector` | 2.4 |
| Bandeau « données de démonstration » affiché même avec de vraies données | `CatalogPage.tsx:76` | 2.2 |
| La 3D et le configurateur dépendent d'identifiants de produits écrits en dur | `depotLayout.ts`, `configurator.ts` | 2.5 |
| Variables Supabase absentes du déploiement | `deploy.yml` | 2.6 |
| Devis gardés en mémoire seulement ; en cas d'échec, simple message en console | `quoteService.ts`, `useQuotation.ts` | 3.2, 3.3 |
| Bouton d'envoi non bloqué ; « Modifier » puis renvoyer crée une nouvelle référence | `QuoteModal.tsx`, `useQuotation.ts` | 3.3 |
| La touche Entrée dans la recherche emmène dans la 3D | `SearchBox.tsx` | 5.2 |
| URLs en `#/...` : pas de page indexable par produit | `uiStore.ts` | 6.1, 6.2 |
| « Sur commande » et « saisonnier » annoncés à Google comme « disponibilité limitée » | `useSeo.ts` | 6.3 |

### Déjà en place, à ne pas refaire

- Bouton « Passer l'intro », chargement différé de la 3D et plan de secours sans WebGL
- Référence de devis dans le message WhatsApp et bouton « Copier » de secours
- Aperçu de partage (Open Graph et `og.jpg`)
- Français et arabe avec RTL ; recherche tolérant le darija, les pluriels et les dimensions
- Limites de saisie du configurateur

### Corrections apportées aux audits

- **`fixed` n'existe pas** dans `PriceType` : il faut étendre le type avant d'appliquer le correctif proposé.
- **ERP ou site commercial :** les audits se contredisent. Le plan retient le site commercial.
- **« Ne pas toucher à la 3D d'abord » :** exception pour 1.1 et 1.2, deux changements courts dont un bug visible.

## Phases

Tailles : S = 1 à 3 fichiers, M = 4 à 8. Chaque étape doit laisser `npm run typecheck` et `npm test` au vert.

### Phase 0 : prérequis côté propriétaire

Rien ici ne bloque la phase 1.

- Projet Supabase de test, puis projet de production
- Produits réels : référence, nom FR/AR, dimensions, unité, prix ou « sur devis », disponibilité
- Photos, adresse, horaires, coordonnées GPS et numéro WhatsApp
- Texte de confidentialité, et vérification des obligations locales sur les données personnelles (loi 09-08, CNDP)

### Phase 1 : corrections 3D rapides

**Validée quand :** le dépôt est identique par l'accueil ou en accès direct, avec environ 360 draw calls à l'entrée au lieu de 624 (qualité haute).

#### 1.1 Une seule fabrique de matériaux (S)
- **Fait quand :** 13 matériaux ont du relief en qualité haute, quel que soit le chemin d'arrivée ; changer de qualité donne les bons matériaux.
- **Comment :** une liste d'étapes unique, exécutée d'un coup ou progressivement, avec un cache par qualité.
- **Fichiers :** `materials.ts`, `LandingScene.tsx`, `ProductViewer3D.tsx`, `DepotExperience.tsx`
- **Vérification :** `tests/materials.test.ts` et captures des deux parcours
- **Bloquée par :** rien

#### 1.2 Ombres figées (S)
- **Fait quand :** les ombres ne sont recalculées qu'au chargement, au changement de qualité ou de catalogue ; aucune ombre manquante.
- **Fichiers :** `DepotExperience.tsx`, `DepotScene.tsx`
- **Vérification :** mesure de `renderer.info` avant et après, captures à l'entrée et dans la cour
- **Bloquée par :** rien

### Phase 2 : catalogue fiable

**Validée quand :** en mode Supabase, aucun produit de démo n'apparaît, que la base soit pleine, vide ou injoignable.

#### 2.1 Migrations et sécurité de la base (M)
- **Fait quand :** RLS active sur toutes les tables ; un visiteur lit seulement produits actifs, catégories et paramètres ; seul un administrateur modifie.
- **Comment :** passer de `schema.sql` à `supabase/migrations/`. Créer `admin_profiles`, `is_admin()` et `quote_request_items`. Ajouter `reference`, `price_type` et `images` aux produits, `status` aux devis. Supprimer l'insertion publique directe.
- **Fichiers :** `supabase/migrations/*`, `supabase/tests/rls.test.sql`
- **Vérification :** `supabase test db`, avec les rôles visiteur, connecté non admin et admin
- **Bloquée par :** rien (base locale, Docker requis)

#### 2.2 États du catalogue (M)
- **Fait quand :** chargement, vide, erreur avec « Réessayer » et succès sont distincts ; le bandeau de démo dépend de `isDemo`.
- **Fichiers :** `catalogStore.ts`, `CatalogPage.tsx`, `HomePage.tsx`, `fr.ts`, `ar.ts`
- **Vérification :** `tests/catalog.test.ts`, avec `fetch` simulé
- **Bloquée par :** rien

#### 2.3 Paramètres et catégories complets (S)
- **Fait quand :** `getSettings()` lit tous les champs, `getCategories()` existe, les filtres suivent les catégories chargées.
- **Limite :** les 4 catégories restent fixes, car elles correspondent aux zones 3D ; noms et ordre sont modifiables.
- **Fichiers :** `catalogRepository.ts`, `catalogStore.ts`, `CatalogPage.tsx`
- **Vérification :** `tests/catalog.test.ts`
- **Bloquée par :** 2.2

#### 2.4 Prix (M)
- **Fait quand :** `PriceType` vaut `fixed`, `indicative` ou `on_quote` ; un composant unique affiche le prix en MAD ; sans prix, « Sur devis ».
- **Fichiers :** `types/index.ts`, `catalogRepository.ts`, `format.ts`, nouveau `Price.tsx`, `ProductCard.tsx`, `ProductInspector.tsx`, `CartDrawer.tsx`
- **Vérification :** `tests/catalog.test.ts` ; le test « aucun prix inventé » reste vert
- **Bloquée par :** 2.1

#### 2.5 Produits sans emplacement 3D (S)
- **Fait quand :** un produit ajouté reste vendable au catalogue et « Me guider » est masqué s'il n'a pas de pile ; un produit désactivé ne casse ni la 3D ni le configurateur.
- **Règle :** un identifiant ne change jamais ; on désactive un produit au lieu de le supprimer.
- **Fichiers :** `SearchBox.tsx`, `actions.ts`, `ProjectConfigurator.tsx`
- **Vérification :** `tests/world.test.ts`, avec un produit en plus et un en moins
- **Bloquée par :** rien

#### 2.6 Déploiement et panier durable (S)
- **Fait quand :** les 3 variables `VITE_DATA_SOURCE`, `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` sont transmises ; les tests tournent aussi sur les PR ; le panier survit à la fermeture du navigateur.
- **Fichiers :** `deploy.yml`, `cartStore.ts`
- **Vérification :** exécution CI verte et site publié relié à la base
- **Bloquée par :** 2.1, 2.2

### Phase 3 : devis enregistrés

**Validée quand :** une demande envoyée se retrouve en base après fermeture du navigateur, et une panne ne bloque jamais WhatsApp.

#### 3.1 Formulaire complété (S)
- **Fait quand :** zone de livraison facultative, moyen de contact préféré, consentement et lien de confidentialité sont présents en FR et AR.
- **Fichiers :** `QuoteModal.tsx`, `useQuotation.ts`, `types/index.ts`, `whatsapp.ts`, `fr.ts`, `ar.ts`
- **Vérification :** `tests/commerce.test.ts`
- **Bloquée par :** texte de confidentialité (phase 0)

#### 3.2 Fonction serveur `submit-quote` (M)
- **Fait quand :** elle valide téléphone, produits et quantités, puis enregistre demande et lignes dans une même transaction ; renvoyer la même demande ne crée pas de doublon ; les abus sont limités (Turnstile et fréquence).
- **Comment :** nom, unité et prix sont relus en base et copiés dans chaque ligne. La clé `service_role` reste côté serveur.
- **Fichiers :** `supabase/functions/submit-quote/*`, une migration
- **Vérification :** tests de la fonction : valide, produit inconnu, doublon, trop de demandes
- **Bloquée par :** 2.1

#### 3.3 Branchement côté site (S)
- **Fait quand :** bouton bloqué pendant l'envoi ; la référence vient du serveur ; en cas d'échec, le client voit « demande non enregistrée, envoyez-la sur WhatsApp ».
- **Fichiers :** `quoteService.ts`, `useQuotation.ts`, `QuoteModal.tsx`
- **Vérification :** `tests/quote.test.ts` : succès, panne, double clic, modification puis renvoi
- **Bloquée par :** 3.2

### Phase 4 : administration

**Validée quand :** le propriétaire modifie un produit et traite un devis depuis son téléphone, sans aide.

| Étape | Taille | Fait quand | Bloquée par |
| --- | --- | --- | --- |
| 4.1 Connexion et accès `/admin` | M | Un non-admin ne voit rien et ne peut rien écrire ; le code admin n'est pas chargé par les visiteurs | 2.1 |
| 4.2 Demandes de devis | M | Liste, détail, statut (nouvelle, en cours, devis envoyé, acceptée, refusée), contact WhatsApp | 3.3, 4.1 |
| 4.3 Produits | M | Ajout, modification, prix, stock, disponibilité, activation | 2.4, 4.1 |
| 4.4 Photos | S | Envoi, ordre, conversion en WebP, taille limitée | 4.3 |
| 4.5 Paramètres et catégories | S | Horaires, coordonnées, mode saisonnier, noms de catégories | 2.3, 4.1 |
| 4.6 Import CSV | M | Aperçu et erreurs par ligne avant tout enregistrement | 4.3 |

- **Fichiers :** `src/pages/admin/*`, `src/services/adminRepository.ts`, `App.tsx`
- **Vérification :** tests RLS de 2.1 étendus, puis parcours complet dans le navigateur
- **Cohérence du stock :** un stock à 0 ne peut pas rester « En stock ».

### Phase 5 : parcours d'achat

**Validée quand :** un client envoie une demande sur mobile sans jamais ouvrir la 3D.

| Étape | Taille | Fait quand | Fichiers | Bloquée par |
| --- | --- | --- | --- | --- |
| 5.1 Accueil | S | « Catalogue » en action principale, 3D et devis en secondaires | `HomePage.tsx` | rien |
| 5.2 Recherche | S | Entrée ou clic ouvre la fiche ; boutons « Ajouter » et « Voir dans le dépôt » | `SearchBox.tsx` | 2.5 |
| 5.3 Tri et filtres | M | Tri par nom, disponibilité, mise en avant et prix ; filtres par essence, épaisseur et diamètre | `CatalogPage.tsx` | 2.4 |
| 5.4 Fiche enrichie | M | Référence, galerie de photos, produits similaires, partage | `ProductInspector.tsx` | 4.4 |

### Phase 6 : visibilité

**Validée quand :** `/catalogue/madrier` s'ouvre directement et son contenu est lisible sans JavaScript.

| Étape | Taille | Fait quand | Bloquée par |
| --- | --- | --- | --- |
| 6.1 Vraies URLs | M | `/catalogue/:slug` fonctionne ; les anciens liens `#/...` redirigent | choix d'hébergement (Q2) |
| 6.2 Pré-rendu des pages | M | HTML généré pour les pages commerciales et chaque produit actif | 2.6, 6.1 |
| 6.3 Métadonnées | S | Description, URL canonique, données structurées justes, `sitemap.xml`, `robots.txt` | 6.2 |
| 6.4 Mesure | S | Vue produit, ajout au panier, début et envoi de devis, clic WhatsApp ; sans donnée personnelle | 3.3 |

Un produit modifié dans l'admin doit relancer la génération des pages. Le mécanisme dépend de l'hébergeur.

### Phase 7 : optimisation 3D avancée

**Validée quand :** gains mesurés et aucune différence visible gênante. Référence en qualité haute, à l'entrée : 569 000 triangles et 624 draw calls.

| Étape | Taille | Fait quand | Bloquée par |
| --- | --- | --- | --- |
| 7.1 Mesure sur mobile d'entrée de gamme | S | Images par seconde et temps de chargement notés sur un vrai téléphone | 1.2 |
| 7.2 Textures à la demande | M | Une fiche produit ne crée que son essence ; les 4 textures « charcoal » inutilisées disparaissent (132 ms de blocage sur PC aujourd'hui) | 1.1 |
| 7.3 Fusion des petits objets fixes | M | Environ 259 draw calls nettement réduits | 1.2 |
| 7.4 Planches cachées allégées | M | Les planches intérieures (environ 66 %) n'ont que leurs bouts ; aucun trou visible près des cales | 1.2 |
| 7.5 Veinage varié par planche | M | Un mesh par pile au lieu de deux ; draw calls du bois des piles de 76 à environ 38 | 1.1 |
| 7.6 Réalisme | S | Textures 1024 en qualité haute, relief séparé de la couleur | 7.1, 7.2 |

- **Fichiers :** `ProductStack.tsx`, `pieceGeometry.ts`, `materials.ts`, `textures.ts`, `Warehouse.tsx`, `Props.tsx`
- **Règle :** si 7.1 montre un mobile déjà fluide, 7.3 à 7.5 deviennent facultatives.

### Phase 8 : mise en production

**Validée quand :** le parcours complet passe sur la version publiée.

| Étape | Taille | Fait quand | Bloquée par |
| --- | --- | --- | --- |
| 8.1 Tests de bout en bout | M | Catalogue, panier et devis, puis lecture dans l'admin, en FR et AR, mobile et bureau | phases 3, 4, 5 |
| 8.2 Performance et accessibilité | M | LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 sur mobile ; parcours utilisable au clavier | phase 6 |
| 8.3 Bascule | S | Données réelles chargées, sauvegarde testée, retour arrière documenté | 8.1, 8.2 |

## Ordre conseillé

1. **Livraison A :** phase 1, soit le bug visuel et les ombres.
2. **Livraison B :** phases 2 et 3, soit un catalogue fiable et des devis enregistrés.
3. **Livraison C :** phase 4, soit l'autonomie du propriétaire.
4. **Livraison D :** phases 5 et 6, soit la conversion et Google.
5. **Livraison E :** phases 7 et 8, soit la 3D avancée et la mise en production.

En parallèle possible : 1.1 avec 2.1 ; 2.2 avec 2.5 ; 5.1 à tout moment. Une branche et une PR par étape.

## Décisions à valider

| N° | Question | Recommandation | Pourquoi |
| --- | --- | --- | --- |
| Q1 | Commencer par la phase 1 (3D) ? | Oui | Court, sans dépendance, corrige un bug visible |
| Q2 | Quitter GitHub Pages ? | Oui, vers Cloudflare Pages | Les conditions de GitHub Pages excluent l'hébergement d'une activité commerciale en ligne ; à confirmer avant la phase 6 |
| Q3 | Afficher des prix ? | Choix par produit, « Sur devis » par défaut | Aucun prix publié sans décision du propriétaire |
| Q4 | Où placer l'administration ? | Dans le site, sous `/admin` | Un seul projet ; plus simple que l'interface Supabase pour le propriétaire |
| Q5 | Protection anti-spam ? | Turnstile et limite de fréquence | Peu gênant pour le client |
| Q6 | Reporter PDF, statistiques et calcul de livraison ? | Oui | Peu utiles avant d'avoir de vraies demandes |

## Plus tard, non spécifié

- **Devis PDF :** quelles mentions légales, quelle numérotation, quelle TVA ?
- **Livraison :** quels tarifs par zone, volume et camion ?
- **Tableau de bord :** quels indicateurs, une fois les vraies demandes reçues ?
- **À étudier :** commandes, PWA et mode hors ligne, interface en darija, configurateur par essence.

## Toujours / jamais

- **Toujours :** textes en FR et AR, WhatsApp utilisable même en cas de panne, catalogue complet sans 3D, mesure avant et après chaque optimisation.
- **Jamais :** clé `service_role` dans le navigateur, prix ou stock inventé, produit de démo présenté comme réel, suppression d'un produit déjà cité dans un devis.

## Correspondance avec l'audit

| Anomalie | Étape | Anomalie | Étape | Anomalie | Étape |
| --- | --- | --- | --- | --- | --- |
| WD-01 | 2.6 | WD-06 | 2.4 | WD-11 | 4.2 |
| WD-02 | 3.2, 3.3 | WD-07 | 2.3 | WD-12 | 6.1 à 6.3 |
| WD-03 | 4.1 à 4.6 | WD-08 | 2.3 | WD-13 | 2.6 |
| WD-04 | 2.1 | WD-09 | 5.2 | WD-14 | 6.4 |
| WD-05 | 2.2 | WD-10 | 5.3 | WD-15 | 8.1 et tests par étape |

## Avancement

| Phase | Statut |
| --- | --- |
| 0 Prérequis | À faire |
| 1 Corrections 3D rapides | Fait et mesuré : 362 draw calls à l'entrée (624 avant), 13 matériaux en relief par les deux parcours |
| 2 Catalogue fiable | Code fait et testé en local. Reste : créer le projet Supabase, appliquer les migrations, renseigner les variables du déploiement |
| 3 Devis enregistrés | Code fait et testé en local. Reste : déployer `submit-quote` et ses secrets, faire valider le texte de confidentialité, essai réel |
| 4 Administration | Code fait et testé en local, base simulée. Reste : créer le compte du propriétaire, essai réel sur son téléphone |
| 5 Parcours d'achat | Fait et vérifié dans le navigateur, base simulée, sans ouvrir la 3D |
| 6 Visibilité | Code fait et vérifié en local. Reste : mise en ligne, adresse définitive (`VITE_SITE_URL`), migration des compteurs, inscription dans Google Search Console |
| 7 3D avancée | 7.2 à 7.6 faits et vérifiés sur PC, avec les ajouts demandés : matériaux PBR, grue animée, effets, vignettes et galerie rendues en 3D. Reste : 7.1, mesure sur un vrai téléphone |
| 8 Mise en production | À faire |

## Écarts par rapport au plan

| Sujet | Choix fait | Pourquoi |
| --- | --- | --- |
| Test des règles RLS (2.1) | `tests/database.test.ts` avec PGlite, dans `npm test`, au lieu de `supabase test db` | Pas de Docker sur le poste ; tourne aussi en CI |
| Tables `orders` et `site_content` | Non créées | Aucun code ne les utilise ; les commandes sont dans « Plus tard » |
| Fichier `schema.sql` | Remplacé par `supabase/migrations/` | Une seule source pour la structure de la base |
| Page de confidentialité (3.1) | Rédigée avec deux mentions à compléter : durée de conservation et référence CNDP | Informations connues du propriétaire seulement |
| Fichiers de l'administration (phase 4) | Tout dans `src/admin/` | Un seul dossier, chargé séparément des pages visiteurs |
| Catégories (4.5) | Noms et ordre modifiables, sans ajout ni suppression | Chaque catégorie correspond à une zone du dépôt 3D |
| Mot de passe oublié (4.1) | Réinitialisation depuis Supabase, sans page dédiée | Un seul compte prévu |
| Fiche produit (5.4) | Page complète hors du dépôt ; le panneau reste dans le dépôt 3D. Les deux partagent `ProductParts.tsx` | Une adresse par produit, sans quitter la visite 3D |
| Hébergement (6.1) | Fonctionne sur GitHub Pages et Cloudflare Pages | Le changement d'hébergeur peut attendre |
| Régénération des pages (6.2) | Chaque nuit, au lieu d'à chaque modification | Aucun secret à gérer ; les visiteurs voient de toute façon les données à jour |
| Offre pour Google (6.3) | Seulement pour un prix fixe publié ; produits de démo exclus | Google exige un prix ; jamais de prix inventé |
| Mesure (6.4) | Totaux par jour dans `daily_counts`, sans écran | Tableau de bord reporté (Q6) |
| Pages en arabe | Affichées, mais pas indexées séparément | Demande des adresses `/ar/…`, non prévues au plan |
| Images du catalogue et de la galerie | Rendues à l'avance depuis les modèles 3D (`npm run renders`), 58 fichiers WebP versionnés | Les visiteurs voient les vrais modèles sans charger le moteur 3D ; une vraie photo reste prioritaire |
| Coût du réalisme (7.3) | Entrée du dépôt : 332 draw calls en qualité haute (361 avant), mais 378 000 triangles (277 000 avant) | Détail demandé ; la qualité basse reste au coût d'avant |
| Chargement | React séparé du moteur 3D | Le moteur 3D était téléchargé sur toutes les pages |
