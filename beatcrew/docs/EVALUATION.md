# Évaluation du moteur musical : avant / après

## Méthode

- **Corpus** : 90 morceaux complets par version (15 styles × 6 graines), énergie et complexité 0,6, sans sample, générés par les agents locaux.
- **Avant** : le moteur de la version 1.0 (commit `5d908bb`), deux patterns de 4 mesures (refrain et couplet) répétés dans les sections.
- **Après** : le moteur actuel (direction artistique, parties de 8 et 16 mesures, groove appris sur de vrais batteurs, mélodie à motif, contrôles qualité).
- **Mesures** : les mêmes fonctions d'analyse pour les deux versions (`src/agents/music/critic.ts` et le script ci-dessous). Ce sont des indicateurs objectifs de ce qui fait « machine » ou « incohérent », pas une note de goût. L'écoute reste indispensable : des démos audio accompagnent chaque version.

## Résultats

| Mesure | Avant | Après | Lecture |
|---|---|---|---|
| Notes fortes (mélodie, basse, contre-chant) dans l'accord | 97,9 % | 99,3 % | Déjà bon avant, encore mieux |
| **Frottements entre deux parties (par 8 mesures)** | **0,38** | **0,05** | **-87 %** : notes tenues relâchées au changement d'accord, basse sur les notes de l'accord |
| Mélodie : notes d'accord sur les temps forts | 100 % | 100 % | Tenu |
| **Mélodie : notes qui frottent avec l'accord (par 8 mesures)** | **1,95** | **0,06** | **-97 %** : la gamme de chaque accord est respectée |
| Mélodie : reprise du motif d'une mesure à l'autre | 76 % | 88 % | Mélodies plus mémorisables |
| Mélodie : mouvements conjoints | 56 % | 57 % | Proche : les notes répétées, arpèges et broderies remplacent les gammes |
| Accords avec deux notes à un demi-ton (son dur) | 18 % | 10 % | Voicings ouverts en *drop 2* |
| Écart de registre mélodie / contre-chant | 7,7 demi-tons | 10,9 demi-tons | Deux lignes distinctes au lieu d'une bouillie |
| **Mesures copiées à l'identique de 4 mesures avant** | **68 %** | **7 %** | **La boucle qui tourne en rond a disparu** |
| Mesures différentes dans le morceau | 22 % | 60 % | Presque trois fois plus de matière |
| Batterie : mesures de kick et caisse claire qui varient (cible 20-60 %) | 68 % | 30 % | Avant : variations au hasard, sans identité ; après : un groove qui revient et respire |
| Coups de batterie placés hors grille | 62 % | 76 % | Placement de vrais batteurs (dosé selon le style) |
| Notes de basse avec un kick | 64 % | 63 % | Inchangé en moyenne (la house et la drill ne le demandent pas ; en trap, R&B, phonk, rage : 84-97 %) |
| Parties différentes par morceau | 2,0 | 5,6 | Intro, refrain, couplets, pont, outro (ou montée, drop, break en club) |
| Transitions par morceau | 7,1 | 10,9 | Cymbale inversée, impact, montée, coupure, filtre, fondu |
| Durée moyenne | 2 min 58 | 2 min 37 | Formes plus serrées (refrains de 8 mesures) |

Test d'endurance (`tests` et balayage de 240 briefs : 15 styles × 8 combinaisons d'énergie, de complexité et d'ambiance × boucle et morceau, plus 75 révisions) : aucune note invalide, aucune erreur, harmonie minimale 93/100, arrangement minimal 53/100.

À cela s'ajoutent des améliorations que ces chiffres ne mesurent pas : quatre variantes de timbre et trois forces de frappe pour chaque coup de batterie, instruments modélisés (piano, piano électrique, cloches, guitare, harpe, mallets), nappes et cordes qui tiennent leurs accords au lieu d'être grattées.

## Reproduire

```bash
# l'ancienne version du moteur dans un dossier à part
git worktree add /tmp/avant 5d908bb
ln -s "$PWD/node_modules" /tmp/avant/beatcrew/node_modules
# 90 morceaux par version, puis la comparaison
npx jiti scripts/eval/dump.ts /tmp/avant/beatcrew /tmp/avant.json 6
npx jiti scripts/eval/dump.ts . /tmp/apres.json 6
npx jiti scripts/eval/compare.ts /tmp/avant.json /tmp/apres.json
```

`dump.ts` appelle `produceBeat` pour chaque style et chaque graine ; `compare.ts` passe chaque morceau dans `reviewPattern`, `scoreMelody` et `collectEvents` et imprime le tableau.

## Limites

- Les indicateurs mesurent la cohérence et la variété, pas l'émotion ni l'originalité. Ils servent à éviter les régressions et à repérer les défauts ; le jugement final se fait à l'oreille.
- Le groove appris vient de batteurs jouant de la batterie acoustique : il convient aux styles joués (boom bap, lo-fi, afro, soul, funk). Les styles programmés (trap, drill, rage) n'en prennent que les nuances.
- Les mélodies restent écrites par des règles : elles sont justes et cohérentes, mais moins surprenantes qu'un compositeur humain. Le mode Claude et les retouches à la main sont là pour ça.
