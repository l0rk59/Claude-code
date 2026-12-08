# Entraînement des agents locaux

Les agents locaux de BeatCrew combinent des règles de métier (harmonie, mélodie, arrangement : voir `docs/DIRECTION-ARTISTIQUE.md`) et des modèles appris sur des données. Ce dossier contient tout ce qu'il faut pour refaire l'apprentissage.

## Le groove des batteurs

- **Données** : [Groove MIDI Dataset](https://magenta.tensorflow.org/datasets/groove) v1.0.0, Magenta (Google LLC), licence **CC BY 4.0**. 1 150 fichiers MIDI, 13,6 heures de batteurs (dont plus de 80 % de professionnels) jouant au clic sur une batterie électronique Roland TD-11.
- **Crédit** : Jon Gillick, Adam Roberts, Jesse Engel, Mark Gorman, Peter Bamman, *Learning to Groove with Inverse Sequence Transformations*, ICML 2019.
- **Archive** : `groove-v1.0.0-midionly.zip`, SHA-256 `651cbc524ffb891be1a3e46d89dc82a1cecb09a57c748c7b45b844c4841dcc1e`.

```bash
bash training/fetch-gmd.sh /tmp/gmd
node training/train-grooves.mjs /tmp/gmd/groove src/agents/trained/grooves.json
npm test   # vérifie les modèles et ce qu'ils ont appris
```

Le script lit les fichiers en 4/4 (560 fichiers des styles utilisés, 8 859 mesures de groove) et apprend, par famille de styles (hip-hop, funk, soul/gospel, afrobeat/highlife, latin/afro-cubain, reggae, dance, pop), pour chaque fût et chaque double croche :

| Donnée | Signification |
|---|---|
| `p` | probabilité d'un coup sur cette double croche |
| `dt` | décalage moyen par rapport à la grille, en double croches, après avoir retiré le swing et le décalage global de l'enregistrement (le *pocket*) |
| `sd` | écart naturel de placement |
| `v`, `vsd` | vélocité moyenne (0-1) et son écart : accents, ghost notes |

Il garde aussi, pour chaque famille, jusqu'à 40 grooves d'une mesure parmi les plus joués (kick, caisse claire, hi-hat, avec les ghost notes) et jusqu'à 32 vrais fills (caisse claire, toms, kick, crash).

Résultat de l'apprentissage :

| Famille | Mesures | Minutes | Swing mesuré | Écart de placement (kick / snare / hat) |
|---|---|---|---|---|
| funk | 2 348 | 104,5 | 50 % | 24 / 25 / 18 ms |
| latin / afro-cubain | 2 933 | 161,6 | 50 % | 19 / 21 / 18 ms |
| afrobeat / highlife | 1 038 | 44,6 | 50 % | 17 / 21 / 16 ms |
| hip-hop | 817 | 43,8 | 50 % | 21 / 22 / 21 ms |
| soul / gospel | 660 | 29,1 | 55 % | 21 / 23 / 17 ms |
| dance | 524 | 16,5 | 52 % | 15 / 18 / 15 ms |
| pop | 276 | 11,5 | 53 % | 21 / 24 / 21 ms |
| reggae | 263 | 11,0 | 50 % | 20 / 34 / 26 ms |

Le fichier produit (`src/agents/trained/grooves.json`, environ 110 Ko) ne contient que ces statistiques et ces motifs, avec la source, la licence et le crédit. L'attribution est affichée dans l'app (Réglages → Crédits et licences).

## Ce qui n'est pas entraîné, et pourquoi

- **Les grilles d'accords** sont écrites à la main à partir de la théorie : le plus grand jeu de données de grilles (Chordonomicon) est sous licence non commerciale.
- **Les mélodies** suivent des règles de composition et une recherche par brouillons notés par le critique : il n'existe pas de corpus de mélodies modernes sous licence libre, et entraîner sur des chansons protégées est exclu.
- **Le timbre** des instruments vient de modèles physiques (`src/audio/dsp/instruments.ts`), pas d'enregistrements.

## Pistes

- Apprendre les goûts de chaque utilisateur sur son appareil, avec son accord.
- Enregistrer des batteurs et des musiciens sous contrat pour des styles absents du jeu de données (trap, drill, amapiano).
