import { uid } from './random';
import {
  DEFAULT_CHANNEL,
  DEFAULT_FX,
  DEFAULT_MASTER,
  DEFAULT_SAMPLER,
  DRUM_LABELS,
  ROLE_COLORS,
  ROLE_LABELS,
  SYNTH_PRESETS,
  BASS_PRESETS,
  bassPreset,
  drumSound,
  roleForDrum,
  synthPreset,
} from './presets';
import type {
  DrumSound,
  DrumType,
  Note,
  Pattern,
  Project,
  SamplerSettings,
  Section,
  Track,
  TrackRole,
  ChannelSettings,
} from './types';

export function channel(over: Partial<ChannelSettings> = {}): ChannelSettings {
  return { ...DEFAULT_CHANNEL, ...over };
}

export function makeDrumTrack(type: DrumType, opts: { name?: string; role?: TrackRole; sound?: Partial<DrumSound> } = {}): Track {
  const role = opts.role ?? roleForDrum(type);
  return {
    id: uid('trk'),
    name: opts.name ?? DRUM_LABELS[type],
    kind: 'drum',
    role,
    color: ROLE_COLORS[role],
    drum: drumSound(type, opts.sound),
    chokeGroup: type === 'hat' || type === 'openhat' ? 1 : undefined,
    mixer: channel(),
  };
}

export function makeSynthTrack(role: TrackRole, preset: string, name?: string): Track {
  return {
    id: uid('trk'),
    name: name ?? `${ROLE_LABELS[role]} (${SYNTH_PRESETS[preset]?.label ?? preset})`,
    kind: 'synth',
    role,
    color: ROLE_COLORS[role],
    synth: synthPreset(preset),
    mixer: channel(),
  };
}

export function makeBassTrack(preset: string, name?: string): Track {
  return {
    id: uid('trk'),
    name: name ?? BASS_PRESETS[preset]?.label ?? 'Basse',
    kind: 'bass',
    role: 'bass',
    color: ROLE_COLORS.bass,
    bass: bassPreset(preset),
    mixer: channel(),
  };
}

export function makeSamplerTrack(
  sampleId: string,
  opts: { name?: string; role?: TrackRole; sampler?: Partial<SamplerSettings> } = {},
): Track {
  const role = opts.role ?? 'sample';
  return {
    id: uid('trk'),
    name: opts.name ?? ROLE_LABELS[role],
    kind: 'sampler',
    role,
    color: ROLE_COLORS[role],
    sampleId,
    sampler: { ...DEFAULT_SAMPLER, ...opts.sampler },
    mixer: channel(),
  };
}

export function newPattern(name: string, length = 64, trackIds: string[] = []): Pattern {
  const notes: Record<string, Note[]> = {};
  for (const id of trackIds) notes[id] = [];
  return { id: uid('pat'), name, length, notes };
}

export function newSection(name: string, patternId: string, bars: number, muted: string[] = []): Section {
  return { id: uid('sec'), name, patternId, bars, muted, fx: {} };
}

/** A starting project: a basic kit, an 808 and a piano, one empty pattern. */
export function newProject(name = 'Nouveau beat'): Project {
  const tracks: Track[] = [
    makeDrumTrack('kick'),
    makeDrumTrack('snare'),
    makeDrumTrack('clap'),
    makeDrumTrack('hat'),
    makeDrumTrack('openhat'),
    makeDrumTrack('perc', { name: 'Percu' }),
    makeBassTrack('808'),
    makeSynthTrack('chords', 'piano', 'Piano'),
    makeSynthTrack('melody', 'bells', 'Cloches'),
  ];
  const pattern = newPattern('Pattern A', 64, tracks.map((t) => t.id));
  const now = Date.now();
  return {
    version: 1,
    id: uid('prj'),
    name,
    bpm: 140,
    swing: 50,
    key: { root: 5, scale: 'minor' },
    tracks,
    patterns: [pattern],
    sections: [newSection('Boucle', pattern.id, 4)],
    master: { ...DEFAULT_MASTER },
    fx: { ...DEFAULT_FX },
    chords: {},
    createdAt: now,
    updatedAt: now,
  };
}

