# BeatCrew

**Ton studio de beatmaking, avec une équipe d'agents qui font des beats.**
Android, Windows (et Linux / macOS), même code, même moteur audio.

![Studio des agents](docs/screenshots/desktop-1-agents.png)

BeatCrew réunit ce qu'on attend d'un logiciel de beatmaking (séquenceur pas
à pas, piano roll, pads, sampler, table de mixage, morceau, exports) et une
**équipe de 12 agents** qui travaillent comme une équipe de production :

- **Visio** (directrice artistique) : fixe la direction avant la première
  note (sous-style, palette, couleur, signature, groove, plan du morceau) et
  rend un verdict d'A&R à la fin.
- **Maestro** (producteur et chef de projet) : planifie, répartit le
  travail, fait passer les contrôles qualité et renvoie ce qui ne tient pas.
- **Kicko** (batteur), **Subby** (bassiste et 808), **Harmo** (harmoniste)
  et **Mélo** (mélodiste) écrivent les parties.
- **Crate** (digger et sampleur) presse des disques, les découpe et les
  retourne.
- **Sona** (sound designer) fabrique les sons.
- **Archi** (arrangeur) construit la structure du morceau.
- **Mixo** (ingé mix) et **Masta** (ingé mastering) mixent et masterisent.
- **Critik** note les versions.

Les dossiers du projet :

| Dossier | Contenu |
| --- | --- |
| [docs/RECHERCHE.md](docs/RECHERCHE.md) | Les logiciels du marché : fonctions, prix, parties payantes |
| [docs/DIRECTION-ARTISTIQUE.md](docs/DIRECTION-ARTISTIQUE.md) | La bible musicale : règles de cohérence, lanes, groove, son, contrôles qualité, métiers |
| [docs/EVALUATION.md](docs/EVALUATION.md) | Le moteur musical mesuré avant / après sur 90 morceaux, et le son comparé à de vraies productions |
| [docs/MAJOR-ET-BUSINESS.md](docs/MAJOR-ET-BUSINESS.md) | La chaîne de valeur d'une major appliquée aux beats et au produit, modèle économique |
| [docs/INGENIERIE.md](docs/INGENIERIE.md) | Qualité, performance, sécurité, livraison, modèles entraînés, feuille de route |
| [docs/JURIDIQUE.md](docs/JURIDIQUE.md) | Licences, AI Act, droit d'auteur, plateformes, magasins d'applications, RGPD |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Le code |
| [training/README.md](training/README.md) | L'entraînement des agents locaux : de vrais batteurs, et l'oreille qui a écouté de vraies productions |
| [training/CORPUS.md](training/CORPUS.md) | Les 268 productions écoutées (artistes, licences, liens) |

## Ce que fait l'app

| Écran | Contenu |
| --- | --- |
| **Agents** | Brief (texte libre, 15 styles, 9 ambiances, boucle ou morceau complet, sample oui ou non, énergie, complexité, tempo et tonalité, morceau de référence analysé sur l'appareil), fil de discussion avec l'équipe, demandes de changements, actions rapides. |
| **Séquenceur** | Grille par piste, de 1 à 8 mesures. Outils : note, accent, ghost, roll ×2, roll ×3, triolet. Mute, solo, patterns, réglages du son de chaque piste. |
| **Piano roll** | Dessiner, déplacer, allonger et effacer des notes. Grille de 1/4 à 1/32, triolets, vélocité, glissés de 808, lignes de la gamme surlignées, nom des accords au-dessus des mesures, autres pistes en filigrane. |
| **Pads** | 16 pads (kit, chops d'un sample ou gamme d'un instrument), enregistrement en direct quantifié, note repeat (1/8 à 1/32 et triolets), touches du clavier. |
| **Sampler** | Import (WAV, MP3, OGG, FLAC, M4A), enregistrement au micro, digger, forme d'onde avec sélection. Découpe par transitoires, en parts égales ou par temps. Analyse du tempo, de la tonalité et du volume (LUFS). Rogner, normaliser, inverser, fondus, transposer, accélérer façon vinyle, caler au tempo, vieillir au vinyle. Bounce d'un pattern en sample. |
| **Mixeur** | Volume, panoramique, envois reverb et delay, vumètres, mute, solo. Par piste : EQ 3 bandes, coupe-bas et coupe-haut, saturation, compression, sidechain, chorus, largeur stéréo compatible mono. Master : glue, saturation, vinyle, largeur, EQ 4 bandes (graves, bas-médium, présence, aigus), limiteur, volume visé (Streaming, Équilibré, Fort), mesure LUFS. |
| **Morceau** | Sections (intro, refrain, couplet, pont…), pistes coupées par section, transitions (filtre, riser, impact, blanc avant le drop). |
| **Projet** | Sauvegarde automatique sur l'appareil, liste des projets. Export WAV (morceau ou boucle, 24 bits), stems (ZIP), MIDI, fichier projet `.beatcrew`. Import. |
| **Réglages** | Clé API Anthropic, modèles et réflexion de Claude, métronome, notes en Do Ré Mi. |

Tous les sons sont **fabriqués par l'app** : batterie synthétisée (18 types
de sons réglables, chaque coup avec ses variantes de timbre et de force),
instruments modélisés (piano à cordes et marteau, piano électrique, cloches,
boîte à musique, kalimba, marimba, guitare, harpe), synthés, basses (808,
saturée, sub, reese, log drum, contrebasse) et disques samplés. Aucun
échantillon tiers : rien à déclarer. Les fichiers exportés indiquent dans
leurs métadonnées qu'ils ont été faits avec l'assistance d'agents d'IA.

