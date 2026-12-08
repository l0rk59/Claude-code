// Sound sources: sample playback, the polyphonic synth, the bass / 808 voice.
// Every function schedules a note at an exact context time and returns a
// Voice, which the scheduler uses for choke groups and monophonic tracks.

import type { BassPatch, SynthPatch } from '../../core/types';
import { dbToGain, midiToFreq } from '../../core/theory';
import { driveCurve, holdAt } from './graph';

export interface Voice {
  /** scheduled end of the sound (context time) */
  end: number;
  /** quick fade-out at time t (choke, mono cut, stop) */
  choke(t: number): void;
  /** normal release at time t (key released) */
  release(t: number): void;
}

export interface NotePlay {
  when: number;
  end: number;
  pitch: number;
  vel: number;
  chain?: Array<{ when: number; end: number; pitch: number; vel: number }>;
}

function safeStop(node: AudioScheduledSourceNode, t: number): void {
  try {
    node.stop(t);
  } catch {
    /* not started or already stopped */
  }
}

export interface BufferPlay {
  when: number;
  rate: number;
  gain: number;
  /** seconds into the buffer */
  offset?: number;
  /** context time at which the note ends (release starts) */
  endAt?: number;
  attack?: number;
  release?: number;
  loop?: boolean;
  loopStart?: number;
  loopEnd?: number;
}

export function playBuffer(ctx: BaseAudioContext, dest: AudioNode, buffer: AudioBuffer, p: BufferPlay): Voice {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const rate = Math.max(0.05, Math.min(16, p.rate));
  src.playbackRate.value = rate;
  const offset = Math.max(0, Math.min(buffer.duration - 0.001, p.offset ?? 0));
  if (p.loop) {
    src.loop = true;
    src.loopStart = p.loopStart ?? offset;
    src.loopEnd = p.loopEnd ?? buffer.duration;
  }
  const g = ctx.createGain();
  const att = Math.max(0.0005, p.attack ?? 0.0008);
  const rel = Math.max(0.003, p.release ?? 0.02);
  const natural = p.loop ? Infinity : p.when + (buffer.duration - offset) / rate;
  let endAt = p.endAt ?? natural;
  if (!Number.isFinite(endAt)) endAt = p.when + 8;
  endAt = Math.max(p.when + att + 0.002, endAt);
  const peak = Math.max(0, p.gain);
  g.gain.setValueAtTime(0, p.when);
  g.gain.linearRampToValueAtTime(peak, p.when + att);
  let stopAt = natural;
  if (endAt < natural) {
    g.gain.setValueAtTime(peak, endAt);
    g.gain.linearRampToValueAtTime(0, endAt + rel);
    stopAt = endAt + rel + 0.01;
  }
  src.connect(g).connect(dest);
  src.start(p.when, offset);
  src.stop(stopAt + 0.01);
  const voice: Voice = {
    end: stopAt,
    choke(t: number) {
      if (t >= voice.end) return;
      holdAt(g.gain, t);
      g.gain.setTargetAtTime(0, t, 0.005);
      safeStop(src, t + 0.04);
      voice.end = t + 0.04;
    },
    release(t: number) {
      if (t >= voice.end) return;
      holdAt(g.gain, t);
      g.gain.setTargetAtTime(0, t, rel / 3);
      safeStop(src, t + rel * 2.5 + 0.02);
      voice.end = t + rel * 2.5 + 0.02;
    },
  };
  return voice;
}

/**
 * A modelled instrument note: the rendered sample (nearest root, shifted by
 * at most 1.5 semitones), through the patch's filter, envelope and gain.
 */
