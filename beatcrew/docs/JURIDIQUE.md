# Juridique et conformité

État au 8 décembre 2026. Ce document n'est pas un avis juridique : il recense ce que BeatCrew fait déjà et ce qu'il faut faire valider par un avocat (propriété intellectuelle, numérique) avant une commercialisation.

## 1. Licences de ce que l'app embarque

| Élément | Licence | Conséquence |
|---|---|---|
| Code de BeatCrew | MIT (`package.json`) | À confirmer si l'app devient commerciale : une licence propriétaire est possible pour les versions payantes |
| React, Zustand, Immer, fflate, zod, SDK Anthropic | MIT | Mention des copyrights dans les notices (à générer automatiquement : voir `docs/INGENIERIE.md`) |
| Capacitor | MIT | idem |
| Electron | MIT (Chromium : BSD et autres) | Les notices de Chromium sont fournies par Electron dans le paquet |
| **Groove MIDI Dataset** (Magenta, Google LLC) | **CC BY 4.0** | Usage commercial permis **avec attribution**. Faite dans l'app (Réglages → Crédits et licences), dans `src/agents/trained/grooves.json` (champs `source`, `url`, `credit`) et dans ce dépôt. Seules des statistiques sont embarquées, aucun enregistrement |
| Sons de batterie, instruments, disques du digger | Générés par le code de l'app | Aucun échantillon tiers, rien à déclarer ni à « clearer » |

### Données écartées

