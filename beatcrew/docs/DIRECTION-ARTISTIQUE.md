# Direction artistique : la bible de BeatCrew

Ce document est la référence musicale de l'équipe d'agents. Il dit comment un beat de BeatCrew doit sonner, et pourquoi. Chaque règle est appliquée dans le code : le fichier qui l'applique est indiqué.

## 1. Pourquoi une direction artistique

Un beat sonne « fait par une machine » pour des raisons précises, toujours les mêmes :

| Symptôme | Cause | Réponse de BeatCrew |
|---|---|---|
| La même boucle de 4 mesures tourne pendant 3 minutes | Une seule idée, copiée | Chaque partie du morceau a son propre pattern de 8 ou 16 mesures (intro, refrain, couplets, pont, outro) |
| Batterie raide | Tous les coups sur la grille, à la même force | Placement et nuances appris sur de vrais batteurs ; chaque coup a ses variantes de timbre |
| Batterie qui part dans tous les sens | Variations au hasard à chaque mesure | Un motif de base qui revient, une réponse une mesure sur deux, un changement en fin de phrase, un fill toutes les 8 mesures |
| Mélodie qui ne « tombe » pas juste | Notes choisies dans la gamme sans regarder l'accord | Notes de l'accord sur les temps forts, gamme de l'accord pour les notes de passage |
| Mélodie sans identité | Notes nouvelles à chaque mesure | Un motif rythmique et mélodique, répété puis développé (question / réponse) |
| Parties qui se marchent dessus | Chaque agent travaillait seul | Une fiche commune, des registres séparés, des accords qui laissent de la place à la mélodie |
| Pas de début, pas de fin, pas de surprise | Aucune dramaturgie | Un plan d'énergie, des transitions (coupures, montées, cymbales inversées, fondu) |
| Son « jouet » | Oscillateurs simples | Instruments modélisés (piano à cordes et marteau, piano électrique, cloches, guitare, harpe, mallets) |

La règle d'or : **une direction avant la première note**. Visio, la directrice artistique, écrit une fiche que tous les agents suivent. C'est ce qui rend les parties cohérentes entre elles.

## 2. La fiche DA

Code : `src/agents/music/direction.ts`. Elle est enregistrée dans le projet (`project.crew.vision`) pour que les révisions et le mode Claude la respectent.

| Champ | Exemple | Effet |
|---|---|---|
| Lane (sous-style) | Trap mélodique, Drill UK, Boom bap jazzy, Afro-love, Deep house… | Choix de la palette, du style de mélodie, du rythme des accords, du tempo |
| Couleur | « mélancolique, aérien, émotionnel » | Richesse des accords (septièmes, neuvièmes), choix des presets |
| Signature | « une mélodie qui chante, et un contre-chant qui lui répond au refrain » | Le détail dont on se souvient |
| Palette | accords : piano · mélodie : guitare · contre-chant : cordes | Les instruments de Sona |
| Groove | famille hip-hop, 90 % du placement des batteurs, swing sur les croches | Le jeu de Kicko |
| Rythme harmonique | 1 accord par mesure (ou 1 toutes les 2) | La grille de Harmo |
| Plan du morceau | Intro filtrée → Refrain plein → Couplet allégé → … → Outro en fondu | Le travail d'Archi |
| Règles pour l'équipe | voir §3 | Les contrôles de Maestro et de Critik |

Il y a 29 lanes réparties sur les 15 styles. Elles sont choisies selon l'ambiance demandée.

## 3. Les règles de cohérence (ce que tout le monde respecte)

### Harmonie (Harmo, `harmony.ts`)

- **Une seule grille pour tout le monde.** La mélodie, la basse, le contre-chant, les accords et le sample suivent la même progression, partie par partie.
- **Le refrain porte la grille principale.** Le pont prend une autre couleur de la même tonalité (sous-dominante, relatif) et finit sur l'accord qui ramène au refrain.
- **Turnaround.** La dernière mesure d'une partie qui mène au refrain devient l'accord de retour : la dominante (V) dans les styles fonctionnels (R&B, boom bap, lo-fi, afro, house), le VII dans les styles modaux (trap, drill, phonk, rage).
- **Voicings.** Les accords sont reliés par le plus petit mouvement possible. On évite les secondes dans le grave (son boueux) et les demi-tons serrés (son dur). Les accords de septième et de neuvième sont ouverts en *drop 2*, comme le font les pianistes.
- **Les accords restent sous la mélodie** et choisissent, parmi les rythmes du style, celui qui tape le moins en même temps qu'elle.

