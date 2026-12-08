// The tools Claude agents use to work on the open project. Each tool has a
// Zod schema (validated before running: tool inputs are streamed, so the
// server does not check them), a French log line, and an executor.

import { z } from 'zod';
import type { ChannelSettings, ChordInfo, DrumType, LoudnessGoal, Note, Project, ScaleName, Section, Track, TrackRole } from '../../core/types';
import { Rng, uid } from '../../core/random';
import { BASS_PRESETS, SYNTH_PRESETS, drumSound, bassPreset, synthPreset, DRUM_LABELS } from '../../core/presets';
import { findPattern, findTrack, makeBassTrack, makeDrumTrack, makeSamplerTrack, makeSynthTrack, newSection, sortNotes } from '../../core/project';
import { NOTE_NAMES, SCALES, chordName, midiToName, mod, nameToMidi } from '../../core/theory';
import { measureLoudness, spectralBalance } from '../../audio/dsp/analysis';
import { genreById } from '../genres';
import { redoBass, redoDrums, redoHarmony, redoMelody, transposeProject, songFromLoop } from '../producer';
import { buildKit } from '../music/sounds';
import { buildSections, describeSections } from '../music/arrange';
import { autoMaster, autoMix } from '../music/mixing';
import { digRecord, flipBreak, flipRecord } from '../music/digger';
import type { AgentContext, AgentId } from '../types';
import { describeReference } from '../../audio/reference';

export interface Workspace {
  project: Project;
  ctx: AgentContext;
  commit(p: Project): void;
}

export interface ToolDef {
  name: string;
  description: string;
  schema: z.ZodType;
  label(input: never, ws: Workspace): string;
  run(ws: Workspace, input: never, agent: AgentId): Promise<string> | string;
}

const DRUM_TYPES = Object.keys(DRUM_LABELS) as [DrumType, ...DrumType[]];
const ROLES = ['kick', 'snare', 'clap', 'hat', 'openhat', 'perc', 'cymbal', 'fx', 'bass', 'chords', 'melody', 'counter', 'pad', 'arp', 'sample', 'chops'] as const;
const SCALE_NAMES = Object.keys(SCALES) as [ScaleName, ...ScaleName[]];
const DIG_STYLES = ['soul', 'jazz', 'gospel', 'orchestral', 'dreamy', 'choir', 'break'] as const;

function trackName(p: Project, id: string): string {
  return findTrack(p, id)?.name ?? id;
}

function patternName(p: Project, id: string): string {
  return findPattern(p, id)?.name ?? id;
}

function soundOf(t: Track): string {
  if (t.kind === 'drum' && t.drum) return t.sampleId ? `sample ${t.sampleId}` : `${t.drum.type} (tune ${t.drum.tune}, decay ${t.drum.decay}, tone ${t.drum.tone}, punch ${t.drum.punch}, drive ${t.drum.drive})`;
  if (t.kind === 'synth' && t.synth) return `synth preset ${t.synth.preset}${t.synth.mono ? ' mono' : ''}`;
  if (t.kind === 'bass' && t.bass) return `${t.bass.type} (decay ${t.bass.decay}, glide ${t.bass.glide}, drive ${t.bass.drive})`;
  if (t.kind === 'sampler' && t.sampler) return `sampler ${t.sampler.mode} on ${t.sampleId}${t.sampler.mode === 'slices' ? `, ${t.sampler.slices.length} chops` : ''}, pitch ${t.sampler.pitch}`;
  return t.kind;
}

export function projectSummary(p: Project, ctx?: AgentContext): unknown {
  return {
    name: p.name,
    bpm: p.bpm,
    swing: p.swing,
    key: `${NOTE_NAMES[p.key.root]} ${p.key.scale}`,
    genre: p.genre,
    mood: p.mood,
    tracks: p.tracks.map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      role: t.role,
      sound: soundOf(t),
      mixer: { volume_db: t.mixer.volume, pan: t.mixer.pan, reverb: t.mixer.reverb, delay: t.mixer.delay, mute: t.mixer.mute, solo: t.mixer.solo, sidechain: t.mixer.sidechain },
    })),
    art_direction: p.crew?.vision ? { lane: p.crew.vision.lane, color: p.crew.vision.color, signature: p.crew.vision.signature, palette: p.crew.vision.palette, plan: p.crew.vision.plan } : undefined,
    last_review: p.crew?.review,
    reference_track: p.crew?.reference ? `${p.crew.reference.name}: ${describeReference(p.crew.reference)} (measured on the device; aim at its feel and mix, never copy it)` : undefined,
    swing_unit: p.swingUnit === 2 ? 'eighths' : 'sixteenths',
    patterns: p.patterns.map((pt) => ({
      id: pt.id,
      name: pt.name,
      part: pt.part,
      energy: pt.energy,
      length_steps: pt.length,
      notes_per_track: Object.fromEntries(Object.entries(pt.notes).filter(([, n]) => n.length).map(([id, n]) => [id, n.length])),
      chords: (p.chords[pt.id] ?? []).map((c) => `${c.name} (bar ${c.bar + 1}, ${c.bars} bar${c.bars > 1 ? 's' : ''})`),
    })),
    sections: p.sections.map((s) => ({ name: s.name, pattern_id: s.patternId, bars: s.bars, muted: s.muted, fx: s.fx })),
    master: p.master,
    fx_returns: p.fx,
    samples: ctx ? ctx.samples.list().map((m) => ({ id: m.id, name: m.name, seconds: Math.round(m.duration * 10) / 10, bpm: m.bpm, key: m.key })) : undefined,
  };
}

