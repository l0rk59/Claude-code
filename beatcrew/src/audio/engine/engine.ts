// The live audio engine: one AudioContext, a look-ahead scheduler that reads
// the current project on every tick (edits are heard on the next loop),
// pads and keyboard previews, metronome and level meters.

import type { AudioData, Project, Track } from '../../core/types';
import { stepSeconds } from '../../core/project';
import { collectEvents, playLength, type PlayMode } from '../../core/timeline';
import { BufferCache, toAudioBuffer, warmInstruments } from './buffers';
import { MixGraph } from './graph';
import { Scheduler } from './scheduler';
import { playBuffer, type Voice } from './voices';

type Listener = () => void;

const LOOKAHEAD = 0.14;
const TICK_MS = 25;

export class AudioEngine {
  ctx: AudioContext | null = null;
  graph: MixGraph | null = null;
  private cache: BufferCache | null = null;
  private scheduler: Scheduler | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private getProject: () => Project = () => {
    throw new Error('engine not bound');
  };
  private listeners = new Set<Listener>();

  playing = false;
  mode: PlayMode = 'pattern';
  patternId: string | undefined;
  metronome = false;

  private anchorTime = 0;
  private anchorStep = 0;
  private bpm = 120;
  private nextStep = 0;
  private loopLen = 64;
  private meterBuf = new Float32Array(512);
  private previewVoice: Voice | null = null;

  bind(getProject: () => Project): void {
    this.getProject = getProject;
  }

  /** Creates the context (must follow a user gesture on mobile). */
  async ensure(): Promise<AudioContext> {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor({ latencyHint: 'interactive' });
      this.graph = new MixGraph(this.ctx);
      this.cache = new BufferCache(this.ctx);
      this.scheduler = new Scheduler(this.ctx, this.graph, this.cache);
      this.graph.sync(this.getProject(), { immediate: true });
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return this.ctx;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  /** Applies mixer / FX changes of the project. */
  sync(project: Project): void {
    if (!this.graph || !this.ctx) return;
    this.graph.sync(project);
    if (this.playing && project.bpm !== this.bpm) {
      // keep the beat where it is: re-anchor at the next unscheduled step
      const oldStep = stepSeconds(this.bpm);
      this.anchorTime = this.anchorTime + (this.nextStep - this.anchorStep) * oldStep;
      this.anchorStep = this.nextStep;
      this.bpm = project.bpm;
    }
    if (this.playing) this.loopLen = playLength(project, this.mode, this.patternId);
  }

  async play(mode: PlayMode, patternId: string | undefined, fromStep = 0): Promise<void> {
    const ctx = await this.ensure();
    if (this.playing) this.stop();
    const project = this.getProject();
    this.graph!.sync(project, { immediate: true });
    // the notes of the modelled instruments are rendered before the first beat (once, then cached)
    warmInstruments(project);
    this.mode = mode;
    this.patternId = patternId;
    this.bpm = project.bpm;
    this.loopLen = playLength(project, mode, patternId);
    this.anchorTime = ctx.currentTime + 0.06;
    this.anchorStep = fromStep;
    this.nextStep = fromStep;
    this.playing = true;
    this.graph!.master.startVinyl(this.anchorTime);
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.emit();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.ctx && this.scheduler) {
      const t = this.ctx.currentTime;
      this.scheduler.stopAll(t);
      this.graph?.master.stopVinyl(t);
    }
    this.playing = false;
    this.emit();
  }

