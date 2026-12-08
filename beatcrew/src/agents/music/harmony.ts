// The harmonist: picks the key, writes the chord progression of the style,
// voices it smoothly and plays it with the style's rhythm.

import type { ChordInfo, KeySignature, Note, ScaleName } from '../../core/types';
import { Rng } from '../../core/random';
import { buildChord, heptatonic, mod, scalePitchClasses, voiceChord, type ChordSpec } from '../../core/theory';
import type { ChordRhythm, GenreProfile } from '../genres';
import { moodScales } from '../genres';

export function chooseKey(genre: GenreProfile, mood: string, rng: Rng, override?: Partial<KeySignature>): KeySignature {
  const weights = new Map<ScaleName, number>();
  for (const [s, w] of genre.scales) weights.set(s, (weights.get(s) ?? 0) + w * 2);
  for (const [s, w] of moodScales(mood)) {
    // the mood only pulls towards scales close to the style
    const near = genre.scales.some(([g]) => isMinorish(g) === isMinorish(s));
    weights.set(s, (weights.get(s) ?? 0) + (near ? w : w * 0.3));
  }
  const scale = override?.scale ?? rng.weighted([...weights.entries()]);
  const root = override?.root ?? rng.int(0, 11);
  return { root, scale };
}

export function isMinorish(s: ScaleName): boolean {
  return ['minor', 'harmonicMinor', 'melodicMinor', 'dorian', 'phrygian', 'minorPentatonic', 'blues'].includes(s);
}

export interface HarmonyParams {
  bars: number;
  complexity: number;
  /** add sevenths / ninths (dreamy moods) */
  richness?: number;
}

/** Styles where half-diminished sevenths belong (ii ø7 of minor ii-V-i). */
const JAZZY = new Set(['boombap', 'lofi', 'rnb', 'amapiano', 'ukg']);

/**
 * Scale the progression templates are written in: minor templates use
 * natural-minor degrees (the harmonic dominant is asked for explicitly).
 */
function harmonyScale(key: KeySignature): ScaleName {
  const h = heptatonic(key.scale);
  return h === 'harmonicMinor' || h === 'melodicMinor' ? 'minor' : h;
}

function quality(tones: number[]): 'dim' | 'aug' | 'ok' {
  const r = tones[0];
  const third = (tones[1] - r + 12) % 12;
  const fifth = tones.length > 2 ? (tones[2] - r + 12) % 12 : 7;
  if (third === 3 && fifth === 6) return 'dim';
  if (third === 4 && fifth === 8) return 'aug';
  return 'ok';
}

/** Builds a template chord; an accidental diminished / augmented chord gives way to a neighbour of the scale. */
function buildTemplateChord(key: KeySignature, spec: ChordSpec, genreId: string) {
  if (spec.scale) return buildChord(key, spec);
  const scale = harmonyScale(key);
  const first = buildChord(key, { ...spec, scale });
  const q = quality(first.tones);
  if (q === 'ok' || (q === 'dim' && JAZZY.has(genreId) && first.tones.length >= 4)) return first;
  for (const shift of [2, 5, 4]) {
    const alt = buildChord(key, { ...spec, degree: (spec.degree + shift) % 7, scale });
    if (quality(alt.tones) === 'ok') return alt;
  }
  return first;
}

