// Maestro, the producer: reads the brief, plans the beat and runs the crew
// in order (sound design, sampling, harmony, drums, bass, melody, arrangement,
// mix, mastering), then the critic. Also understands change requests in
// plain French without any connection (keywords), for the offline mode.

import type { ChordInfo, DrumType, KeySignature, Note, Project, ScaleName, Track } from '../core/types';
import { Rng } from '../core/random';
import { DEFAULT_FX, DEFAULT_MASTER } from '../core/presets';
import { makeSamplerTrack, newPattern } from '../core/project';
import { NOTE_NAMES, chordName, keyLabel, mod, transposeInterval } from '../core/theory';
import { GENRES, genreById, type GenreProfile } from './genres';
import { buildKit, makeBass, makeInstrument, pickPreset, tuneKit } from './music/sounds';
import { chordPart, generateProgression, padPart, chooseKey } from './music/harmony';
import { generateDrums } from './music/drums';
import { generateBass } from './music/bass';
import { generateMelody } from './music/melody';
import { buildSections, describeSections } from './music/arrange';
import { autoMaster, autoMix } from './music/mixing';
import { digRecord, flipBreak, flipRecord, type DigResult } from './music/digger';
import { checkAborted, type AgentContext, type Brief } from './types';

export interface PromptHints {
  genre?: string;
  mood?: string;
  bpm?: number;
  key?: KeySignature;
  sample?: boolean;
  noBass?: boolean;
  melodyPreset?: string;
  energy?: number;
  complexity?: number;
  rolls?: number;
}