  /** Current step inside the loop, or -1 when stopped. */
  position(): number {
    if (!this.playing || !this.ctx) return -1;
    const latency = (this.ctx.baseLatency ?? 0) + ((this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0);
    const step = this.anchorStep + (this.ctx.currentTime - latency - this.anchorTime) / stepSeconds(this.bpm);
    if (step < 0) return 0;
    return step % this.loopLen;
  }

  /** Absolute step (not wrapped), for live recording. */
  absolutePosition(): number {
    if (!this.playing || !this.ctx) return -1;
    return this.anchorStep + (this.ctx.currentTime - this.anchorTime) / stepSeconds(this.bpm);
  }

  get loopLength(): number {
    return this.loopLen;
  }

  private stepTime(step: number): number {
    return this.anchorTime + (step - this.anchorStep) * stepSeconds(this.bpm);
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.scheduler || !this.playing) return;
    const project = this.getProject();
    if (project.bpm !== this.bpm) this.sync(project);
    const stepSec = stepSeconds(this.bpm);
    const untilStep = this.anchorStep + (ctx.currentTime + LOOKAHEAD - this.anchorTime) / stepSec;
    if (untilStep <= this.nextStep) return;
    const L = Math.max(1, this.loopLen);
    let a = this.nextStep;
    while (a < untilStep) {
      const iter = Math.floor(a / L);
      const loopStart = iter * L;
      const b = Math.min(untilStep, loopStart + L);
      const localFrom = a - loopStart;
      const localTo = b - loopStart;
      const events = collectEvents(project, { mode: this.mode, patternId: this.patternId, from: localFrom, to: localTo });
      const toTime = (s: number) => this.stepTime(loopStart + s);
      this.scheduler.schedule(project, events, toTime);
      this.scheduler.scheduleSections(project, this.mode, localFrom, localTo, toTime);
      if (this.metronome) this.clicks(localFrom, localTo, toTime);
      a = b;
    }
    this.nextStep = untilStep;
  }

  private clicks(from: number, to: number, toTime: (s: number) => number): void {
    const ctx = this.ctx!;
    for (let s = Math.ceil(from / 4) * 4; s < to; s += 4) {
      const t = Math.max(ctx.currentTime, toTime(s));
      const o = ctx.createOscillator();
      o.frequency.value = s % 16 === 0 ? 1600 : 1100;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.06);
    }
  }

  /** Plays one note of a track now (pads, piano roll, step entry). */
  async preview(track: Track, pitch: number, vel = 0.9, seconds = 0.4): Promise<Voice | null> {
    const ctx = await this.ensure();
    const project = this.getProject();
    this.graph!.sync(project);
    const when = ctx.currentTime + 0.005;
    return this.scheduler!.playNote(project, track, pitch, vel, when, when + seconds);
  }

  /** Auditions raw audio (sample editor), from offset for duration seconds. */
  async previewAudio(data: AudioData, offset = 0, duration?: number): Promise<void> {
    const ctx = await this.ensure();
    this.stopPreview();
    const buf = toAudioBuffer(ctx, data);
    const when = ctx.currentTime + 0.01;
    this.previewVoice = playBuffer(ctx, this.graph!.master.input, buf, {
      when,
      rate: 1,
      gain: 0.9,
      offset,
      endAt: duration !== undefined ? when + duration : undefined,
      release: 0.01,
    });
  }

  stopPreview(): void {
    if (this.previewVoice && this.ctx) this.previewVoice.choke(this.ctx.currentTime);
    this.previewVoice = null;
  }

  /** Peak levels per track (0..1) for the meters. */
  levels(): Map<string, number> {
    const out = new Map<string, number>();
    if (!this.graph) return out;
    for (const [id, strip] of this.graph.strips) out.set(id, strip.level(this.meterBuf));
    return out;
  }

  masterLevel(): number {
    if (!this.graph) return 0;
    const a = this.graph.master.analyser;
    a.getFloatTimeDomainData(this.meterBuf);
    let p = 0;
    for (let i = 0; i < this.meterBuf.length; i++) p = Math.max(p, Math.abs(this.meterBuf[i]));
    return p;
  }

  /** A stream of the master output (resampling to the microphone recorder). */
  masterStream(): MediaStream | null {
    if (!this.ctx || !this.graph) return null;
    const dest = this.ctx.createMediaStreamDestination();
    this.graph.master.output.connect(dest);
    return dest.stream;
  }
}

export const engine = new AudioEngine();
