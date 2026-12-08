// Plays timeline events on a context: picks the right voice per track,
// handles choke groups, monophonic tracks, sidechain and section transitions.

import type { Project, Track } from '../../core/types';
import { drumSound } from '../../core/presets';
import { stepSeconds } from '../../core/project';
import { sectionSpans, type PlayMode, type TimelineEvent } from '../../core/timeline';
import { sliceEnd } from '../dsp/edit';
import { drumVariant, hitVariant } from '../dsp/drums';
import { dbToGain } from '../../core/theory';
import type { BufferCache } from './buffers';
import type { MixGraph } from './graph';
import { playBass, playBuffer, playModel, playSynth, type Voice } from './voices';
import { modelLayer, modelRoot } from '../dsp/instruments';

export class Scheduler {
  private mono = new Map<string, Voice>();
  private choke = new Map<number, Voice>();
  private active = new Set<Voice>();
  /** round robin for notes played by hand (pads, keyboard) */
  private live = 0;

  constructor(
    private ctx: BaseAudioContext,
    private graph: MixGraph,
    private cache: BufferCache,
  ) {}

  /** Plays one note of a track right now or at `when` (pads, keyboard, previews). */
  playNote(project: Project, track: Track, pitch: number, vel: number, when: number, end: number): Voice | null {
    this.live = (this.live + 1) % 4;
    return this.trigger(project, track, { step: 0, end: 0, pitch, vel, track }, when, end, () => 0, this.live);
  }

  schedule(project: Project, events: TimelineEvent[], toTime: (step: number) => number): void {
    const now = this.ctx.currentTime;
    const duckRelease = Math.min(0.32, stepSeconds(project.bpm) * 2.5);
    for (const e of events) {
      const when = Math.max(toTime(e.step), now);
      const end = Math.max(when + 0.01, toTime(e.end));
      const v = this.trigger(project, e.track, e, when, end, toTime);
      if (v) this.active.add(v);
      if (e.track.role === 'kick' && e.vel > 0.2) this.graph.duckAll(when, duckRelease);
    }
    if (this.active.size > 256) {
      for (const v of this.active) if (v.end < now) this.active.delete(v);
    }
  }

  private trigger(
    project: Project,
    track: Track,
    e: TimelineEvent,
    when: number,
    end: number,
    toTime: (step: number) => number,
    variant?: number,
  ): Voice | null {
    const dest = this.graph.strip(track).input;
    const velGain = e.vel * e.vel * 0.55 + e.vel * 0.45;
    let voice: Voice | null = null;

    if (track.kind === 'drum') {
      // every hit is a little different: round robin and strength
      const rr = variant ?? hitVariant(track.id, e.step);
      const buffer = track.sampleId ? this.cache.sample(track.sampleId) : null;
      const buf = buffer ?? (track.drum ? this.cache.drum(drumVariant(track.drum, rr, e.vel)) : null);
      if (!buf) return null;
      const detune = buffer ? [0, 6, -6, 3][rr] : 0;
      const rate = Math.pow(2, (e.pitch - 60) / 12 + detune / 1200);
      if (track.chokeGroup) this.choke.get(track.chokeGroup)?.choke(when);
      voice = playBuffer(this.ctx, dest, buf, { when, rate, gain: velGain * (buffer ? [1, 0.97, 0.985, 0.96][rr] : 1) });
      if (track.chokeGroup) this.choke.set(track.chokeGroup, voice);
      return voice;
    }

    if (track.kind === 'sampler') {
      const s = track.sampler;
      if (!s) return null;
      const buf = this.cache.sample(track.sampleId, s.reverse);
      if (!buf) return null;
      const dur = buf.duration;
      const tempoRate = s.sampleBpm && s.mode !== 'slices' && s.loop ? project.bpm / s.sampleBpm : 1;
      const gain = velGain * dbToGain(s.gain);
      if (s.choke) this.mono.get(track.id)?.choke(when);
      if (s.mode === 'slices') {
        const idx = Math.round(e.pitch) - 60;
        if (idx < 0 || idx >= s.slices.length) return null;
        const start = s.slices[idx];
        const stop = sliceEnd(s.slices, idx, dur);
        const rate = Math.pow(2, s.pitch / 12);
        const offset = s.reverse ? dur - stop : start;
        const sliceTime = (stop - start) / rate;
        const endAt = Math.min(end, when + sliceTime - s.release);
        voice = playBuffer(this.ctx, dest, buf, {
          when, rate, gain, offset, endAt: Math.max(when + 0.005, endAt), attack: s.attack, release: s.release,
        });
      } else {
        const regionStart = (s.reverse ? 1 - s.end : s.start) * dur;
        const regionEnd = (s.reverse ? 1 - s.start : s.end) * dur;
        const semis = s.mode === 'chromatic' ? e.pitch - s.rootNote + s.pitch : e.pitch - 60 + s.pitch;
        const rate = Math.pow(2, semis / 12) * tempoRate;
        const regionTime = (regionEnd - regionStart) / rate;
        let endAt: number;
        if (s.loop) endAt = end;
        else if (s.mode === 'chromatic') endAt = Math.min(end, when + regionTime - s.release);
        else endAt = when + regionTime - s.release;
        voice = playBuffer(this.ctx, dest, buf, {
          when, rate, gain, offset: regionStart,
          endAt: Math.max(when + 0.005, endAt),
          attack: s.attack, release: s.release,
          loop: s.loop, loopStart: regionStart, loopEnd: regionEnd,
        });
      }
      if (s.choke) this.mono.set(track.id, voice);
      return voice;
    }

    const chain = e.chain?.map((c) => ({ when: Math.max(when, toTime(c.step)), end: toTime(c.end), pitch: c.pitch, vel: c.vel }));
    if (track.kind === 'synth' && track.synth?.model) {
      const root = modelRoot(e.pitch);
      const buf = this.cache.model(track.synth.model, root, modelLayer(e.vel));
      return playModel(this.ctx, dest, track.synth, { when, end, pitch: e.pitch, vel: e.vel }, buf, root);
    }
    if (track.kind === 'synth' && track.synth) {
      if (track.synth.mono) this.mono.get(track.id)?.choke(when);
      voice = playSynth(this.ctx, dest, track.synth, { when, end, pitch: e.pitch, vel: e.vel, chain }, this.cache.noise());
      if (track.synth.mono) this.mono.set(track.id, voice);
      return voice;
    }

    if (track.kind === 'bass' && track.bass) {
      this.mono.get(track.id)?.choke(when);
      voice = playBass(this.ctx, dest, track.bass, { when, end, pitch: e.pitch, vel: e.vel, chain }, this.cache.noise());
      this.mono.set(track.id, voice);
      return voice;
    }
    return null;
  }

