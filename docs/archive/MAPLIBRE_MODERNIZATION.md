# Modernisation MapLibre — archive

Suivi historique de l'audit achevé pour la version 0.6.0. Pour la maintenance,
consulter la [procédure de publication](../RELEASE.md) et le
[guide de migration](../../MIGRATION.md).

Plan d'exécution issu de l'audit technique de décembre 2026. Chaque tâche doit
rester livrable et vérifiable indépendamment avant de passer à la suivante.

## 1. Sécuriser la base technique — terminé

- [x] Mettre le playground à niveau vers MapLibre GL JS 6.22.0.
- [x] Éliminer l'exposition à GHSA-jrc7-96c5-q579 (versions <= 6.4.0).
- [x] Servir MapLibre depuis le build Pages plutôt que depuis un CDN à l'exécution.
- [x] Mettre Vitest à niveau vers 5.1.2 et documenter Node 22 pour le développement.
- [x] Valider les 211 tests, le typage, les bundles et le playground dans un navigateur.

Risque accepté : `npm audit` conserve un avis faible sur `esbuild@0.27.7`,
transitif à `tsup` et `vite`. Il concerne le serveur de développement esbuild
sous Windows, qui n'est pas utilisé par les scripts du projet. Une correction
compatible sera appliquée dès que les dépendances parentes l'adopteront.

## 2. Installer un filet de sécurité navigateur — terminé

- [x] Ajouter des smoke tests Playwright sur Chromium, Firefox et WebKit.
- [x] Tester le chargement, l'édition d'un motif, l'import d'un petit GeoJSON et l'export.
- [x] Définir la matrice supportée MapLibre 4, 5 et 6, puis la vérifier en CI.
- [x] Capturer les erreurs console et les régressions visuelles essentielles.

Critère de sortie : les parcours critiques et les versions MapLibre supportées
sont vérifiés automatiquement dans la CI.

## 3. Modulariser le playground — terminé

- [x] Découper `demo/app.js` par responsabilités : carte, état, import, styles, export et UI.
- [x] Isoler les adaptateurs MapLibre des contrôleurs DOM.
- [x] Ajouter des tests unitaires aux modules extraits sans modifier le comportement visible.

Sept modules ES natifs sont décrits dans [demo/README.md](../../demo/README.md). L'orchestration de
l'éditeur et des exemples thématiques reste dans `app.js` (~3 400 lignes).
Les tests couvrent aussi le ZIP téléchargé et la restauration de session.

Critère de sortie : aucun module applicatif principal ne concentre l'ensemble
des responsabilités et le smoke test de la tâche 2 reste vert.

## 4. Réduire le coût des sources et des couches — terminé

- [x] Remplacer la source GeoJSON par feature par une source partagée lorsque possible.
- [x] Utiliser les propriétés de feature, expressions et feature-state pour le style.
- [x] Réduire le nombre de couches dédiées à la sélection, au survol et aux motifs.
- [x] Mesurer temps de chargement, mémoire et fluidité avant/après.

Sur 64 polygones avec le style par défaut : 64 → 1 source et 384 → 6 couches.
Les contours sont regroupés par type de tirets ; les placements SVG entiers
conservent leurs sources de points. Protocole, mesures et limites mémoire dans
[demo/POLYGON_PERFORMANCE.md](../../demo/POLYGON_PERFORMANCE.md).

Critère de sortie : l'import d'un jeu de données représentatif crée un nombre
borné de sources/couches et améliore les mesures sans perte fonctionnelle.

## 5. Sortir les traitements lourds du thread principal — terminé

- [x] Déplacer GDAL/GeoPackage/Shapefile et les transformations coûteuses dans des workers.
- [x] Ajouter progression, annulation et limites explicites de taille/complexité.
- [x] Éviter les copies inutiles avec des données transférables lorsque possible.

Un worker jetable par import prend en charge les lecteurs, la reprojection et
la validation. Les fichiers sont transmis comme handles Blob/File ; seuls les
64 polygones retenus et un résultat plafonné à 8 MiB reviennent à l'interface.
Annulation, délai maximal et erreurs conservent le jeu de données courant.
Les quatre lecteurs réels ont été vérifiés sur Chromium, Firefox et WebKit.
Protocole, budgets et commande de test dans
[demo/IMPORT_WORKERS.md](../../demo/IMPORT_WORKERS.md).

Critère de sortie : l'interface reste interactive pendant un import volumineux
et les erreurs/annulations laissent l'application dans un état cohérent.

## 6. Exploiter les API MapLibre récentes — évaluation terminée