/** Writes a progression that fills `bars` bars. */
export function generateProgression(genre: GenreProfile, key: KeySignature, p: HarmonyParams, rng: Rng): ChordInfo[] {
  const family = isMinorish(key.scale) ? 'minor' : 'major';
  const pool = genre.progressions.filter((x) => !x.family || x.family === family);
  const prog = rng.weighted((pool.length ? pool : genre.progressions).map((x) => [x, x.weight] as const));
  let specs: ChordSpec[] = prog.chords.map((c) => ({ ...c }));
  const [minSize, maxSize] = genre.chordSize;
  const extra = p.richness ?? 0;
  specs = specs.map((s) => {
    const size = s.size ?? Math.min(5, rng.int(minSize, maxSize) + (rng.chance(extra) ? 1 : 0));
    return { ...s, size };
  });
  // substitutions keep the loop from being predictable
  if (p.complexity > 0.3 && specs.length >= 4 && rng.chance(p.complexity * 0.5)) {
    const i = rng.int(1, specs.length - 1);
    const s = specs[i];
    const choice = rng.next();
    // the relative chord, in the key's own scale
    if (choice < 0.4) specs[i] = { ...s, degree: (s.degree + 2) % 7, scale: undefined };
    else if (choice < 0.7) specs[i] = { ...s, sus: rng.pick([2, 4] as const), size: 3 };
    else specs[i] = { ...s, size: Math.min(5, (s.size ?? 3) + 1) };
    // a substitution that lands on its neighbour's root adds nothing: keep the original
    const root = (sp: ChordSpec) => buildTemplateChord(key, sp, genre.id).tones[0];
    const r = root(specs[i]);
    if (r === root(specs[i - 1]) || (i + 1 < specs.length && r === root(specs[i + 1]))) specs[i] = s;
  }
  const n = specs.length;
  const barsPer = Math.max(1, Math.floor(p.bars / n));
  const out: ChordInfo[] = [];
  let bar = 0;
  let i = 0;
  while (bar < p.bars) {
    const spec = specs[i % n];
    const built = buildTemplateChord(key, spec, genre.id);
    const len = Math.min(barsPer, p.bars - bar);
    out.push({ tones: built.tones, name: built.name, bar, bars: len });
    bar += len;
    i++;
  }
  return out;
}

/** Repeats a progression to fill `bars` bars. */
export function tileProgression(chords: ChordInfo[], bars: number): ChordInfo[] {
  if (chords.length === 0) return [];
  const span = Math.max(...chords.map((c) => c.bar + c.bars));
  const out: ChordInfo[] = [];
  for (let o = 0; o < bars; o += span) {
    for (const c of chords) {
      if (o + c.bar >= bars) break;
      out.push({ ...c, bar: o + c.bar, bars: Math.min(c.bars, bars - o - c.bar) });
    }
  }
  return out;
}

// bridges: another colour of the key, ending on the chord that leads home
const CONTRAST_MINOR: ChordSpec[][] = [
  [{ degree: 3 }, { degree: 5 }, { degree: 3 }, { degree: 4, scale: 'harmonicMinor' }],
  [{ degree: 5 }, { degree: 6 }, { degree: 3 }, { degree: 4, scale: 'harmonicMinor' }],
  [{ degree: 3 }, { degree: 0 }, { degree: 5 }, { degree: 4, scale: 'harmonicMinor' }],
  [{ degree: 5 }, { degree: 3 }, { degree: 6 }, { degree: 6 }],
];
const CONTRAST_MAJOR: ChordSpec[][] = [
  [{ degree: 3 }, { degree: 4 }, { degree: 2 }, { degree: 5 }],
  [{ degree: 5 }, { degree: 3 }, { degree: 1 }, { degree: 4 }],
  [{ degree: 3 }, { degree: 3 }, { degree: 0 }, { degree: 4 }],
  [{ degree: 1 }, { degree: 4 }, { degree: 5 }, { degree: 4 }],
];

/** Styles that think in loops (modal): no dominant pulled from harmonic minor at the end of parts. */
const MODAL = new Set(['trap', 'drill', 'phonk', 'rage', 'afrotrap', 'jerseyclub', 'dnb']);

/** The bridge: a different colour of the same key, ending on a chord that leads back to the hook. */
export function contrastProgression(genre: GenreProfile, key: KeySignature, main: ChordInfo[], rng: Rng): ChordInfo[] {
  const minor = isMinorish(key.scale);
  const pool = (minor ? CONTRAST_MINOR : CONTRAST_MAJOR).filter((t) => {
    const first = buildTemplateChord(key, { ...t[0], size: 3 }, genre.id);
    return main.length === 0 || first.tones[0] !== main[0].tones[0];
  });
  let tpl = rng.pick(pool.length ? pool : minor ? CONTRAST_MINOR : CONTRAST_MAJOR);
  // modal styles end on the seventh degree rather than a harmonic dominant
  if (MODAL.has(genre.id) && minor && rng.chance(0.5)) tpl = [...tpl.slice(0, 3), { degree: 6 }];
  const [minSize, maxSize] = genre.chordSize;
  const out: ChordInfo[] = [];
  tpl.forEach((spec, i) => {
    const built = buildTemplateChord(key, { ...spec, size: spec.size ?? rng.int(minSize, maxSize) }, genre.id);
    out.push({ tones: built.tones, name: built.name, bar: i, bars: 1 });
  });
  return out;
}