function update(ws: Workspace, p: Project): void {
  ws.project = { ...p, updatedAt: Date.now() };
  ws.commit(ws.project);
}

function needPattern(p: Project, id: string) {
  const pt = findPattern(p, id);
  if (!pt) throw new Error(`Unknown pattern_id ${id}. Patterns: ${p.patterns.map((x) => `${x.id} (${x.name})`).join(', ')}`);
  return pt;
}

function needTrack(p: Project, id: string): Track {
  const t = findTrack(p, id);
  if (!t) throw new Error(`Unknown track_id ${id}. Tracks: ${p.tracks.map((x) => `${x.id} (${x.name})`).join(', ')}`);
  return t;
}

function setNotes(p: Project, patternId: string, trackId: string, notes: Note[]): Project {
  return { ...p, patterns: p.patterns.map((pt) => (pt.id === patternId ? { ...pt, notes: { ...pt.notes, [trackId]: sortNotes(notes) } } : pt)) };
}

function parsePitch(v: string | number, fallback: number): number {
  const m = nameToMidi(v);
  return m === null ? fallback : Math.max(0, Math.min(127, m));
}

function parseRoot(s: string): number | null {
  const m = nameToMidi(`${s.trim()}4`);
  return m === null ? null : mod(m, 12);
}

const noteSchema = z.object({
  step: z.number().min(0).describe('Start in sixteenth steps from the pattern start (0 = bar 1 beat 1, 4 = beat 2, 16 = bar 2). Fractions allowed (rolls, triplets: 4/3).'),
  len: z.number().positive().max(256).describe('Length in sixteenth steps.'),
  pitch: z.union([z.string(), z.number()]).describe('Note name ("F#3", C4 = MIDI 60) or MIDI number. Drum tracks: 60 = the sound itself (other values tune it). Sampler slices: 60 + chop index.'),
  vel: z.number().min(0.05).max(1).optional().describe('Velocity 0..1, default 0.85.'),
  slide: z.boolean().optional().describe('Glide from the previous note (808, mono synth). The previous note must end where this one starts.'),
});

const getProject = {
  name: 'get_project',
  description: 'Read the open project: tempo, key, tracks (ids, roles, sounds, mixer), patterns (ids, note counts, chords), sections, master, samples.',
  schema: z.object({}),
  label: () => 'Lit le projet',
  run: (ws: Workspace) => JSON.stringify(projectSummary(ws.project, ws.ctx)),
};

const getNotes = {
  name: 'get_notes',
  description: 'Read the notes of one track in one pattern.',
  schema: z.object({ pattern_id: z.string(), track_id: z.string() }),
  label: (i: { pattern_id: string; track_id: string }, ws: Workspace) => `Écoute ${trackName(ws.project, i.track_id)} (${patternName(ws.project, i.pattern_id)})`,
  run: (ws: Workspace, i: { pattern_id: string; track_id: string }) => {
    const pt = needPattern(ws.project, i.pattern_id);
    needTrack(ws.project, i.track_id);
    const notes = (pt.notes[i.track_id] ?? []).slice(0, 600);
    return JSON.stringify({
      pattern_length_steps: pt.length,
      notes: notes.map((n) => ({ step: Math.round(n.step * 1000) / 1000, len: Math.round(n.len * 1000) / 1000, pitch: midiToName(n.pitch), vel: n.vel, ...(n.slide ? { slide: true } : {}) })),
    });
  },
};

const setTempoKey = {
  name: 'set_tempo_and_key',
  description: 'Change tempo, swing and/or key. When the key changes, pitched notes and chops are transposed unless transpose_notes is false.',
  schema: z.object({
    bpm: z.number().min(50).max(220).optional(),
    swing: z.number().min(50).max(75).optional().describe('50 straight, 58-62 boom bap, 66 triplet feel'),
    key_root: z.string().optional().describe('Root note: C, C#, Db, D... (or Do, Ré...)'),
    scale: z.enum(SCALE_NAMES).optional(),
    transpose_notes: z.boolean().optional(),
  }),
  label: (i: { bpm?: number; swing?: number; key_root?: string; scale?: string }) =>
    [i.bpm ? `${i.bpm} BPM` : '', i.swing ? `swing ${i.swing}` : '', i.key_root || i.scale ? `tonalité ${i.key_root ?? ''} ${i.scale ?? ''}` : ''].filter(Boolean).join(', ') || 'Tempo / tonalité',
  run: (ws: Workspace, i: { bpm?: number; swing?: number; key_root?: string; scale?: ScaleName; transpose_notes?: boolean }) => {
    let p = ws.project;
    if (i.bpm) p = { ...p, bpm: Math.round(i.bpm * 10) / 10 };
    if (i.swing) p = { ...p, swing: Math.round(i.swing) };
    if (i.key_root || i.scale) {
      const root = i.key_root ? parseRoot(i.key_root) : p.key.root;
      if (root === null) throw new Error(`Cannot read key_root "${i.key_root}"`);
      const key = { root, scale: i.scale ?? p.key.scale };
      p = i.transpose_notes === false ? { ...p, key } : transposeProject(p, key);
    }
    update(ws, p);
    return `OK: ${p.bpm} BPM, swing ${p.swing}, key ${NOTE_NAMES[p.key.root]} ${p.key.scale}`;
  },
};

