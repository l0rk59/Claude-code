// Offline rendering: exports (WAV, stems), resampling, and the ears of the
// agents (the mix and mastering engineers listen to renders).

import type { AudioData, Project, Track } from '../../core/types';
import { stepSeconds } from '../../core/project';
import { collectEvents, playLength, type PlayMode } from '../../core/timeline';
import { BufferCache, fromAudioBuffer, warmInstruments } from './buffers';
import { MixGraph } from './graph';
import { Scheduler } from './scheduler';

export interface RenderOptions {
  mode: PlayMode;
  patternId?: string;
  /** pattern mode: how many times to play the pattern */
  loops?: number;
  /** only these tracks (stems); mute/solo ignored when set */
  tracks?: Set<string>;
  sampleRate?: number;
  /** seconds of reverb / delay tail */
  tail?: number;
  /** master processing off (stems) */
  neutralMaster?: boolean;
  /** limit the render to [fromStep, toStep) */
  fromStep?: number;
  toStep?: number;
}

export function canRender(): boolean {
  return typeof OfflineAudioContext !== 'undefined';
}

export async function renderProject(project: Project, opts: RenderOptions): Promise<AudioData> {
  const sr = opts.sampleRate ?? 44100;
  const base = playLength(project, opts.mode, opts.patternId);
  const total = opts.mode === 'pattern' ? base * Math.max(1, opts.loops ?? 1) : base;
  const from = Math.max(0, opts.fromStep ?? 0);
  const to = Math.min(total, opts.toStep ?? total);
  const stepSec = stepSeconds(project.bpm);
  const tail = opts.tail ?? 2;
  const seconds = Math.max(0.1, (to - from) * stepSec + tail);
  const length = Math.ceil(seconds * sr);
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length, sampleRate: sr });
  const graph = new MixGraph(ctx);
  graph.sync(project, { immediate: true, audible: opts.tracks, neutralMaster: opts.neutralMaster, onlyAudible: true });
  // modelled instruments: every note rendered before the clock starts
  warmInstruments(project);
  const scheduler = new Scheduler(ctx, graph, new BufferCache(ctx));
  const start = 0.005;
  const toTime = (s: number) => start + (s - from) * stepSec;
  const events = collectEvents(project, {
    mode: opts.mode,
    patternId: opts.patternId,
    from,
    to,
    tracks: opts.tracks,
  });
  scheduler.schedule(project, events, toTime);
  scheduler.scheduleSections(project, opts.mode, from, to, toTime);
  if (!opts.neutralMaster) graph.master.startVinyl(start);
  const buf = await ctx.startRendering();
  return fromAudioBuffer(buf);
}

export interface Stem {
  track: Track;
  audio: AudioData;
}

/** One file per track that has notes, mixed but without master processing. */
export async function renderStems(
  project: Project,
  opts: Omit<RenderOptions, 'tracks' | 'neutralMaster'>,
  onProgress?: (done: number, total: number) => void,
): Promise<Stem[]> {
  const withNotes = project.tracks.filter((t) => project.patterns.some((p) => (p.notes[t.id]?.length ?? 0) > 0));
  const out: Stem[] = [];
  let i = 0;
  for (const track of withNotes) {
    onProgress?.(i, withNotes.length);
    const audio = await renderProject(project, { ...opts, tracks: new Set([track.id]), neutralMaster: true });
    out.push({ track, audio });
    i++;
  }
  onProgress?.(withNotes.length, withNotes.length);
  return out;
}