const GENRE_WORDS: Array<[RegExp, string]> = [
  [/afro.?trap/, 'afrotrap'],
  [/amapiano|log ?drum/, 'amapiano'],
  [/afro ?beat|afrobeats|afro\b/, 'afrobeats'],
  [/drill/, 'drill'],
  [/boom ?bap|old ?school|90'?s/, 'boombap'],
  [/lo.?fi|lofi/, 'lofi'],
  [/r'?n'?b|rnb|trap ?soul/, 'rnb'],
  [/reggaeton|dembow|latino/, 'reggaeton'],
  [/house/, 'house'],
  [/garage|ukg|2.?step/, 'ukg'],
  [/drum ?(and|&|n) ?bass|dnb|jungle/, 'dnb'],
  [/jersey/, 'jerseyclub'],
  [/phonk|memphis|drift/, 'phonk'],
  [/rage/, 'rage'],
  [/trap/, 'trap'],
];

const MOOD_WORDS: Array<[RegExp, string]> = [
  [/sombre|dark|noir|glauque|lugubre/, 'sombre'],
  [/triste|m[ée]lancol|nostalg|sad/, 'mélancolique'],
  [/[ée]nerg|hype|dansant|festif|bounce/, 'énergique'],
  [/chill|calme|d[ée]tente|relax|doux/, 'chill'],
  [/joyeu|heureu|happy|ensoleill|lumineu|gai/, 'joyeux'],
  [/[ée]pique|cin[ée]ma|film|grandiose|orchestr/, 'épique'],
  [/planant|r[êe]v|dreamy|a[ée]rien|atmosph/, 'planant'],
  [/agressi|violent|hard|[ée]nerv[ée]|brutal/, 'agressif'],
  [/romanti|love|amour|sensuel|sexy/, 'romantique'],
];

const INSTRUMENT_WORDS: Array<[RegExp, string]> = [
  [/piano [ée]lectrique|rhodes|e.?piano/, 'epiano'],
  [/piano/, 'piano'],
  [/guitar/, 'guitar'],
  [/fl[ûu]te/, 'flute'],
  [/cloche|bell/, 'bells'],
  [/corde|violon|string/, 'strings'],
  [/ch(œ|oe)ur|choir|voix/, 'choir'],
  [/orgue|organ/, 'organ'],
  [/marimba/, 'marimba'],
  [/kalimba/, 'kalimba'],
  [/bo[îi]te [àa] musique|music ?box/, 'musicbox'],
  [/supersaw/, 'supersaw'],
  [/cuivre|brass|trompette/, 'brass'],
  [/cowbell/, 'drum:cowbell'],
  [/pluck/, 'pluck'],
  [/synth|lead/, 'lead'],
];

const SOLFEGE: Record<string, number> = { do: 0, 'ré': 2, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11, c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

export function interpretPrompt(text: string): PromptHints {
  const t = text.toLowerCase();
  const h: PromptHints = {};
  if (!t.trim()) return h;
  for (const [re, id] of GENRE_WORDS) if (re.test(t)) { h.genre = id; break; }
  for (const [re, id] of MOOD_WORDS) if (re.test(t)) { h.mood = id; break; }
  const bpm = /(\d{2,3})\s*bpm/.exec(t);
  if (bpm) h.bpm = Math.max(50, Math.min(220, parseInt(bpm[1], 10)));
  const key = /\b(do|ré|re|mi|fa|sol|la|si|[a-g])\s*(#|♯|dièse|b|♭|bémol)?\s*(mineur|majeur|minor|major|min|maj|m)\b/i.exec(text);
  if (key) {
    let root = SOLFEGE[key[1].toLowerCase()] ?? 0;
    const acc = (key[2] ?? '').toLowerCase();
    if (acc === '#' || acc === '♯' || acc === 'dièse') root += 1;
    if (acc === 'b' || acc === '♭' || acc === 'bémol') root -= 1;
    const minor = /^(mineur|minor|min|m)$/i.test(key[3]);
    h.key = { root: mod(root, 12), scale: minor ? 'minor' : 'major' };
  }
  if (/sans sample|pas de sample/.test(t)) h.sample = false;
  else if (/sample|chop|vinyle|disque|digg|flip/.test(t)) h.sample = true;
  if (/sans (808|basse)|pas de (808|basse)/.test(t)) h.noBass = true;
  for (const [re, preset] of INSTRUMENT_WORDS) if (re.test(t)) { h.melodyPreset = preset; break; }
  if (/simple|minimal|[ée]pur[ée]/.test(t)) { h.complexity = 0.2; h.energy = -0.25; }
  if (/complexe|technique|charg[ée]|riche/.test(t)) { h.complexity = 0.9; h.energy = 0.2; }
  if (/roll/.test(t)) h.rolls = 1.8;
  return h;
}

const NOUNS = ['Brume', 'Néon', 'Orage', 'Cendre', 'Velours', 'Béton', 'Comète', 'Mirage', 'Écho', 'Givre', 'Asphalte', 'Ombre', 'Vertige', 'Éclipse', 'Sirène', 'Rivière', 'Fumée', 'Satellite', 'Pluie', 'Lueur'];
const TAILS: Record<string, string[]> = {
  sombre: ['de minuit', 'sans retour', 'du sous-sol', 'en noir', 'des bas-fonds'],
  'mélancolique': ['de novembre', 'sous la pluie', 'd’hier', 'en sourdine', 'du quai'],
  'énergique': ['en feu', 'à pleine vitesse', 'du dancefloor', 'sous tension', 'du stade'],
  chill: ['du dimanche', 'en douceur', 'du balcon', 'au ralenti', 'de la plage'],
  joyeux: ['d’été', 'en couleurs', 'du matin', 'sous le soleil', 'de fête'],
  'épique': ['des titans', 'de l’empire', 'du dernier acte', 'des sommets', 'de la légende'],
  planant: ['dans les nuages', 'en apesanteur', 'd’ailleurs', 'des étoiles', 'en suspens'],
  agressif: ['d’acier', 'sans pitié', 'du ring', 'en fusion', 'des tranchées'],
  romantique: ['de velours', 'à deux', 'de la nuit', 'au clair de lune', 'en secret'],
};

export function beatName(mood: string, rng: Rng): string {
  return `${rng.pick(NOUNS)} ${rng.pick(TAILS[mood] ?? TAILS.sombre)}`;
}

function drumRefs(tracks: Track[]) {
  return tracks.filter((t) => t.kind === 'drum' && t.drum).map((t) => ({ id: t.id, role: t.role, type: t.drum!.type as DrumType }));
}

/** A score as shown to the user (the critic adds a little noise to break ties). */
function pct(score: number): number {
  return Math.round(Math.max(0, Math.min(1, score)) * 100);
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

export async function produceBeat(brief: Brief, ctx: AgentContext): Promise<Project> {
  const seed = brief.seed ?? Math.floor(Math.random() * 1e9);
  const rng = new Rng(seed);
  const hints = interpretPrompt(brief.prompt ?? '');
  const genre = genreById(hints.genre ?? brief.genre);
  const mood = hints.mood ?? (brief.mood || rng.pick(genre.moods));
  const energy = clamp01(brief.energy + (hints.energy ?? 0));
  const complexity = clamp01(hints.complexity ?? brief.complexity);
  const log = ctx.log;

  log('producer', 'start', `Brief reçu : ${genre.name}, ambiance ${mood}${brief.prompt ? ` — « ${brief.prompt.slice(0, 140)} »` : ''}.`);
  let bpm = brief.bpm ?? hints.bpm;
  if (!bpm) {
    const [lo, hi] = genre.bpm;
    const moodShift = mood === 'chill' || mood === 'planant' || mood === 'mélancolique' ? -0.15 : mood === 'énergique' || mood === 'agressif' ? 0.15 : 0;
    bpm = Math.round(lo + (hi - lo) * clamp01(0.5 + (energy - 0.5) * 0.6 + moodShift + rng.float(-0.25, 0.25)));
  }
  const swing = Math.round(rng.float(genre.swing[0], genre.swing[1]));
  const key = chooseKey(genre, mood, rng, brief.key ?? hints.key);
  const full = brief.structure === 'song';
  const canSample = !!ctx.render;
  const wantSample = brief.sampling === 'on' || hints.sample === true || (brief.sampling === 'auto' && hints.sample !== false && rng.chance(genre.sampling));
  const useSample = wantSample && canSample;
  if (wantSample && !canSample) log('producer', 'warn', 'Pas de moteur audio disponible : je fais ce beat sans sample.');
  log('producer', 'info', `Plan : ${bpm} BPM, swing ${swing} %, ${keyLabel(key)}, ${full ? 'morceau complet' : 'boucle de 4 mesures'}${useSample ? ', construit autour d’un sample' : ''}. J’envoie l’équipe.`);

  // 1. sound design
  log('sound', 'start', 'Je fabrique un kit pour ce style…');
  const kit = buildKit(genre, mood, rng);
  const tunedCount = tuneKit(kit, key);
  const tracks: Track[] = [...kit];
  let bass: Track | null = null;
  if (!hints.noBass) {
    bass = makeBass(genre, mood, rng);
    tracks.push(bass);
  }
  log('sound', 'done', `Kit prêt : ${kit.map((t) => t.name).join(', ')}${bass ? ` + ${bass.name}` : ''}.${tunedCount ? ` ${tunedCount} sons accordés en ${keyLabel(key)}.` : ''}`);
  checkAborted(ctx.signal);

  const A = newPattern('Refrain (A)', 64);
  const B = newPattern('Couplet (B)', 64);
  let chords: ChordInfo[] | null = null;
  let dig: DigResult | undefined;

  // 2. sampling
  if (useSample) {
    const styles = hints.sample && /break|batterie/.test((brief.prompt ?? '').toLowerCase()) ? ['break' as const] : genre.digStyles;
    const style = rng.pick(styles);
    const shift = genre.id === 'boombap' && style !== 'break' && rng.chance(0.5) ? rng.pick([3, 4, 5]) : 0;
    log('digger', 'start', `Je pars digger un disque ${style === 'break' ? 'de batterie' : style}${shift ? ` que je vais accélérer de ${shift} demi-tons (soul accélérée)` : ''}…`);
    try {
      dig = await digRecord({ style, bpm, key, shift }, rng, ctx);
      const chops = makeSamplerTrack(dig.sampleId, {
        name: style === 'break' ? 'Break (chops)' : 'Sample (chops)',
        role: 'chops',
        sampler: { mode: 'slices', slices: dig.slices, pitch: dig.shift, choke: true, attack: 0.003, release: 0.02, sampleBpm: dig.bpm },
      });
      tracks.push(chops);
      if (style === 'break') {
        const fA = flipBreak(dig, 4, genre, rng);
        const fB = flipBreak(dig, 4, genre, rng);
        A.notes[chops.id] = fA.notes;
        B.notes[chops.id] = fB.notes;
        log('digger', 'done', fA.report);
      } else {
        // the verse keeps the same chops so the harmony stays the same
        const fA = flipRecord(dig, 4, rng);
        A.notes[chops.id] = fA.notes;
        B.notes[chops.id] = fA.notes;
        chords = fA.chords;
        log('digger', 'done', fA.report);
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      log('digger', 'warn', `Le disque n’a pas pu être pressé (${(e as Error).message}). On continue sans sample.`);
    }
  }
  checkAborted(ctx.signal);

  // 3. harmony
  const richness = mood === 'planant' || mood === 'romantique' || mood === 'chill' ? 0.5 : 0.1;
  if (!chords) {
    log('harmony', 'start', `Je cherche une grille en ${keyLabel(key)}…`);
    chords = generateProgression(genre, key, { bars: 4, complexity, richness }, rng);
    log('harmony', 'done', `Grille : ${chords.map((c) => c.name).join(' → ')}.`);
  } else {
    log('harmony', 'info', `Je suis les accords du sample : ${chords.map((c) => c.name).join(' → ')}.`);
  }
  const melodicSample = dig && dig.style !== 'break';
  if (genre.chords && !melodicSample && rng.chance(genre.chords.presence)) {
    const preset = pickPreset(genre.chords.presets, mood, rng);
    const inst = makeInstrument('chords', preset, mood, rng, ctx.samples);
    const notes = chordPart(chords, { rhythm: genre.chords.rhythm, low: Math.max(inst.range[0], genre.chords.low), high: Math.min(inst.range[1] + 4, genre.chords.high), bars: 4 }, rng);
    A.notes[inst.track.id] = notes;
    B.notes[inst.track.id] = notes;
    tracks.push(inst.track);
    log('harmony', 'info', `Accords joués au ${inst.track.name.toLowerCase()} (${genre.chords.rhythm}).`);
  }
  checkAborted(ctx.signal);

  // 4. drums
  log('drums', 'start', 'Je programme la batterie…');
  const refs = drumRefs(tracks);
  const rolls = (hints.rolls ?? 1) * (0.6 + energy * 0.8);
  const dA = generateDrums(genre, refs, { bars: 4, density: (energy - 0.5) * 1.2, rolls, complexity, variant: 'A', fill: true }, rng);
  const dB = generateDrums(genre, refs, { bars: 4, density: (energy - 0.5) * 1.2 - 0.15, rolls, complexity, variant: 'B', fill: rng.chance(0.5) }, rng);
  Object.assign(A.notes, dA.notes);
  Object.assign(B.notes, dB.notes);
  log('drums', 'done', 'Batterie du refrain et du couplet prête.', dA.report);
  log('critic', 'info', `Batterie : ${pct(dA.score)}/100 (refrain), ${pct(dB.score)}/100 (couplet).`);
  checkAborted(ctx.signal);

  // 5. bass
  if (bass) {
    log('bass', 'start', 'Je cale la basse sur le kick et les accords…');
    const kick = tracks.find((t) => t.role === 'kick');
    const bp = { bars: 4, style: genre.bass.style, glide: genre.bass.glide, octaveJumps: genre.bass.octaveJumps, low: genre.bass.low, high: genre.bass.high, complexity, density: energy - 0.5 };
    const bA = generateBass(key, chords, kick ? A.notes[kick.id] ?? [] : [], bp, rng);
    const bB = generateBass(key, chords, kick ? B.notes[kick.id] ?? [] : [], bp, rng);
    A.notes[bass.id] = bA.notes;
    B.notes[bass.id] = bB.notes;
    log('bass', 'done', bA.report + '.');
  }
  checkAborted(ctx.signal);

  // 6. melody and counter-melody
  const wantMelody = !!genre.melody && (rng.chance(genre.melody.presence) || !!hints.melodyPreset);
  if (genre.melody && wantMelody && !(melodicSample && rng.chance(0.6))) {
    const preset = hints.melodyPreset ?? pickPreset(genre.melody.presets, mood, rng);
    const inst = makeInstrument('melody', preset, mood, rng, ctx.samples);
    log('melody', 'start', `J’écris la mélodie (${inst.track.name.toLowerCase()})…`);
    const density = clamp01(genre.melody.density + (energy - 0.5) * 0.3);
    const mp = { bars: 4, style: genre.melody.style, density, low: inst.range[0], high: inst.range[1], triplets: genre.melody.triplets, complexity };
    const mA = generateMelody(key, chords, mp, rng);
    const mB = generateMelody(key, chords, { ...mp, density: density * 0.55, style: genre.melody.style === 'arp' ? 'arp' : 'sparse' }, rng);
    A.notes[inst.track.id] = mA.notes;
    B.notes[inst.track.id] = mB.notes;
    tracks.push(inst.track);
    log('melody', 'done', `Mélodie du refrain : ${mA.notes.length} notes ; couplet plus aéré : ${mB.notes.length} notes.`, mA.report);
    log('critic', 'info', `Mélodie : ${pct(mA.score)}/100.`);
  }
  if (genre.counter && rng.chance(genre.counter.presence)) {
    const preset = pickPreset(genre.counter.presets, mood, rng);
    const inst = makeInstrument('counter', preset, mood, rng, ctx.samples);
    inst.track.name = `Nappe (${inst.track.name.toLowerCase()})`;
    A.notes[inst.track.id] = padPart(chords, Math.max(57, inst.range[0]), Math.min(81, inst.range[1]));
    tracks.push(inst.track);
    log('melody', 'info', `Contre-chant en nappe (${preset}) sur le refrain.`);
  }
  for (const t of tracks) {
    A.notes[t.id] = A.notes[t.id] ?? [];
    B.notes[t.id] = B.notes[t.id] ?? [];
  }
  checkAborted(ctx.signal);

  // 7. arrangement
  log('arranger', 'start', full ? 'Je construis la structure du morceau…' : 'Boucle de 4 mesures, prête à tourner.');
  const sections = buildSections(tracks, genre, A.id, B.id, full);
  if (full) log('arranger', 'done', describeSections(sections, bpm));

  const now = Date.now();
  let project: Project = {
    version: 1,
    id: `prj_${seed.toString(36)}`,
    name: brief.name || beatName(mood, rng),
    bpm,
    swing,
    key,
    genre: genre.id,
    mood,
    tracks,
    patterns: [A, B],
    sections,
    master: { ...DEFAULT_MASTER },
    fx: { ...DEFAULT_FX },
    chords: { [A.id]: chords, [B.id]: chords },
    crew: {
      energy,
      complexity,
      seed,
      structure: brief.structure,
      dig: dig ? { sampleId: dig.sampleId, style: dig.style, bpm: dig.bpm, shift: dig.shift } : undefined,
    },
    createdAt: now,
    updatedAt: now,
  };

  // 8. mix and master
  log('mix', 'start', ctx.render ? 'J’écoute chaque piste et je règle les niveaux…' : 'Je règle le mix selon le style…');
  const mixed = await autoMix(project, genre, ctx, A.id);
  project = mixed.project;
  log('mix', 'done', `Mix réglé (${project.tracks.length} pistes).`, mixed.lines.join('\n'));
  checkAborted(ctx.signal);
  log('master', 'start', 'Mastering…');
  const mastered = await autoMaster(project, genre, ctx);
  project = mastered.project;
  log('master', 'done', mastered.lufs !== undefined ? `Volume final ${mastered.lufs.toFixed(1)} LUFS (cible ${genre.mix.lufs}).` : 'Chaîne master réglée.', mastered.lines.join('\n'));

  log('critic', 'done', `Verdict : ${verdict(dA.score)}. Rien n’est figé : tout est modifiable à la main ou en demandant à l’équipe.`);
  log('producer', 'done', `« ${project.name} » est prêt : ${genre.name}, ${bpm} BPM, ${keyLabel(key)}, ${tracks.length} pistes.`);
  return project;
}

function verdict(score: number): string {
  if (score > 0.85) return 'groove solide, fidèle au style';
  if (score > 0.7) return 'bon groove, avec sa personnalité';
  return 'groove original, un peu éloigné du style';
}

// ---------------------------------------------------------------- revisions

function patternsAB(p: Project) {
  return { A: p.patterns[0], B: p.patterns[1] ?? p.patterns[0] };
}

function trackByRole(p: Project, role: Track['role']): Track | undefined {
  return p.tracks.find((t) => t.role === role);
}

function rangeOf(t: Track | undefined, fallback: [number, number]): [number, number] {
  if (!t) return fallback;
  if (t.kind === 'sampler') return [64, 84];
  const presetRange: Record<string, [number, number]> = { bells: [64, 96], flute: [62, 96], musicbox: [69, 100], piano: [55, 84], epiano: [55, 84], lead: [60, 91], supersaw: [55, 91] };
  return presetRange[t.synth?.preset ?? ''] ?? fallback;
}

export function redoDrums(p: Project, genre: GenreProfile, rng: Rng, opts: { rolls?: number; density?: number; complexity?: number }): Project {
  const refs = drumRefs(p.tracks);
  const energy = p.crew?.energy ?? 0.5;
  const complexity = opts.complexity ?? p.crew?.complexity ?? 0.5;
  const { A, B } = patternsAB(p);
  const base = { bars: Math.max(1, A.length / 16), density: opts.density ?? (energy - 0.5) * 1.2, rolls: opts.rolls ?? 0.6 + energy * 0.8, complexity };
  const dA = generateDrums(genre, refs, { ...base, variant: 'A', fill: true }, rng);
  const dB = generateDrums(genre, refs, { ...base, density: base.density - 0.15, variant: 'B', fill: rng.chance(0.5) }, rng);
  return {
    ...p,
    patterns: p.patterns.map((pt) => (pt.id === A.id ? { ...pt, notes: { ...pt.notes, ...dA.notes } } : pt.id === B.id ? { ...pt, notes: { ...pt.notes, ...dB.notes } } : pt)),
  };
}

export function redoBass(p: Project, genre: GenreProfile, rng: Rng, opts: { glide?: number }): Project {
  const bass = trackByRole(p, 'bass');
  if (!bass) return p;
  const kick = trackByRole(p, 'kick');
  const complexity = p.crew?.complexity ?? 0.5;
  const energy = p.crew?.energy ?? 0.5;
  const patterns = p.patterns.map((pt) => {
    const chords = p.chords[pt.id] ?? p.chords[p.patterns[0].id];
    if (!chords) return pt;
    const res = generateBass(p.key, chords, kick ? pt.notes[kick.id] ?? [] : [], {
      bars: Math.max(1, pt.length / 16), style: genre.bass.style, glide: opts.glide ?? genre.bass.glide, octaveJumps: genre.bass.octaveJumps,
      low: genre.bass.low, high: genre.bass.high, complexity, density: energy - 0.5,
    }, rng);
    return { ...pt, notes: { ...pt.notes, [bass.id]: res.notes } };
  });
  return { ...p, patterns };
}

export function redoMelody(p: Project, genre: GenreProfile, rng: Rng, opts: { density?: number }): Project {
  const mel = trackByRole(p, 'melody');
  if (!mel || !genre.melody) return p;
  const [low, high] = rangeOf(mel, [62, 88]);
  const { A, B } = patternsAB(p);
  const chords = p.chords[A.id];
  if (!chords) return p;
  const density = opts.density ?? genre.melody.density;
  const mp = { bars: Math.max(1, A.length / 16), style: genre.melody.style, density, low, high, triplets: genre.melody.triplets, complexity: p.crew?.complexity ?? 0.5 };
  const mA = generateMelody(p.key, chords, mp, rng);
  const mB = generateMelody(p.key, chords, { ...mp, density: density * 0.55, style: genre.melody.style === 'arp' ? 'arp' : 'sparse' }, rng);
  return {
    ...p,
    patterns: p.patterns.map((pt) => (pt.id === A.id ? { ...pt, notes: { ...pt.notes, [mel.id]: mA.notes } } : pt.id === B.id ? { ...pt, notes: { ...pt.notes, [mel.id]: mB.notes } } : pt)),
  };
}

export function redoHarmony(p: Project, genre: GenreProfile, rng: Rng): Project {
  const { A } = patternsAB(p);
  const bars = Math.max(1, A.length / 16);
  const chords = generateProgression(genre, p.key, { bars, complexity: p.crew?.complexity ?? 0.5, richness: 0.2 }, rng);
  const chordTrack = trackByRole(p, 'chords');
  const counter = trackByRole(p, 'counter');
  const patterns = p.patterns.map((pt) => {
    const notes = { ...pt.notes };
    if (chordTrack && genre.chords) {
      const [lo, hi] = rangeOf(chordTrack, [genre.chords.low, genre.chords.high]);
      notes[chordTrack.id] = chordPart(chords, { rhythm: genre.chords.rhythm, low: Math.max(lo, genre.chords.low), high: Math.min(hi + 4, genre.chords.high), bars }, rng);
    }
    if (counter && (pt.notes[counter.id]?.length ?? 0) > 0) notes[counter.id] = padPart(chords, 57, 81);
    return { ...pt, notes };
  });
  const chordsMap: Record<string, ChordInfo[]> = {};
  for (const pt of p.patterns) chordsMap[pt.id] = chords;
  return { ...p, patterns, chords: chordsMap };
}

/** Moves every pitched part to another key. */
export function transposeProject(p: Project, key: KeySignature): Project {
  const shift = transposeInterval(p.key.root, key.root);
  const pitched = new Set(p.tracks.filter((t) => t.kind === 'synth' || t.kind === 'bass' || (t.kind === 'sampler' && t.sampler?.mode === 'chromatic')).map((t) => t.id));
  const chopTracks = p.tracks.filter((t) => t.kind === 'sampler' && t.sampler?.mode === 'slices');
  return {
    ...p,
    key,
    tracks: p.tracks.map((t) => (chopTracks.includes(t) && t.sampler ? { ...t, sampler: { ...t.sampler, pitch: t.sampler.pitch + shift } } : t)),
    patterns: p.patterns.map((pt) => ({
      ...pt,
      notes: Object.fromEntries(Object.entries(pt.notes).map(([id, ns]) => [id, pitched.has(id) ? ns.map((n: Note) => ({ ...n, pitch: n.pitch + shift })) : ns])),
    })),
    chords: Object.fromEntries(Object.entries(p.chords).map(([id, cs]) => [id, cs.map((c) => {
      const tones = c.tones.map((x) => mod(x + shift, 12));
      return { ...c, tones, name: chordName(tones) };
    })])),
  };
}

export interface Revision {
  project: Project;
  summary: string;
  /** a whole new beat was asked for */
  restart?: Brief;
}

/** Understands a change request in plain French (offline). */
export async function reviseBeat(project: Project, instruction: string, ctx: AgentContext): Promise<Revision> {
  const t = instruction.toLowerCase();
  const genre = genreById(project.genre);
  const rng = new Rng(Date.now());
  const done: string[] = [];
  let p = project;
  const log = ctx.log;
  const hints = interpretPrompt(instruction);
  log('producer', 'start', `Demande : « ${instruction} »`);

  const other = hints.genre && hints.genre !== project.genre;
  if (/nouveau beat|refais tout|recommence|autre beat/.test(t) || other) {
    const g = GENRES.find((x) => x.id === (hints.genre ?? project.genre))!;
    log('producer', 'info', `Je relance toute l’équipe sur un nouveau beat ${g.name}.`);
    return {
      project,
      summary: `Nouveau beat ${g.name}`,
      restart: {
        genre: g.id,
        mood: hints.mood ?? project.mood ?? g.moods[0],
        bpm: hints.bpm,
        key: hints.key,
        structure: p.crew?.structure ?? 'loop',
        sampling: hints.sample === true ? 'on' : hints.sample === false ? 'off' : 'auto',
        complexity: p.crew?.complexity ?? 0.5,
        energy: p.crew?.energy ?? 0.5,
        prompt: instruction,
      },
    };
  }

  if (hints.bpm || /plus rapide|acc[ée]l[èe]re|faster|plus vite/.test(t) || /plus lent|ralen|slower|moins vite/.test(t)) {
    const bpm = hints.bpm ?? Math.round(p.bpm + (/plus rapide|acc[ée]l[èe]re|faster|plus vite/.test(t) ? 8 : -8));
    p = { ...p, bpm: Math.max(50, Math.min(220, bpm)) };
    done.push(`tempo à ${p.bpm} BPM`);
    log('producer', 'info', `Tempo réglé à ${p.bpm} BPM.`);
  }

  const darker = /plus sombre|dark|triste|mineur/.test(t);
  const brighter = /plus joyeu|lumineu|happy|majeur|positi/.test(t);
  if (hints.key || darker || brighter) {
    let key: KeySignature = hints.key ?? p.key;
    if (!hints.key) {
      const scale: ScaleName = darker ? (p.key.scale === 'minor' ? 'phrygian' : 'minor') : 'major';
      key = { root: p.key.root, scale };
    }
    p = transposeProject(p, key);
    p = { ...p, key };
    p = redoHarmony(p, genre, rng);
    p = redoMelody(p, genre, rng, {});
    p = redoBass(p, genre, rng, {});
    done.push(`passage en ${keyLabel(key)}`);
    log('harmony', 'done', `Nouvelle grille en ${keyLabel(key)} : ${(p.chords[p.patterns[0].id] ?? []).map((c) => c.name).join(' → ')}.`);
  } else if (/accord|chord|harmon|progression|grille/.test(t)) {
    p = redoHarmony(p, genre, rng);
    p = redoMelody(p, genre, rng, {});
    p = redoBass(p, genre, rng, {});
    done.push('nouvelle grille d’accords');
    log('harmony', 'done', `Grille : ${(p.chords[p.patterns[0].id] ?? []).map((c) => c.name).join(' → ')}. Mélo et Subby suivent.`);
  }

  if (/batterie|drum|groove|kick|snare|hi.?hat|charley|rythm|roll|caisse/.test(t)) {
    const more = /plus|davantage|beaucoup|charg|[ée]nerg/.test(t);
    const less = /moins|simple|calme|minimal|[ée]pur/.test(t);
    p = redoDrums(p, genre, rng, {
      rolls: /roll/.test(t) ? (less ? 0.3 : 1.9) : undefined,
      density: more ? 0.5 : less ? -0.5 : undefined,
      complexity: less ? 0.2 : more ? 0.8 : undefined,
    });
    done.push('nouvelle batterie');
    log('drums', 'done', `Nouvelle batterie${more ? ' plus chargée' : less ? ' plus simple' : ''}.`);
    if (genre.bass.style === '808' && !/808|basse/.test(t)) {
      p = redoBass(p, genre, rng, {});
      log('bass', 'info', 'La 808 suit le nouveau kick.');
    }
  }

  if (/808|basse|bass|sub/.test(t)) {
    const glide = /gliss|slide/.test(t) ? (/moins|sans/.test(t) ? 0.05 : 0.85) : undefined;
    p = redoBass(p, genre, rng, { glide });
    done.push('nouvelle basse');
    log('bass', 'done', `Nouvelle ligne de basse${glide && glide > 0.5 ? ' avec beaucoup de glissés' : ''}.`);
  }

  if (/m[ée]lodie|melody|lead|topline|hook/.test(t)) {
    const density = /simple|moins|calme|a[ée]r/.test(t) ? 0.25 : /plus|charg|rapide/.test(t) ? 0.75 : undefined;
    p = redoMelody(p, genre, rng, { density });
    done.push('nouvelle mélodie');
    log('melody', 'done', 'Nouvelle mélodie écrite et validée par Critik.');
  }

  if (/sample|chop|vinyle|disque|digg|flip/.test(t) && ctx.render) {
    const style = rng.pick(genre.digStyles);
    log('digger', 'start', `Je repars digger (${style})…`);
    const dig = await digRecord({ style, bpm: p.bpm, key: p.key, shift: 0 }, rng, ctx);
    const old = p.tracks.find((x) => x.role === 'chops');
    const chops = makeSamplerTrack(dig.sampleId, {
      name: style === 'break' ? 'Break (chops)' : 'Sample (chops)',
      role: 'chops',
      sampler: { mode: 'slices', slices: dig.slices, pitch: 0, choke: true, attack: 0.003, release: 0.02, sampleBpm: dig.bpm },
    });
    if (old) chops.id = old.id;
    let flipNotes: Note[];
    let flipReport: string;
    let flipChords: ChordInfo[] | null = null;
    if (style === 'break') {
      const f = flipBreak(dig, 4, genre, rng);
      flipNotes = f.notes;
      flipReport = f.report;
    } else {
      const f = flipRecord(dig, 4, rng);
      flipNotes = f.notes;
      flipReport = f.report;
      flipChords = f.chords;
    }
    p = {
      ...p,
      tracks: old ? p.tracks.map((x) => (x.id === old.id ? { ...chops, mixer: old.mixer } : x)) : [...p.tracks, chops],
      patterns: p.patterns.map((pt, i) => ({ ...pt, notes: { ...pt.notes, [chops.id]: i < 2 ? flipNotes : pt.notes[chops.id] ?? [] } })),
    };
    if (flipChords) {
      const cm: Record<string, ChordInfo[]> = {};
      for (const pt of p.patterns) cm[pt.id] = flipChords;
      p = { ...p, chords: cm };
      p = redoBass(p, genre, rng, {});
    }
    done.push('nouveau sample');
    log('digger', 'done', flipReport);
  }

  if (/structure|arrang|morceau complet|refrain|couplet/.test(t)) {
    const { A, B } = patternsAB(p);
    p = { ...p, sections: buildSections(p.tracks, genre, A.id, B.id, true), crew: p.crew ? { ...p.crew, structure: 'song' } : p.crew };
    done.push('structure complète');
    log('arranger', 'done', describeSections(p.sections, p.bpm));
  }

  const mixAsked = /mix|niveau|volume|[ée]quilibr/.test(t);
  const masterAsked = /master|fort|loud|puissan/.test(t);
  if (mixAsked || done.length > 0) {
    const mixed = await autoMix(p, genre, ctx, p.patterns[0].id);
    p = mixed.project;
    if (mixAsked) {
      done.push('mix refait');
      log('mix', 'done', 'Mix refait.', mixed.lines.join('\n'));
    }
  }
  if (masterAsked || mixAsked) {
    const m = await autoMaster(p, genre, ctx);
    p = m.project;
    done.push('master refait');
    log('master', 'done', m.lufs !== undefined ? `Master à ${m.lufs.toFixed(1)} LUFS.` : 'Master refait.', m.lines.join('\n'));
  }

  if (done.length === 0) {
    p = redoMelody(redoDrums(p, genre, rng, {}), genre, rng, {});
    done.push('variation de la batterie et de la mélodie');
    log('producer', 'info', 'Je n’ai pas repéré de consigne précise : voici une variation. En mode Claude, l’équipe comprend les demandes libres.');
  }
  p = { ...p, updatedAt: Date.now() };
  const summary = done.join(', ');
  log('producer', 'done', `Fait : ${summary}.`);
  return { project: p, summary };
}

export function genreOptions(): Array<{ id: string; name: string; bpm: string; description: string }> {
  return GENRES.map((g) => ({ id: g.id, name: g.name, bpm: `${g.bpm[0]}–${g.bpm[1]}`, description: g.description }));
}

export function keyName(key: KeySignature): string {
  return `${NOTE_NAMES[key.root]} ${key.scale}`;
}
