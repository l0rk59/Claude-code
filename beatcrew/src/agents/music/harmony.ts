// The harmonist: picks the key, writes the chord progression of the style,
// voices it smoothly and plays it with the style's rhythm.

import type { ChordInfo, KeySignature, Note, ScaleName } from '../../core/types';
import { Rng } from '../../core/random';
import { buildChord, heptatonic, voiceChord, type ChordSpec } from '../../core/theory';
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

function isMinorish(s: ScaleName): boolean {
  return ['minor', 'harmonicMinor', 'melodicMinor', 'dorian', 'phrygian', 'minorPentatonic', 'blues'].includes(s);
}

export interface HarmonyParams {
  bars: number;
  complexity: number;
  /** add sevenths / ninths (dreamy moods) */
  richness?: number;
}

/** Writes a progression that fills `bars` bars. */
export function generateProgression(genre: GenreProfile, key: KeySignature, p: HarmonyParams, rng: Rng): ChordInfo[] {
  const prog = rng.weighted(genre.progressions.map((x) => [x, x.weight] as const));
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
    if (choice < 0.4) specs[i] = { ...s, degree: (s.degree + 2) % 7 };
    else if (choice < 0.7) specs[i] = { ...s, sus: rng.pick([2, 4] as const), size: 3 };
    else specs[i] = { ...s, size: Math.min(5, (s.size ?? 3) + 1) };
  }
  const n = specs.length;
  const barsPer = Math.max(1, Math.floor(p.bars / n));
  const out: ChordInfo[] = [];
  let bar = 0;
  let i = 0;
  while (bar < p.bars) {
    const spec = specs[i % n];
    const scaleForChord = spec.scale ?? heptatonic(key.scale);
    const built = buildChord({ root: key.root, scale: key.scale }, { ...spec, scale: scaleForChord });
    const len = Math.min(barsPer, p.bars - bar);
    out.push({ tones: built.tones, name: built.name, bar, bars: len });
    bar += len;
    i++;
  }
  return out;
}

export function chordAtStep(chords: ChordInfo[], step: number): ChordInfo {
  const bar = Math.floor(step / 16);
  return chords.find((c) => bar >= c.bar && bar < c.bar + c.bars) ?? chords[chords.length - 1];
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

export interface ChordPartParams {
  rhythm: ChordRhythm;
  low: number;
  high: number;
  bars: number;
}

/** Notes of the chord track. */
export function chordPart(chords: ChordInfo[], p: ChordPartParams, rng: Rng): Note[] {
  const notes: Note[] = [];
  let prev: number[] | null = null;
  const strum = rng.pick(STRUM_PATTERNS);
  const sync = rng.pick(SYNC_PATTERNS);
  const stab = rng.pick(STAB_PATTERNS);
  const comp = rng.pick(COMP_PATTERNS);
  for (const ch of chords) {
    const voicing = voiceChord(ch.tones, prev, p.low, p.high);
    prev = voicing;
    const start = ch.bar * 16;
    const len = ch.bars * 16;
    const add = (step: number, l: number, vel: number, spread = 0, upStroke = false) => {
      const order = upStroke ? [...voicing].reverse() : voicing;
      order.forEach((pitch, i) => {
        notes.push({ step: step + i * spread, len: Math.max(0.25, l - i * spread), pitch, vel: Math.round(Math.max(0.2, Math.min(1, vel + rng.gauss() * 0.03)) * 100) / 100 });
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
        for (let b = 0; b < ch.bars; b++) {
          for (let i = 0; i < 16; i++) {
            if (pat[i] !== 'x') continue;
            const step = start + b * 16 + i;
            if (p.rhythm === 'strum') add(step, 0.9, i % 4 === 0 ? 0.78 : 0.58, 0.04, i % 2 === 1);
            else add(step, p.rhythm === 'stabs' ? 1.2 : 1.8, i % 4 === 0 ? 0.75 : 0.62);
          }
        }
        break;
      }
      case 'comp':
        for (let b = 0; b < ch.bars; b++) {
          for (const [at, l, v] of comp) add(start + b * 16 + at, l - 0.1, v, 0.03);
        }
        break;
      case 'arp': {
        const tones = [...voicing, voicing[0] + 12];
        let k = 0;
        for (let s = 0; s < len; s += 1) {
          const idx = k % (tones.length * 2 - 2);
          const pitch = idx < tones.length ? tones[idx] : tones[tones.length * 2 - 2 - idx];
          notes.push({ step: start + s, len: 0.9, pitch, vel: s % 4 === 0 ? 0.78 : 0.6 });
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
