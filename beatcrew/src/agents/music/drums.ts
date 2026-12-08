// The drummer: programs the drums of a style from reference grooves,
// varies them bar after bar, adds hi-hat rolls, ghost notes and fills,
// then keeps the best of several takes (scored by the critic).

import type { DrumType, Note, TrackRole } from '../../core/types';
import { Rng } from '../../core/random';
import type { DrumSpec, GenreProfile, RollKind } from '../genres';
import { scoreDrums, syncopation, type DrumReference } from './critic';

export interface DrumTrackRef {
  id: string;
  role: TrackRole;
  type: DrumType;
}

export interface DrumParams {
  bars: number;
  /** -1 (sparse) .. 1 (busy) */
  density: number;
  /** multiplier on the style's roll rate, 0..2 */
  rolls: number;
  /** 0..1, how much the groove moves between bars */
  complexity: number;
  /** B = verse: lighter than the hook */
  variant: 'A' | 'B';
  fill: boolean;
  takes?: number;
}

export interface DrumResult {
  notes: Record<string, Note[]>;
  score: number;
  report: string;
}

const VEL: Record<string, number> = { X: 1, x: 0.88, o: 0.48 };

function expand(pattern: string, length: number): Array<number | null> {
  const out: Array<number | null> = [];
  for (let i = 0; i < length; i++) {
    const ch = pattern[i % pattern.length];
    out.push(ch in VEL ? VEL[ch] : null);
  }
  return out;
}

export function findSpec(genre: GenreProfile, ref: Pick<DrumTrackRef, 'role' | 'type'>): DrumSpec | undefined {
  return (
    genre.drums.find((d) => d.role === ref.role && d.type === ref.type) ??
    genre.drums.find((d) => d.role === ref.role) ??
    genre.drums.find((d) => d.type === ref.type)
  );
}

/** What the style's reference grooves look like, for the critic. */
export function drumReference(genre: GenreProfile): DrumReference {
  const avg = (role: TrackRole, f: (n: Note[]) => number, fallback: number) => {
    const spec = genre.drums.find((d) => d.role === role);
    if (!spec) return fallback;
    const vals = spec.patterns.map((p) => {
      const cells = expand(p, Math.max(16, p.length));
      const notes = cells.flatMap((v, i) => (v === null ? [] : [{ step: i, len: 1, pitch: 60, vel: v }]));
      return f(notes) * (role === 'kick' || role === 'hat' || role === 'snare' ? 16 / Math.max(16, p.length) : 1);
    });
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  };
  return {
    kickDensity: avg('kick', (n) => n.length, 3),
    kickSync: (() => {
      const spec = genre.drums.find((d) => d.role === 'kick');
      if (!spec) return 0.3;
      const s = spec.patterns.map((p) =>
        syncopation(expand(p, p.length).flatMap((v, i) => (v === null ? [] : [{ step: i, len: 1, pitch: 60, vel: v }]))),
      );
      return s.reduce((a, b) => a + b, 0) / s.length;
    })(),
    hatDensity: avg('hat', (n) => n.length, 8),
    snareDensity: avg('snare', (n) => n.length, 2),
  };
}

/** Hits a variation must keep: the kick on the one, the backbeat. */
function isBackbone(role: TrackRole, step: number, base: Array<number | null>): boolean {
  if (role === 'kick' && step % 16 === 0) return true;
  return (role === 'snare' || role === 'clap') && (base[step] ?? 0) > 0.6;
}

function varyBars(role: TrackRole, cells: Array<number | null>, base: Array<number | null>, p: DrumParams, rng: Rng, protect: Set<number>): void {
  const bars = Math.floor(cells.length / 16);
  for (let b = 1; b < bars; b++) {
    const chance = (b === bars - 1 ? 0.75 : 0.35) * (0.3 + p.complexity);
    if (!rng.chance(chance)) continue;
    const o = b * 16;
    const hits = [];
    for (let i = 0; i < 16; i++) if (cells[o + i] !== null) hits.push(o + i);
    const op = rng.next();
    if (role === 'kick') {
      if (op < 0.4 && hits.length > 1) {
        // move one kick by a sixteenth or two
        const h = rng.pick(hits.filter((s) => s % 16 !== 0));
        if (h !== undefined) {
          const to = h + rng.pick([-2, -1, 1, 2]);
          if (to > o && to < o + 16 && cells[to] === null && !protect.has(to)) {
            cells[to] = cells[h];
            cells[h] = null;
          }
        }
      } else if (op < 0.75) {
        const candidates = [3, 6, 7, 11, 13, 14, 15].map((s) => o + s).filter((s) => cells[s] === null && !protect.has(s));
        if (candidates.length) cells[rng.pick(candidates)] = rng.chance(0.5) ? 0.88 : 0.7;
      } else if (hits.length > 2) {
        const removable = hits.filter((s) => !isBackbone(role, s, base));
        if (removable.length) cells[rng.pick(removable)] = null;
      }
    } else if (role === 'hat' || role === 'perc' || role === 'openhat') {
      if (op < 0.5) {
        const odd = [1, 3, 5, 7, 9, 11, 13, 15].map((s) => o + s).filter((s) => cells[s] === null);
        if (odd.length) cells[rng.pick(odd)] = 0.6;
      } else if (hits.length > 3) {
        cells[rng.pick(hits)] = null;
      }
    }
  }
}

