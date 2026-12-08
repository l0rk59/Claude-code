// The mixing graph, built the same way on a live AudioContext and on an
// OfflineAudioContext (export), so what you hear is what you export.

import type { ChannelSettings, FxReturns, MasterSettings, Project, Track } from '../../core/types';
import { dbToGain } from '../../core/theory';
import { audibleTracks, stepSeconds } from '../../core/project';
import { makeImpulse } from '../dsp/impulse';
import { vinylize } from '../dsp/vinyl';
import { toAudioBuffer } from './buffers';

type Param = AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };

export function holdAt(p: AudioParam, t: number): void {
  const q = p as Param;
  if (typeof q.cancelAndHoldAtTime === 'function') q.cancelAndHoldAtTime(t);
  else p.cancelScheduledValues(t);
}

function setSmooth(p: AudioParam, v: number, ctx: BaseAudioContext, immediate: boolean): void {
  if (!Number.isFinite(v)) return;
  if (immediate || ctx instanceof OfflineAudioContext) {
    p.value = v;
    return;
  }
  const t = ctx.currentTime;
  p.cancelScheduledValues(t);
  p.setTargetAtTime(v, t, 0.02);
}

const curves = new Map<string, Float32Array<ArrayBuffer>>();

/** tanh saturation curve, cached per amount. */
export function driveCurve(amount: number, ceiling = 1): Float32Array<ArrayBuffer> {
  const key = `${amount.toFixed(3)}|${ceiling.toFixed(3)}`;
  let c = curves.get(key);
  if (!c) {
    const n = 2048;
    c = new Float32Array(new ArrayBuffer(n * 4));
    const k = 1 + amount * 10;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = (Math.tanh(x * k) / Math.tanh(k)) * ceiling;
    }
    curves.set(key, c);
  }
  return c;
}

/** Soft clipper: linear up to 0.8 of the ceiling, then rounds into it. */
function clipCurve(ceiling: number): Float32Array<ArrayBuffer> {
  const n = 4096;
  const c = new Float32Array(new ArrayBuffer(n * 4));
  const knee = 0.8 * ceiling;
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * 2;
    const a = Math.abs(x);
    let y = a;
    if (a > knee) y = knee + (ceiling - knee) * Math.tanh((a - knee) / (ceiling - knee));
    c[i] = Math.sign(x) * y;
  }
  return c;
}

export class ChannelStrip {
  readonly input: GainNode;
  readonly duck: GainNode;
  readonly analyser: AnalyserNode;
  private hp: BiquadFilterNode;
  private low: BiquadFilterNode;
  private mid: BiquadFilterNode;
  private high: BiquadFilterNode;
  private shaper: WaveShaperNode;
  private comp: DynamicsCompressorNode;
  private makeup: GainNode;
  private lp: BiquadFilterNode;
  private chorusWet: GainNode;
  private chorusLfo: OscillatorNode;
  private pan: StereoPannerNode;
  private fader: GainNode;
  private muteGain: GainNode;
  private sendRev: GainNode;
  private sendDel: GainNode;
  private lastDrive = -1;
  sidechain = 0;

