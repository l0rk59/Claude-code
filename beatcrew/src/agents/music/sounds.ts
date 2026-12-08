// The sound designer: drum kits made for the style and mood, instrument
// choice, small variations so two beats never sound exactly alike.

import type { DrumType, KeySignature, SynthPatch, Track, TrackRole } from '../../core/types';
import { mod, scalePitchClasses } from '../../core/theory';
import { Rng } from '../../core/random';
import { SYNTH_PRESETS, drumSound } from '../../core/presets';
import { makeBassTrack, makeDrumTrack, makeSamplerTrack, makeSynthTrack } from '../../core/project';
import { renderDrum } from '../../audio/dsp/drums';
import type { SampleStore } from '../../audio/samples';
import type { GenreProfile } from '../genres';
import { moodTags } from '../genres';

export function buildKit(genre: GenreProfile, mood: string, rng: Rng, opts: { toms?: boolean } = {}): Track[] {
  const tracks: Track[] = [];
  for (const spec of genre.drums) {
    if (!rng.chance(spec.presence ?? 1)) continue;
    const s = { ...drumSound(spec.type), ...spec.sound };
    // a little of each kit is new every time
    s.seed = rng.int(1, 9999);
    s.decay = Math.max(0.3, s.decay * rng.float(0.88, 1.12));
    s.tone = Math.max(0, Math.min(1, s.tone + rng.float(-0.08, 0.08)));
    if (spec.role === 'kick' || spec.role === 'snare' || spec.type === 'conga' || spec.type === 'tom') s.tune += rng.float(-1.5, 1.5);
    switch (mood) {
      case 'sombre':
        s.tone = Math.max(0, s.tone - 0.1);
        s.decay *= 1.08;
        break;
      case 'agressif':
        s.drive = Math.min(1, s.drive + 0.2);
        s.punch = Math.min(1, s.punch + 0.1);
        break;
      case 'chill':
      case 'planant':
        s.tone = Math.max(0, s.tone - 0.12);
        s.punch = Math.max(0, s.punch - 0.12);
        break;
      case 'énergique':
        s.punch = Math.min(1, s.punch + 0.1);
        s.tone = Math.min(1, s.tone + 0.05);
        break;
    }
    s.tune = Math.round(s.tune * 10) / 10;
    s.decay = Math.round(s.decay * 100) / 100;
    s.tone = Math.round(s.tone * 100) / 100;
    const t = makeDrumTrack(spec.type, { name: spec.name, role: spec.role, sound: s });
    tracks.push(t);
  }
  // real drummers' fills need toms
  if (opts.toms && !tracks.some((t) => t.drum?.type === 'tom')) {
    const s = { ...drumSound('tom'), seed: rng.int(1, 9999), decay: Math.round(rng.float(0.9, 1.2) * 100) / 100, tone: mood === 'sombre' ? 0.42 : 0.5 };
    tracks.push(makeDrumTrack('tom', { name: 'Toms', role: 'perc', sound: s }));
  }
  const hasClosed = tracks.some((t) => t.drum?.type === 'hat');
  const hasOpen = tracks.some((t) => t.drum?.type === 'openhat');
  for (const t of tracks) {
    t.chokeGroup = hasClosed && hasOpen && (t.drum?.type === 'hat' || t.drum?.type === 'openhat') ? 1 : undefined;
  }
  return tracks;
}

/** Base pitch (Hz) of the pitched drum voices, as synthesized at tune 0. */
const BASE_HZ: Partial<Record<DrumType, number>> = { kick: 52, kick808: 46, snare: 185, tom: 110, conga: 230, perc: 620, cowbell: 562 };

function toneFactor(type: DrumType, tone: number): number {
  if (type === 'kick' || type === 'kick808') return 0.92 + tone * 0.2;
  if (type === 'tom' || type === 'conga' || type === 'perc') return 0.88 + tone * 0.3;
  return 1;
}

/**
 * Tunes the pitched drums to the key, as producers do: kick and 808 kick on
 * the root or the fifth, snare body, toms, congas and percussion on notes
 * of the scale. Returns how many sounds were tuned.
 */