export function stepSeconds(bpm: number): number {
  return 60 / bpm / 4;
}

export function sectionSteps(section: Section): number {
  return section.bars * 16;
}

export function songSteps(project: Project): number {
  return project.sections.reduce((a, s) => a + sectionSteps(s), 0);
}

export function findTrack(project: Project, id: string): Track | undefined {
  return project.tracks.find((t) => t.id === id);
}

export function findPattern(project: Project, id: string): Pattern | undefined {
  return project.patterns.find((p) => p.id === id);
}

export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => a.step - b.step || a.pitch - b.pitch);
}

/** Makes sure a project read from a file or written by an agent is usable. */
export function normalizeProject(raw: unknown): Project {
  const base = newProject();
  const p = (raw ?? {}) as Partial<Project>;
  const tracks: Track[] = Array.isArray(p.tracks)
    ? p.tracks.map((t) => ({
        ...t,
        id: t.id || uid('trk'),
        name: t.name || 'Piste',
        color: t.color || ROLE_COLORS[t.role] || '#888',
        mixer: channel(t.mixer),
        sampler: t.kind === 'sampler' ? { ...DEFAULT_SAMPLER, ...t.sampler } : t.sampler,
      }))
    : base.tracks;
  const patterns: Pattern[] = Array.isArray(p.patterns) && p.patterns.length
    ? p.patterns.map((pt) => ({
        id: pt.id || uid('pat'),
        name: pt.name || 'Pattern',
        length: Math.max(1, Math.min(256, Math.round(pt.length || 64))),
        notes: Object.fromEntries(
          Object.entries(pt.notes ?? {}).map(([k, v]) => [
            k,
            (Array.isArray(v) ? v : []).filter((n) => Number.isFinite(n.step) && Number.isFinite(n.pitch)),
          ]),
        ),
        ...(pt.part ? { part: pt.part } : {}),
        ...(Number.isFinite(pt.energy) ? { energy: pt.energy } : {}),
      }))
    : base.patterns;
  const patternIds = new Set(patterns.map((x) => x.id));
  const sections: Section[] = Array.isArray(p.sections) && p.sections.length
    ? p.sections
        .filter((s) => patternIds.has(s.patternId))
        .map((s) => ({ ...s, id: s.id || uid('sec'), muted: s.muted ?? [], fx: s.fx ?? {}, bars: Math.max(1, s.bars || 4) }))
    : [newSection('Boucle', patterns[0].id, Math.max(1, patterns[0].length / 16))];
  return {
    version: 1,
    id: p.id || base.id,
    name: p.name || base.name,
    bpm: Math.max(40, Math.min(240, p.bpm || 140)),
    swing: Math.max(50, Math.min(75, p.swing ?? 50)),
    ...(p.swingUnit === 2 ? { swingUnit: 2 as const } : {}),
    key: p.key ?? base.key,
    genre: p.genre,
    mood: p.mood,
    tracks,
    patterns,
    sections: sections.length ? sections : [newSection('Boucle', patterns[0].id, 4)],
    master: { ...DEFAULT_MASTER, ...p.master },
    fx: { ...DEFAULT_FX, ...p.fx },
    chords: p.chords ?? {},
    crew: p.crew,
    library: Array.isArray(p.library) ? p.library : [],
    createdAt: p.createdAt ?? Date.now(),
    updatedAt: p.updatedAt ?? Date.now(),
  };
}

/** Mixer state actually heard: solo on any track mutes the others. */
export function audibleTracks(project: Project): Set<string> {
  const anySolo = project.tracks.some((t) => t.mixer.solo);
  const out = new Set<string>();
  for (const t of project.tracks) {
    if (t.mixer.mute) continue;
    if (anySolo && !t.mixer.solo) continue;
    out.add(t.id);
  }
  return out;
}