  constructor(private ctx: BaseAudioContext, master: AudioNode, reverb: AudioNode, delay: AudioNode) {
    const c = ctx;
    this.input = c.createGain();
    this.hp = c.createBiquadFilter();
    this.hp.type = 'highpass';
    this.hp.Q.value = 0.7;
    this.low = c.createBiquadFilter();
    this.low.type = 'lowshelf';
    this.low.frequency.value = 110;
    this.mid = c.createBiquadFilter();
    this.mid.type = 'peaking';
    this.mid.frequency.value = 1100;
    this.mid.Q.value = 0.8;
    this.high = c.createBiquadFilter();
    this.high.type = 'highshelf';
    this.high.frequency.value = 7000;
    this.shaper = c.createWaveShaper();
    this.shaper.oversample = '2x';
    this.comp = c.createDynamicsCompressor();
    this.comp.attack.value = 0.006;
    this.comp.release.value = 0.14;
    this.comp.knee.value = 6;
    this.makeup = c.createGain();
    this.lp = c.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 0.7;
    this.duck = c.createGain();
    this.pan = c.createStereoPanner();
    this.fader = c.createGain();
    this.muteGain = c.createGain();
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 512;
    this.sendRev = c.createGain();
    this.sendDel = c.createGain();

    // chorus: two short modulated delays, panned apart
    const dl = c.createDelay(0.05);
    const dr = c.createDelay(0.05);
    dl.delayTime.value = 0.012;
    dr.delayTime.value = 0.016;
    this.chorusLfo = c.createOscillator();
    this.chorusLfo.frequency.value = 0.7;
    const depthL = c.createGain();
    const depthR = c.createGain();
    depthL.gain.value = 0.0025;
    depthR.gain.value = -0.0025;
    this.chorusLfo.connect(depthL).connect(dl.delayTime);
    this.chorusLfo.connect(depthR).connect(dr.delayTime);
    this.chorusLfo.start();
    const pl = c.createStereoPanner();
    const pr = c.createStereoPanner();
    pl.pan.value = -1;
    pr.pan.value = 1;
    this.chorusWet = c.createGain();
    this.chorusWet.gain.value = 0;

    this.input.connect(this.hp).connect(this.low).connect(this.mid).connect(this.high).connect(this.shaper)
      .connect(this.comp).connect(this.makeup).connect(this.lp).connect(this.duck);
    this.duck.connect(this.pan);
    this.duck.connect(dl).connect(pl).connect(this.chorusWet);
    this.duck.connect(dr).connect(pr).connect(this.chorusWet);
    this.chorusWet.connect(this.fader);
    this.pan.connect(this.fader).connect(this.muteGain);
    this.muteGain.connect(master);
    this.muteGain.connect(this.analyser);
    this.muteGain.connect(this.sendRev).connect(reverb);
    this.muteGain.connect(this.sendDel).connect(delay);
  }

  apply(s: ChannelSettings, audible: boolean, immediate = false): void {
    const c = this.ctx;
    setSmooth(this.hp.frequency, Math.max(10, s.lowCut), c, immediate);
    setSmooth(this.lp.frequency, Math.min(20000, Math.max(200, s.highCut)), c, immediate);
    setSmooth(this.low.gain, s.eqLow, c, immediate);
    setSmooth(this.mid.gain, s.eqMid, c, immediate);
    setSmooth(this.high.gain, s.eqHigh, c, immediate);
    if (Math.abs(s.drive - this.lastDrive) > 0.001) {
      this.shaper.curve = s.drive > 0.001 ? driveCurve(s.drive * 0.8) : null;
      this.lastDrive = s.drive;
    }
    setSmooth(this.comp.threshold, -s.comp * 32, c, immediate);
    setSmooth(this.comp.ratio, 1 + s.comp * 7, c, immediate);
    setSmooth(this.makeup.gain, dbToGain(s.comp * 9 - s.drive * 3), c, immediate);
    setSmooth(this.chorusWet.gain, s.chorus * 0.55, c, immediate);
    setSmooth(this.pan.pan, Math.max(-1, Math.min(1, s.pan)), c, immediate);
    setSmooth(this.fader.gain, s.volume <= -59 ? 0 : dbToGain(s.volume), c, immediate);
    setSmooth(this.muteGain.gain, audible ? 1 : 0, c, immediate);
    setSmooth(this.sendRev.gain, s.reverb, c, immediate);
    setSmooth(this.sendDel.gain, s.delay, c, immediate);
    this.sidechain = s.sidechain;
  }

  /** Ducks the channel at time t (sidechain from the kick). */
  duckAt(t: number, releaseSec: number): void {
    if (this.sidechain <= 0.001) return;
    const g = this.duck.gain;
    g.setTargetAtTime(1 - this.sidechain * 0.9, t, 0.003);
    g.setTargetAtTime(1, t + 0.03, releaseSec / 3);
  }

