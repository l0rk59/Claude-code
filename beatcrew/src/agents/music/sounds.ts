// The sound designer: drum kits made for the style and mood, instrument
// choice, small variations so two beats never sound exactly alike.

import type { SynthPatch, Track, TrackRole } from '../../core/types';
import { Rng } from '../../core/random';
import { SYNTH_PRESETS, drumSound } from '../../core/presets';
import { makeBassTrack, makeDrumTrack, makeSamplerTrack, makeSynthTrack } from '../../core/project';
import { renderDrum } from '../../audio/dsp/drums';
import type { SampleStore } from '../../audio/samples';
import type { GenreProfile } from '../genres';
import { moodTags } from '../genres';

export function buildKit(genre: GenreProfile, mood: string, rng: Rng): Track[] {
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
  const hasClosed = tracks.some((t) => t.drum?.type === 'hat');
  const hasOpen = tracks.some((t) => t.drum?.type === 'openhat');
  for (const t of tracks) {
    t.chokeGroup = hasClosed && hasOpen && (t.drum?.type === 'hat' || t.drum?.type === 'openhat') ? 1 : undefined;
  }
  return tracks;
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