## Les agents

Deux moteurs, au choix (bouton **Local / Claude** dans l'écran Agents).

### Agents locaux : hors ligne, gratuits, en quelques secondes

Chaque agent connaît les 15 styles : trap, drill, boom bap, lo-fi, R&B,
afrobeats, amapiano, afro-trap, reggaeton, house, UK garage, drum & bass,
jersey club, phonk et rage, et 29 sous-styles (« lanes ») : trap sombre,
trap mélodique, plugg, drill UK, boom bap jazzy, afro-love, deep house…

- **Visio** choisit la lane selon l'ambiance et écrit la fiche que tout le
  monde suit : palette, couleur, signature, dosage du groove, plan du
  morceau partie par partie. C'est ce qui rend les parties cohérentes.
- **Sona** monte la palette, fabrique un kit propre au style et l'accorde sur
  la tonalité (kick sur la tonique ou la quinte, snare, toms et congas sur
  des notes de la gamme).
- **Harmo** écrit la grille du refrain, une grille contrastée pour le pont
  et l'accord qui ramène au refrain à la fin de chaque partie. Les voicings
  s'enchaînent au plus près, sans demi-ton serré ni boue dans le grave, et
  restent sous la mélodie.
- **Mélo** écrit un motif, le répète et le développe : question sur 4
  mesures, réponse sur 4. Notes de l'accord sur les temps forts, notes de
  passage prises dans la gamme de l'accord, ossature allégée dans les
  couplets, développement dans le pont, contre-chant qui répond dans les
  silences, dans son propre registre.
- **Kicko** joue avec le groove appris sur **13,6 heures de vrais
  batteurs** (Groove MIDI Dataset) : placement, nuances, ghost notes, et pour
  les styles joués, de vrais grooves et de vrais fills. Un motif de base qui
  revient, une réponse une mesure sur deux, un changement en fin de phrase,
  un fill toutes les 8 mesures, des rolls de hi-hats ; chaque partie a son
  jeu (intro, couplet allégé, pont dépouillé, montée).
- **Subby** suit les accords et le kick de chaque partie, fait glisser la
  808 vers le refrain, tient la basse dans les parties qui respirent, joue
  les lignes de 808 drill, la walking bass, les basses house, dembow ou afro
  et le log drum amapiano.
- **Crate** compose et « presse » un vrai faux disque (soul, jazz, gospel,
  orchestral, rêveur, chœurs ou break de batterie), le vieillit au vinyle,
  l'écoute (tempo, tonalité, transitoires), le découpe et le retourne comme
  sur une MPC : boucle, chops réarrangés ou stabs.
- **Archi** construit le morceau : intro, refrains, couplets, pont, outro
  (ou montée, drop, break en club), avec des transitions (coupure avant le
  refrain, cymbale inversée, impact, montée, filtre, fondu de sortie).
- **Maestro** fait passer un contrôle qualité à chaque partie : une
  mélodie qui frotte avec les accords est réécrite.
- **Mixo** écoute chaque piste seule et règle faders, EQ, panoramique,
  largeur, envois et sidechain, puis compare la courbe tonale du mix à celle
  de vraies productions du style ; **Masta** corrige la couleur et la
  largeur du master vers ces références et monte le volume sans dépasser un
  budget de limiteur (Streaming, Équilibré ou Fort), pour garder le punch.
- **L'oreille** de l'équipe a écouté 527 sorties de netlabels sous licences
  Creative Commons. Elle en a gardé 268, dont elle n'a retenu que des mesures
  (volume, punch, largeur, courbe tonale, mouvement de l'énergie). Ces
  mesures guident le mix, le master et l'arrangement (`training/CORPUS.md`
  pour les crédits).
- **Morceau de référence** : importe un titre dont tu aimes le son ; il est
  analysé sur l'appareil (tempo, tonalité, swing, énergie, couleur du mix) et
  l'équipe s'en inspire sans rien en copier.

  ![Morceau de référence analysé sur l'appareil](docs/screenshots/desktop-1b-reference.png)
- **Critik** écoute le morceau final et note l'harmonie, la basse,
  l'arrangement et le groove ; **Visio** rend son verdict.
- **Tes goûts** : après chaque beat, « J'aime » ou « Pas pour moi » apprend
  à Visio les sous-styles, instruments et tempos que tu préfères, style par
  style, sur ton appareil.

Mesuré sur 90 morceaux, par rapport à la version précédente : les mesures
copiées à l'identique passent de 68 % à 7 %, les notes de mélodie qui
frottent de 1,9 à 0,03 toutes les 8 mesures, et chaque morceau a 5 à 6
parties au lieu de 2 ([docs/EVALUATION.md](docs/EVALUATION.md)).

Dans la discussion, l'équipe locale comprend des demandes en français :
« plus de rolls », « refais la basse avec plus de glissés », « plus
sombre », « mets-le en Sol mineur », « passe à 150 bpm », « digge un
sample », « fais-en un morceau complet », « transforme en house »…

### Mode Claude : des agents qui comprennent tout

Avec ta clé d'API Anthropic (Réglages), **Maestro** devient un agent
Claude. Il lit le projet, fait un plan et délègue aux **spécialistes
Claude** (Kicko, Subby, Harmo, Mélo, Crate, Sona, Mixo), chacun avec son
rôle et ses outils :

- écrire des notes ;
- programmer la batterie en grille ;
- régler les sons ;
- digger ;
- arranger ;
- mixer ;
- écouter le mix (mesures LUFS et équilibre spectral).

Ils peuvent aussi lancer les moteurs locaux pour un premier jet, puis le
réécrire. Une demande libre (« un drill sombre façon BO de film avec un
sample de chœur ») part d'un premier jet local que l'équipe Claude
retravaille.

- Par défaut, **Claude Opus 5.5** pour tous, avec réflexion adaptative. Le
  modèle et le niveau de réflexion se règlent pour Maestro et pour les
  spécialistes.
- **Prise en charge** : streaming, cache de prompt, outils validés avant
  exécution. En cas de refus du modèle principal, la requête est relancée
  côté serveur sur un modèle de repli (`fallbacks: "default"`).
- La boucle d'agents tourne **sur l'appareil** : les outils agissent sur le
  projet ouvert, seul le texte part vers l'API.
- Le coût estimé de la session s'affiche dans le studio.

La clé reste sur l'appareil. Elle n'est envoyée qu'à `api.anthropic.com`.

## Installer

### Android

L'APK est construit par GitHub Actions : **Actions > BeatCrew > dernière
exécution > Artifacts**. Installe-le sur le téléphone (autoriser
l'installation d'applications inconnues). Android 8.0 minimum.

### Windows

Deux fichiers, construits par GitHub Actions (mêmes artefacts) ou en local
avec `npm run dist:win` :

- `BeatCrew-Setup-1.0.0.exe` : installeur (choix du dossier, raccourcis) ;
- `BeatCrew-1.0.0-portable.exe` : se lance sans installation.

Windows SmartScreen peut avertir parce que l'application n'est pas signée :
**Informations complémentaires > Exécuter quand même**.

### Publier une version

```
# mettre la version dans package.json et electron/app/package.json, puis
git tag beatcrew-v1.0.1
git push origin beatcrew-v1.0.1
```

GitHub construit l'APK et l'app Windows, puis publie une release « BeatCrew
1.0.1 ». L'APK n'est publié que s'il est signé avec la clé de release : ce
sont les mêmes secrets que PrivateLM (voir [../docs/publier.md](../docs/publier.md)).

## Développer

```
cd beatcrew
npm install
npm run dev          # l'app dans le navigateur
npm test             # 86 tests (DSP, agents, musique, outils Claude)
npm run build        # version web dans dist/
node e2e/smoke.mjs   # test complet dans Chromium : les 15 styles, captures
npm run eval         # 90 morceaux pour le banc d'évaluation musicale
```

- **Évaluer le moteur musical** : voir [docs/EVALUATION.md](docs/EVALUATION.md).
- **Réentraîner le groove** : `bash training/fetch-gmd.sh /tmp/gmd`, puis
  `node training/train-grooves.mjs /tmp/gmd/groove src/agents/trained/grooves.json`
  ([training/README.md](training/README.md)).

- **Android** : `npm run build && npx cap sync android`, puis ouvrir
  `android/` dans Android Studio. La CLI Capacitor demande Node 24.
- **Windows** : `npm run dist:win` (fichiers dans `release/`).
- **Linux** : `npm run dist:linux`.

Architecture, modèle de données et fonctionnement des agents :
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
