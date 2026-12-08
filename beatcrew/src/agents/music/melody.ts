// The melodist: builds a motif, develops it over the progression (repeat,
// sequence, answer, cadence) and keeps the best of several drafts.

import type { ChordInfo, KeySignature, Note } from '../../core/types';
import { Rng } from '../../core/random';
import { mod, scaleRange } from '../../core/theory';
import type { MelodyStyle } from '../genres';
import { chordAtStep } from './harmony';
import { scoreMelody } from './critic';

export interface MelodyParams {
  bars: number;
  style: MelodyStyle;
  /** 0..1 */
  density: number;
  low: number;
  high: number;
  /** chance of triplet figures */
  triplets: number;
  complexity: number;
  drafts?: number;
}

interface Hit {
  step: number;
  len: number;
}

const RIFF_CELLS = [
  [0, 3, 6, 8, 10, 13],
  [0, 2, 3, 6, 8, 11, 14],
  [0, 3, 6, 10, 12],
  [0, 3, 8, 11, 14],
  [2, 5, 8, 10, 13],
];

function hookRhythm(density: number, triplets: number, rng: Rng): Hit[] {
  const target = Math.max(2, Math.round(2 + density * 6 + rng.gauss() * 0.8));
  const weights: Array<[number, number]> = [];
  for (let s = 0; s < 16; s++) {
    let w = s % 4 === 0 ? 3 : s % 2 === 0 ? 2.2 : 1;
    if (s === 3 || s === 7 || s === 11) w += 0.6;
    weights.push([s, w]);
  }
  const chosen = new Set<number>();
  if (rng.chance(0.75)) chosen.add(0);
  while (chosen.size < target) {
    chosen.add(rng.weighted(weights));
  }
  let steps = [...chosen].sort((a, b) => a - b);
  // a triplet figure on one beat
  if (rng.chance(triplets)) {
    const beat = rng.pick([0, 4, 8, 12]);
    steps = steps.filter((s) => s < beat || s >= beat + 4);
    steps.push(beat, beat + 4 / 3, beat + 8 / 3);
    steps.sort((a, b) => a - b);
  }
  return steps.map((s, i) => {
    const next = i + 1 < steps.length ? steps[i + 1] : 16;
    const gap = next - s;
    const len = Math.max(0.5, Math.min(gap, rng.chance(0.25) ? gap * 0.6 : gap, 6));
    return { step: s, len: Math.round(len * 1000) / 1000 };
  });
}

function arpRhythm(density: number, triplets: number, rng: Rng): Hit[] {
  if (rng.chance(triplets)) {
    const out: Hit[] = [];
    for (let s = 0; s < 16 - 0.01; s += 4 / 3) out.push({ step: s, len: 4 / 3 });
    return out;
  }
  const grid = density > 0.55 ? 1 : 2;
  const out: Hit[] = [];
  for (let s = 0; s < 16; s += grid) out.push({ step: s, len: grid });
  return out;
}

function sparseRhythm(density: number, rng: Rng): Hit[] {
  const options = [
    [[0, 8], [8, 6]],
    [[0, 6], [6, 2], [8, 8]],
    [[0, 12], [12, 4]],
    [[2, 6], [8, 4], [12, 4]],
    [[0, 4], [4, 4], [10, 6]],
  ] as Array<Array<[number, number]>>;
  const pick = density > 0.4 ? rng.pick(options.slice(1)) : rng.pick(options);
  return pick.map(([step, len]) => ({ step, len }));
}

function riffRhythm(rng: Rng): Hit[] {
  const cell = rng.pick(RIFF_CELLS);
  return cell.map((s, i) => {
    const next = i + 1 < cell.length ? cell[i + 1] : 16 + cell[0];
    return { step: s, len: Math.max(0.75, Math.min(2, next - s - 0.25)) };
  });
}

function barRhythm(style: MelodyStyle, density: number, triplets: number, rng: Rng): Hit[] {
  switch (style) {
    case 'arp':
      return arpRhythm(density, triplets, rng);
    case 'sparse':
      return sparseRhythm(density, rng);
    case 'riff':
      return riffRhythm(rng);
    default:
      return hookRhythm(density, triplets, rng);
  }
}

type Contour = 'arch' | 'descend' | 'ascend' | 'wave';