/** The last bar of a part becomes the chord that pulls back to the start of the loop. */
export function withTurnaround(chords: ChordInfo[], key: KeySignature, genre: GenreProfile, bars: number): ChordInfo[] {
  if (chords.length === 0 || bars < 2) return chords;
  const minor = isMinorish(key.scale);
  const spec: ChordSpec = MODAL.has(genre.id) && minor ? { degree: 6, size: 3 } : minor ? { degree: 4, scale: 'harmonicMinor', size: genre.chordSize[1] >= 4 ? 4 : 3 } : { degree: 4, size: genre.chordSize[1] >= 4 ? 4 : 3 };
  const built = buildTemplateChord(key, spec, genre.id);
  const last = chords[chords.length - 1];
  if (last.tones[0] === built.tones[0]) return chords;
  const lastBar = bars - 1;
  const out: ChordInfo[] = [];
  for (const c of chords) {
    if (c.bar + c.bars <= lastBar) out.push(c);
    else if (c.bar < lastBar) out.push({ ...c, bars: lastBar - c.bar });
  }
  out.push({ tones: built.tones, name: built.name, bar: lastBar, bars: 1 });
  return out;
}

/** The chord sounding at a step (chords can last half a bar). */
export function chordAtStep(chords: ChordInfo[], step: number): ChordInfo {
  const bar = step / 16 + 1e-6;
  return chords.find((c) => bar >= c.bar && bar < c.bar + c.bars) ?? (bar < (chords[0]?.bar ?? 0) ? chords[0] : chords[chords.length - 1]);
}

/**
 * The notes that sound right over a chord: the key's scale, where a chord
 * tone foreign to the key (the raised seventh of a dominant, a borrowed
 * chord) replaces the scale note a semitone away.
 */
export function chordScale(key: KeySignature, chord: ChordInfo): number[] {
  const scale = scalePitchClasses(key);
  const tones = chord.tones.map((t) => mod(t, 12));
  const out = new Set<number>(tones);
  for (const pc of scale) {
    const clash = tones.some((t) => !scale.includes(t) && (mod(t - pc, 12) === 1 || mod(pc - t, 12) === 1));
    if (!clash) out.add(pc);
  }
  return [...out].sort((a, b) => a - b);
}

/** A semitone above a chord tone (and not one itself): rubs when held on a strong beat. */
export function isAvoid(pc: number, chord: ChordInfo): boolean {
  return !chord.tones.includes(pc) && chord.tones.some((t) => mod(pc - t, 12) === 1);
}

const STRUM_PATTERNS = ['x.xx.x.xx.x.x.x.', 'x..x..x.x..x..x.', 'x.x..xx.x.x..xx.', 'x..x.xx..x.x.xx.'];
const SYNC_PATTERNS = ['x..x..x...x..x..', 'x..x..x.x..x..x.', '..x..x....x..x..', 'x.....x...x..x..'];
const STAB_PATTERNS = ['..x...x...x...x.', '..x..x....x..x..', 'x..x..x...x...x.', '..x...x..x....x.'];
const COMP_PATTERNS: Array<Array<[number, number, number]>> = [
  [[0, 6, 0.75], [6, 2, 0.5], [10, 6, 0.7]],
  [[0, 3, 0.75], [3, 1, 0.4], [8, 8, 0.7]],
  [[0, 10, 0.75], [10, 2, 0.5], [14, 2, 0.45]],
  [[0, 16, 0.72]],
];

/** Instruments that hold notes: they play sustained chords, never strums or stabs. */
const SUSTAINED = new Set(['pad', 'strings', 'choir']);

/** The chord rhythm an instrument can actually play (a pad is not strummed). */
export function chordRhythmFor(preset: string | undefined, rhythm: ChordRhythm): ChordRhythm {
  return preset && SUSTAINED.has(preset) && rhythm !== 'sustain' ? 'sustain' : rhythm;
}

export interface ChordPartParams {
  rhythm: ChordRhythm;
  low: number;
  high: number;
  bars: number;
  /** melody notes: the comping leaves them room and stays under them */
  avoid?: Note[];
}

function overlap(pattern: string, avoid: Note[], bars: number): number {
  const on = new Set(avoid.map((n) => Math.round(n.step)));
  let n = 0;
  for (let b = 0; b < bars; b++) for (let i = 0; i < 16; i++) if (pattern[i] === 'x' && on.has(b * 16 + i)) n++;
  return n;
}