- **Chordonomicon** (666 000 grilles d'accords) : sa fiche Hugging Face indique aujourd'hui **CC BY-NC 4.0** (usage non commercial). L'entraîner dans l'app rendrait la commercialisation fragile : il n'est pas utilisé. Les grilles d'accords de BeatCrew sont écrites à la main à partir de la théorie musicale (une suite d'accords n'est pas protégeable en soi).
- **Mélodies de chansons existantes** : jamais utilisées pour entraîner ou générer. Une mélodie est protégée par le droit d'auteur.
- **Voix et timbres d'artistes** : aucun clonage.

## 2. AI Act européen (règlement 2024/1689)

**Article 50(2), marquage des contenus générés.** Les fournisseurs de systèmes d'IA qui génèrent du son doivent marquer ces contenus dans un format lisible par machine et détectable comme généré par une IA. Cette obligation s'applique depuis le 2 août 2026 aux systèmes mis sur le marché à partir de cette date ; le « Digital Omnibus » adopté en 2026 n'a laissé qu'un délai jusqu'au 2 décembre 2026 aux systèmes déjà sur le marché avant le 2 août. BeatCrew sort après : **l'obligation s'applique dès la première version publique**.

Ce que fait BeatCrew :

- chaque WAV exporté (morceau et stems) contient un bloc de métadonnées `LIST/INFO` : titre, logiciel (`BeatCrew`), date, et un commentaire « composition générée avec l'assistance d'agents d'IA (AI-generated content) » (`src/state/files.ts`, `wavInfo`) ;
- l'app l'explique dans Réglages → Crédits et licences.

À faire avant une publication grand public :

1. ajouter un **filigrane audio imperceptible** (les métadonnées disparaissent si le fichier est réencodé ou réenregistré) ; le code de bonnes pratiques de la Commission sur le marquage recommande de combiner plusieurs techniques ;
2. ajouter des **Content Credentials (C2PA)** aux exports, et la mention dans les exports MIDI (texte de métadonnées) ;
3. faire valider par un avocat l'exception éventuelle : quand l'utilisateur réécrit lui-même l'essentiel, le contenu n'est plus « généré » au sens strict. Par prudence, BeatCrew marque tout.

**Article 50(4)** (hypertrucages) : ne concerne pas BeatCrew tant qu'aucune voix ni aucun artiste réel n'est imité.

## 3. Droit d'auteur sur un beat fait avec des agents

- **France et Union européenne** : une œuvre est protégée si elle porte l'empreinte de la personnalité de son auteur, une personne physique. Un beat généré sans choix humains créatifs n'est probablement pas protégeable ; un beat que l'utilisateur dirige (brief, choix, réécriture, arrangement, mix) peut l'être pour sa part créative. Conseil à donner aux utilisateurs : garder les projets `.beatcrew` (ils montrent les étapes et les modifications), retravailler les parties.
- **Sacem** : les œuvres créées avec l'assistance d'une IA peuvent être déclarées si la part essentielle du processus créatif est humaine ; un contenu généré à 100 % ne l'est pas. La Sacem s'oppose depuis octobre 2023 à la fouille de son répertoire par les IA (sans rapport avec BeatCrew, qui n'utilise aucun répertoire). Une proposition de loi sur la présomption d'utilisation des œuvres par les IA était en discussion en 2026 : à suivre.
- **États-Unis** : l'Office du copyright refuse la protection des éléments générés sans contrôle humain suffisant, et l'accepte pour la sélection, l'arrangement et les modifications humaines.

À écrire dans les conditions d'utilisation : l'utilisateur est titulaire de ce qu'il crée avec l'app dans la mesure permise par la loi ; BeatCrew ne revendique rien sur les beats ; aucune garantie que tout beat soit protégeable.

## 4. Plateformes de diffusion

- **Spotify** (politique de septembre 2025) : l'usage de l'IA n'est pas pénalisé en soi ; mentions d'IA optionnelles dans les crédits via le standard DDEX ; filtre anti-spam (uploads massifs, doublons, morceaux artificiellement courts) ; clonage de voix interdit sans l'accord de l'artiste. Conseil aux utilisateurs : déclarer l'assistance IA à leur distributeur, ne pas publier des dizaines de variantes quasi identiques.
- **Deezer** détecte les morceaux **entièrement** générés par IA (depuis juin 2025), étiquette les albums qui en contiennent, les retire des playlists éditoriales et des recommandations algorithmiques, et a annoncé en octobre 2026 un réglage pour les masquer de la recherche. Un beat retravaillé par l'utilisateur dans BeatCrew n'est pas un audio généré d'un bloc, mais la prudence reste de mise.
- **YouTube** demande de signaler les contenus synthétiques réalistes ; pour un instrumental, la mention en description suffit en pratique.
- **Distributeurs** (DistroKid, TuneCore, Believe…) : chacun a ses règles sur l'IA ; elles évoluent vite. À vérifier au moment de la sortie.

## 5. Magasins d'applications

- **Google Play** : depuis le 31 août 2026, les nouvelles apps et mises à jour doivent cibler Android 16 (API 36) ou plus. BeatCrew cible l'API 37. Les nouvelles apps doivent être publiées en **App Bundle (AAB)** : le CI produit désormais un `.aab` signé quand la clé de publication est configurée. La politique « contenu généré par IA » de Google Play exige un moyen, **dans l'app**, de signaler aux développeurs un contenu offensant généré : il faut un bouton « Signaler » sur les messages de l'équipe (le texte libre de Claude est le seul contenu sensible) relié à un service de réception des signalements. C'est un prérequis à la publication sur le Play Store. Remplir aussi le formulaire « Sécurité des données » (voir §6).
- **Windows** : un exécutable non signé déclenche SmartScreen. Signature recommandée (Azure Trusted Signing ou certificat de signature de code), puis Microsoft Store ou winget.

## 6. Données personnelles (RGPD)

- BeatCrew ne collecte rien : pas de compte, pas d'analytics, pas de télémétrie. Les projets restent sur l'appareil (IndexedDB).
- **Mode Claude** : l'utilisateur fournit sa propre clé API. Ses demandes et l'état du projet sont envoyés à l'API d'Anthropic pour ce traitement uniquement ; l'app doit le dire au moment où l'utilisateur active le mode (à ajouter dans l'écran Réglages) et dans une politique de confidentialité. Les conditions d'Anthropic s'appliquent à l'utilisateur et à l'éditeur.
- La clé API est stockée sur l'appareil : sous Windows (et macOS, Linux avec trousseau), chiffrée par le système (`safeStorage`) ; sous Android et dans la démo web, dans le stockage privé de l'app, non chiffré (Android Keystore prévu). Voir `docs/INGENIERIE.md`.
- Si un jour des statistiques d'usage sont collectées : opt-in, anonymisées, finalité écrite, durée de conservation, registre des traitements.

## 7. Ce que BeatCrew s'interdit

- Produire un « type beat » au nom d'un artiste ou imiter une voix réelle.
- Utiliser des enregistrements, des samples ou des mélodies de tiers sans licence.
- Prétendre qu'un beat est « 100 % original et protégé » : la loi ne le garantit pas pour un contenu généré.

## 8. Avant la commercialisation : la liste

1. Choisir la licence du code des versions payantes (MIT, double licence ou propriétaire).
2. Rédiger les conditions d'utilisation, la politique de confidentialité et les mentions légales (éditeur, hébergeur de la page web).
3. Filigrane audio et C2PA (§2).
4. Bouton « Signaler » sur le texte généré par Claude (§5).
5. Notices des licences tierces générées automatiquement dans l'app (§1).
6. Vérifier la marque « BeatCrew » (INPI, EUIPO) et le nom de domaine.
7. Faire relire le tout par un avocat.

## Sources

- [Groove MIDI Dataset, Magenta](https://magenta.tensorflow.org/datasets/groove) · [fiche de Chordonomicon](https://huggingface.co/datasets/ailsntua/Chordonomicon)
- AI Act et Digital Omnibus : [CMS](https://cms.law/en/gbr/publication/digital-omnibus-on-ai-adjusted-timelines-and-transitional-provisions-explained), [Goodwin](https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force), [Gibson Dunn](https://www.gibsondunn.com/eu-ai-act-omnibus-agreement-postponed-high-risk-deadlines-and-other-key-)
- Spotify : [« Fighting impersonation, spam, and deception »](https://newsroom.spotify.com/2025-09-25/spotify-strengthens-ai-protections/), [TechCrunch](https://techcrunch.com/2025/09/25/spotify-updates-ai-policy-to-label-tracks-cut-down-on-spam)
- Sacem et IA : [Paperjam](https://paperjam.lu/article/-29), [Music in Africa](https://www.musicinafrica.net/node/393275)
- Deezer : [annonce du marquage IA](https://newsroom-deezer.com/2025/06/deezer-launches-worlds-first-ai-tagging-system-for-music-streaming/), [TechRadar sur le réglage de recherche](https://techradar.com/audio/audio-streaming/youtube-music-adds-ai-labels-to-warn-you-about-slop-as-deezer-goes-further-with-new-on-off-toggle-for-millions-of-ai-generated-songs)
- Google Play : [exigences de niveau d'API cible](https://developer.android.com/google/play/requirements/target-sdk), [aide Play Console](https://support.google.com/googleplay/android-developer/answer/11926878), [politique sur le contenu généré par IA](https://support.google.com/googleplay/android-developer/answer/14094294)
