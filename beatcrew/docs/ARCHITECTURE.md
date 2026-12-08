# Architecture de BeatCrew

Une seule base de code TypeScript (React + Web Audio) tourne partout :

- **Android** : dans une WebView, via Capacitor ;
- **Windows, Linux et macOS** : dans Electron ;
- **un navigateur** : directement.

```
src/
  core/          modèle du projet, théorie musicale, ligne de temps (sans audio)
  audio/
    dsp/         DSP en TypeScript pur : synthèse de batterie, filtres, analyse
                 (transitoires, tempo, tonalité, LUFS), étirement, vinyle, WAV
    engine/      moteur Web Audio : voix, graphe de mixage, scheduler,
                 lecture en direct, rendu hors ligne
    midi.ts      export MIDI
    samples.ts   bibliothèque de samples du projet
    io.ts        import de fichiers, micro
  agents/
    genres.ts    ce que l'équipe sait des 15 styles
    music/       batteur, harmoniste, mélodiste, bassiste, digger, sound designer,
                 arrangeur, mix et mastering, critique
    producer.ts  Maestro : orchestration, modifications en langage naturel (hors ligne)
    claude/      mode Claude : outils, prompts, boucle d'agents, modèles et coût
  state/         store (Zustand + Immer, annuler / rétablir), sauvegarde IndexedDB,
                 exports, session (lien entre agents, moteur et interface)
  ui/            écrans React
electron/app/    fenêtre Electron (sauvegarde native, micro, MIDI)
android/         projet Android (Capacitor)
```

## Le projet

Tout ce que l'utilisateur ou un agent peut changer est du JSON
(`src/core/types.ts`) :

- **pistes** de quatre sortes :
  - `drum` : un son de batterie synthétisé, ou un sample ;
  - `synth` : synthé soustractif ou FM ;
  - `bass` : 808, sub, reese, log drum, contrebasse ;
  - `sampler` : one-shot, chromatique ou chops ;
- **patterns** : des boucles de notes ;
- **sections** : le morceau, chacune jouant un pattern avec des pistes
  coupées et des transitions ;
- **réglages** : la table de mixage, le master et les retours d'effets.

L'audio des samples est rangé à part (`samples.ts`) et sauvegardé dans
IndexedDB.

Le temps se compte en doubles croches (16 par mesure). Une note a un début
et une longueur, éventuellement fractionnaires (rolls, triolets), une
hauteur MIDI, une vélocité et un éventuel glissé.

## Le son

- `core/timeline.ts` transforme patterns et sections en événements datés. Il
  applique le swing façon MPC (une déformation continue du temps, compatible
  avec les rolls) et regroupe les notes glissées.
- `engine/scheduler.ts` joue ces événements sur un contexte audio :
  - choke des hi-hats ouvert et fermé ;
  - pistes monophoniques ;
  - sidechain déclenché par le kick ;
  - transitions de section (filtre, riser, impact, blanc).
- La lecture en direct (`engine.ts`) programme les événements 140 ms à
  l'avance (look-ahead) et relit le projet à chaque passage : une
  modification s'entend au tour de boucle suivant.
- L'export et l'écoute des agents (`render.ts`) construisent **le même
  graphe** sur un `OfflineAudioContext`. Ce qu'on entend est donc ce qu'on
  exporte.
- Le graphe de mixage (`graph.ts`) comprend :
  - par piste : coupe-bas, EQ 3 bandes, saturation, compression, coupe-haut,
    sidechain, panoramique, chorus, volume, envois ;
  - reverb à convolution (réponse impulsionnelle générée) et delay
    ping-pong ;
  - master : glue, EQ, saturation, filtre de transition, vinyle, largeur
    stéréo, limiteur et soft-clipper.
- La saturation, la compression, le chorus et la reverb ne sont branchés
  que s'ils servent. Cela allège les téléphones et les rendus.

## Les agents locaux

Chaque agent est une fonction déterministe pour une graine donnée, testée
dans `tests/agents.test.ts`. La règle de base : **générer, noter, garder le
meilleur**. Le batteur fait 8 prises, le mélodiste 12 brouillons, et le
critique (`music/critic.ts`) les note :

- batterie : densité, syncope, variation entre mesures, collisions
  kick / snare ;
- mélodie : notes d'accord sur les temps forts, mouvement conjoint,
  ambitus, densité, résolution.

Les agents qui « écoutent » utilisent le rendu hors ligne et les mesures de
`dsp/analysis.ts` :

- l'ingé mix mesure chaque piste seule en LUFS ;
- l'ingé mastering ajuste le limiteur jusqu'à la cible du style ;
- le digger analyse le disque qu'il vient de presser.

Ordre de travail de Maestro :

1. sound design ;
2. sample (si demandé) ;
3. harmonie ;
4. batterie ;
5. basse (calée sur le kick) ;
6. mélodie et contre-chant ;
7. arrangement ;
8. mix ;
9. master ;
10. verdict du critique.

## Le mode Claude

- **Outils** (`agents/claude/tools.ts`) : chacun a un schéma Zod. Il est
  converti en JSON Schema pour l'API et sert aussi à valider l'entrée avant
  l'exécution, car les entrées arrivent en streaming (`eager_input_streaming`).
  Un outil lit ou modifie le projet, ou lance un moteur local.
- **Boucle** (`agents/claude/crew.ts`) :
  - écrite à la main, pour journaliser chaque étape dans le studio et
    pouvoir arrêter ;
  - streaming, réflexion adaptative (résumée), cache de prompt automatique ;
  - repli serveur en cas de refus (`fallbacks: "default"`, sauf Haiku) ;
  - tous les résultats d'outils d'un tour renvoyés dans un seul message.
- **Délégation** : l'outil `delegate` de Maestro lance un sous-agent
  (batteur, bassiste, harmoniste, mélodiste, sampleur, sound designer,
  ingé mix). Le sous-agent a son propre prompt, ses propres outils et sa
  propre boucle, puis renvoie un résumé.
- **Annulation** : chaque modification met à jour l'interface en direct.
  Une session Claude compte pour une seule étape d'annulation.
- **Pourquoi la boucle tourne sur l'appareil** : les outils agissent sur le
  projet ouvert (mémoire de l'app, audio local, rendu hors ligne). Il n'y a
  rien à héberger, et rien d'autre que le texte ne quitte l'appareil.

## Tests

- `npm test` : 68 tests unitaires.
  - DSP : synthèse des 18 sons, WAV, transitoires, tempo, tonalité, LUFS,
    étirement, vinyle.
  - Ligne de temps et MIDI.
  - Les 15 styles produits par les agents, et les modifications en
    français.
  - Composition des disques du digger.
  - Outils Claude, et la boucle des agents Claude avec un faux client :
    délégation, erreurs d'outils, refus, conversation qui reste valide.
- `node e2e/smoke.mjs` : l'app compilée dans Chromium.
  - Génération par l'interface, lecture, modification, digger, séquenceur,
    annuler.
  - Les 15 styles rendus en audio : pas de NaN, crête sous le plafond.
  - Aucune erreur console, sur PC et sur mobile, avec les captures
    d'écran.
