// Standard MIDI File export (type 1): one MIDI track per BeatCrew track.

import type { DrumType, Project } from '../core/types';
import { collectEvents, playLength, type PlayMode } from '../core/timeline';

const PPQ = 96;
const TICKS_PER_STEP = PPQ / 4;

/** General MIDI drum notes, so the file plays with any drum kit. */
export const GM_DRUMS: Record<DrumType, number> = {
  kick: 36,
  kick808: 35,
  snare: 38,
  clap: 39,
  snap: 39,
  rim: 37,
  hat: 42,
  openhat: 46,
  ride: 51,
  crash: 49,
  tom: 45,
  conga: 63,
  perc: 75,
  cowbell: 56,
  shaker: 70,
  woodblock: 76,
  riser: 55,
  impact: 57,
};

function vlq(n: number): number[] {
  let v = Math.max(0, Math.round(n));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function textMeta(type: number, text: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(text));
  return [0xff, type, ...vlq(bytes.length), ...bytes];
}

function chunk(id: string, data: number[]): number[] {
  const len = data.length;
  return [...Array.from(id, (c) => c.charCodeAt(0)), (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff, ...data];
}

export function projectToMidi(project: Project, mode: PlayMode, patternId?: string): Uint8Array {
  const total = playLength(project, mode, patternId);
  const events = collectEvents(project, {
    mode,
    patternId,
    from: 0,
    to: total,
    tracks: new Set(project.tracks.map((t) => t.id)),
    flat: true,
  });
  const tracks: number[][] = [];
  const tempo = Math.round(60000000 / project.bpm);
  tracks.push(
    chunk('MTrk', [
      0, ...textMeta(0x03, project.name),
      0, 0xff, 0x51, 0x03, (tempo >> 16) & 0xff, (tempo >> 8) & 0xff, tempo & 0xff,
      0, 0xff, 0x58, 0x04, 4, 2, 24, 8,
      0, 0xff, 0x2f, 0x00,
    ]),
  );
  let melodicChannel = 0;
  for (const track of project.tracks) {
    const evs = events.filter((e) => e.track.id === track.id);
    if (evs.length === 0) continue;
    const isDrum = track.kind === 'drum';
    const ch = isDrum ? 9 : melodicChannel;
    if (!isDrum) {
      melodicChannel = (melodicChannel + 1) % 16;
      if (melodicChannel === 9) melodicChannel = 10;
    }
    const raw: Array<{ tick: number; bytes: number[]; order: number }> = [];
    for (const e of evs) {
      const pitch = isDrum && track.drum ? GM_DRUMS[track.drum.type] : Math.max(0, Math.min(127, Math.round(e.pitch)));
      const vel = Math.max(1, Math.min(127, Math.round(e.vel * 127)));
      const on = Math.round(e.step * TICKS_PER_STEP);
      const off = Math.max(on + 1, Math.round(e.end * TICKS_PER_STEP));
      raw.push({ tick: on, bytes: [0x90 | ch, pitch, vel], order: 1 });
      raw.push({ tick: off, bytes: [0x80 | ch, pitch, 0], order: 0 });
    }
    raw.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const data: number[] = [0, ...textMeta(0x03, track.name)];
    let last = 0;
    for (const r of raw) {
      data.push(...vlq(r.tick - last), ...r.bytes);
      last = r.tick;
    }
    data.push(0, 0xff, 0x2f, 0x00);
    tracks.push(chunk('MTrk', data));
  }
  const header = chunk('MThd', [0, 1, (tracks.length >> 8) & 0xff, tracks.length & 0xff, (PPQ >> 8) & 0xff, PPQ & 0xff]);
  const all = [...header, ...tracks.flat()];
  return new Uint8Array(all);
}
