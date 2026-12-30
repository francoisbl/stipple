# Évaluation des API MapLibre récentes

La tâche 6 produit un prototype mesuré dans `demo/experiments/modern-maplibre.js`
et une page de recette dans `test/e2e/fixtures/modern-maplibre.html`. Ces chemins
sont expérimentaux : ils ne modifient ni le renderer du playground ni les
exports de l'API npm.

## Capacités et compatibilité

| Capacité | Condition utilisée | Repli |
| --- | --- | --- |
| Résolution asynchrone d'images manquantes | Présence de `setMissingStyleImageResolver` | Installation anticipée du catalogue avant les couches |
| Coloration d'un motif SDF par `fill-color` | MapLibre GL JS 6.8+ dans la branche 6 testée | Tuile RGBA recolorée |
| Composition `fill-layer-blend` | MapLibre GL JS 6.20+ dans la branche 6 testée | Composition normale sans propriété inconnue |
| Couleur pilotée par `global-state` | Présence de `setGlobalStateProperty` | Valeur de couleur directe |

Les propriétés SDF et blend sont activées seulement pour les versions stables
connues ; une version inconnue ou préliminaire reste sur le repli. La méthode
de résolution est détectée directement, sans supposer sa présence dans toutes
les versions 6.x.

Les seuils sont documentés dans la [spécification des remplissages](https://maplibre.org/maplibre-style-spec/layers/#fill-color)
et celle des [modes de composition](https://maplibre.org/maplibre-style-spec/layers/#fill-layer-blend).
Le [résolveur d'images](https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/#setmissingstyleimageresolver)
attend la promesse du générateur avant de conclure qu'une image manque.

## 1. Catalogue généré à la demande

La recette enregistre 64 motifs RGBA de 128 × 128 pixels. Un seul polygone du
catalogue se trouve dans la vue initiale ; les 63 autres sont dans une région
éloignée. Les deux modes utilisent le même moteur 6.22.0 et le même générateur.

| Mesure initiale, Chromium | Installation anticipée | Résolveur à la demande |
| --- | ---: | ---: |
| Tuiles générées | 64 | 1 |
| Octets RGBA soumis à addImage | 4 194 304 | 65 536 |
| Temps jusqu'à carte inactive, premier échantillon | 313 ms | 289 ms |

Une seconde exécution a mesuré respectivement 314 et 313 ms : le bénéfice
fiable est le travail évité et les pixels non alloués au départ, pas une
promesse de baisse du délai de chargement sur toutes les machines.

Après déplacement vers la seconde région, les deux modes ont généré les
64 images. Le prototype diffère le travail ; il n'implémente pas une politique
d'éviction LRU et ne réduit pas le catalogue maximal une fois tout visité.
Le résolveur déduplique les demandes concurrentes et ignore les identifiants
étrangers au catalogue. Une génération achevée après dispose n'ajoute pas d'image.

Décision : chemin intéressant, à terme optionnel, pour de grands catalogues et
des variantes de zoom. Le playground ajuste actuellement la vue à toutes les
entités ; quand tout est visible, cette optimisation apporte moins de gain.
La génération reste sur le thread du générateur : cette API ne déplace pas
automatiquement le calcul vers un worker.

Avant intégration publique, il faut définir la propriété du slot de résolveur
(le prototype suppose une carte dont il est propriétaire), l'invalidation des
définitions modifiées, la gestion d'erreur et la restauration après setStyle.
Le chemin existant d'installation anticipée reste la référence compatible.

## 2. Recoloration SDF

Le prototype construit un véritable champ de distance analytique pour un
point monochrome, puis le déclare avec `sdf: true`. Il ne rebaptise pas une
tuile RGBA en SDF. Le seuil alpha correspond au shader installé de MapLibre
6.22.0 (`src/shaders/glsl/fill_pattern.fragment.glsl`).

Les deux modes utilisent un point de rayon 5 px dans une répétition de 32 px,
à pixelRatio 2. Après l'image initiale, la recette applique 60 changements de
couleur, chacun suivi d'une frame. La lecture des pixels vérifie le passage
effectif du vert au rouge dans les deux rendus.

| Mesure, Chromium | RGBA | SDF + global-state |
| --- | ---: | ---: |
| Générations de texture, image initiale comprise | 61 | 1 |
| Appels addImage/updateImage | 61 | 1 |
| Octets RGBA soumis à ces appels | 999 424 | 16 384 |
| Temps CPU cumulé dans les mutations, premier échantillon | 5,5 ms | 2,5 ms |

Les deux animations restent proches d'une seconde pour 60 frames. Les octets
ci-dessus mesurent les données fournies aux API d'image, pas les transferts GPU
réels, que MapLibre peut regrouper. Le temps CPU est une mesure locale bruitée.

Décision : piste utile pour les motifs monochromes recolorés fréquemment,
avec une identité de texture indépendante de la couleur. Le prototype porte
sur les points, pas sur tous les SVG, le texte ou les compositions multicolores.
Le lissage n'est pas pixel-identique au RGBA ; une recette de fidélité aux
différents zooms et densités d'écran reste nécessaire avant généralisation.

Contrainte majeure du moteur installé : `recordSdfPattern` dans
`src/data/bucket/fill_bucket.ts` interdit de mélanger SDF et non-SDF dans une
même couche, y compris entre variantes de cross-fade. Une intégration dans
`shared-polygons.js` devra donc séparer les groupes SDF et RGBA et conserver
des variantes de zoom homogènes. Elle ne peut pas seulement ajouter un flag
sur la couche mutualisée existante.

## 3. Composition et expressions

La recette superpose un remplissage rouge à 50 % sur un fond gris. Chromium
lit `[192,64,64,255]` en composition normale et `[128,64,64,255]` avec multiply.
Firefox et WebKit produisent la même distinction à un arrondi près. Un
changement global vers le bleu modifie également les pixels visibles.

Décision : proposer éventuellement multiply/screen comme choix explicites de
composition ; garder normal comme valeur par défaut. La propriété s'applique
au résultat de la couche, ce qui doit être pris en compte avec les couches
mutualisées : des modes différents imposent des groupes distincts. Aucune
amélioration de performance n'est revendiquée pour la composition, qui peut
nécessiter des passes de rendu supplémentaires.

`global-state` convient aux paramètres communs d'une carte. Les couleurs
individuelles peuvent continuer à utiliser les propriétés et feature-state.
Les exports doivent conserver un chemin RGBA/normal pour les moteurs anciens.

## Résultats de recette et reproduction

| Version réellement exécutée sur Chromium | Catalogue | Recoloration | Composition / expression |
| --- | --- | --- | --- |
| 4.7.1 | Anticipé | RGBA | Normal / couleur directe |
| 5.24.1 | Anticipé | RGBA | Normal / global-state |
| 6.22.0 | À la demande | SDF | Multiply / global-state |

Les cinq scénarios passent aussi sur Firefox et WebKit avec 6.22.0. La CI
vérifie ces expériences dans la matrice MapLibre 4/5/6. Les anciennes versions
sont installées temporairement pour compatibilité, puis le lockfile restaure
la version de développement 6.22.0.

```bash
npx playwright test test/e2e/modern-maplibre.spec.ts
```

Chaque test attache un JSON contenant version, capacités, compteurs, timings
et mesures de pixels. Les timings ne sont pas des seuils CI ; les assertions
portent sur les images générées, les appels d'image et le rendu effectif.
Les tests unitaires couvrent la détection, les replis, la déduplication et
l'arrêt d'un catalogue pendant une génération asynchrone.

Pour examiner la page manuellement : construire la bibliothèque, lancer
`node scripts/serve-e2e.mjs`, puis ouvrir
`http://127.0.0.1:4173/test/e2e/fixtures/modern-maplibre.html?scenario=tint&strategy=sdf`.
Les autres scénarios sont `catalog` (strategy auto/eager), `tint` (sdf/rgba)
et `blend`. Les textures sont originales et générées localement, sans fond
cartographique ni images externes.
