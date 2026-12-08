// The production plan, part by part. Once Visio has written the direction,
// the crew composes every part of the song from the same material: one
// harmonic plan (the hook's progression, a contrasting one for the bridge,
// turnarounds that lead back to the hook), one melody (stated in the hook,
// thinned in the verses, developed in the bridge), drums and bass written for
// what each part has to do. Quality gates send a part back when it does not
// hold together.

import type { ChordInfo, KeySignature, Note, Pattern, Section, Track } from '../../core/types';
import { Rng } from '../../core/random';
import { newPattern, newSection } from '../../core/project';
import type { GenreProfile } from '../genres';
import type { AgentId, AgentEventKind } from '../types';
import type { Direction, PartPlan } from './direction';
import { chordPart, chordRhythmFor, contrastProgression, generateProgression, padPart, tileProgression, withTurnaround } from './harmony';
import { generateDrums, type DrumTrackRef } from './drums';
import { generateBass } from './bass';
import { counterRange, fitMelody, generateCounter, generateMelody, thinMelody, type MelodyResult } from './melody';
import { reviewNotes } from './critic';
import type { InstrumentTrack } from './sounds';

export interface ComposeTracks {
  drums: DrumTrackRef[];
  kick?: Track;
  bass?: Track;
  chords?: InstrumentTrack;
  melody?: InstrumentTrack;
  counter?: InstrumentTrack;
  /** the digger's flip: chops for `bars` bars */
  chops?: { track: Track; notes: Note[]; bars: number };
}

export interface ComposeInput {
  genre: GenreProfile;
  dir: Direction;
  key: KeySignature;
  energy: number;
  complexity: number;
  /** multiplier on hi-hat rolls */
  rolls: number;
  tracks: ComposeTracks;
  /** progression imposed by a melodic sample */
  sampleChords?: ChordInfo[] | null;
  log: (agent: AgentId, kind: AgentEventKind, text: string, detail?: string) => void;
  rng: Rng;
}

export interface ComposeResult {
  patterns: Pattern[];
  sections: Section[];
  chords: Record<string, ChordInfo[]>;
  hook?: MelodyResult;
  /** what the quality gates checked */
  gates: string[];
}

/** Stretches a progression in time (harmonic rhythm of one chord every two bars). */
function stretch(chords: ChordInfo[], factor: number): ChordInfo[] {
  return chords.map((c) => ({ ...c, bar: c.bar * factor, bars: c.bars * factor }));
}

function tile(notes: Note[], fromBars: number, bars: number): Note[] {
  const out: Note[] = [];
  const span = fromBars * 16;
  for (let o = 0; o < bars * 16; o += span) for (const n of notes) if (o + n.step < bars * 16) out.push({ ...n, step: o + n.step });
  return out;
}

const pct = (x: number) => Math.round(x * 100);