function applyDensity(role: TrackRole, cells: Array<number | null>, base: Array<number | null>, density: number, rng: Rng): void {
  if (Math.abs(density) < 0.05) return;
  if (role === 'snare' || role === 'clap') return;
  for (let i = 0; i < cells.length; i++) {
    if (density > 0 && cells[i] === null && (role === 'hat' || role === 'perc') && rng.chance(density * 0.18)) {
      cells[i] = 0.55;
    } else if (density < 0 && cells[i] !== null && !isBackbone(role, i, base) && rng.chance(-density * 0.3)) {
      cells[i] = null;
    }
  }
}

function accent(step: number): number {
  const s = step % 16;
  if (s % 4 === 0) return 1;
  if (s % 2 === 0) return 0.8;
  return 0.62;
}

function toNotes(cells: Array<number | null>, spec: DrumSpec | undefined, humanize: number, rng: Rng): Note[] {
  const out: Note[] = [];
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i];
    if (v === null) continue;
    let vel = v;
    if (spec?.accentByBeat && v > 0.6) vel = v * accent(i);
    vel = Math.max(0.15, Math.min(1, vel + rng.gauss() * 0.04));
    const shift = i % 16 === 0 ? 0 : rng.gauss() * humanize;
    out.push({ step: Math.max(0, i + shift), len: 1, pitch: 60, vel: Math.round(vel * 100) / 100 });
  }
  return out;
}

const ROLL_SHAPES: Record<RollKind, { offsets: number[]; span: number }> = {
  '32': { offsets: [0, 0.5], span: 1 },
  '24t': { offsets: [0, 2 / 3, 4 / 3], span: 2 },
  '48': { offsets: [0, 1 / 3, 2 / 3], span: 1 },
  '64': { offsets: [0, 0.25, 0.5, 0.75], span: 1 },
};

/** Hi-hat rolls: replaces some hats by fast repeats, sometimes pitched. */
function addRolls(notes: Note[], bars: number, genre: GenreProfile, amount: number, rng: Rng): number {
  let count = 0;
  for (let b = 0; b < bars; b++) {
    const chance = genre.hatRolls * amount * (b === bars - 1 ? 1.3 : 1);
    if (!rng.chance(chance)) continue;
    const kind = rng.weighted(genre.rollKinds);
    const shape = ROLL_SHAPES[kind];
    const before = rng.chance(0.6);
    const pos = b * 16 + (before ? rng.pick([6, 7, 14, 15].filter((s) => s + shape.span <= 16)) : rng.pick([2, 3, 10, 11, 12, 13]));
    const long = rng.chance(0.35) && pos % 16 + shape.span * 2 <= 16;
    const repeats = long ? 2 : 1;
    const end = pos + shape.span * repeats;
    for (let i = notes.length - 1; i >= 0; i--) if (notes[i].step >= pos - 0.01 && notes[i].step < end - 0.01) notes.splice(i, 1);
    const pitched = rng.chance(genre.pitchedRolls);
    const dir = rng.chance(0.6) ? 1 : -1;
    const up = rng.chance(0.65);
    let k = 0;
    const total = shape.offsets.length * repeats;
    for (let r = 0; r < repeats; r++) {
      for (const off of shape.offsets) {
        const t = k / Math.max(1, total - 1);
        const vel = up ? 0.5 + t * 0.4 : 0.9 - t * 0.35;
        notes.push({ step: pos + r * shape.span + off, len: 0.25, pitch: pitched ? 60 + dir * k * (kind === '64' ? 1 : 2) : 60, vel: Math.round(vel * 100) / 100 });
        k++;
      }
    }
    count++;
  }
  notes.sort((a, b) => a.step - b.step);
  return count;
}

function addGhosts(notes: Note[], bars: number, chance: number, rng: Rng): void {
  const taken = new Set(notes.map((n) => Math.round(n.step)));
  for (let b = 0; b < bars; b++) {
    for (const s of [3, 7, 9, 11, 15]) {
      const step = b * 16 + s;
      if (!taken.has(step) && rng.chance(chance * 0.35)) {
        notes.push({ step, len: 1, pitch: 60, vel: Math.round((0.28 + rng.next() * 0.18) * 100) / 100 });
        taken.add(step);
      }
    }
  }
  notes.sort((a, b) => a.step - b.step);
}