### Mélodie (Mélo, `melody.ts`)

- **Un motif d'abord.** Une cellule rythmique d'une mesure (ou deux pour les styles aérés), tirée d'un vocabulaire de rythmes de refrains (3-3-2, contretemps, triolets en trap et drill).
- **Phrasé question / réponse.** Mesures 1-4 : la question, qui finit sur une note ouverte (quinte, seconde). Mesures 5-8 : le début revient, la fin résout (tonique, tierce).
- **Répéter, puis développer.** La mesure 2 est une séquence du motif (même dessin, déplacé avec l'accord) ou le même rythme sur d'autres notes. La mesure 3 reprend la mesure 1 telle quelle si elle sonne juste sur le nouvel accord. C'est ce qui rend un refrain mémorisable.
- **Squelette puis remplissage.** Les temps forts reçoivent une note de l'accord, sur une courbe en arche avec un seul sommet. Les notes faibles relient ces points de quatre façons : marche conjointe, note répétée, arpège de l'accord, broderie. Chaque mélodie a son propre dosage, sa personnalité.
- **La gamme de l'accord.** Les notes de passage viennent de la gamme de l'accord qui sonne à ce moment. Si l'accord contient une note étrangère à la tonalité (la sensible d'un accord de dominante, un accord emprunté), elle remplace la note de la gamme à un demi-ton. Les notes situées un demi-ton au-dessus d'une note de l'accord sont évitées sur les croches.
- **Lâcher avant le changement d'accord.** Une note tenue par-dessus un changement d'accord doit appartenir au nouvel accord ; sinon elle est relâchée juste avant, comme le ferait un musicien. Une note qui commence entre deux temps mais sonne encore sur le temps suivant est jugée comme une note de temps fort.
- **Couplet et pont.** Le couplet garde l'ossature du refrain (les notes sur les temps), plus douce, pour laisser la place à une voix. Le pont développe le motif sur la grille contrastée, en descendant.
- **Contre-chant.** Il répond dans les silences de la mélodie, en notes longues sur les notes-guides des accords (tierces, septièmes), à une quinte au moins d'écart de registre, et reste consonant (tierces, sixtes) avec ce que la mélodie tient.

### Basse (Subby, `bass.ts`)

- **La basse tombe avec le kick** dans les styles 808 (trap, R&B, afro-trap, phonk, rage, jersey club) et dembow (reggaeton).
- **Notes de l'accord sur les temps**, y compris pour la 808 drill qui marche dans la gamme entre deux temps : toute note de basse qui commence sur un temps, ou qui sonne encore sur le temps suivant, est une note de l'accord ; entre les temps, une note de la gamme de l'accord.
- **Couplet allégé, pont tenu.** Le couplet perd quelques notes ; dans les parties qui respirent (pont, break, intro), la basse tient une fondamentale par accord.
- **Fin de partie.** La 808 monte d'une octave et glisse vers la note du refrain ; les autres basses jouent une note d'approche chromatique.

### Batterie (Kicko, `drums.ts` et `groove.ts`)

- **Un motif de base** d'une mesure (ou du pattern de deux mesures du style) se répète : c'est l'identité du groove.
- **Une réponse** : la deuxième mesure de chaque paire peut changer un seul détail, décidé une fois, qui revient à chaque fois.
- **Fin de phrase** : la mesure 4 bouge un peu, la mesure 8 a un vrai fill. Dans les styles organiques, les fills viennent de vrais batteurs (snare, toms, kick). La fin d'une partie est toujours marquée sur le kick ou la caisse claire, même dans un beat « simple ».
- **Mesure de contrôle** : entre 20 % et 60 % des mesures de kick et caisse claire changent par rapport à deux mesures avant. Moins, c'est une machine ; plus, le groove n'a plus d'identité.
- **Les hi-hats** : rolls à la fin des unités de deux mesures, changement de motif à mi-partie (couplet 2, drops).
- **Le placement et les nuances** viennent des modèles appris sur de vrais batteurs (voir §5).
- **Par partie** : intro (hi-hats seulement dans la deuxième moitié, ou kick et hats en club), couplet allégé, pont dépouillé en demi-temps, montée (roulement de caisse claire qui accélère), outro sans batterie ou en fondu.

### Arrangement (Archi, `direction.ts` et `compose.ts`)