- [x] Évaluer `setMissingStyleImageResolver` pour générer les motifs à la demande.
- [x] Évaluer les images SDF pour les motifs recolorables sans régénération de texture.
- [x] Tester les modes de composition et les expressions modernes utiles au rendu.
- [x] Conserver un chemin compatible pour les versions MapLibre déclarées supportées.

Prototypes isolés, mesures et décisions dans
[demo/MODERN_MAPLIBRE.md](../../demo/MODERN_MAPLIBRE.md).
Catalogue initial : 64 → 1 texture pour une seule entrée visible ; recoloration
monochrome : une seule texture SDF pour 60 couleurs. Replis testés sur 4.7.1 et
5.24.1. L'activation dans l'API publique reste distincte : elle exige notamment
des couches SDF/RGBA séparées et une gestion de la propriété du résolveur.

Critère de sortie : un prototype mesuré démontre le gain avant intégration dans
l'API publique.

## 7. Standardiser les exports de sprites — terminé

- [x] Produire une image sprite et un index JSON compatibles avec les styles MapLibre.
- [x] Gérer les variantes de densité de pixels et les métadonnées nécessaires.
- [x] Ajouter un exemple documenté d'utilisation dans un style autonome.

L'option « Download MapLibre sprite » produit les atlas PNG/index JSON à 1×/2×,
un style complet avec rectangles d'exemple et les couches adaptées aux données
de l'utilisateur. L'URL absolue du sprite doit être renseignée après hébergement.
Le chargement natif, sans runtime Stipple, est vérifié sur les trois moteurs et
la matrice MapLibre 4/5/6. Les atlas sont bornés à 2048²/4096² pixels ; le ZIP
de PNG individuels reste disponible. Format, intégration et limites dans
[demo/SPRITE_EXPORT.md](../../demo/SPRITE_EXPORT.md).

Critère de sortie : un style MapLibre externe peut consommer directement le
sprite exporté sans code spécifique à Stipple.

## 8. Finaliser l'accessibilité du playground — terminé

- [x] Corriger la sémantique des groupes, onglets, menus et boutons à état.
- [x] Garantir navigation clavier, focus visible et annonces des changements.
- [x] Vérifier contrastes, zoom à 200 % et préférences de réduction des animations.
- [x] Ajouter une vérification automatisée axe et une recette clavier manuelle.

Libellés associés, groupes de boutons à état, onglets reliés à leurs panneaux,
navigation des menus, sélection des polygones et choix de fichiers au clavier.
Le focus est conservé après reconstruction des listes et restauré à la fermeture
des panneaux. Contrastes texte/contrôles, reflow équivalent à 200 % et à 320 px,
annonces polies et réduction des animations sont testés sur les trois moteurs.
Les 21 tests d'accessibilité incluent des scans axe sans exclusion de règle ou
d'élément. La recette manuelle et les limites des vérifications automatisées
(lecteurs d'écran, zoom natif, contraste système) sont dans
[demo/ACCESSIBILITY.md](../../demo/ACCESSIBILITY.md).

Critère de sortie : aucun défaut axe sérieux/critique et tous les parcours clés
sont réalisables au clavier.

## 9. Mesurer, documenter et préparer une release — terminé

- [x] Publier des benchmarks reproductibles et des budgets de performance.
- [x] Documenter CSP, workers, compatibilité MapLibre et limites d'import.
- [x] Mettre à jour changelog, exemples, guide de migration et notes de release.
- [x] Exécuter la validation complète et un test du paquet publié localement.

Commande de benchmark répétée, rapports bruts/min-médiane-max et budgets dans
[benchmarks/](../../benchmarks/). Sur trois échantillons, le délai médian d'import passe de
1 063 à 482 ms sur la machine de recette ; les garanties CI portent sur les
octets et la structure, pas sur un temps universel. Deux profils CSP distinguent
le document du worker d'import pour les modules imbriqués sous Firefox.

Validation finale : 248 tests unitaires, typage/build, 104 tests navigateur
réussis (4 doublons visuels/performance volontairement ignorés), lecteurs réels
et CSP sur les trois moteurs. Le même `.tgz` est installé hors ligne puis testé
en Node, TypeScript strict Bundler et Chromium avec MapLibre 4.7.1/5.24.1/6.22.0.
Le bilan npm reste à un avis faible de développement accepté. La limite des
types NodeNext de MapLibre 5 est documentée.

Procédure et preuves dans [RELEASE.md](../RELEASE.md), migration dans
[MIGRATION.md](../../MIGRATION.md), exemple dans [examples/](../../examples/).
La version de publication retenue est 0.6.0 ; le manifeste,
le lockfile et le changelog sont alignés. L'archive et le workflow manuel de
publication sont décrits dans [RELEASE.md](../RELEASE.md).

Critère de sortie : la release est reproductible, documentée et assortie de
preuves de compatibilité et de performance.