const addTrack = {
  name: 'add_track',
  description: 'Add a track. kind drum needs drum_type; synth uses synth_preset; bass uses bass_preset; sampler needs sample_id. Returns the new track id; it starts empty in every pattern.',
  schema: z.object({
    kind: z.enum(['drum', 'synth', 'bass', 'sampler']),
    role: z.enum(ROLES),
    name: z.string().max(40).optional(),
    drum_type: z.enum(DRUM_TYPES).optional(),
    synth_preset: z.enum(Object.keys(SYNTH_PRESETS) as [string, ...string[]]).optional(),
    bass_preset: z.enum(Object.keys(BASS_PRESETS) as [string, ...string[]]).optional(),
    sample_id: z.string().optional(),
    sampler_mode: z.enum(['oneshot', 'chromatic', 'slices']).optional(),
  }),
  label: (i: { kind: string; role: string; name?: string; synth_preset?: string; drum_type?: string }) => `Ajoute une piste ${i.name ?? i.synth_preset ?? i.drum_type ?? i.role}`,
  run: (ws: Workspace, i: { kind: 'drum' | 'synth' | 'bass' | 'sampler'; role: TrackRole; name?: string; drum_type?: DrumType; synth_preset?: string; bass_preset?: string; sample_id?: string; sampler_mode?: 'oneshot' | 'chromatic' | 'slices' }) => {
    let t: Track;
    if (i.kind === 'drum') t = makeDrumTrack(i.drum_type ?? 'perc', { name: i.name, role: i.role, sound: { seed: Math.floor(Math.random() * 9999) } });
    else if (i.kind === 'synth') t = makeSynthTrack(i.role, i.synth_preset ?? 'piano', i.name);
    else if (i.kind === 'bass') t = makeBassTrack(i.bass_preset ?? '808', i.name);
    else {
      if (!i.sample_id || !ws.ctx.samples.has(i.sample_id)) throw new Error('sampler tracks need an existing sample_id (see get_project samples)');
      const meta = ws.ctx.samples.get(i.sample_id)!.meta;
      const mode = i.sampler_mode ?? 'oneshot';
      const slices = mode === 'slices' ? Array.from({ length: 8 }, (_, k) => (meta.duration * k) / 8) : [];
      t = makeSamplerTrack(i.sample_id, { name: i.name ?? meta.name, role: i.role, sampler: { mode, slices } });
    }
    const p = ws.project;
    update(ws, { ...p, tracks: [...p.tracks, t], patterns: p.patterns.map((pt) => ({ ...pt, notes: { ...pt.notes, [t.id]: [] } })) });
    return `Track created: id ${t.id} (${t.name})`;
  },
};

const removeTrack = {
  name: 'remove_track',
  description: 'Delete a track and its notes.',
  schema: z.object({ track_id: z.string() }),
  label: (i: { track_id: string }, ws: Workspace) => `Supprime ${trackName(ws.project, i.track_id)}`,
  run: (ws: Workspace, i: { track_id: string }) => {
    const p = ws.project;
    needTrack(p, i.track_id);
    update(ws, {
      ...p,
      tracks: p.tracks.filter((t) => t.id !== i.track_id),
      patterns: p.patterns.map((pt) => {
        const notes = { ...pt.notes };
        delete notes[i.track_id];
        return { ...pt, notes };
      }),
      sections: p.sections.map((s) => ({ ...s, muted: s.muted.filter((m) => m !== i.track_id) })),
    });
    return 'Track removed';
  },
};

const writeNotes = {
  name: 'write_notes',
  description: 'Write notes on a track in a pattern. mode replace (default) clears the track in that pattern first; add keeps existing notes.',
  schema: z.object({
    pattern_id: z.string(),
    track_id: z.string(),
    mode: z.enum(['replace', 'add']).optional(),
    notes: z.array(noteSchema).max(1024),
  }),
  label: (i: { pattern_id: string; track_id: string; notes: unknown[] }, ws: Workspace) => `Écrit ${i.notes.length} notes sur ${trackName(ws.project, i.track_id)} (${patternName(ws.project, i.pattern_id)})`,
  run: (ws: Workspace, i: { pattern_id: string; track_id: string; mode?: 'replace' | 'add'; notes: Array<z.infer<typeof noteSchema>> }) => {
    const pt = needPattern(ws.project, i.pattern_id);
    const track = needTrack(ws.project, i.track_id);
    const parsed: Note[] = [];
    for (const n of i.notes) {
      if (n.step >= pt.length) continue;
      const pitch = track.kind === 'drum' && n.pitch === undefined ? 60 : parsePitch(n.pitch, 60);
      parsed.push({ step: n.step, len: Math.min(n.len, pt.length - n.step), pitch, vel: n.vel ?? 0.85, ...(n.slide ? { slide: true } : {}) });
    }
    const base = i.mode === 'add' ? pt.notes[i.track_id] ?? [] : [];
    update(ws, setNotes(ws.project, pt.id, track.id, [...base, ...parsed]));
    const pitches = parsed.map((x) => x.pitch);
    return `Wrote ${parsed.length} notes${parsed.length < i.notes.length ? ` (${i.notes.length - parsed.length} beyond the pattern end were dropped)` : ''}${pitches.length ? `, range ${midiToName(Math.min(...pitches))}-${midiToName(Math.max(...pitches))}` : ''}`;
  },
};