export function playModel(ctx: BaseAudioContext, dest: AudioNode, patch: SynthPatch, n: NotePlay, buffer: AudioBuffer, root: number): Voice {
  const f = midiToFreq(n.pitch);
  let input: AudioNode = dest;
  if (patch.cutoff < 17000) {
    const filt = ctx.createBiquadFilter();
    filt.type = patch.filterType;
    filt.Q.value = patch.reso;
    filt.frequency.value = Math.min(18000, patch.cutoff * Math.pow(f / 261.6, 0.3) * (0.8 + 0.4 * n.vel));
    filt.connect(dest);
    input = filt;
  }
  const out = ctx.createGain();
  out.gain.value = dbToGain(patch.gain);
  out.connect(input);
  return playBuffer(ctx, out, buffer, {
    when: n.when,
    rate: Math.pow(2, (n.pitch - root) / 12),
    gain: (0.25 + 0.75 * n.vel) * 0.62,
    endAt: Math.max(n.when + 0.01, n.end),
    attack: Math.max(0.0008, patch.attack),
    release: Math.max(0.02, patch.release),
  });
}

interface Osc {
  node: OscillatorNode;
  /** frequency multiplier relative to the note */
  mult: number;
}

function glideChain(oscs: Osc[], n: NotePlay, glide: number): void {
  if (!n.chain) return;
  let prev = midiToFreq(n.pitch);
  for (const c of n.chain) {
    const f = midiToFreq(c.pitch);
    for (const o of oscs) {
      o.node.frequency.setValueAtTime(prev * o.mult, c.when);
      o.node.frequency.exponentialRampToValueAtTime(Math.max(1, f * o.mult), c.when + glide);
    }
    prev = f;
  }
}