- **Le refrain est la partie la plus dense** : contre-chant, open hats, percussions.
- **Le couplet laisse la place à la voix** : batterie allégée, mélodie réduite à son ossature.
- **Transitions** : coupure sur le dernier temps avant un refrain, cymbale inversée qui gonfle dans le premier temps du refrain, impact, montée de bruit, filtre qui s'ouvre sur l'intro, fondu de sortie.
- **Formes** : hip-hop (intro 8, refrain 8, couplet 16, refrain, couplet 16, pont 8, refrain final, outro 8), sample (intro 4, couplets de 16, refrains de 8, pont 4, outro 4), pop (intro, couplet, refrain…), club (intro 16, montée 8, drop 16, break 8, montée, drop 2, outro 16), jersey club (forme courte).

### Mix et mastering (Mixo et Masta, `mixing.ts`)

- Chaque rôle a son espace : coupe-bas sur tout ce qui n'est pas kick ou basse, réverbe et délai selon le rôle, panoramique des percussions, sidechain de la basse et des nappes sur le kick selon le style.
- Les niveaux se règlent à l'écoute (rendus par piste, mesure de la loudness) par rapport au kick.
- Le mastering vise la loudness du style (de -13 LUFS en lo-fi à -7,5 en phonk), mesurée sur 4 mesures du refrain, avec un plafond de limiteur à -1,4 dBFS pour que la crête vraie (entre les échantillons) reste sous -1 dBTP, la recommandation des plateformes de streaming.

## 4. Les contrôles qualité et l'écoute A&R

Maestro, producteur et chef de projet, fait passer un contrôle à chaque étape (`compose.ts`) :

1. **Mélodie du refrain** : au moins 85 % de notes de l'accord sur les temps forts et au plus un frottement. Sinon, Mélo réécrit (trois essais).
2. **Chaque partie** : si deux parties frottent (demi-ton ou neuvième mineure hors de l'accord) plus d'une fois toutes les 4 mesures, la mélodie de la partie est réécrite avec ses vrais accords, puis les accords sont recalés.

À la fin, Critik écoute le morceau entier et Visio rend un verdict d'A&R (`critic.ts`, `reviewProject`) :

| Critère | Ce qui est mesuré |
|---|---|
| Harmonie | Part des notes fortes (mélodie, contre-chant, basse) qui appartiennent à l'accord, moins les frottements entre parties |
| Basse (styles 808 et dembow) | Part des notes de basse qui tombent avec un kick |
| Arrangement | Mouvement du groove (cible 20-60 %) et écart de densité entre refrain et couplet |
| Groove | Part des coups de batterie placés hors grille, rapportée à ce que le style demande |

Le verdict est affiché dans le fil des agents. En dessous de 70 sur un critère, Visio indique quoi redemander (« refais la mélodie », « refais la batterie »).

## 5. Le groove appris sur de vrais batteurs

Les modèles de `src/agents/trained/grooves.json` viennent du **Groove MIDI Dataset** (Magenta, Google LLC, licence CC BY 4.0) : 13,6 heures de batteurs professionnels jouant au clic sur une batterie électronique. Le script `training/train-grooves.mjs` les a appris sur 560 fichiers en 4/4 et 8 859 mesures de groove, en 8 familles : hip-hop, funk, soul/gospel, afrobeat/highlife, latin/afro-cubain, reggae, dance, pop.

Pour chaque famille, chaque fût et chaque double croche de la mesure, le modèle sait :

- **la probabilité d'un coup** (l'empreinte du style) ;
- **le décalage moyen** par rapport à la grille, une fois le swing et le décalage global retirés (le *pocket*). En hip-hop, la caisse claire des temps 2 et 4 arrive légèrement après le kick, ce qui donne le jeu « en arrière du temps » ;
- **l'écart naturel** de placement ;
- **la vélocité moyenne et son écart** : accents sur les temps, ghost notes deux fois plus faibles sur les doubles croches.

Il contient aussi, pour chaque famille, jusqu'à 40 grooves d'une mesure parmi les plus joués (avec leurs ghost notes) et jusqu'à 32 vrais fills.

Chaque style dose ces trois apports (`FEELS` dans `direction.ts`) :

