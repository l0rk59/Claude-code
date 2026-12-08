// WAV files: export of beats and stems, storage of samples in project files.

import type { AudioData } from '../../core/types';

export function encodeWav(audio: AudioData, bitDepth: 16 | 24 | 32 = 16): Uint8Array {
  const channels = audio.channels.length;
  const length = audio.channels[0].length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channels * bytesPerSample;
  const dataSize = length * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  const isFloat = bitDepth === 32;
  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, isFloat ? 3 : 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, audio.sampleRate, true);
  v.setUint32(28, audio.sampleRate * blockAlign, true);
  v.setUint16(32, blockAlign, true);
  v.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  v.setUint32(40, dataSize, true);
  let o = 44;
  // TPDF dither for 16 bit
  let seed = 22222;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < channels; c++) {
      const x = Math.max(-1, Math.min(1, audio.channels[c][i] || 0));
      if (bitDepth === 16) {
        const d = (rnd() - rnd()) / 32768;
        const s = Math.max(-32768, Math.min(32767, Math.round((x + d) * 32767)));
        v.setInt16(o, s, true);
      } else if (bitDepth === 24) {
        const s = Math.max(-8388608, Math.min(8388607, Math.round(x * 8388607)));
        v.setUint8(o, s & 0xff);
        v.setUint8(o + 1, (s >> 8) & 0xff);
        v.setUint8(o + 2, (s >> 16) & 0xff);
      } else {
        v.setFloat32(o, x, true);
      }
      o += bytesPerSample;
    }
  }
  return new Uint8Array(buf);
}

/** Reads PCM 8/16/24/32-bit and float WAV files. Returns null if unsupported. */
export function decodeWav(bytes: Uint8Array): AudioData | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const str = (o: number, n: number) => String.fromCharCode(...bytes.subarray(o, o + n));
  if (bytes.length < 44 || str(0, 4) !== 'RIFF' || str(8, 4) !== 'WAVE') return null;
  let o = 12;
  let fmt = 0, channels = 0, sampleRate = 0, bits = 0;
  let dataOff = -1, dataLen = 0;
  while (o + 8 <= bytes.length) {
    const id = str(o, 4);
    const size = v.getUint32(o + 4, true);
    if (id === 'fmt ') {
      fmt = v.getUint16(o + 8, true);
      channels = v.getUint16(o + 10, true);
      sampleRate = v.getUint32(o + 12, true);
      bits = v.getUint16(o + 22, true);
      if (fmt === 0xfffe && size >= 40) fmt = v.getUint16(o + 32, true);
    } else if (id === 'data') {
      dataOff = o + 8;
      dataLen = Math.min(size, bytes.length - dataOff);
      break;
    }
    o += 8 + size + (size % 2);
  }
  if (dataOff < 0 || !channels || !sampleRate) return null;
  const bps = bits / 8;
  const frames = Math.floor(dataLen / (bps * channels));
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  let p = dataOff;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      let x = 0;
      if (fmt === 3 && bits === 32) x = v.getFloat32(p, true);
      else if (fmt === 3 && bits === 64) x = v.getFloat64(p, true);
      else if (bits === 16) x = v.getInt16(p, true) / 32768;
      else if (bits === 24) {
        let s = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16);
        if (s & 0x800000) s |= ~0xffffff;
        x = s / 8388608;
      } else if (bits === 32) x = v.getInt32(p, true) / 2147483648;
      else if (bits === 8) x = (bytes[p] - 128) / 128;
      out[c][i] = x;
      p += bps;
    }
  }
  return { sampleRate, channels: out };
}