function addFill(role: TrackRole, notes: Note[], bars: number, genre: GenreProfile, rng: Rng): boolean {
  const o = (bars - 1) * 16;
  const trapLike = genre.hatRolls >= 0.3;
  if (role === 'snare' || role === 'clap') {
    if (role === 'clap' && rng.chance(0.6)) return false;
    const start = trapLike ? rng.pick([12, 14]) : rng.pick([10, 12]);
    const step = trapLike && rng.chance(0.5) ? 0.5 : 1;
    for (let i = notes.length - 1; i >= 0; i--) if (notes[i].step >= o + start) notes.splice(i, 1);
    let k = 0;
    const count = Math.round((16 - start) / step);
    for (let s = o + start; s < o + 16; s += step) {
      notes.push({ step: s, len: step, pitch: 60, vel: Math.round((0.45 + (k / Math.max(1, count - 1)) * 0.5) * 100) / 100 });
      k++;
    }
    notes.sort((a, b) => a.step - b.step);
    return true;
  }
  if (role === 'perc' && rng.chance(0.5)) {
    for (const s of [12, 13, 14, 15]) if (!notes.some((n) => Math.round(n.step) === o + s)) notes.push({ step: o + s, len: 1, pitch: 60 + rng.pick([0, 0, 2, -2]), vel: 0.7 });
    notes.sort((a, b) => a.step - b.step);
    return true;
  }
  return false;
}

function oneTake(genre: GenreProfile, tracks: DrumTrackRef[], p: DrumParams, rng: Rng): { notes: Record<string, Note[]>; rolls: number; fills: number } {
  const length = p.bars * 16;
  const notes: Record<string, Note[]> = {};
  const kickSteps = new Set<number>();
  const snareSteps = new Set<number>();
  let rolls = 0;
  let fills = 0;
  // kick first, then the rest avoids clashing with it
  const order = [...tracks].sort((a, b) => (a.role === 'kick' ? -1 : b.role === 'kick' ? 1 : 0));
  for (const t of order) {
    const spec = findSpec(genre, t);
    if (!spec) {
      notes[t.id] = [];
      continue;
    }
    if (p.variant === 'B' && (t.role === 'openhat' || t.role === 'cymbal') && rng.chance(0.5)) {
      notes[t.id] = [];
      continue;
    }
    const base = expand(rng.pick(spec.patterns), length);
    const cells = [...base];
    const protect = t.role === 'kick' ? snareSteps : kickSteps;
    varyBars(t.role, cells, base, p, rng, protect);
    applyDensity(t.role, cells, base, p.variant === 'B' ? p.density - 0.2 : p.density, rng);
    if (t.role === 'kick') cells[0] = cells[0] ?? 1;
    let n = toNotes(cells, spec, genre.humanize, rng);
    if (t.role === 'hat' && t.type === 'hat' && genre.hatRolls > 0) {
      rolls += addRolls(n, p.bars, genre, p.rolls * (p.variant === 'B' ? 0.5 : 1), rng);
    }
    if (t.role === 'snare' && genre.ghostSnares > 0) addGhosts(n, p.bars, genre.ghostSnares, rng);
    if (p.fill && rng.chance(genre.fills) && addFill(t.role, n, p.bars, genre, rng)) fills++;
    n = n.filter((x) => x.step < length);
    notes[t.id] = n;
    for (const x of n) {
      if (t.role === 'kick') kickSteps.add(Math.round(x.step));
      if (t.role === 'snare' || t.role === 'clap') snareSteps.add(Math.round(x.step));
    }
  }
  return { notes, rolls, fills };
}

export function generateDrums(genre: GenreProfile, tracks: DrumTrackRef[], p: DrumParams, rng: Rng): DrumResult {
  const ref = drumReference(genre);
  const takes = Math.max(1, p.takes ?? 8);
  let best: { notes: Record<string, Note[]>; rolls: number; fills: number } | null = null;
  let bestScore = -1;
  let bestNotes: string[] = [];
  for (let i = 0; i < takes; i++) {
    const take = oneTake(genre, tracks, p, rng.fork());
    const byRole = (role: TrackRole) => {
      const t = tracks.find((x) => x.role === role);
      return t ? take.notes[t.id] : undefined;
    };
    const s = scoreDrums({ kick: byRole('kick'), snare: byRole('snare') ?? byRole('clap'), hat: byRole('hat') }, p.bars * 16, ref);
    // small random preference keeps results from being always the same
    const score = s.score + rng.next() * 0.04;
    if (score > bestScore) {
      bestScore = score;
      best = take;
      bestNotes = s.notes;
    }
  }
  const result = best!;
  const parts = [
    `${takes} prises, meilleure note ${Math.round(Math.min(1, bestScore) * 100)}/100`,
    ...bestNotes,
    result.rolls ? `${result.rolls} roll${result.rolls > 1 ? 's' : ''} de hi-hat` : '',
    result.fills ? `${result.fills} fill${result.fills > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  return { notes: result.notes, score: bestScore, report: parts.join(' · ') };
}