/** "x..x" grids: x hit, X accent, o ghost, . rest, 2/3/4 roll in one step, t triplet over two steps. */
export function parseDrumSteps(steps: string, start: number, length: number): Note[] {
  const out: Note[] = [];
  const chars = steps.replace(/[\s|]/g, '');
  for (let i = 0; i < chars.length; i++) {
    const s = start + i;
    if (s >= length) break;
    const c = chars[i];
    if (c === 'x') out.push({ step: s, len: 1, pitch: 60, vel: 0.85 });
    else if (c === 'X') out.push({ step: s, len: 1, pitch: 60, vel: 1 });
    else if (c === 'o') out.push({ step: s, len: 1, pitch: 60, vel: 0.45 });
    else if (c === '2' || c === '3' || c === '4') {
      const n = Number(c);
      for (let k = 0; k < n; k++) out.push({ step: s + k / n, len: 1 / n, pitch: 60, vel: Math.round((0.55 + (0.35 * k) / (n - 1)) * 100) / 100 });
    } else if (c === 't') {
      for (let k = 0; k < 3; k++) out.push({ step: s + (k * 2) / 3, len: 2 / 3, pitch: 60, vel: Math.round((0.6 + 0.15 * k) * 100) / 100 });
      i++;
    }
  }
  return out;
}

const writeDrumSteps = {
  name: 'write_drum_steps',
  description: 'Program a drum track with a step grid, one character per sixteenth: x hit, X accent, o ghost note, . rest, 2/3/4 = roll of that many hits inside the step, t = triplet roll (3 hits) over this step and the next. Spaces and | are ignored. The grid repeats to fill the pattern when repeat is true.',
  schema: z.object({
    pattern_id: z.string(),
    track_id: z.string(),
    steps: z.string().max(600),
    start_step: z.number().int().min(0).optional(),
    repeat: z.boolean().optional(),
    mode: z.enum(['replace', 'add']).optional(),
  }),
  label: (i: { pattern_id: string; track_id: string; steps: string }, ws: Workspace) => `Programme ${trackName(ws.project, i.track_id)} : ${i.steps.replace(/\s/g, '').slice(0, 32)}${i.steps.length > 32 ? '…' : ''}`,
  run: (ws: Workspace, i: { pattern_id: string; track_id: string; steps: string; start_step?: number; repeat?: boolean; mode?: 'replace' | 'add' }) => {
    const pt = needPattern(ws.project, i.pattern_id);
    const track = needTrack(ws.project, i.track_id);
    const clean = i.steps.replace(/[\s|]/g, '');
    if (!clean.length) throw new Error('empty steps');
    let grid = clean;
    if (i.repeat !== false && clean.length < pt.length && pt.length % clean.length === 0) grid = clean.repeat(pt.length / clean.length);
    const notes = parseDrumSteps(grid, i.start_step ?? 0, pt.length);
    const base = i.mode === 'add' ? pt.notes[track.id] ?? [] : [];
    update(ws, setNotes(ws.project, pt.id, track.id, [...base, ...notes]));
    return `Programmed ${notes.length} hits on ${track.name}`;
  },
};

const setMixer = {
  name: 'set_mixer',
  description: 'Mixer settings of one track. volume_db -60..6, pan -1..1, sends 0..1, EQ -12..12 dB, cuts in Hz, drive/compression/sidechain/chorus/width 0..1 (width: stereo spread above 250 Hz, mono-safe).',
  schema: z.object({
    track_id: z.string(),
    volume_db: z.number().min(-60).max(6).optional(),
    pan: z.number().min(-1).max(1).optional(),
    reverb: z.number().min(0).max(1).optional(),
    delay: z.number().min(0).max(1).optional(),
    eq_low: z.number().min(-12).max(12).optional(),
    eq_mid: z.number().min(-12).max(12).optional(),
    eq_high: z.number().min(-12).max(12).optional(),
    low_cut_hz: z.number().min(20).max(2000).optional(),
    high_cut_hz: z.number().min(500).max(20000).optional(),
    drive: z.number().min(0).max(1).optional(),
    compression: z.number().min(0).max(1).optional(),
    sidechain: z.number().min(0).max(1).optional().describe('ducking when the kick hits'),
    chorus: z.number().min(0).max(1).optional(),
    width: z.number().min(0).max(1).optional(),
    mute: z.boolean().optional(),
    solo: z.boolean().optional(),
  }),
  label: (i: { track_id: string }, ws: Workspace) => `Règle le mixeur de ${trackName(ws.project, i.track_id)}`,
  run: (ws: Workspace, i: Record<string, number | boolean | string | undefined> & { track_id: string }) => {
    const t = needTrack(ws.project, i.track_id);
    const map: Array<[string, keyof ChannelSettings]> = [
      ['volume_db', 'volume'], ['pan', 'pan'], ['reverb', 'reverb'], ['delay', 'delay'], ['eq_low', 'eqLow'], ['eq_mid', 'eqMid'], ['eq_high', 'eqHigh'],
      ['low_cut_hz', 'lowCut'], ['high_cut_hz', 'highCut'], ['drive', 'drive'], ['compression', 'comp'], ['sidechain', 'sidechain'], ['chorus', 'chorus'], ['width', 'width'], ['mute', 'mute'], ['solo', 'solo'],
    ];
    const mixer = { ...t.mixer } as Record<string, unknown>;
    for (const [from, to] of map) if (i[from] !== undefined) mixer[to] = i[from];
    update(ws, { ...ws.project, tracks: ws.project.tracks.map((x) => (x.id === t.id ? { ...x, mixer: mixer as unknown as ChannelSettings } : x)) });
    return `Mixer of ${t.name}: ${JSON.stringify(mixer)}`;
  },
};

