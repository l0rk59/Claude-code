// What the user likes. Each "J'aime" or "Pas pour moi" on a beat updates, for
// its style, a score per lane (sub-style) and per instrument, and the tempo
// the user keeps. Visio then leans towards what was liked. Everything stays
// on the device; nothing is sent anywhere.

import type { Project } from '../core/types';

export interface GenreTaste {
  likes: number;
  dislikes: number;
  /** score per lane name: +1 per like, -1 per dislike */
  lanes: Record<string, number>;
  /** score per instrument preset (melody, chords, counter-melody) */
  presets: Record<string, number>;
  /** running average tempo of the liked beats */
  bpm: number | null;
}

export interface Taste {
  version: 1;
  genres: Record<string, GenreTaste>;
}

/** What the art director receives: multiplicative leanings and a tempo. */
export interface TasteBias {
  lanes: Record<string, number>;
  presets: Record<string, number>;
  bpm?: number;
}

export function emptyTaste(): Taste {
  return { version: 1, genres: {} };
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Records a like or a dislike of the project's direction. */
export function recordFeedback(taste: Taste, p: Project, liked: boolean): Taste {
  const genre = p.genre ?? 'trap';
  const g: GenreTaste = taste.genres[genre]
    ? { ...taste.genres[genre], lanes: { ...taste.genres[genre].lanes }, presets: { ...taste.genres[genre].presets } }
    : { likes: 0, dislikes: 0, lanes: {}, presets: {}, bpm: null };
  const d = liked ? 1 : -1;
  if (liked) g.likes++;
  else g.dislikes++;
  const lane = p.crew?.vision?.lane;
  if (lane) g.lanes[lane] = clamp((g.lanes[lane] ?? 0) + d, -4, 6);
  for (const preset of Object.values(p.crew?.vision?.palette ?? {})) {
    if (preset) g.presets[preset] = clamp((g.presets[preset] ?? 0) + d, -4, 6);
  }
  if (liked) g.bpm = g.bpm === null ? p.bpm : Math.round(g.bpm * 0.7 + p.bpm * 0.3);
  return { ...taste, genres: { ...taste.genres, [genre]: g } };
}

/** The leanings for a style: exp(score × 0.45) per lane and per preset. */
export function biasFor(taste: Taste, genreId: string): TasteBias | undefined {
  const g = taste.genres[genreId];
  if (!g || g.likes + g.dislikes === 0) return undefined;
  const map = (scores: Record<string, number>) => Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, Math.exp(v * 0.45)]));
  return { lanes: map(g.lanes), presets: map(g.presets), bpm: g.likes >= 2 && g.bpm !== null ? g.bpm : undefined };
}

export function tasteCount(taste: Taste): number {
  return Object.values(taste.genres).reduce((a, g) => a + g.likes + g.dislikes, 0);
}