  resetDuck(): void {
    const g = this.duck.gain;
    g.cancelScheduledValues(0);
    g.value = 1;
  }

  /** Peak level of the last few milliseconds, 0..1. */
  level(buf: Float32Array<ArrayBuffer>): number {
    this.analyser.getFloatTimeDomainData(buf);
    let p = 0;
    for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
    return p;
  }

  dispose(): void {
    try {
      this.chorusLfo.stop();
    } catch {
      /* already stopped */
    }
    this.muteGain.disconnect();
    this.input.disconnect();
  }
}

export class MasterBus {
  readonly input: GainNode;
  readonly analyser: AnalyserNode;
  readonly output: GainNode;
  readonly sweep: BiquadFilterNode;
  private glue: DynamicsCompressorNode;
  private glueMakeup: GainNode;
  private low: BiquadFilterNode;
  private high: BiquadFilterNode;
  private sat: WaveShaperNode;
  private lofiLp: BiquadFilterNode;
  private widthLL: GainNode;
  private widthLR: GainNode;
  private widthRL: GainNode;
  private widthRR: GainNode;
  private pre: GainNode;
  private limiter: DynamicsCompressorNode;
  private clip: WaveShaperNode;
  private vinylGain: GainNode;
  private vinylSource: AudioBufferSourceNode | null = null;
  private lastSat = -1;
  private lastCeiling = 99;
  private lofi = 0;

  constructor(private ctx: BaseAudioContext, destination: AudioNode) {
    const c = ctx;
    this.input = c.createGain();
    this.glue = c.createDynamicsCompressor();
    this.glue.attack.value = 0.02;
    this.glue.release.value = 0.2;
    this.glue.knee.value = 10;
    this.glueMakeup = c.createGain();
    this.low = c.createBiquadFilter();
    this.low.type = 'lowshelf';
    this.low.frequency.value = 90;
    this.high = c.createBiquadFilter();
    this.high.type = 'highshelf';
    this.high.frequency.value = 9000;
    this.sat = c.createWaveShaper();
    this.sat.oversample = '2x';
    this.sweep = c.createBiquadFilter();
    this.sweep.type = 'lowpass';
    this.sweep.frequency.value = 20000;
    this.sweep.Q.value = 0.9;
    this.lofiLp = c.createBiquadFilter();
    this.lofiLp.type = 'lowpass';
    this.lofiLp.frequency.value = 20000;
    const split = c.createChannelSplitter(2);
    const merge = c.createChannelMerger(2);
    this.widthLL = c.createGain();
    this.widthLR = c.createGain();
    this.widthRL = c.createGain();
    this.widthRR = c.createGain();
    this.pre = c.createGain();
    this.limiter = c.createDynamicsCompressor();
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.09;
    this.clip = c.createWaveShaper();
    this.clip.oversample = '4x';
    this.output = c.createGain();
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 2048;
    this.vinylGain = c.createGain();
    this.vinylGain.gain.value = 0;

    this.input.connect(this.glue).connect(this.glueMakeup).connect(this.low).connect(this.high).connect(this.sat)
      .connect(this.sweep).connect(this.lofiLp).connect(split);
    split.connect(this.widthLL, 0);
    split.connect(this.widthLR, 0);
    split.connect(this.widthRL, 1);
    split.connect(this.widthRR, 1);
    this.widthLL.connect(merge, 0, 0);
    this.widthRL.connect(merge, 0, 0);
    this.widthRR.connect(merge, 0, 1);
    this.widthLR.connect(merge, 0, 1);
    merge.connect(this.pre);
    this.vinylGain.connect(this.pre);
    this.pre.connect(this.limiter).connect(this.clip).connect(this.output);
    this.output.connect(this.analyser);
    this.output.connect(destination);
  }

