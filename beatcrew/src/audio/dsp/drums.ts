// Drum synthesis in plain TypeScript. Every drum sound of BeatCrew is made
// here from a few parameters, so the kits are royalty free and the agents
// can design new sounds. The result is a mono sample, played by the engine.

import type { DrumSound, DrumType } from '../../core/types';
import { Rng } from '../../core/random';
import { Biquad, saturate } from './filters';

const TWO_PI = Math.PI * 2;

const LEVELS: Record<DrumType, number> = {
  kick: 1,
  kick808: 1,
  snare: 0.9,
  clap: 0.85,
  snap: 0.75,
  rim: 0.7,
  hat: 0.55,
  openhat: 0.5,
  ride: 0.45,
  crash: 0.5,
  tom: 0.85,
  conga: 0.8,
  perc: 0.7,
  cowbell: 0.6,
  shaker: 0.45,
  woodblock: 0.65,
  riser: 0.55,
  impact: 0.9,
};

/** 808-style metallic partials (Hz), scaled for hats and cymbals. */
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];

function semis(t: number): number {
  return Math.pow(2, t / 12);
}

function typeHash(type: string): number {
  let h = 7;
  for (let i = 0; i < type.length; i++) h = (h * 31 + type.charCodeAt(i)) >>> 0;
  return h;
}

function finish(out: Float32Array, sr: number, level: number, drive: number): Float32Array {
  if (drive > 0) for (let i = 0; i < out.length; i++) out[i] = saturate(out[i], drive);
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = peak > 0 ? (0.95 * level) / peak : 0;
  const fade = Math.min(out.length, Math.floor(sr * 0.006));
  for (let i = 0; i < out.length; i++) out[i] *= g;
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  // a very short fade-in avoids a click when the attack starts away from zero
  const fin = Math.min(out.length, 8);
  for (let i = 0; i < fin; i++) out[i] *= (i + 1) / (fin + 1);
  return out;
}

function noiseGen(rng: Rng): () => number {
  return () => rng.next() * 2 - 1;
}