| Style | Famille | Placement | Écart | Nuances | Vrais grooves | Vrais fills |
|---|---|---|---|---|---|---|
| Boom bap | hip-hop | 90 % | 55 % | 90 % | 50 % | 70 % |
| Lo-fi | soul | 100 % | 60 % | 90 % | 35 % | 50 % |
| Afrobeats | afro | 70 % | 35 % | 80 % | 25 % | 50 % |
| R&B | soul | 55 % | 30 % | 70 % | 10 % | 20 % |
| House, UK garage | dance | 35-45 % | 15-20 % | 70 % | 0 | 20-25 % |
| Drum & bass | funk | 50 % | 25 % | 80 % | 0 | 40 % |
| Trap, drill, rage | hip-hop | 5-15 % | 5-10 % | 45-55 % | 0 | 0 |

La trap et la drill sont des musiques programmées : elles restent presque sur la grille, mais leurs hi-hats prennent les nuances d'une main. Le boom bap et le lo-fi sont joués : ils prennent presque tout. Le swing peut porter sur les croches (boom bap, lo-fi), comme sur une MPC réglée en croches.

En plus, **chaque coup de batterie est un peu différent** (`drums.ts` de l'audio) : quatre variantes de timbre en alternance, et trois forces de frappe (un coup doux est plus sourd et moins claquant). Sur un sample importé, chaque coup est très légèrement désaccordé et dosé.

## 6. Le son des instruments

Les instruments acoustiques sont modélisés (`src/audio/dsp/instruments.ts`) plutôt que joués par des oscillateurs :

| Instrument | Modèle |
|---|---|
| Piano | 2 ou 3 cordes par note légèrement désaccordées (chorus naturel), partiels étirés par la raideur des cordes (plus dans l'aigu), partiels aigus qui meurent plus vite, point de frappe du marteau, bruit du marteau et de la table, spectre plus brillant quand on frappe fort |
| Piano électrique | Lame et micro (synthèse FM), « aboiement » des attaques fortes, harmonique de lame qui disparaît vite |
| Cloches | Modes d'une lame métallique (1, 2,76, 5,40, 8,93) et octave de cloche, chacun avec sa durée |
| Boîte à musique | Lame d'acier pincée |
| Kalimba | Lame sur caisse de bois |
| Marimba | Lame de palissandre accordée 1:4:10 sur son tube |
| Guitare | Corde pincée (Karplus-Strong avec position du médiator et accord fractionnaire exact), caisse en bois |
| Harpe | Corde pincée au milieu, longue tenue |

Chaque note est calculée une fois tous les trois demi-tons, en deux nuances, puis jouée comme un sampler (décalage maximal d'un tiers de ton). Le filtre, l'attaque, la relâche et le volume restent réglables. Les instruments sont justes à moins de 6 cents (test `modelled instruments`).

## 7. Les métiers et les agents

| Métier | Ce qu'il apporte | Dans BeatCrew |
|---|---|---|
| Directeur artistique | Une vision, une couleur, une signature, un public | Visio : la fiche DA |
| A&R | Écoute critique, décision de sortie | Visio : le verdict final |
| Producteur / chef de projet | Le plan, les étapes, la qualité, les délais | Maestro : plan de production, contrôles qualité, reprises |
| Compositeur, toplineur | Grille, motif, refrain | Harmo et Mélo |
| Arrangeur | Rôle de chaque partie, entrées et sorties, transitions | Archi |
| Beatmaker / batteur | Groove, variations, fills | Kicko |
| Bassiste | Le lien entre le kick et l'harmonie | Subby |
| Sound designer | Le kit, les instruments, l'accord des fûts sur la tonalité | Sona |
| Digger / sampleur | Trouver, découper et retourner un disque | Crate (disques synthétisés, libres de droits) |
| Ingénieur du son | Équilibre, espace, dynamique | Mixo |
| Ingénieur de mastering | Loudness, plafond, couleur | Masta |

## 8. Ce que l'équipe ne fait pas (encore)

- Écrire des paroles ou chanter.
- Imiter un artiste nommé (aucun « type beat » au nom d'un artiste n'est produit : voir `docs/JURIDIQUE.md`).
- Séparer les pistes d'un morceau existant (stems) ou jouer des plugins VST.

## 9. Vos goûts

Après chaque beat, « J'aime » ou « Pas pour moi » met à jour, pour le style, un score par lane et par instrument, et le tempo des beats gardés (`src/agents/taste.ts`). Visio s'en sert pour les beats suivants : une lane aimée six fois devient environ quinze fois plus probable, une lane rejetée devient rare, et le tempo se rapproche de vos tempos préférés. Tout reste sur l'appareil ; Réglages → Tes goûts permet de tout effacer.