const setSound = {
  name: 'set_sound',
  description: 'Change the sound of a track: synth preset and parameters, drum synthesis parameters, bass / 808 parameters, sampler settings.',
  schema: z.object({
    track_id: z.string(),
    synth_preset: z.enum(Object.keys(SYNTH_PRESETS) as [string, ...string[]]).optional(),
    synth: z.object({
      cutoff: z.number().min(50).max(18000).optional(),
      reso: z.number().min(0.1).max(15).optional(),
      attack: z.number().min(0).max(4).optional(),
      decay: z.number().min(0).max(6).optional(),
      sustain: z.number().min(0).max(1).optional(),
      release: z.number().min(0).max(6).optional(),
      glide: z.number().min(0).max(1).optional(),
      mono: z.boolean().optional(),
      unison: z.number().int().min(1).max(7).optional(),
      spread: z.number().min(0).max(60).optional(),
      fm: z.number().min(0).max(8).optional(),
      vibDepth: z.number().min(0).max(60).optional(),
      gain: z.number().min(-30).max(6).optional(),
    }).optional(),
    drum: z.object({
      type: z.enum(DRUM_TYPES).optional(),
      tune: z.number().min(-24).max(24).optional(),
      decay: z.number().min(0.2).max(3).optional(),
      tone: z.number().min(0).max(1).optional(),
      punch: z.number().min(0).max(1).optional(),
      drive: z.number().min(0).max(1).optional(),
      noise: z.number().min(0).max(1).optional(),
      new_variation: z.boolean().optional(),
    }).optional(),
    bass: z.object({
      preset: z.enum(Object.keys(BASS_PRESETS) as [string, ...string[]]).optional(),
      decay: z.number().min(0).max(4).optional(),
      punch: z.number().min(0).max(1).optional(),
      drive: z.number().min(0).max(1).optional(),
      glide: z.number().min(0).max(0.5).optional(),
      tone: z.number().min(0).max(1).optional(),
      gain: z.number().min(-30).max(6).optional(),
    }).optional(),
    sampler: z.object({
      pitch: z.number().min(-24).max(24).optional(),
      gain: z.number().min(-30).max(12).optional(),
      reverse: z.boolean().optional(),
      attack: z.number().min(0).max(2).optional(),
      release: z.number().min(0).max(4).optional(),
      choke: z.boolean().optional(),
      loop: z.boolean().optional(),
      root_note: z.union([z.string(), z.number()]).optional(),
    }).optional(),
  }),
  label: (i: { track_id: string; synth_preset?: string }, ws: Workspace) => `Retouche le son de ${trackName(ws.project, i.track_id)}${i.synth_preset ? ` (${i.synth_preset})` : ''}`,
  run: (ws: Workspace, i: {
    track_id: string;
    synth_preset?: string;
    synth?: Record<string, number | boolean | undefined>;
    drum?: Record<string, number | boolean | string | undefined>;
    bass?: Record<string, number | string | undefined>;
    sampler?: Record<string, number | boolean | string | undefined>;
  }) => {
    const t = needTrack(ws.project, i.track_id);
    const next: Track = { ...t };
    const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
    if (t.kind === 'synth' && (i.synth_preset || i.synth)) {
      const base = i.synth_preset ? synthPreset(i.synth_preset) : t.synth!;
      next.synth = { ...base, ...clean(i.synth ?? {}) } as Track['synth'];
    }
    if (t.kind === 'drum' && i.drum) {
      const d = clean(i.drum) as Record<string, unknown>;
      const type = (d.type as DrumType | undefined) ?? t.drum!.type;
      const base = d.type && d.type !== t.drum!.type ? drumSound(type) : t.drum!;
      next.drum = { ...base, ...(d as object), type, seed: d.new_variation ? Math.floor(Math.random() * 9999) : base.seed } as Track['drum'];
      delete (next.drum as unknown as Record<string, unknown>).new_variation;
    }
    if (t.kind === 'bass' && i.bass) {
      const b = clean(i.bass) as Record<string, unknown>;
      const base = b.preset ? bassPreset(b.preset as string) : t.bass!;
      next.bass = { ...base, ...(b as object) } as Track['bass'];
    }
    if (t.kind === 'sampler' && i.sampler) {
      const s = clean(i.sampler) as Record<string, unknown>;
      const root = s.root_note !== undefined ? parsePitch(s.root_note as string | number, t.sampler!.rootNote) : t.sampler!.rootNote;
      delete s.root_note;
      next.sampler = { ...t.sampler!, ...(s as object), rootNote: root } as Track['sampler'];
    }
    update(ws, { ...ws.project, tracks: ws.project.tracks.map((x) => (x.id === t.id ? next : x)) });
    return `Sound of ${t.name}: ${soundOf(next)}`;
  },
};