  /** Section transitions (song mode): filter sweeps, risers, impacts. */
  scheduleSections(project: Project, mode: PlayMode, from: number, to: number, toTime: (step: number) => number): void {
    if (mode !== 'song') return;
    const stepSec = stepSeconds(project.bpm);
    const sweep = this.graph.master.sweep.frequency;
    for (const span of sectionSpans(project)) {
      const fx = span.section.fx;
      if (span.start >= from && span.start < to) {
        const t = Math.max(this.ctx.currentTime, toTime(span.start));
        const tEnd = toTime(span.end);
        sweep.cancelScheduledValues(t);
        if (fx.filterSweep) {
          sweep.setValueAtTime(320, t);
          sweep.exponentialRampToValueAtTime(16000, Math.max(t + 0.1, tEnd - 0.02));
          sweep.setValueAtTime(20000, tEnd);
        } else {
          sweep.setValueAtTime(20000, t);
        }
        if (fx.impact) {
          const buf = this.cache.drum(drumSound('impact', { seed: 4 }));
          const v = playBuffer(this.ctx, this.graph.fxInput, buf, { when: t, rate: 1, gain: 0.9 });
          this.active.add(v);
        }
      }
      if (fx.swell && span.start > 0) {
        // a reversed crash that peaks exactly on the first beat of the section
        const buf = this.cache.reversedDrum(drumSound('crash', { seed: 7, decay: 1.2, tone: 0.55 }));
        const startAt = toTime(span.start) - buf.duration;
        const startStep = span.start - buf.duration / stepSec;
        if (startStep >= from && startStep < to) {
          const v = playBuffer(this.ctx, this.graph.fxInput, buf, { when: Math.max(this.ctx.currentTime, startAt), rate: 1, gain: 0.55, offset: Math.max(0, this.ctx.currentTime - startAt) });
          this.active.add(v);
        }
      }
      if (fx.riser) {
        const riserSteps = Math.min(32, (span.end - span.start));
        const startStep = span.end - riserSteps;
        if (startStep >= from && startStep < to) {
          const seconds = riserSteps * stepSec;
          const buf = this.cache.drum(drumSound('riser', { decay: Math.max(0.2, Math.min(3, seconds / 3.2)), seed: 5 }));
          const v = playBuffer(this.ctx, this.graph.fxInput, buf, { when: Math.max(this.ctx.currentTime, toTime(startStep)), rate: 1, gain: 0.8 });
          this.active.add(v);
        }
      }
    }
  }

  /** Stops everything that is sounding or scheduled. */
  stopAll(t: number): void {
    for (const v of this.active) v.choke(t);
    this.active.clear();
    this.mono.clear();
    this.choke.clear();
    for (const s of this.graph.strips.values()) s.resetDuck();
    const sweep = this.graph.master.sweep.frequency;
    sweep.cancelScheduledValues(0);
    sweep.setValueAtTime(20000, t);
  }
}