export function renderDrum(p: DrumSound, sr: number): Float32Array {
  const rng = new Rng((p.seed * 7919 + typeHash(p.type)) >>> 0);
  const vary = (amount: number) => 1 + (rng.next() * 2 - 1) * amount;
  const noise = noiseGen(rng);
  const decay = Math.max(0.2, Math.min(3, p.decay)) * vary(0.06);
  const tune = semis(p.tune) * vary(0.015);
  const level = LEVELS[p.type] ?? 0.8;

  switch (p.type) {
    case 'kick':
    case 'kick808': {
      const is808 = p.type === 'kick808';
      const f0 = (is808 ? 46 : 52) * tune * (0.92 + p.tone * 0.2);
      // the pitch falls to the fundamental in 10-25 ms: the attack is felt as a punch
      // and the sub arrives with it (a slower fall sounds soft and laser-like)
      const fStart = f0 * (is808 ? 1.5 + p.punch * 2 : 2 + p.punch * 3.2);
      const tauP = is808 ? 0.03 : 0.008 + (1 - p.punch) * 0.02;
      const len = is808 ? 0.9 * decay + 0.35 : 0.32 * decay + 0.12;
      const tauA = len * (is808 ? 0.42 : 0.33);
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const clickHp = new Biquad('highpass', 2500 + p.tone * 3000, 0.7, sr);
      let phase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = f0 + (fStart - f0) * Math.exp(-t / tauP);
        phase += (TWO_PI * f) / sr;
        const att = Math.min(1, t / 0.0006);
        let s = Math.sin(phase) * Math.exp(-t / tauA) * att;
        if (!is808) s += 0.25 * Math.sin(phase * 0.5) * Math.exp(-t / (tauA * 0.7)) * p.tone;
        const click = clickHp.process(noise()) * Math.exp(-t / 0.0035) * (0.35 + p.noise) * p.punch;
        out[i] = s + click * 0.6;
      }
      return finish(out, sr, level, 0.1 + p.drive * 0.9);
    }

    case 'snare': {
      const len = 0.24 * decay + 0.12;
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const f1 = 185 * tune;
      const f2 = 330 * tune;
      const hp = new Biquad('highpass', 900 + p.tone * 1400, 0.7, sr);
      const lpw = new Biquad('lowpass', 6500 + p.tone * 5000, 0.7, sr);
      const pk = new Biquad('peaking', 3000 + p.tone * 1500, 0.9, sr, 3);
      const tauBody = 0.055 * decay;
      const tauNoise = 0.085 * decay + 0.025;
      let ph1 = 0;
      let ph2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const drop = 1 + 0.25 * Math.exp(-t / 0.012);
        ph1 += (TWO_PI * f1 * drop) / sr;
        ph2 += (TWO_PI * f2 * drop) / sr;
        const body = (Math.sin(ph1) * 0.7 + Math.sin(ph2) * 0.45) * Math.exp(-t / tauBody);
        const wires = pk.process(lpw.process(hp.process(noise()))) * Math.exp(-t / tauNoise);
        const click = noise() * Math.exp(-t / 0.002) * p.punch * 0.5;
        out[i] = body * (1.2 - p.noise * 0.5) + wires * (0.3 + p.noise * 0.8) + click;
      }
      return finish(out, sr, level, p.drive);
    }

    case 'clap':
    case 'snap': {
      const isSnap = p.type === 'snap';
      const len = (isSnap ? 0.14 : 0.32) * decay + 0.08;
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const bp = new Biquad('bandpass', (isSnap ? 2300 : 1100) * (0.8 + p.tone * 0.8) * tune, isSnap ? 1.6 : 1.1, sr);
      const hp = new Biquad('highpass', 500, 0.7, sr);
      const bursts = isSnap ? [0] : [0, 0.0095, 0.019, 0.029].map((b) => b * vary(0.1));
      const tauTail = (isSnap ? 0.03 : 0.065) * decay + 0.02;
      const lastBurst = bursts[bursts.length - 1];
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let env = 0;
        for (const b of bursts) if (t >= b) env = Math.max(env, Math.exp(-(t - b) / 0.0045));
        if (t >= lastBurst) env = Math.max(env, 0.75 * Math.exp(-(t - lastBurst) / tauTail));
        out[i] = bp.process(hp.process(noise())) * env;
      }
      return finish(out, sr, level, p.drive);
    }

    case 'rim':
    case 'woodblock': {
      const isWood = p.type === 'woodblock';
      const len = 0.09 * decay + 0.05;
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const fa = (isWood ? 1050 : 1700) * tune * (0.85 + p.tone * 0.3);
      const fb = (isWood ? 2450 : 420) * tune;
      const hp = new Biquad('highpass', 2000, 0.7, sr);
      let pa = 0;
      let pb = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        pa += (TWO_PI * fa) / sr;
        pb += (TWO_PI * fb) / sr;
        out[i] =
          Math.sin(pa) * Math.exp(-t / ((isWood ? 0.03 : 0.009) * decay)) +
          Math.sin(pb) * 0.6 * Math.exp(-t / (isWood ? 0.012 : 0.016)) +
          hp.process(noise()) * Math.exp(-t / 0.003) * (0.3 + p.noise) * p.punch;
      }
      return finish(out, sr, level, p.drive);
    }

    case 'hat':
    case 'openhat':
    case 'ride':
    case 'crash':
    case 'shaker': {
      const kind = p.type;
      const len =
        kind === 'hat' ? 0.11 * decay + 0.035
        : kind === 'openhat' ? 0.55 * decay + 0.1
        : kind === 'shaker' ? 0.12 * decay + 0.05
        : kind === 'ride' ? 1.6 * decay + 0.2
        : 1.9 * decay + 0.3;
      const tau =
        kind === 'hat' ? 0.02 * decay + 0.007
        : kind === 'openhat' ? 0.16 * decay + 0.04
        : kind === 'shaker' ? 0.03 * decay + 0.01
        : kind === 'ride' ? 0.6 * decay
        : 0.55 * decay + 0.15;
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const scale = (kind === 'ride' ? 1.15 : 1.55 + p.tone * 0.9) * tune;
      const freqs = METAL.map((f) => f * scale * vary(0.01));
      const phases = freqs.map(() => rng.next());
      const hp1 = new Biquad('highpass', (kind === 'ride' ? 3500 : 6200) + p.tone * 2600, 0.8, sr);
      const hp2 = new Biquad('highpass', (kind === 'ride' ? 3000 : 5800) + p.tone * 2000, 0.7, sr);
      const bp = new Biquad('bandpass', 9500 + p.tone * 2500, 0.7, sr);
      const metalMix = kind === 'shaker' ? 0 : 1 - p.noise * 0.7;
      const noiseMix = kind === 'shaker' ? 1 : 0.3 + p.noise;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let metal = 0;
        for (let k = 0; k < freqs.length; k++) {
          const ph = (phases[k] + (freqs[k] * i) / sr) % 1;
          metal += ph < 0.5 ? 1 : -1;
        }
        metal /= freqs.length;
        let env = Math.exp(-t / tau);
        if (kind === 'shaker') env *= Math.min(1, t / 0.009);
        if (kind === 'ride') env = 0.55 * env + 0.45 * Math.exp(-t / 0.05);
        const s = metal * metalMix + noise() * noiseMix;
        out[i] = bp.process(hp2.process(hp1.process(s))) * env;
      }
      return finish(out, sr, level, p.drive * 0.5);
    }

    case 'tom':
    case 'conga':
    case 'perc': {
      const base = p.type === 'tom' ? 110 : p.type === 'conga' ? 230 : 620;
      const f0 = base * tune * (0.88 + p.tone * 0.3);
      const dropAmt = p.type === 'tom' ? 0.6 : p.type === 'conga' ? 0.3 : 0.5;
      const tauDrop = p.type === 'tom' ? 0.06 : 0.015;
      const tauA = (p.type === 'tom' ? 0.17 : p.type === 'conga' ? 0.11 : 0.05) * decay;
      const len = tauA * 5 + 0.03;
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const slapBp = new Biquad('bandpass', 3200, 1.2, sr);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = f0 * (1 + dropAmt * Math.exp(-t / tauDrop));
        ph += (TWO_PI * f) / sr;
        const tri = p.type === 'perc' ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : Math.sin(ph);
        out[i] =
          tri * Math.exp(-t / tauA) +
          slapBp.process(noise()) * Math.exp(-t / 0.004) * p.punch * (0.4 + p.noise);
      }
      return finish(out, sr, level, p.drive);
    }

    case 'cowbell': {
      const len = 0.42 * decay + 0.1;
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const fa = 562 * tune;
      const fb = 845 * tune;
      const bp = new Biquad('bandpass', 1300 + p.tone * 1200, 1.4, sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const a = (fa * t) % 1 < 0.5 ? 1 : -1;
        const b = (fb * t) % 1 < 0.5 ? 1 : -1;
        const env = 0.6 * Math.exp(-t / 0.012) + 0.4 * Math.exp(-t / (0.11 * decay));
        out[i] = bp.process((a + b) * 0.5) * env;
      }
      return finish(out, sr, level, 0.15 + p.drive);
    }

    case 'riser': {
      const len = 3.2 * decay;
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const bp = new Biquad('bandpass', 300, 2, sr);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const x = t / len;
        const fc = 250 * Math.pow(9000 / 250, x) * (0.8 + p.tone * 0.4);
        if (i % 32 === 0) bp.set('bandpass', fc, 2.2, sr);
        ph += (TWO_PI * (180 * Math.pow(8, x) * tune)) / sr;
        const env = x * x;
        out[i] = (bp.process(noise()) * 0.9 + Math.sin(ph) * 0.12 * (1 - p.noise * 0.6)) * env;
      }
      return finish(out, sr, level, 0);
    }

    case 'impact': {
      const len = 2.4 * decay;
      const n = Math.floor(len * sr);
      const out = new Float32Array(n);
      const lp = new Biquad('lowpass', 1200 + p.tone * 3000, 0.7, sr);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = (35 + 45 * Math.exp(-t / 0.12)) * tune;
        ph += (TWO_PI * f) / sr;
        const boom = Math.sin(ph) * Math.exp(-t / (0.5 * decay));
        const air = lp.process(noise()) * Math.exp(-t / (0.35 * decay)) * (0.3 + p.noise * 0.5);
        out[i] = boom + air;
      }
      return finish(out, sr, level, p.drive);
    }
  }
  return new Float32Array(1);
}