const setMaster = {
  name: 'set_master',
  description: 'Master bus and FX returns: glue compression, saturation, vinyl (lofi), stereo width, limiter ceiling and drive, master EQ, reverb size/tone, delay time (in sixteenths) and feedback.',
  schema: z.object({
    glue: z.number().min(0).max(1).optional(),
    saturation: z.number().min(0).max(1).optional(),
    lofi: z.number().min(0).max(1).optional(),
    width: z.number().min(0).max(2).optional(),
    ceiling_db: z.number().min(-6).max(0).optional(),
    limiter_drive_db: z.number().min(-12).max(18).optional(),
    eq_low: z.number().min(-12).max(12).optional(),
    eq_high: z.number().min(-12).max(12).optional(),
    eq_low_mid: z.number().min(-8).max(8).optional().describe('peaking band around 350 Hz'),
    eq_presence: z.number().min(-8).max(8).optional().describe('peaking band around 3 kHz'),
    loudness_goal: z.enum(['streaming', 'balanced', 'loud']).optional().describe('what automatic mastering aims at: streaming ~-13 LUFS and punchy, balanced (default, limiter takes at most 3 dB), loud (club / beat store)'),
    reverb_size_s: z.number().min(0.3).max(8).optional(),
    reverb_tone: z.number().min(0).max(1).optional(),
    delay_steps: z.number().min(0.5).max(16).optional(),
    delay_feedback: z.number().min(0).max(0.85).optional(),
  }),
  label: () => 'Règle le master',
  run: (ws: Workspace, i: Record<string, number | undefined> & { loudness_goal?: LoudnessGoal }) => {
    const p = ws.project;
    const m = { ...p.master };
    const f = { ...p.fx };
    if (i.loudness_goal !== undefined) m.loudness = i.loudness_goal;
    if (i.glue !== undefined) m.glue = i.glue;
    if (i.saturation !== undefined) m.saturation = i.saturation;
    if (i.lofi !== undefined) m.lofi = i.lofi;
    if (i.width !== undefined) m.width = i.width;
    if (i.ceiling_db !== undefined) m.ceiling = i.ceiling_db;
    if (i.limiter_drive_db !== undefined) m.drive = i.limiter_drive_db;
    if (i.eq_low !== undefined) m.eqLow = i.eq_low;
    if (i.eq_high !== undefined) m.eqHigh = i.eq_high;
    if (i.eq_low_mid !== undefined) m.eqLowMid = i.eq_low_mid;
    if (i.eq_presence !== undefined) m.eqPresence = i.eq_presence;
    if (i.reverb_size_s !== undefined) f.reverbSize = i.reverb_size_s;
    if (i.reverb_tone !== undefined) f.reverbTone = i.reverb_tone;
    if (i.delay_steps !== undefined) f.delaySteps = i.delay_steps;
    if (i.delay_feedback !== undefined) f.delayFeedback = i.delay_feedback;
    update(ws, { ...p, master: m, fx: f });
    return `Master: ${JSON.stringify(m)} FX: ${JSON.stringify(f)}`;
  },
};

const setArrangement = {
  name: 'set_arrangement',
  description: 'Replace the song structure. Sections play in order; each plays a pattern for a number of bars (loops it), can mute tracks and add transitions.',
  schema: z.object({
    sections: z.array(z.object({
      name: z.string().max(30),
      pattern_id: z.string(),
      bars: z.number().int().min(1).max(64),
      muted_track_ids: z.array(z.string()).optional(),
      filter_sweep: z.boolean().optional(),
      riser: z.boolean().optional(),
      impact: z.boolean().optional(),
      drop_last_beat: z.boolean().optional(),
      swell: z.boolean().optional().describe('reversed cymbal swelling into the first beat of the section'),
      fade_out: z.boolean().optional().describe('the whole mix fades out over the section (outro)'),
    })).min(1).max(40),
  }),
  label: (i: { sections: Array<{ name: string }> }) => `Arrange : ${i.sections.map((s) => s.name).join(' → ')}`,
  run: (ws: Workspace, i: { sections: Array<{ name: string; pattern_id: string; bars: number; muted_track_ids?: string[]; filter_sweep?: boolean; riser?: boolean; impact?: boolean; drop_last_beat?: boolean; swell?: boolean; fade_out?: boolean }> }) => {
    const p = ws.project;
    const sections: Section[] = i.sections.map((s) => {
      needPattern(p, s.pattern_id);
      const sec = newSection(s.name, s.pattern_id, s.bars, (s.muted_track_ids ?? []).filter((id) => !!findTrack(p, id)));
      sec.fx = { filterSweep: s.filter_sweep, riser: s.riser, impact: s.impact, dropLastBeat: s.drop_last_beat, swell: s.swell, fadeOut: s.fade_out };
      return sec;
    });
    update(ws, { ...p, sections });
    return `Arrangement: ${describeSections(sections, p.bpm)}`;
  },
};

const addPattern = {
  name: 'add_pattern',
  description: 'Create a new pattern (empty or copied from another). Returns its id.',
  schema: z.object({ name: z.string().max(30), length_steps: z.number().int().min(16).max(256), copy_from: z.string().optional() }),
  label: (i: { name: string }) => `Crée le pattern ${i.name}`,
  run: (ws: Workspace, i: { name: string; length_steps: number; copy_from?: string }) => {
    const p = ws.project;
    const src = i.copy_from ? needPattern(p, i.copy_from) : null;
    const id = uid('pat');
    const notes: Record<string, Note[]> = {};
    for (const t of p.tracks) notes[t.id] = src ? (src.notes[t.id] ?? []).filter((n) => n.step < i.length_steps) : [];
    const chords = src ? { ...p.chords, [id]: p.chords[src.id] ?? [] } : p.chords;
    update(ws, { ...p, patterns: [...p.patterns, { id, name: i.name, length: i.length_steps, notes }], chords });
    return `Pattern created: id ${id}`;
  },
};