export function tuneKit(tracks: Track[], key: KeySignature): number {
  const scale = scalePitchClasses(key);
  const rootFifth = [key.root, mod(key.root + 7, 12)];
  let tuned = 0;
  for (const t of tracks) {
    const d = t.drum;
    const base = d ? BASE_HZ[d.type] : undefined;
    if (!d || !base) continue;
    const f = base * toneFactor(d.type, d.tone) * Math.pow(2, d.tune / 12);
    const midi = 69 + 12 * Math.log2(f / 440);
    const targets = d.type === 'kick' || d.type === 'kick808' || d.type === 'cowbell' ? rootFifth : scale;
    let best = midi;
    let dist = Infinity;
    for (let m = Math.floor(midi) - 7; m <= Math.ceil(midi) + 7; m++) {
      if (!targets.includes(mod(m, 12))) continue;
      if (Math.abs(m - midi) < dist) {
        dist = Math.abs(m - midi);
        best = m;
      }
    }
    d.tune = Math.round((d.tune + best - midi) * 100) / 100;
    tuned++;
  }
  return tuned;
}

/** Picks the preset whose tags fit the mood best (with some chance). */
export function pickPreset(presets: string[], mood: string, rng: Rng): string {
  const tags = moodTags(mood);
  return rng.weighted(
    presets.map((p, i) => {
      const info = SYNTH_PRESETS[p];
      const fit = info ? info.tags.filter((t) => tags.includes(t)).length : 0;
      return [p, 1 + fit * 1.5 + (i === 0 ? 0.5 : 0)] as const;
    }),
  );
}

export function varySynth(patch: SynthPatch, mood: string, rng: Rng): SynthPatch {
  const p = { ...patch };
  p.cutoff = Math.round(p.cutoff * rng.float(0.85, 1.15));
  p.release = Math.round(p.release * rng.float(0.9, 1.2) * 1000) / 1000;
  if (mood === 'sombre' || mood === 'mélancolique') p.cutoff = Math.round(p.cutoff * 0.8);
  if (mood === 'joyeux' || mood === 'énergique') p.cutoff = Math.round(p.cutoff * 1.15);
  if (mood === 'planant') {
    p.attack = Math.round(p.attack * 1.4 * 1000) / 1000;
    p.release = Math.round(p.release * 1.5 * 1000) / 1000;
  }
  return p;
}

export interface InstrumentTrack {
  track: Track;
  /** comfortable MIDI range for this instrument */
  range: [number, number];
}

/**
 * Makes the track for a melodic role. "drum:<type>" presets play a drum
 * sound chromatically through the sampler (phonk cowbell melodies).
 */
export function makeInstrument(role: TrackRole, preset: string, mood: string, rng: Rng, samples: SampleStore): InstrumentTrack {
  if (preset.startsWith('drum:')) {
    const type = preset.slice(5) as 'cowbell';
    const sr = 44100;
    const data = renderDrum(drumSound(type, { seed: rng.int(1, 999), decay: 1.1 }), sr);
    const meta = samples.add({ sampleRate: sr, channels: [data] }, { name: `Cowbell (${role === 'melody' ? 'mélodie' : role})`, source: 'render' });
    const track = makeSamplerTrack(meta.id, {
      name: 'Cowbell',
      role,
      sampler: { mode: 'chromatic', rootNote: 73, release: 0.05 },
    });
    return { track, range: [64, 84] };
  }
  const info = SYNTH_PRESETS[preset] ?? SYNTH_PRESETS.piano;
  const track = makeSynthTrack(role, SYNTH_PRESETS[preset] ? preset : 'piano', info.label);
  track.synth = varySynth(track.synth!, mood, rng);
  return { track, range: info.range };
}

export function makeBass(genre: GenreProfile, mood: string, rng: Rng): Track {
  const t = makeBassTrack(genre.bass.preset);
  if (t.bass) {
    t.bass = { ...t.bass, decay: Math.round(t.bass.decay * rng.float(0.9, 1.15) * 100) / 100 };
    if (mood === 'agressif') t.bass.drive = Math.min(1, t.bass.drive + 0.2);
    t.bass.drive = Math.max(t.bass.drive, genre.mix.bassDrive * 0.6);
  }
  return t;
}