/** Stable key of a drum sound, for caching its rendered sample. */
const NO_VARIANTS = new Set<DrumSound['type']>(['riser', 'impact']);

/**
 * The same drum struck by a hand: four round-robin variants (a little
 * different noise, tone, length and pitch) and three strengths (soft hits are
 * darker and less punchy). Repeated hits stop sounding like a machine gun.
 */
export function drumVariant(p: DrumSound, variant: number, vel: number): DrumSound {
  if (NO_VARIANTS.has(p.type)) return p;
  const v = ((Math.round(variant) % 4) + 4) % 4;
  const layer = vel < 0.45 ? 0 : vel < 0.8 ? 1 : 2;
  if (v === 0 && layer === 2) return p;
  const jitter = [0, 1, -1, 0.5][v];
  const c01 = (x: number) => Math.max(0, Math.min(1, x));
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return {
    ...p,
    seed: p.seed + v * 101,
    tone: r3(c01(p.tone + jitter * 0.025 - (2 - layer) * 0.07)),
    decay: r3(Math.max(0.2, p.decay * (1 + jitter * 0.03) * (layer === 0 ? 0.9 : 1))),
    punch: r3(c01(p.punch - (2 - layer) * 0.12)),
    tune: r3(p.tune + jitter * 0.06),
  };
}

/** Round-robin index of a hit: the same for live playback and offline renders. */
export function hitVariant(trackId: string, step: number): number {
  let h = 2166136261;
  const key = `${trackId}:${Math.round(step * 4)}`;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 4;
}

export function drumKey(p: DrumSound): string {
  return [p.type, p.tune, p.decay, p.tone, p.punch, p.drive, p.noise, p.seed].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join('|');
}
