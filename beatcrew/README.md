# BeatCrew

**Ton studio de beatmaking, avec une équipe d'agents qui font des beats.**
Android, Windows (et Linux / macOS), même code, même moteur audio.

![Studio des agents](docs/screenshots/desktop-1-agents.png)

BeatCrew réunit ce qu'on attend d'un logiciel de beatmaking (séquenceur pas
à pas, piano roll, pads, sampler, table de mixage, morceau, exports) et une
**équipe de 11 agents** qui font tout ce que fait un beatmaker :

- **Maestro** (producteur) : lit ta demande et dirige l'équipe.
- **Kicko** (batteur), **Subby** (bassiste et 808), **Harmo** (harmoniste)
  et **Mélo** (mélodiste) écrivent les parties.
- **Crate** (digger et sampleur) presse des disques, les découpe et les
  retourne.
- **Sona** (sound designer) fabrique les sons.
- **Archi** (arrangeur) construit la structure du morceau.
- **Mixo** (ingé mix) et **Masta** (ingé mastering) mixent et masterisent.
- **Critik** note les versions.

Comparatif des logiciels du marché (fonctions, prix, parties payantes) :
[docs/RECHERCHE.md](docs/RECHERCHE.md).

## Ce que fait l'app

| Écran | Contenu |
| --- | --- |
| **Agents** | Brief (texte libre, 15 styles, 9 ambiances, boucle ou morceau complet, sample oui ou non, énergie, complexité, tempo et tonalité), fil de discussion avec l'équipe, demandes de changements, actions rapides. |
| **Séquenceur** | Grille par piste, de 1 à 8 mesures. Outils : note, accent, ghost, roll ×2, roll ×3, triolet. Mute, solo, patterns, réglages du son de chaque piste. |
| **Piano roll** | Dessiner, déplacer, allonger et effacer des notes. Grille de 1/4 à 1/32, triolets, vélocité, glissés de 808, lignes de la gamme surlignées, nom des accords au-dessus des mesures, autres pistes en filigrane. |
| **Pads** | 16 pads (kit, chops d'un sample ou gamme d'un instrument), enregistrement en direct quantifié, note repeat (1/8 à 1/32 et triolets), touches du clavier. |
| **Sampler** | Import (WAV, MP3, OGG, FLAC, M4A), enregistrement au micro, digger, forme d'onde avec sélection. Découpe par transitoires, en parts égales ou par temps. Analyse du tempo, de la tonalité et du volume (LUFS). Rogner, normaliser, inverser, fondus, transposer, accélérer façon vinyle, caler au tempo, vieillir au vinyle. Bounce d'un pattern en sample. |
| **Mixeur** | Volume, panoramique, envois reverb et delay, vumètres, mute, solo. Par piste : EQ 3 bandes, coupe-bas et coupe-haut, saturation, compression, sidechain, chorus. Master : glue, saturation, vinyle, largeur, limiteur, mesure LUFS. |
| **Morceau** | Sections (intro, refrain, couplet, pont…), pistes coupées par section, transitions (filtre, riser, impact, blanc avant le drop). |
| **Projet** | Sauvegarde automatique sur l'appareil, liste des projets. Export WAV (morceau ou boucle, 24 bits), stems (ZIP), MIDI, fichier projet `.beatcrew`. Import. |
| **Réglages** | Clé API Anthropic, modèles et réflexion de Claude, métronome, notes en Do Ré Mi. |

Tous les sons sont **fabriqués par l'app** : batterie synthétisée (18 types
de sons réglables), synthés (17 presets), basses (808, saturée, sub, reese,
log drum, contrebasse) et disques samplés. Ce que tu produis est donc
**libre de droits**.

## Les agents

Deux moteurs, au choix (bouton **Local / Claude** dans l'écran Agents).

### Agents locaux : hors ligne, gratuits, en quelques secondes

Chaque agent connaît les 15 styles : trap, drill, boom bap, lo-fi, R&B,
afrobeats, amapiano, afro-trap, reggaeton, house, UK garage, drum & bass,
jersey club, phonk et rage. Pour chaque style, il sait le tempo, le swing,
les gammes, les grilles d'accords, les grooves de référence, le style de
basse, les instruments, la structure et la cible de volume.

- **Sona** fabrique un kit propre au style et à l'ambiance, puis l'accorde
  sur la tonalité : kick sur la tonique ou la quinte, snare, toms et congas
  sur des notes de la gamme.
- **Kicko** part des grooves du style, les varie mesure par mesure et ajoute
  des rolls de hi-hats (doubles croches, triolets, 1/64, rolls « pitchés »),
  des ghost notes et des fills. Il garde la meilleure de 8 prises.
- **Harmo** choisit la tonalité (selon le style et l'ambiance) et une grille
  écrite pour ce mode (majeur ou mineur, V harmonique en drill). Il ajoute
  des substitutions sans accord diminué accidentel et enchaîne les voicings
  au plus près.
- **Mélo** compose un motif puis le développe : répétition, séquence sur
  l'accord suivant, réponse, cadence. Il garde le meilleur de 12 brouillons
  notés par Critik.
- **Subby** suit les accords et le kick. Il fait glisser la 808, joue sur
  les octaves, joue les lignes de 808 drill, la walking bass, les basses
  house, dembow ou afro et le log drum amapiano.
- **Crate** compose et « presse » un vrai faux disque (soul, jazz, gospel,
  orchestral, rêveur, chœurs ou break de batterie), le vieillit au vinyle,
  l'écoute (tempo, tonalité, transitoires), le découpe et le retourne comme
  sur une MPC : boucle, chops réarrangés ou stabs. Il peut aussi le presser
  plus grave pour l'accélérer en soul « chipmunk ». Pour un break, il
  reconnaît les kicks, snares et hats avant de les re-séquencer.
- **Mixo** écoute chaque piste seule (rendu hors ligne et mesure en LUFS),
  puis règle les faders, l'EQ, le panoramique, les envois et le sidechain.
- **Masta** écoute le mix et pousse le limiteur jusqu'à la cible du style
  (environ -8 LUFS en trap, -13 en lo-fi), crête vraie sous -1 dBTP.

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
npm test             # tests unitaires (DSP, agents, outils Claude)
npm run build        # version web dans dist/
node e2e/smoke.mjs   # test complet dans Chromium : les 15 styles, captures
```

- **Android** : `npm run build && npx cap sync android`, puis ouvrir
  `android/` dans Android Studio. La CLI Capacitor demande Node 24.
- **Windows** : `npm run dist:win` (fichiers dans `release/`).
- **Linux** : `npm run dist:linux`.

Architecture, modèle de données et fonctionnement des agents :
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