/** Of a family of rhythms, the one that gets least in the melody's way. */
function leastInTheWay(patterns: string[], avoid: Note[] | undefined, bars: number, rng: Rng): string {
  if (!avoid || avoid.length === 0) return rng.pick(patterns);
  const scored = patterns.map((p) => ({ p, c: overlap(p, avoid, bars) + rng.next() * 0.9 }));
  scored.sort((a, b) => a.c - b.c);
  return scored[0].p;
}

/** Notes of the chord track. */
export function chordPart(chords: ChordInfo[], p: ChordPartParams, rng: Rng): Note[] {
  const notes: Note[] = [];
  let prev: number[] | null = null;
  // the chords stay under the melody
  let high = p.high;
  if (p.avoid && p.avoid.length >= 4) {
    const sorted = p.avoid.map((n) => n.pitch).sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.2)];
    high = Math.max(p.low + 9, Math.min(high, floor - 1));
  }
  const strum = leastInTheWay(STRUM_PATTERNS, p.avoid, p.bars, rng);
  const sync = leastInTheWay(SYNC_PATTERNS, p.avoid, p.bars, rng);
  const stab = leastInTheWay(STAB_PATTERNS, p.avoid, p.bars, rng);
  const comp = rng.pick(COMP_PATTERNS);
  for (const ch of chords) {
    const voicing = voiceChord(ch.tones, prev, p.low, high);
    prev = voicing;
    const start = ch.bar * 16;
    const len = ch.bars * 16;
    const end = start + len;
    const add = (step: number, l: number, vel: number, spread = 0, upStroke = false) => {
      if (step >= end - 0.01) return;
      const order = upStroke ? [...voicing].reverse() : voicing;
      order.forEach((pitch, i) => {
        notes.push({
          step: Math.round((step + i * spread) * 1000) / 1000,
          len: Math.round(Math.max(0.25, Math.min(l - i * spread, end - step - i * spread - 0.05)) * 100) / 100,
          pitch,
          vel: Math.round(Math.max(0.2, Math.min(1, vel + rng.gauss() * 0.03)) * 100) / 100,
        });
      });
    };
    switch (p.rhythm) {
      case 'sustain':
        add(start, len - 0.15, 0.68);
        break;
      case 'pulse':
        for (let s = 0; s < len; s += 2) add(start + s, 1.6, s % 4 === 0 ? 0.75 : 0.6);
        break;
      case 'stabs':
      case 'strum':
      case 'syncopated': {
        const pat = p.rhythm === 'stabs' ? stab : p.rhythm === 'strum' ? strum : sync;
        for (let s = Math.ceil(start); s < end; s++) {
          const i = ((s % 16) + 16) % 16;
          if (pat[i] !== 'x') continue;
          if (p.rhythm === 'strum') add(s, 0.9, i % 4 === 0 ? 0.78 : 0.58, 0.04, i % 2 === 1);
          else add(s, p.rhythm === 'stabs' ? 1.2 : 1.8, i % 4 === 0 ? 0.75 : 0.62);
        }
        break;
      }
      case 'comp':
        for (let b = Math.floor(start / 16) * 16; b < end; b += 16) {
          for (const [at, l, v] of comp) if (b + at >= start) add(b + at, l - 0.1, v, 0.03);
        }
        break;
      case 'arp': {
        const tones = [...voicing, voicing[0] + 12];
        let k = 0;
        for (let s = start; s < end; s += 1) {
          const idx = k % (tones.length * 2 - 2);
          const pitch = idx < tones.length ? tones[idx] : tones[tones.length * 2 - 2 - idx];
          notes.push({ step: s, len: 0.9, pitch, vel: s % 4 === 0 ? 0.78 : 0.6 });
          k++;
        }
        break;
      }
    }
  }
  return notes;
}

/** A pad holding the chord tones high up (counter / pad tracks). */
export function padPart(chords: ChordInfo[], low: number, high: number): Note[] {
  const notes: Note[] = [];
  let prev: number[] | null = null;
  for (const ch of chords) {
    const tones = ch.tones.slice(0, 3);
    const v = voiceChord(tones, prev, low, high);
    prev = v;
    for (const pitch of v) notes.push({ step: ch.bar * 16, len: ch.bars * 16 - 0.1, pitch, vel: 0.55 });
  }
  return notes;
}