  apply(m: MasterSettings, immediate = false): void {
    const c = this.ctx;
    setSmooth(this.glue.threshold, -m.glue * 22, c, immediate);
    setSmooth(this.glue.ratio, 1 + m.glue * 3, c, immediate);
    setSmooth(this.glueMakeup.gain, dbToGain(m.glue * 5), c, immediate);
    setSmooth(this.low.gain, m.eqLow, c, immediate);
    setSmooth(this.high.gain, m.eqHigh, c, immediate);
    if (Math.abs(m.saturation - this.lastSat) > 0.001) {
      this.sat.curve = m.saturation > 0.001 ? driveCurve(m.saturation * 0.5) : null;
      this.lastSat = m.saturation;
    }
    setSmooth(this.lofiLp.frequency, m.lofi > 0.001 ? 16000 - m.lofi * 11500 : 20000, c, immediate);
    const w = Math.max(0, Math.min(2, m.width));
    setSmooth(this.widthLL.gain, (1 + w) / 2, c, immediate);
    setSmooth(this.widthRR.gain, (1 + w) / 2, c, immediate);
    setSmooth(this.widthLR.gain, (1 - w) / 2, c, immediate);
    setSmooth(this.widthRL.gain, (1 - w) / 2, c, immediate);
    setSmooth(this.pre.gain, dbToGain(m.drive), c, immediate);
    const ceiling = Math.max(-12, Math.min(0, m.ceiling));
    setSmooth(this.limiter.threshold, ceiling - 1.5, c, immediate);
    if (ceiling !== this.lastCeiling) {
      this.clip.curve = clipCurve(dbToGain(ceiling));
      this.lastCeiling = ceiling;
    }
    setSmooth(this.output.gain, dbToGain(m.volume), c, immediate);
    this.lofi = m.lofi;
  }

  /** Starts the vinyl crackle loop (only heard when lofi > 0). */
  startVinyl(at: number): void {
    if (this.lofi <= 0.001 || this.vinylSource) return;
    const sr = this.ctx.sampleRate;
    const silence = { sampleRate: sr, channels: [new Float32Array(sr * 4), new Float32Array(sr * 4)] };
    const noise = vinylize(silence, { amount: Math.min(1, 0.4 + this.lofi), seed: 11, width: 0.6 });
    const src = this.ctx.createBufferSource();
    src.buffer = toAudioBuffer(this.ctx, noise);
    src.loop = true;
    src.connect(this.vinylGain);
    src.start(at);
    this.vinylSource = src;
    this.vinylGain.gain.setValueAtTime(Math.min(1.5, this.lofi * 1.6), at);
  }

  stopVinyl(at: number): void {
    if (!this.vinylSource) return;
    this.vinylGain.gain.setTargetAtTime(0, at, 0.05);
    try {
      this.vinylSource.stop(at + 0.3);
    } catch {
      /* ignore */
    }
    this.vinylSource = null;
  }
}

export class FxBuses {
  readonly reverbIn: GainNode;
  readonly delayIn: GainNode;
  private convolver: ConvolverNode;
  private delayA: DelayNode;
  private delayB: DelayNode;
  private fbA: GainNode;
  private fbB: GainNode;
  private toneA: BiquadFilterNode;
  private toneB: BiquadFilterNode;
  private irKey = '';

  constructor(private ctx: BaseAudioContext, master: AudioNode) {
    const c = ctx;
    this.reverbIn = c.createGain();
    this.convolver = c.createConvolver();
    const revHp = c.createBiquadFilter();
    revHp.type = 'highpass';
    revHp.frequency.value = 220;
    this.reverbIn.connect(revHp).connect(this.convolver).connect(master);

    this.delayIn = c.createGain();
    const delHp = c.createBiquadFilter();
    delHp.type = 'highpass';
    delHp.frequency.value = 280;
    this.delayA = c.createDelay(4);
    this.delayB = c.createDelay(4);
    this.fbA = c.createGain();
    this.fbB = c.createGain();
    this.toneA = c.createBiquadFilter();
    this.toneB = c.createBiquadFilter();
    this.toneA.type = 'lowpass';
    this.toneB.type = 'lowpass';
    const panA = c.createStereoPanner();
    const panB = c.createStereoPanner();
    panA.pan.value = -0.7;
    panB.pan.value = 0.7;
    this.delayIn.connect(delHp).connect(this.delayA);
    this.delayA.connect(panA).connect(master);
    this.delayA.connect(this.fbA).connect(this.toneA).connect(this.delayB);
    this.delayB.connect(panB).connect(master);
    this.delayB.connect(this.fbB).connect(this.toneB).connect(this.delayA);
  }