export function composeSong(input: ComposeInput): ComposeResult {
  const { genre, dir, key, rng, log, tracks } = input;
  const gates: string[] = [];
  const parts = dir.form.parts;

  // ---------------------------------------------------------------- harmony
  const progBars = dir.harmonicRhythm < 1 ? 8 : 4;
  const richness = dir.lane.color.some((c) => ['rêveur', 'aérien', 'jazzy', 'feutré', 'soyeux', 'raffiné', 'sensuel'].includes(c)) ? 0.5 : 0.1;
  const main = input.sampleChords ?? generateProgression(genre, key, { bars: progBars, complexity: input.complexity, richness }, rng);
  const mainSpan = Math.max(...main.map((c) => c.bar + c.bars));
  const usesContrast = parts.some((p) => p.harmony === 'contrast') && !input.sampleChords;
  const contrast = usesContrast ? (progBars === 8 ? stretch(contrastProgression(genre, key, main, rng), 2) : contrastProgression(genre, key, main, rng)) : main;
  const chordsFor = (part: PartPlan): ChordInfo[] => {
    let ch = tileProgression(part.harmony === 'contrast' ? contrast : main, part.bars);
    if (part.turnaround && !input.sampleChords) ch = withTurnaround(ch, key, genre, part.bars);
    return ch;
  };
  if (input.sampleChords) {
    log('harmony', 'info', `Toute la chanson suit les accords du sample : ${main.map((c) => c.name).join(' → ')}.`);
  } else {
    log('harmony', 'done', `Grille du refrain : ${main.map((c) => c.name).join(' → ')}${mainSpan > 4 ? ' (un accord toutes les deux mesures)' : ''}.${usesContrast ? ` Pont : ${contrast.map((c) => c.name).join(' → ')}, pour revenir au refrain avec plus de force.` : ''}`);
  }

  // ---------------------------------------------------------------- the hook melody, with its quality gate
  const melodyPart = parts.find((p) => p.kind === 'hook' || p.kind === 'drop' || p.kind === 'loop') ?? parts[0];
  let hook: MelodyResult | undefined;
  const mel = tracks.melody;
  const melodyStyle = dir.melodyStyle;
  const density = Math.max(0.1, Math.min(1, (genre.melody?.density ?? 0.45) + (input.energy - 0.5) * 0.3));
  if (mel) {
    const chords = chordsFor(melodyPart);
    const params = { bars: 8, style: melodyStyle, density, low: mel.range[0], high: mel.range[1], triplets: genre.melody?.triplets ?? 0.1, complexity: input.complexity };
    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = generateMelody(key, tileProgression(chords, 8), params, rng.fork());
      if (!hook || res.score > hook.score) hook = res;
      const ok = res.metrics.chordTones >= 0.85 && res.metrics.clashes <= 1;
      if (ok) {
        gates.push(`mélodie validée (essai ${attempt}) : ${pct(res.metrics.chordTones)} % de notes d’accord sur les temps forts, ${res.metrics.clashes} frottement`);
        break;
      }
      log('critic', 'warn', `Mélodie refusée (essai ${attempt}) : ${pct(res.metrics.chordTones)} % de notes d’accord sur les temps forts, ${res.metrics.clashes} frottements. Mélo réécrit.`);
      if (attempt === 3) gates.push(`mélodie gardée après 3 essais : ${pct(hook.metrics.chordTones)} % de notes d’accord`);
    }
    if (hook) log('melody', 'done', `Mélodie du refrain : ${hook.notes.length} notes sur 8 mesures, motif repris et développé (question sur 4 mesures, réponse sur 4).`, hook.report);
  }

  // ---------------------------------------------------------------- every part
  const patterns: Pattern[] = [];
  const chordsMap: Record<string, ChordInfo[]> = {};
  const patternOf = new Map<string, string>();
  const isClub = dir.form.id === 'club' || dir.form.id === 'clubShort';
  for (const part of parts) {
    const bars = part.bars;
    const chords = chordsFor(part);
    const pattern = newPattern(part.name, bars * 16);
    pattern.part = part.kind;
    pattern.energy = Math.round(part.energy * 100) / 100;
    const notes = pattern.notes;
    const prng = rng.fork();

    // drums
    const drums = generateDrums(genre, tracks.drums, {
      bars,
      density: (part.energy - 0.6) * 1.2 + (input.energy - 0.5) * 0.4,
      rolls: input.rolls * (0.6 + part.energy * 0.6),
      complexity: input.complexity,
      variant: part.kind === 'verse' ? 'B' : 'A',
      fill: part.kind !== 'outro',
      mode: part.drums,
      extras: part.extras,
      feel: dir.feel,
      club: isClub,
      switchUp: part.switchUp,
      takes: 6,
    }, prng);
    Object.assign(notes, drums.notes);
    const kickNotes = tracks.kick ? notes[tracks.kick.id] ?? [] : [];

    // bass, locked to this part's kick
    if (tracks.bass && part.bass) {
      const b = generateBass(key, chords, kickNotes, {
        bars,
        style: genre.bass.style,
        glide: genre.bass.glide,
        octaveJumps: genre.bass.octaveJumps,
        low: genre.bass.low,
        high: genre.bass.high,
        complexity: input.complexity,
        density: part.energy - 0.5,
        light: part.kind === 'verse' && genre.bass.style !== 'walking',
        variation: bars >= 8,
        turnaround: part.turnaround,
        sustain: part.drums === 'sparse' || part.drums === 'none' || part.drums === 'intro',
      }, prng);
      notes[tracks.bass.id] = b.notes;
    }

    // melody: stated, thinned or developed
    let melodyNotes: Note[] = [];
    if (mel && hook && part.melody !== 'none') {
      if (part.melody === 'variation' || part.harmony === 'contrast') {
        const v = generateMelody(key, chords, { bars, style: melodyStyle, density: density * 0.7, low: mel.range[0], high: mel.range[1], triplets: 0, complexity: input.complexity, motif: hook.motif, variation: true, drafts: 12 }, prng);
        melodyNotes = v.notes;
      } else {
        const fitted = fitMelody(key, chords, hook.notes, 8, bars, mel.range[0], mel.range[1]);
        melodyNotes = part.melody === 'thin' ? thinMelody(fitted, bars, chords) : fitted;
      }
      notes[mel.track.id] = melodyNotes;
    }

    // counter-melody in the gaps of the melody (or a pad when there is no melody)
    if (tracks.counter && part.counter) {
      const c = tracks.counter;
      const [cl, ch] = counterRange(melodyNotes, c.range);
      notes[c.track.id] = melodyNotes.length
        ? generateCounter(key, chords, melodyNotes, { bars, low: cl, high: ch }, prng)
        : padPart(chords, Math.max(57, c.range[0]), Math.min(81, c.range[1]));
    }

    // chords, leaving the melody room and staying under it
    if (tracks.chords && part.chords !== 'none') {
      const ch = tracks.chords;
      const low = Math.max(ch.range[0], genre.chords?.low ?? 52);
      const high = Math.min(ch.range[1] + 4, genre.chords?.high ?? 76);
      notes[ch.track.id] = chordPart(chords, { rhythm: part.chords === 'sustain' ? 'sustain' : chordRhythmFor(ch.track.synth?.preset, dir.chordRhythm), low, high, bars, avoid: melodyNotes }, prng);
    }

    // the sample keeps playing (except in build-ups)
    if (tracks.chops && part.kind !== 'build') {
      notes[tracks.chops.track.id] = tile(tracks.chops.notes, tracks.chops.bars, bars);
    }

    // quality gate: does this part hold together?
    const allTracks = [tracks.kick, tracks.bass, tracks.chords?.track, mel?.track, tracks.counter?.track].filter((t): t is Track => !!t);
    const review = reviewNotes(allTracks, chords, pattern);
    if (review.clashes > Math.max(1, bars / 4) && mel && melodyNotes.length) {
      // the melody is rewritten for this part with the chords it really has
      const again = generateMelody(key, chords, { bars, style: melodyStyle, density: part.melody === 'thin' ? density * 0.6 : density, low: mel.range[0], high: mel.range[1], triplets: 0, complexity: input.complexity, motif: hook?.motif, drafts: 20 }, prng);
      notes[mel.track.id] = part.melody === 'thin' ? thinMelody(again.notes, bars, chords) : again.notes;
      if (tracks.chords && part.chords !== 'none') {
        const ch = tracks.chords;
        notes[ch.track.id] = chordPart(chords, { rhythm: part.chords === 'sustain' ? 'sustain' : chordRhythmFor(ch.track.synth?.preset, dir.chordRhythm), low: Math.max(ch.range[0], genre.chords?.low ?? 52), high: Math.min(ch.range[1] + 4, genre.chords?.high ?? 76), bars, avoid: notes[mel.track.id] }, prng);
      }
      const after = reviewNotes(allTracks, chords, pattern);
      gates.push(`${part.name} : ${review.clashes} frottements → mélodie réécrite, ${after.clashes} restant${after.clashes > 1 ? 's' : ''}`);
    } else {
      gates.push(`${part.name} : ${pct(review.harmony)} % des notes fortes dans l’accord${review.lock !== null ? `, basse avec le kick ${pct(review.lock)} %` : ''}`);
    }
    if (part.drums !== 'none') log('drums', 'info', `${part.name} : ${drums.report}.`);

    patterns.push(pattern);
    chordsMap[pattern.id] = chords;
    patternOf.set(part.id, pattern.id);
  }

  // ---------------------------------------------------------------- the song
  const sections: Section[] = dir.form.sections
    .filter((s) => patternOf.has(s.part))
    .map((s) => {
      const sec = newSection(s.name, patternOf.get(s.part)!, s.bars);
      sec.fx = { ...s.fx };
      return sec;
    });
  return { patterns, sections, chords: chordsMap, hook, gates };
}