function direction(contour: Contour, t: number): number {
  switch (contour) {
    case 'arch':
      return t < 0.5 ? 1 : -1;
    case 'descend':
      return -1;
    case 'ascend':
      return 1;
    default:
      return Math.sin(t * Math.PI * 4) >= 0 ? 1 : -1;
  }
}

function chordTonesInRange(chord: ChordInfo, low: number, high: number): number[] {
  const out: number[] = [];
  for (let p = low; p <= high; p++) if (chord.tones.includes(mod(p, 12))) out.push(p);
  return out;
}

function nearest(list: number[], target: number): number {
  let best = list[0];
  for (const p of list) if (Math.abs(p - target) < Math.abs(best - target)) best = p;
  return best;
}

/** Pitches for one bar of rhythm, following chord tones and a contour. */
function pitchBar(hits: Hit[], barOffset: number, chords: ChordInfo[], key: KeySignature, low: number, high: number, start: number, contour: Contour, rng: Rng): Note[] {
  const scale = scaleRange(key, low, high);
  let prev = start;
  return hits.map((h, i) => {
    const step = barOffset + h.step;
    const chord = chordAtStep(chords, step);
    const strong = h.step % 4 === 0 || h.len >= 3 || i === 0;
    const dir = direction(contour, i / Math.max(1, hits.length - 1));
    let pitch: number;
    if (strong) {
      const tones = chordTonesInRange(chord, low, high);
      if (rng.chance(0.2)) {
        const leaps = tones.filter((p) => Math.sign(p - prev) === dir && Math.abs(p - prev) >= 3 && Math.abs(p - prev) <= 7);
        pitch = leaps.length ? rng.pick(leaps) : nearest(tones, prev + dir * 2);
      } else {
        pitch = nearest(tones, prev + dir * rng.pick([1, 2, 3]));
      }
    } else {
      let idx = scale.indexOf(nearest(scale, prev));
      const r = rng.next();
      const move = r < 0.15 ? 0 : r < 0.75 ? 1 : 2;
      const d = rng.chance(0.72) ? dir : -dir;
      idx = Math.max(0, Math.min(scale.length - 1, idx + d * move));
      pitch = scale[idx];
    }
    if (pitch > high) pitch -= 12;
    if (pitch < low) pitch += 12;
    prev = pitch;
    return { step, len: h.len, pitch, vel: Math.round((0.72 + (strong ? 0.12 : 0) + rng.gauss() * 0.04) * 100) / 100 };
  });
}

/** Moves a bar to the next chord, keeping its shape (sequence). */
function sequenceBar(bar: Note[], fromBar: number, toBar: number, chords: ChordInfo[], key: KeySignature, low: number, high: number): Note[] {
  const scale = scaleRange(key, low - 12, high + 12);
  const from = chordAtStep(chords, fromBar * 16);
  const to = chordAtStep(chords, toBar * 16);
  const rootFrom = scale.findIndex((p) => mod(p, 12) === from.tones[0]);
  const rootTo = scale.findIndex((p) => mod(p, 12) === to.tones[0]);
  let shift = rootFrom >= 0 && rootTo >= 0 ? rootTo - rootFrom : 0;
  const perOct = new Set(scale.map((p) => mod(p, 12))).size || 7;
  if (shift > perOct / 2) shift -= perOct;
  if (shift < -perOct / 2) shift += perOct;
  return bar.map((n) => {
    const idx = scale.indexOf(nearest(scale, n.pitch));
    let pitch = scale[Math.max(0, Math.min(scale.length - 1, idx + shift))];
    const step = n.step - fromBar * 16 + toBar * 16;
    if (n.step % 4 === 0 || n.len >= 3) {
      const tones = chordTonesInRange(chordAtStep(chords, step), low, high);
      if (tones.length && !tones.includes(pitch)) pitch = nearest(tones, pitch);
    }
    while (pitch > high) pitch -= 12;
    while (pitch < low) pitch += 12;
    return { ...n, step, pitch };
  });
}