  apply(fx: FxReturns, bpm: number, immediate = false): void {
    const key = `${fx.reverbSize.toFixed(2)}|${fx.reverbTone.toFixed(2)}`;
    if (key !== this.irKey) {
      const ir = makeImpulse(this.ctx.sampleRate, Math.max(0.3, Math.min(8, fx.reverbSize)), fx.reverbTone);
      this.convolver.buffer = toAudioBuffer(this.ctx, ir);
      this.irKey = key;
    }
    const time = Math.min(3.9, stepSeconds(bpm) * Math.max(0.5, fx.delaySteps));
    setSmooth(this.delayA.delayTime, time, this.ctx, immediate);
    setSmooth(this.delayB.delayTime, time, this.ctx, immediate);
    const fb = Math.max(0, Math.min(0.85, fx.delayFeedback));
    setSmooth(this.fbA.gain, fb, this.ctx, immediate);
    setSmooth(this.fbB.gain, fb, this.ctx, immediate);
    const tone = 1200 + fx.delayTone * 9000;
    setSmooth(this.toneA.frequency, tone, this.ctx, immediate);
    setSmooth(this.toneB.frequency, tone, this.ctx, immediate);
  }
}

/** All the mixing for one context: a strip per track, FX returns, master. */
export class MixGraph {
  readonly master: MasterBus;
  readonly fx: FxBuses;
  readonly strips = new Map<string, ChannelStrip>();
  /** direct line into the master, for transitions (risers, impacts) */
  readonly fxInput: GainNode;

  constructor(readonly ctx: BaseAudioContext, destination: AudioNode = ctx.destination) {
    this.master = new MasterBus(ctx, destination);
    this.fx = new FxBuses(ctx, this.master.input);
    this.fxInput = ctx.createGain();
    this.fxInput.gain.value = 0.7;
    this.fxInput.connect(this.master.input);
  }

  strip(track: Track): ChannelStrip {
    let s = this.strips.get(track.id);
    if (!s) {
      s = new ChannelStrip(this.ctx, this.master.input, this.fx.reverbIn, this.fx.delayIn);
      s.apply(track.mixer, true, true);
      this.strips.set(track.id, s);
    }
    return s;
  }

  /**
   * Brings the graph in line with the project. `audible` overrides mute/solo
   * (used to render stems).
   */
  sync(project: Project, opts: { immediate?: boolean; audible?: Set<string>; neutralMaster?: boolean } = {}): void {
    const heard = opts.audible ?? audibleTracks(project);
    const ids = new Set(project.tracks.map((t) => t.id));
    for (const [id, strip] of this.strips) {
      if (!ids.has(id)) {
        strip.dispose();
        this.strips.delete(id);
      }
    }
    for (const t of project.tracks) this.strip(t).apply(t.mixer, heard.has(t.id), opts.immediate);
    const master = opts.neutralMaster
      ? { ...project.master, glue: 0, drive: 0, saturation: 0, lofi: 0, eqLow: 0, eqHigh: 0, width: 1 }
      : project.master;
    this.master.apply(master, opts.immediate);
    this.fx.apply(project.fx, project.bpm, opts.immediate);
  }

  duckAll(t: number, releaseSec: number): void {
    for (const s of this.strips.values()) s.duckAt(t, releaseSec);
  }
}