const setChords = {
  name: 'set_chord_progression',
  description: 'Declare the chord progression of a pattern so the crew (bass, melody, local agents) follows it. Notes as names, root first. Does not write notes on any track.',
  schema: z.object({
    pattern_id: z.string(),
    chords: z.array(z.object({ bar: z.number().int().min(0), bars: z.number().int().min(1).max(32), notes: z.array(z.string()).min(1).max(7) })).min(1).max(64),
  }),
  label: (i: { chords: Array<{ notes: string[] }> }) => `Grille : ${i.chords.map((c) => chordName(c.notes.map((n) => parseRoot(n.replace(/-?\d+$/, '')) ?? 0))).join(' → ')}`,
  run: (ws: Workspace, i: { pattern_id: string; chords: Array<{ bar: number; bars: number; notes: string[] }> }) => {
    needPattern(ws.project, i.pattern_id);
    const chords: ChordInfo[] = i.chords.map((c) => {
      const tones = c.notes.map((n) => parseRoot(n.replace(/-?\d+$/, '')) ?? 0);
      return { tones, name: chordName(tones), bar: c.bar, bars: c.bars };
    });
    update(ws, { ...ws.project, chords: { ...ws.project.chords, [i.pattern_id]: chords } });
    return `Chords: ${chords.map((c) => c.name).join(' | ')}`;
  },
};

const runLocal = {
  name: 'run_local_agent',
  description: 'Run a crew member\'s fast procedural engine on every part of the song (each pattern keeps its role: intro, hook, verse, bridge...): drums (grooves per part, fills every 4/8 bars, feel learned from real drummers), bass (locked to each part\'s kick and chords), harmony (hook progression, contrasting bridge, turnarounds, chord/pad parts), melody (motif stated in the hook, thinned in verses, developed in the bridge, counter-melody in the gaps), sound (new drum kit sounds), arranger (builds the full song form of the style around the hook, or back to an 8-bar loop), mix (levels by listening), master (loudness). Instant, free, good drafts to refine.',
  schema: z.object({
    agent: z.enum(['drums', 'bass', 'harmony', 'melody', 'sound', 'arranger', 'mix', 'master']),
    rolls: z.number().min(0).max(2).optional().describe('drums: hi-hat roll amount'),
    density: z.number().min(-1).max(1).optional().describe('drums: -1 sparse .. 1 busy; melody: 0..1'),
    complexity: z.number().min(0).max(1).optional(),
    glide: z.number().min(0).max(1).optional().describe('bass: chance of slides'),
    structure: z.enum(['song', 'loop']).optional().describe('arranger'),
  }),
  label: (i: { agent: string }) => `Lance le moteur local : ${i.agent}`,
  run: async (ws: Workspace, i: { agent: string; rolls?: number; density?: number; complexity?: number; glide?: number; structure?: 'song' | 'loop' }) => {
    const genre = genreById(ws.project.genre);
    const rng = new Rng(Date.now());
    let p = ws.project;
    let report = '';
    switch (i.agent) {
      case 'drums':
        p = redoDrums(p, genre, rng, { rolls: i.rolls, density: i.density, complexity: i.complexity });
        report = `New drums written in ${p.patterns.length} part(s).`;
        break;
      case 'bass':
        p = redoBass(p, genre, rng, { glide: i.glide });
        report = 'New bass line following the kick and chords.';
        break;
      case 'harmony':
        p = redoHarmony(p, genre, rng);
        report = `New progression: ${(p.chords[p.patterns[0].id] ?? []).map((c) => c.name).join(' → ')}. Melody and bass were not changed.`;
        break;
      case 'melody':
        p = redoMelody(p, genre, rng, { density: i.density !== undefined ? Math.max(0, i.density) : undefined });
        report = 'New melody written.';
        break;
      case 'sound': {
        const kit = buildKit(genre, p.mood ?? 'sombre', rng);
        p = { ...p, tracks: p.tracks.map((t) => {
          const k = kit.find((x) => x.role === t.role && x.drum && t.drum);
          return k && t.kind === 'drum' ? { ...t, drum: k.drum } : t;
        }) };
        report = 'New drum sounds designed.';
        break;
      }
      case 'arranger': {
        const full = (i.structure ?? 'song') === 'song';
        if (full) p = songFromLoop(p, genre, rng);
        else {
          const hook = p.patterns.find((x) => x.part === 'hook' || x.part === 'drop' || x.part === 'loop') ?? p.patterns[0];
          p = { ...p, sections: buildSections(p.tracks, genre, hook.id, hook.id, false).map((sec) => ({ ...sec, bars: Math.max(1, Math.round(hook.length / 16)) })) };
        }
        report = describeSections(p.sections, p.bpm);
        break;
      }
      case 'mix': {
        const r = await autoMix(p, genre, ws.ctx, p.patterns[0].id, p.crew?.reference);
        p = r.project;
        report = r.lines.join('\n');
        break;
      }
      case 'master': {
        const r = await autoMaster(p, genre, ws.ctx, p.crew?.reference);
        p = r.project;
        report = r.lines.join('\n');
        break;
      }
    }
    update(ws, p);
    return report;
  },
};