function draft(key: KeySignature, chords: ChordInfo[], p: MelodyParams, rng: Rng): Note[] {
  const center = Math.round((p.low + p.high) / 2);
  const firstTones = chordTonesInRange(chordAtStep(chords, 0), p.low, p.high);
  const start = firstTones.length ? nearest(firstTones, center - 2 + rng.int(-3, 3)) : center;

  if (p.style === 'arp') {
    const rhythm = barRhythm('arp', p.density, p.triplets, rng);
    const shape = rng.pick([[0, 1, 2, 1], [0, 2, 1, 2, 3, 2], [0, 1, 2, 3], [2, 1, 0, 1], [0, 2, 3, 1]]);
    const out: Note[] = [];
    for (let b = 0; b < p.bars; b++) {
      const chord = chordAtStep(chords, b * 16);
      const tones = chordTonesInRange(chord, p.low, p.high).filter((x) => x >= start - 5).slice(0, 4);
      if (tones.length === 0) continue;
      rhythm.forEach((h, i) => {
        const idx = shape[i % shape.length] % tones.length;
        out.push({ step: b * 16 + h.step, len: h.len * 0.9, pitch: tones[idx], vel: i % 4 === 0 ? 0.85 : 0.68 });
      });
    }
    return out;
  }

  const contour: Contour = rng.pick(['arch', 'descend', 'ascend', 'wave']);
  const r1 = barRhythm(p.style, p.density, p.triplets, rng);
  const bar1 = pitchBar(r1, 0, chords, key, p.low, p.high, start, contour, rng);
  const out: Note[] = [...bar1];
  if (p.bars >= 2) out.push(...sequenceBar(bar1, 0, 1, chords, key, p.low, p.high));
  if (p.bars >= 3) {
    const answerRhythm = rng.chance(0.5) ? r1 : barRhythm(p.style, p.density * 0.85, p.triplets, rng);
    const last = out[out.length - 1]?.pitch ?? start;
    const opposite: Contour = contour === 'ascend' ? 'descend' : contour === 'descend' ? 'ascend' : contour;
    out.push(...pitchBar(answerRhythm, 32, chords, key, p.low, p.high, last, opposite, rng));
  }
  if (p.bars >= 4) {
    // the last bar: first half of the motif, then a long note on a chord tone
    const half = sequenceBar(bar1.filter((n) => n.step < 8), 0, 3, chords, key, p.low, p.high);
    const prev = half[half.length - 1]?.pitch ?? start;
    const tones = chordTonesInRange(chordAtStep(chords, 3 * 16 + 8), p.low, p.high);
    const endPitch = tones.length ? nearest(tones, prev) : prev;
    out.push(...half, { step: 3 * 16 + 8, len: 7.5, pitch: endPitch, vel: 0.78 });
  }
  // longer patterns repeat the 4-bar phrase with the new chords
  for (let b = 4; b < p.bars; b++) {
    const src = out.filter((n) => Math.floor(n.step / 16) === b % 4);
    out.push(...sequenceBar(src, b % 4, b, chords, key, p.low, p.high));
  }
  return out.filter((n) => n.step < p.bars * 16).map((n) => ({ ...n, len: Math.min(n.len, p.bars * 16 - n.step) }));
}

export interface MelodyResult {
  notes: Note[];
  score: number;
  report: string;
}

export function generateMelody(key: KeySignature, chords: ChordInfo[], p: MelodyParams, rng: Rng): MelodyResult {
  const drafts = Math.max(1, p.drafts ?? 12);
  const target = p.style === 'arp' ? 8 : p.style === 'sparse' ? 2 + p.density * 2 : 3 + p.density * 5;
  let best: Note[] = [];
  let bestScore = -1;
  let bestInfo = '';
  for (let i = 0; i < drafts; i++) {
    const notes = draft(key, chords, p, rng.fork());
    const s = scoreMelody(notes, chords, key, p.bars * 16, target);
    const score = s.score + rng.next() * 0.03;
    if (score > bestScore) {
      bestScore = score;
      best = notes;
      bestInfo = `notes d'accord sur les temps forts ${(s.chordTones * 100).toFixed(0)} %, mouvement conjoint ${(s.stepwise * 100).toFixed(0)} %, ambitus ${s.span} demi-tons`;
    }
  }
  return { notes: best, score: bestScore, report: `${drafts} brouillons, meilleur ${Math.round(Math.min(1, bestScore) * 100)}/100 · ${bestInfo}` };
}
