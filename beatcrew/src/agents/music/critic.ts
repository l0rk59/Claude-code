// The critic: measures a candidate part and scores it against what the
// style expects. Agents generate several candidates and keep the best.

import type { ChordInfo, KeySignature, Note } from '../../core/types';
import { mod, scalePitchClasses } from '../../core/theory';

/** Metrical weight of a sixteenth inside a bar (5 = downbeat, 1 = weak 16th). */
export function metricWeight(step: number): number {
  const s = mod(Math.round(step), 16);
  if (s === 0) return 5;
  if (s === 8) return 4;
  if (s % 4 === 0) return 3;
  if (s % 2 === 0) return 2;
  return 1;
}

/** 0 = everything on the beat, 1 = everything on weak sixteenths. */
export function syncopation(notes: Note[]): number {
  if (notes.length === 0) return 0;
  let s = 0;
  for (const n of notes) s += (5 - metricWeight(n.step)) / 4;
  return s / notes.length;
}

export function perBar(notes: Note[], length: number): number {
  return notes.length / Math.max(1, length / 16);
}

/** Share of sixteenths that differ between bar 1 and the other bars. */
export function barVariation(notes: Note[], length: number): number {
  const bars = Math.max(1, Math.floor(length / 16));
  if (bars < 2) return 0;
  const grid = (b: number) => {
    const g = new Array(16).fill(0);
    for (const n of notes) if (Math.floor(n.step / 16) === b) g[mod(Math.round(n.step), 16)] = 1;
    return g;
  };
  const first = grid(0);
  let diff = 0;
  for (let b = 1; b < bars; b++) {
    const g = grid(b);
    for (let i = 0; i < 16; i++) if (g[i] !== first[i]) diff++;
  }
  return diff / (16 * (bars - 1));
}

export interface DrumScore {
  score: number;
  notes: string[];
}

export interface DrumReference {
  kickDensity: number;
  kickSync: number;
  hatDensity: number;
  snareDensity: number;
}

export function scoreDrums(
  parts: { kick?: Note[]; snare?: Note[]; hat?: Note[] },
  length: number,
  ref: DrumReference,
): DrumScore {
  const notes: string[] = [];
  let penalty = 0;
  if (parts.kick) {
    const d = perBar(parts.kick, length);
    const s = syncopation(parts.kick);
    const dd = Math.abs(d - ref.kickDensity) / Math.max(1, ref.kickDensity);
    const ds = Math.abs(s - ref.kickSync);
    penalty += dd * 0.8 + ds * 0.8;
    const v = barVariation(parts.kick, length);
    // a groove should move a little between bars, not be random
    if (v < 0.02) penalty += 0.12;
    else if (v > 0.3) penalty += (v - 0.3) * 1.5;
    notes.push(`kick ${d.toFixed(1)}/mesure, syncope ${s.toFixed(2)}, variation ${v.toFixed(2)}`);
  }
  if (parts.snare && parts.kick) {
    const ks = new Set(parts.kick.map((n) => Math.round(n.step)));
    const clash = parts.snare.filter((n) => n.vel > 0.6 && ks.has(Math.round(n.step))).length;
    penalty += clash * 0.15;
  }
  if (parts.hat) {
    const d = perBar(parts.hat, length);
    penalty += (Math.abs(d - ref.hatDensity) / Math.max(4, ref.hatDensity)) * 0.5;
    notes.push(`hats ${d.toFixed(1)}/mesure`);
  }
  if (parts.snare) {
    const d = perBar(parts.snare, length);
    penalty += (Math.abs(d - ref.snareDensity) / Math.max(1, ref.snareDensity)) * 0.3;
  }
  return { score: Math.max(0, 1 - penalty), notes };
}

export interface MelodyScore {
  score: number;
  chordTones: number;
  stepwise: number;
  span: number;
  perBar: number;
}

function chordAt(chords: ChordInfo[], step: number): ChordInfo | undefined {
  const bar = Math.floor(step / 16);
  return chords.find((c) => bar >= c.bar && bar < c.bar + c.bars) ?? chords[chords.length - 1];
}

export function scoreMelody(
  notes: Note[],
  chords: ChordInfo[],
  key: KeySignature,
  length: number,
  targetPerBar: number,
): MelodyScore {
  if (notes.length < 2) return { score: 0, chordTones: 0, stepwise: 0, span: 0, perBar: notes.length };
  const sorted = [...notes].sort((a, b) => a.step - b.step);
  const scale = new Set(scalePitchClasses(key));
  let strong = 0;
  let strongHits = 0;
  let outOfScale = 0;
  for (const n of sorted) {
    const pc = mod(n.pitch, 12);
    if (!scale.has(pc)) outOfScale++;
    if (metricWeight(n.step) >= 3 || n.len >= 3) {
      strong++;
      const c = chordAt(chords, n.step);
      if (c && c.tones.includes(pc)) strongHits++;
    }
  }
  const chordTones = strong ? strongHits / strong : 1;
  let steps = 0;
  let leaps = 0;
  let repeats = 0;
  let run = 0;
  for (let i = 1; i < sorted.length; i++) {
    const d = Math.abs(sorted[i].pitch - sorted[i - 1].pitch);
    if (d <= 2) steps++;
    if (d > 9) leaps++;
    if (d === 0) {
      run++;
      if (run >= 3) repeats++;
    } else run = 0;
  }
  const stepwise = steps / (sorted.length - 1);
  const pitches = sorted.map((n) => n.pitch);
  const span = Math.max(...pitches) - Math.min(...pitches);
  const pb = perBar(sorted, length);
  let score = 0;
  score += Math.min(1, chordTones / 0.7) * 0.32;
  score += (stepwise >= 0.35 && stepwise <= 0.85 ? 1 : 0.5) * 0.18;
  score += (span >= 5 && span <= 16 ? 1 : span < 5 ? 0.4 : 0.6) * 0.15;
  score += Math.max(0, 1 - Math.abs(pb - targetPerBar) / Math.max(2, targetPerBar)) * 0.2;
  const last = sorted[sorted.length - 1];
  const lastChord = chordAt(chords, last.step);
  if (lastChord && lastChord.tones.includes(mod(last.pitch, 12))) score += 0.08;
  score += 0.07;
  score -= leaps * 0.05 + repeats * 0.04 + outOfScale * 0.03;
  return { score: Math.max(0, Math.min(1, score)), chordTones, stepwise, span, perBar: pb };
}
