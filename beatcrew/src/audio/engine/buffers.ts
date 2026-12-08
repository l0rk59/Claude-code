import type { AudioData, DrumSound } from '../../core/types';
import { drumKey, renderDrum } from '../dsp/drums';
import { samples } from '../samples';

export function toAudioBuffer(ctx: BaseAudioContext, data: AudioData): AudioBuffer {
  const chans = Math.max(1, data.channels.length);
  const len = Math.max(1, data.channels[0]?.length ?? 1);
  const buf = ctx.createBuffer(chans, len, data.sampleRate);
  data.channels.forEach((c, i) => buf.getChannelData(i).set(c.subarray(0, len)));
  return buf;
}

export function fromAudioBuffer(buf: AudioBuffer): AudioData {
  const channels: Float32Array[] = [];
  for (let i = 0; i < buf.numberOfChannels; i++) channels.push(new Float32Array(buf.getChannelData(i)));
  return { sampleRate: buf.sampleRate, channels };
}

/** Synthesized drums are pure functions of their parameters: shared by every context. */
const drumData = new Map<string, Float32Array>();

function drumSamples(sound: DrumSound, sampleRate: number): Float32Array {
  const key = `${drumKey(sound)}@${sampleRate}`;
  let d = drumData.get(key);
  if (!d) {
    d = renderDrum(sound, sampleRate);
    drumData.set(key, d);
    if (drumData.size > 600) drumData.delete(drumData.keys().next().value!);
  }
  return d;
}

/** Audio buffers for one context: rendered drums, samples, noise. */
export class BufferCache {
  private drums = new Map<string, AudioBuffer>();
  private sampleBufs = new Map<string, { version: number; fwd: AudioBuffer; rev?: AudioBuffer }>();
  private noiseBuf: AudioBuffer | null = null;

  constructor(private ctx: BaseAudioContext) {}

  drum(sound: DrumSound): AudioBuffer {
    const key = drumKey(sound);
    let b = this.drums.get(key);
    if (!b) {
      const data = drumSamples(sound, this.ctx.sampleRate);
      b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      b.getChannelData(0).set(data);
      this.drums.set(key, b);
      if (this.drums.size > 400) {
        const first = this.drums.keys().next().value;
        if (first !== undefined) this.drums.delete(first);
      }
    }
    return b;
  }

  /** A synthesized drum played backwards (reverse cymbal swells). */
  reversedDrum(sound: DrumSound): AudioBuffer {
    const key = `rev|${drumKey(sound)}`;
    let b = this.drums.get(key);
    if (!b) {
      const data = drumSamples(sound, this.ctx.sampleRate);
      b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      b.getChannelData(0).set(new Float32Array(data).reverse());
      this.drums.set(key, b);
    }
    return b;
  }

  sample(id: string | undefined, reverse = false): AudioBuffer | null {
    const entry = samples.get(id);
    if (!entry || !id) return null;
    let c = this.sampleBufs.get(id);
    if (!c || c.version !== entry.version) {
      c = { version: entry.version, fwd: toAudioBuffer(this.ctx, entry.data) };
      this.sampleBufs.set(id, c);
    }
    if (!reverse) return c.fwd;
    if (!c.rev) {
      c.rev = toAudioBuffer(this.ctx, {
        sampleRate: entry.data.sampleRate,
        channels: entry.data.channels.map((ch) => new Float32Array(ch).reverse()),
      });
    }
    return c.rev;
  }

  noise(): AudioBuffer {
    if (!this.noiseBuf) {
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < len; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        d[i] = (s / 4294967296) * 2 - 1;
      }
    }
    return this.noiseBuf;
  }
}