export function playSynth(ctx: BaseAudioContext, dest: AudioNode, patch: SynthPatch, n: NotePlay, noise: AudioBuffer): Voice {
  const f = midiToFreq(n.pitch);
  const when = n.when;
  const end = Math.max(when + 0.01, n.end);
  const out = ctx.createGain();
  out.gain.value = dbToGain(patch.gain);
  const env = ctx.createGain();
  const filt = ctx.createBiquadFilter();
  filt.type = patch.filterType;
  filt.Q.value = patch.reso;
  const mixer = ctx.createGain();
  mixer.connect(filt).connect(env).connect(out).connect(dest);

  const oscs: Osc[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const u = Math.max(1, Math.min(7, Math.round(patch.unison)));
  const unisonGain = 1 / Math.sqrt(u);
  const osc1s: OscillatorNode[] = [];
  for (let i = 0; i < u; i++) {
    const o = ctx.createOscillator();
    o.type = patch.wave1;
    o.frequency.value = f;
    if (u > 1) o.detune.value = (i / (u - 1) - 0.5) * 2 * patch.spread;
    const g = ctx.createGain();
    g.gain.value = unisonGain;
    if (u > 1) {
      const p = ctx.createStereoPanner();
      p.pan.value = (i / (u - 1) - 0.5) * 1.2;
      o.connect(g).connect(p).connect(mixer);
    } else {
      o.connect(g).connect(mixer);
    }
    osc1s.push(o);
    oscs.push({ node: o, mult: 1 });
    sources.push(o);
  }

  if (patch.fm > 0.001 || patch.mix2 > 0.001) {
    const o2 = ctx.createOscillator();
    o2.type = patch.fm > 0.001 ? 'sine' : patch.wave2;
    const mult = patch.fm > 0.001 ? patch.fmRatio : Math.pow(2, patch.oct2);
    o2.frequency.value = f * mult;
    o2.detune.value = patch.fm > 0.001 ? 0 : patch.detune2;
    if (patch.fm > 0.001) {
      const mod = ctx.createGain();
      const dev = patch.fm * f * patch.fmRatio;
      mod.gain.setValueAtTime(dev, when);
      mod.gain.setTargetAtTime(dev * 0.12, when, Math.max(0.005, patch.fmDecay / 3));
      o2.connect(mod);
      for (const o of osc1s) mod.connect(o.frequency);
    } else {
      const g2 = ctx.createGain();
      g2.gain.value = patch.mix2;
      o2.connect(g2).connect(mixer);
    }
    oscs.push({ node: o2, mult });
    sources.push(o2);
  }

  if (patch.sub > 0.001) {
    const s = ctx.createOscillator();
    s.type = 'sine';
    s.frequency.value = f / 2;
    const g = ctx.createGain();
    g.gain.value = patch.sub * 0.8;
    s.connect(g).connect(mixer);
    oscs.push({ node: s, mult: 0.5 });
    sources.push(s);
  }

  if (patch.noise > 0.001) {
    const ns = ctx.createBufferSource();
    ns.buffer = noise;
    ns.loop = true;
    const g = ctx.createGain();
    g.gain.value = patch.noise * 0.6;
    ns.connect(g).connect(mixer);
    sources.push(ns);
  }

  if (patch.vibDepth > 0.01) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = patch.vibRate;
    const depth = ctx.createGain();
    depth.gain.value = patch.vibDepth;
    lfo.connect(depth);
    for (const o of oscs) depth.connect(o.node.detune);
    sources.push(lfo);
  }

  // amplitude envelope
  const peak = (0.25 + 0.75 * n.vel) * 0.5;
  const attack = Math.max(0.001, patch.attack);
  const attEnd = Math.min(when + attack, end - 0.002);
  const attPeak = peak * Math.min(1, (attEnd - when) / attack);
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(Math.max(0, attPeak), Math.max(when + 0.0005, attEnd));
  env.gain.setTargetAtTime(attPeak * patch.sustain, Math.max(when + 0.0005, attEnd), Math.max(0.003, patch.decay / 3));
  const relTau = Math.max(0.004, patch.release / 3);
  env.gain.setTargetAtTime(0, end, relTau);

  // filter envelope (key tracking keeps high notes bright)
  const base = Math.min(18000, patch.cutoff * Math.pow(f / 261.6, 0.3) * (0.8 + 0.4 * n.vel));
  filt.frequency.setValueAtTime(base, when);
  if (patch.envAmt > 0.01) {
    const top = Math.min(19000, base * Math.pow(2, patch.envAmt));
    const sus = Math.min(19000, base * Math.pow(2, patch.envAmt * patch.fSustain));
    const fa = Math.max(0.001, patch.fAttack);
    filt.frequency.linearRampToValueAtTime(top, when + fa);
    filt.frequency.setTargetAtTime(sus, when + fa, Math.max(0.003, patch.fDecay / 3));
    filt.frequency.setTargetAtTime(base, end, Math.max(0.004, patch.fRelease / 3));
  }

  glideChain(oscs, n, Math.max(0.01, patch.glide || 0.06));

  const stopAt = end + patch.release * 2.3 + 0.05;
  for (const s of sources) {
    s.start(when);
    s.stop(stopAt);
  }
  const voice: Voice = {
    end: stopAt,
    choke(t: number) {
      if (t >= voice.end) return;
      holdAt(env.gain, t);
      env.gain.setTargetAtTime(0, t, 0.006);
      for (const s of sources) safeStop(s, t + 0.05);
      voice.end = t + 0.05;
    },
    release(t: number) {
      if (t >= voice.end) return;
      holdAt(env.gain, t);
      env.gain.setTargetAtTime(0, t, relTau);
      const st = t + patch.release * 2.3 + 0.05;
      for (const s of sources) safeStop(s, st);
      voice.end = st;
    },
  };
  return voice;
}