const digSample = {
  name: 'dig_sample',
  description: 'The digger presses a royalty-free vintage record (soul, jazz, gospel, orchestral, dreamy, choir, or a drum break), ages it on vinyl, analyses it (tempo, key, transients), chops it and flips the chops into the main patterns on a "Sample (chops)" sampler track. Melodic records also set the chord progression. shift_semitones presses the record lower and plays it sped up (chipmunk soul).',
  schema: z.object({
    style: z.enum(DIG_STYLES),
    flip: z.enum(['loop', 'chops', 'stabs']).optional(),
    shift_semitones: z.number().int().min(0).max(7).optional(),
  }),
  label: (i: { style: string }) => `Digge un disque ${i.style}`,
  run: async (ws: Workspace, i: { style: (typeof DIG_STYLES)[number]; flip?: 'loop' | 'chops' | 'stabs'; shift_semitones?: number }) => {
    if (!ws.ctx.render) throw new Error('No audio engine available to press a record.');
    const p0 = ws.project;
    const genre = genreById(p0.genre);
    const rng = new Rng(Date.now());
    const dig = await digRecord({ style: i.style, bpm: p0.bpm, key: p0.key, shift: i.shift_semitones ?? 0 }, rng, ws.ctx);
    const old = p0.tracks.find((t) => t.role === 'chops');
    const chops = makeSamplerTrack(dig.sampleId, {
      name: i.style === 'break' ? 'Break (chops)' : 'Sample (chops)',
      role: 'chops',
      sampler: { mode: 'slices', slices: dig.slices, pitch: dig.shift, choke: true, attack: 0.003, release: 0.02, sampleBpm: dig.bpm },
    });
    if (old) chops.id = old.id;
    let notes: Note[];
    let chords: ChordInfo[] | null = null;
    let report: string;
    if (i.style === 'break') {
      const f = flipBreak(dig, Math.max(1, p0.patterns[0].length / 16), genre, rng);
      notes = f.notes;
      report = f.report;
    } else {
      const f = flipRecord(dig, Math.max(1, p0.patterns[0].length / 16), rng, i.flip);
      notes = f.notes;
      chords = f.chords;
      report = f.report;
    }
    let p: Project = {
      ...p0,
      tracks: old ? p0.tracks.map((t) => (t.id === old.id ? { ...chops, mixer: old.mixer } : t)) : [...p0.tracks, chops],
      patterns: p0.patterns.map((pt, k) => ({ ...pt, notes: { ...pt.notes, [chops.id]: k < 2 ? notes.filter((n) => n.step < pt.length) : pt.notes[chops.id] ?? [] } })),
    };
    if (chords) {
      const cm: Record<string, ChordInfo[]> = { ...p.chords };
      for (const pt of p.patterns.slice(0, 2)) cm[pt.id] = chords;
      p = { ...p, chords: cm };
    }
    update(ws, p);
    return `${report}. Sample ${dig.sampleId} "${dig.name}": ${dig.slices.length} chops (pitch 60 + i), heard tempo ${dig.detected.bpm} BPM${dig.detected.key ? `, heard key ${dig.detected.key}` : ''}. Track ${chops.id}.${chords ? ' Bass and melody are NOT updated yet: run_local_agent bass/melody or rewrite them.' : ''}`;
  },
};

const analyzeMix = {
  name: 'analyze_mix',
  description: 'Listen to a pattern: renders it and reports loudness of every track (solo, LUFS), the master loudness (LUFS), true peak and spectral balance (sub, low, mid, high, air shares).',
  schema: z.object({ pattern_id: z.string().optional() }),
  label: () => 'Écoute le mix',
  run: async (ws: Workspace, i: { pattern_id?: string }) => {
    const render = ws.ctx.render;
    if (!render) throw new Error('No audio engine available to listen.');
    const p = ws.project;
    const pt = i.pattern_id ? needPattern(p, i.pattern_id) : p.patterns[0];
    const full = await render(p, { mode: 'pattern', patternId: pt.id, loops: 1, tail: 0.3 });
    const loud = measureLoudness(full);
    const bal = spectralBalance(full, 60);
    const tracks: Record<string, string> = {};
    for (const t of p.tracks) {
      if (!(pt.notes[t.id]?.length)) continue;
      const a = await render(p, { mode: 'pattern', patternId: pt.id, loops: 1, tracks: new Set([t.id]), neutralMaster: true, sampleRate: 22050, tail: 0.3 });
      tracks[`${t.name} (${t.id})`] = `${measureLoudness(a).lufs.toFixed(1)} LUFS`;
    }
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    return JSON.stringify({
      master: { lufs: Math.round(loud.lufs * 10) / 10, true_peak_dbtp: Math.round(loud.truePeakDb * 10) / 10 },
      balance: { sub: pct(bal.sub), low: pct(bal.low), mid: pct(bal.mid), high: pct(bal.high), air: pct(bal.air), centroid_hz: Math.round(bal.centroid) },
      tracks_solo: tracks,
    });
  },
};

export const ALL_TOOLS: ToolDef[] = [getProject, getNotes, setTempoKey, addTrack, removeTrack, writeNotes, writeDrumSteps, setMixer, setSound, setMaster, setArrangement, addPattern, setChords, runLocal, digSample, analyzeMix] as unknown as ToolDef[];

export function toolByName(name: string): ToolDef | undefined {
  return ALL_TOOLS.find((t) => t.name === name);
}

/** JSON Schema for the API, from the Zod schema. */
export function inputSchema(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema) as Record<string, unknown>;
  delete js.$schema;
  return js;
}