export function playBass(ctx: BaseAudioContext, dest: AudioNode, patch: BassPatch, n: NotePlay, noise: AudioBuffer): Voice {
  const f = midiToFreq(n.pitch);
  const when = n.when;
  const end = Math.max(when + 0.02, n.end);
  const out = ctx.createGain();
  out.gain.value = dbToGain(patch.gain);
  const env = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.7;
  let chainIn: AudioNode = env;
  if (patch.drive > 0.01) {
    const sh = ctx.createWaveShaper();
    sh.curve = driveCurve(patch.drive);
    sh.oversample = '2x';
    env.connect(sh);
    chainIn = sh;
  }
  chainIn.connect(lp).connect(out).connect(dest);
  const mix = ctx.createGain();
  mix.connect(env);

  const oscs: Osc[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const addOsc = (type: OscillatorType, mult: number, level: number, detune = 0) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f * mult;
    o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.value = level;
    o.connect(g).connect(mix);
    oscs.push({ node: o, mult });
    sources.push(o);
    return o;
  };
  const peak = 0.3 + 0.7 * n.vel;
  let relTau = 0.02;

  switch (patch.type) {
    case '808': {
      const o = addOsc('sine', 1, 1);
      addOsc('triangle', 2, 0.12);
      o.frequency.setValueAtTime(f * (1 + patch.punch * 1.2), when);
      o.frequency.setTargetAtTime(f, when, 0.012);
      lp.frequency.value = 700 + patch.tone * 5500;
      env.gain.setValueAtTime(0, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.004);
      env.gain.setTargetAtTime(0, when + 0.06, Math.max(0.05, patch.decay / 3.2));
      relTau = 0.025;
      break;
    }
    case 'log': {
      const o = addOsc('sine', 1, 1);
      addOsc('triangle', 2, 0.28);
      o.frequency.setValueAtTime(f * 1.9, when);
      o.frequency.setTargetAtTime(f, when, 0.008);
      lp.frequency.value = 1300 + patch.tone * 3000;
      env.gain.setValueAtTime(0, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.002);
      env.gain.setTargetAtTime(0, when + 0.01, Math.max(0.03, patch.decay / 3.5));
      relTau = 0.03;
      break;
    }
    case 'sub': {
      addOsc('sine', 1, 1);
      lp.frequency.value = 400 + patch.tone * 1500;
      env.gain.setValueAtTime(0, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.008);
      relTau = 0.03;
      break;
    }
    case 'reese': {
      addOsc('sawtooth', 1, 0.5, -14);
      addOsc('sawtooth', 1, 0.5, 14);
      addOsc('sine', 0.5, 0.7);
      lp.Q.value = 1.4;
      const c = 250 + patch.tone * 1800;
      lp.frequency.value = c;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.25;
      const depth = ctx.createGain();
      depth.gain.value = c * 0.4;
      lfo.connect(depth).connect(lp.frequency);
      sources.push(lfo);
      env.gain.setValueAtTime(0, when);
      env.gain.linearRampToValueAtTime(peak * 0.8, when + 0.01);
      relTau = 0.04;
      break;
    }
    case 'synth': {
      addOsc('sawtooth', 1, 0.7);
      addOsc('square', 1, 0.35, 5);
      const c = 150 + patch.tone * 700;
      lp.Q.value = 2;
      lp.frequency.setValueAtTime(c * (3 + patch.punch * 6), when);
      lp.frequency.setTargetAtTime(c, when, Math.max(0.01, patch.decay / 3));
      env.gain.setValueAtTime(0, when);
      env.gain.linearRampToValueAtTime(peak * 0.8, when + 0.003);
      env.gain.setTargetAtTime(peak * 0.5, when + 0.003, 0.15);
      relTau = 0.03;
      break;
    }
    case 'upright': {
      addOsc('triangle', 1, 0.9);
      addOsc('sine', 2, 0.2);
      lp.frequency.value = 600 + patch.tone * 1400;
      env.gain.setValueAtTime(0, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.006);
      env.gain.setTargetAtTime(peak * 0.25, when + 0.006, Math.max(0.03, patch.decay / 3));
      const ns = ctx.createBufferSource();
      ns.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.25 * n.vel, when);
      ng.gain.setTargetAtTime(0, when, 0.01);
      ns.connect(bp).connect(ng).connect(mix);
      sources.push(ns);
      relTau = 0.04;
      break;
    }
  }
  env.gain.setTargetAtTime(0, end, relTau);
  glideChain(oscs, n, Math.max(0.015, patch.glide));
  const stopAt = end + relTau * 7 + 0.02;
  for (const s of sources) {
    s.start(when);
    s.stop(stopAt);
  }
  const voice: Voice = {
    end: stopAt,
    choke(t: number) {
      if (t >= voice.end) return;
      holdAt(env.gain, t);
      env.gain.setTargetAtTime(0, t, 0.008);
      for (const s of sources) safeStop(s, t + 0.06);
      voice.end = t + 0.06;
    },
    release(t: number) {
      voice.choke(t);
    },
  };
  return voice;
}
