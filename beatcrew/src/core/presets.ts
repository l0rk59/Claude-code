import type {
  BassPatch,
  ChannelSettings,
  DrumSound,
  DrumType,
  MasterSettings,
  FxReturns,
  SamplerSettings,
  SynthPatch,
  TrackRole,
} from './types';

export const DEFAULT_CHANNEL: ChannelSettings = {
  volume: 0,
  pan: 0,
  mute: false,
  solo: false,
  reverb: 0,
  delay: 0,
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  lowCut: 20,
  highCut: 20000,
  drive: 0,
  comp: 0,
  sidechain: 0,
  chorus: 0,
};

export const DEFAULT_MASTER: MasterSettings = {
  volume: 0,
  drive: 0,
  glue: 0.3,
  saturation: 0.1,
  lofi: 0,
  eqLow: 0,
  eqHigh: 0,
  ceiling: -1,
  width: 1,
};

export const DEFAULT_FX: FxReturns = {
  reverbSize: 2.2,
  reverbTone: 0.6,
  delaySteps: 3,
  delayFeedback: 0.35,
  delayTone: 0.5,
};

export const DEFAULT_SAMPLER: SamplerSettings = {
  mode: 'oneshot',
  rootNote: 60,
  start: 0,
  end: 1,
  slices: [],
  attack: 0.002,
  release: 0.05,
  loop: false,
  reverse: false,
  gain: 0,
  pitch: 0,
  choke: false,
};

export const ROLE_COLORS: Record<TrackRole, string> = {
  kick: '#ff5d73',
  snare: '#ffb347',
  clap: '#ffd166',
  hat: '#7bdff2',
  openhat: '#5ec8e5',
  perc: '#b8f2a6',
  cymbal: '#9ad1d4',
  fx: '#c3b1e1',
  bass: '#ff7eb6',
  chords: '#8c9eff',
  melody: '#64ffda',
  counter: '#4dd0e1',
  pad: '#b39ddb',
  arp: '#80deea',
  sample: '#ffab91',
  chops: '#ff8a65',
};

export const ROLE_LABELS: Record<TrackRole, string> = {
  kick: 'Kick',
  snare: 'Snare',
  clap: 'Clap',
  hat: 'Hi-hat',
  openhat: 'Open hat',
  perc: 'Percu',
  cymbal: 'Cymbale',
  fx: 'FX',
  bass: 'Basse',
  chords: 'Accords',
  melody: 'Mélodie',
  counter: 'Contre-chant',
  pad: 'Nappe',
  arp: 'Arpège',
  sample: 'Sample',
  chops: 'Chops',
};

export const DRUM_LABELS: Record<DrumType, string> = {
  kick: 'Kick',
  kick808: 'Kick 808',
  snare: 'Snare',
  clap: 'Clap',
  snap: 'Snap',
  rim: 'Rim',
  hat: 'Hi-hat',
  openhat: 'Open hat',
  ride: 'Ride',
  crash: 'Crash',
  tom: 'Tom',
  conga: 'Conga',
  perc: 'Percu',
  cowbell: 'Cowbell',
  shaker: 'Shaker',
  woodblock: 'Woodblock',
  riser: 'Riser',
  impact: 'Impact',
};

const DRUM_BASE: Record<DrumType, Omit<DrumSound, 'type' | 'seed'>> = {
  kick: { tune: 0, decay: 1, tone: 0.5, punch: 0.6, drive: 0.15, noise: 0.1 },
  kick808: { tune: 0, decay: 1.6, tone: 0.4, punch: 0.5, drive: 0.2, noise: 0 },
  snare: { tune: 0, decay: 1, tone: 0.6, punch: 0.5, drive: 0.1, noise: 0.65 },
  clap: { tune: 0, decay: 1, tone: 0.55, punch: 0.5, drive: 0.05, noise: 1 },
  snap: { tune: 0, decay: 0.8, tone: 0.7, punch: 0.7, drive: 0, noise: 1 },
  rim: { tune: 0, decay: 0.8, tone: 0.6, punch: 0.8, drive: 0.1, noise: 0.2 },
  hat: { tune: 0, decay: 1, tone: 0.7, punch: 0.5, drive: 0, noise: 0.6 },
  openhat: { tune: 0, decay: 1, tone: 0.65, punch: 0.4, drive: 0, noise: 0.6 },
  ride: { tune: 0, decay: 1, tone: 0.6, punch: 0.4, drive: 0, noise: 0.3 },
  crash: { tune: 0, decay: 1, tone: 0.6, punch: 0.5, drive: 0, noise: 0.7 },
  tom: { tune: 0, decay: 1, tone: 0.5, punch: 0.5, drive: 0.1, noise: 0.1 },
  conga: { tune: 0, decay: 1, tone: 0.5, punch: 0.6, drive: 0, noise: 0.15 },
  perc: { tune: 0, decay: 1, tone: 0.6, punch: 0.6, drive: 0, noise: 0.1 },
  cowbell: { tune: 0, decay: 1, tone: 0.6, punch: 0.5, drive: 0.1, noise: 0 },
  shaker: { tune: 0, decay: 1, tone: 0.7, punch: 0.3, drive: 0, noise: 1 },
  woodblock: { tune: 0, decay: 1, tone: 0.6, punch: 0.7, drive: 0, noise: 0 },
  riser: { tune: 0, decay: 1, tone: 0.6, punch: 0, drive: 0, noise: 1 },
  impact: { tune: 0, decay: 1, tone: 0.4, punch: 0.8, drive: 0.2, noise: 0.5 },
};

export function drumSound(type: DrumType, over: Partial<DrumSound> = {}): DrumSound {
  return { type, seed: 1, ...DRUM_BASE[type], ...over };
}

export function roleForDrum(type: DrumType): TrackRole {
  switch (type) {
    case 'kick':
    case 'kick808':
      return 'kick';
    case 'snare':
      return 'snare';
    case 'clap':
    case 'snap':
      return 'clap';
    case 'hat':
    case 'shaker':
      return 'hat';
    case 'openhat':
      return 'openhat';
    case 'ride':
    case 'crash':
      return 'cymbal';
    case 'riser':
    case 'impact':
      return 'fx';
    default:
      return 'perc';
  }
}

const SYNTH_BASE: SynthPatch = {
  preset: 'init',
  wave1: 'sawtooth',
  wave2: 'sawtooth',
  oct2: 0,
  detune2: 7,
  mix2: 0,
  unison: 1,
  spread: 12,
  fm: 0,
  fmRatio: 1,
  fmDecay: 0.5,
  sub: 0,
  noise: 0,
  filterType: 'lowpass',
  cutoff: 8000,
  reso: 0.7,
  envAmt: 0,
  fAttack: 0.005,
  fDecay: 0.3,
  fSustain: 0.5,
  fRelease: 0.3,
  attack: 0.005,
  decay: 0.3,
  sustain: 0.7,
  release: 0.25,
  glide: 0,
  mono: false,
  vibRate: 5,
  vibDepth: 0,
  gain: -6,
};

export interface SynthPresetInfo {
  label: string;
  /** what the agents use it for */
  tags: string[];
  /** comfortable MIDI range */
  range: [number, number];
  patch: Partial<SynthPatch>;
}

export const SYNTH_PRESETS: Record<string, SynthPresetInfo> = {
  piano: {
    label: 'Piano',
    tags: ['chords', 'melody', 'dark', 'soft'],
    range: [45, 84],
    patch: {
      wave1: 'triangle', wave2: 'sine', oct2: 1, mix2: 0.25, fm: 1.1, fmRatio: 2, fmDecay: 0.25,
      cutoff: 5200, envAmt: 1.2, fDecay: 0.5, fSustain: 0.25,
      attack: 0.002, decay: 1.6, sustain: 0.12, release: 0.45, gain: -5,
    },
  },
  epiano: {
    label: 'Piano électrique',
    tags: ['chords', 'soul', 'lofi', 'rnb', 'jazz'],
    range: [45, 84],
    patch: {
      wave1: 'sine', fm: 2.2, fmRatio: 1, fmDecay: 0.7, cutoff: 6000,
      attack: 0.003, decay: 2.4, sustain: 0.28, release: 0.55, gain: -4,
    },
  },
  bells: {
    label: 'Cloches',
    tags: ['melody', 'trap', 'dark', 'bright'],
    range: [64, 96],
    patch: {
      wave1: 'sine', fm: 3.2, fmRatio: 3.5, fmDecay: 0.9, cutoff: 12000,
      attack: 0.002, decay: 1.8, sustain: 0, release: 0.9, gain: -9,
    },
  },
  musicbox: {
    label: 'Boîte à musique',
    tags: ['melody', 'plugg', 'cute'],
    range: [69, 100],
    patch: {
      wave1: 'sine', fm: 0.9, fmRatio: 7, fmDecay: 0.18, cutoff: 12000,
      attack: 0.001, decay: 1.1, sustain: 0, release: 0.5, gain: -8,
    },
  },
  pluck: {
    label: 'Pluck',
    tags: ['melody', 'chords', 'afro', 'house', 'reggaeton'],
    range: [52, 88],
    patch: {
      wave1: 'sawtooth', unison: 3, spread: 10, cutoff: 380, reso: 2, envAmt: 4.2,
      fDecay: 0.17, fSustain: 0, attack: 0.002, decay: 0.42, sustain: 0, release: 0.22, gain: -8,
    },
  },
  guitar: {
    label: 'Guitare pluck',
    tags: ['melody', 'chords', 'afro', 'highlife'],
    range: [48, 84],
    patch: {
      wave1: 'sawtooth', wave2: 'square', mix2: 0.4, oct2: 0, detune2: 4, cutoff: 900, reso: 1.4,
      envAmt: 3.2, fDecay: 0.11, fSustain: 0.05, attack: 0.001, decay: 0.7, sustain: 0, release: 0.18, gain: -7,
    },
  },
  marimba: {
    label: 'Marimba',
    tags: ['melody', 'afro', 'amapiano', 'bright'],
    range: [57, 93],
    patch: {
      wave1: 'sine', fm: 1.5, fmRatio: 4, fmDecay: 0.07, cutoff: 9000,
      attack: 0.001, decay: 0.42, sustain: 0, release: 0.3, gain: -5,
    },
  },
  kalimba: {
    label: 'Kalimba',
    tags: ['melody', 'afro', 'lofi', 'chill'],
    range: [60, 96],
    patch: {
      wave1: 'sine', fm: 1.1, fmRatio: 5.4, fmDecay: 0.05, cutoff: 9000,
      attack: 0.001, decay: 0.75, sustain: 0, release: 0.4, gain: -6,
    },
  },
  pad: {
    label: 'Nappe',
    tags: ['pad', 'chords', 'ambient', 'rnb', 'dnb'],
    range: [48, 79],
    patch: {
      wave1: 'sawtooth', unison: 5, spread: 16, wave2: 'triangle', oct2: 1, mix2: 0.3,
      cutoff: 2100, reso: 0.5, attack: 0.65, decay: 1, sustain: 0.85, release: 1.3, gain: -12,
    },
  },
  strings: {
    label: 'Cordes',
    tags: ['pad', 'chords', 'melody', 'drill', 'dark', 'epic'],
    range: [48, 88],
    patch: {
      wave1: 'sawtooth', unison: 3, spread: 10, cutoff: 3300, reso: 0.6,
      attack: 0.28, decay: 0.8, sustain: 0.85, release: 0.7, vibRate: 5.5, vibDepth: 8, gain: -10,
    },
  },
  choir: {
    label: 'Chœur',
    tags: ['pad', 'counter', 'drill', 'dark', 'epic'],
    range: [52, 79],
    patch: {
      wave1: 'sawtooth', wave2: 'triangle', mix2: 0.5, unison: 4, spread: 14, filterType: 'bandpass',
      cutoff: 950, reso: 1.1, attack: 0.38, decay: 1, sustain: 0.9, release: 0.9, vibRate: 5, vibDepth: 7, gain: -4,
    },
  },
  lead: {
    label: 'Lead',
    tags: ['melody', 'rage', 'pop', 'bright'],
    range: [60, 91],
    patch: {
      wave1: 'square', wave2: 'sawtooth', mix2: 0.5, detune2: 9, mono: true, glide: 0.05,
      cutoff: 3600, envAmt: 1, fDecay: 0.25, fSustain: 0.6, sustain: 0.8, release: 0.15,
      vibRate: 5.5, vibDepth: 14, gain: -11,
    },
  },
  supersaw: {
    label: 'Supersaw',
    tags: ['melody', 'chords', 'rage', 'edm', 'bright'],
    range: [55, 91],
    patch: {
      wave1: 'sawtooth', unison: 7, spread: 32, cutoff: 9000, attack: 0.004, decay: 0.25,
      sustain: 0.8, release: 0.25, gain: -14,
    },
  },
  organ: {
    label: 'Orgue',
    tags: ['chords', 'house', 'gospel', 'ukg'],
    range: [48, 84],
    patch: {
      wave1: 'sine', wave2: 'sine', oct2: 1, mix2: 0.6, sub: 0.45, cutoff: 6000,
      attack: 0.004, decay: 0.1, sustain: 1, release: 0.08, gain: -9,
    },
  },
  flute: {
    label: 'Flûte',
    tags: ['melody', 'trap', 'chill', 'soft'],
    range: [62, 96],
    patch: {
      wave1: 'sine', wave2: 'triangle', oct2: 1, mix2: 0.12, noise: 0.06, cutoff: 4200,
      attack: 0.06, decay: 0.3, sustain: 0.85, release: 0.22, vibRate: 5.2, vibDepth: 11, gain: -6,
    },
  },
  brass: {
    label: 'Cuivres',
    tags: ['chords', 'melody', 'epic', 'drill'],
    range: [48, 84],
    patch: {
      wave1: 'sawtooth', unison: 2, spread: 8, cutoff: 850, reso: 0.9, envAmt: 2.6,
      fAttack: 0.06, fDecay: 0.35, fSustain: 0.45, attack: 0.04, decay: 0.4, sustain: 0.75, release: 0.2, gain: -10,
    },
  },
  synthkeys: {
    label: 'Synth keys',
    tags: ['chords', 'pop', 'plugg', 'bright'],
    range: [48, 88],
    patch: {
      wave1: 'square', wave2: 'sawtooth', mix2: 0.5, detune2: 6, cutoff: 2500, envAmt: 1.6,
      fDecay: 0.35, fSustain: 0.35, attack: 0.003, decay: 0.6, sustain: 0.4, release: 0.3, gain: -11,
    },
  },
};

export function synthPreset(name: string, over: Partial<SynthPatch> = {}): SynthPatch {
  const p = SYNTH_PRESETS[name] ?? SYNTH_PRESETS.piano;
  return { ...SYNTH_BASE, ...p.patch, preset: SYNTH_PRESETS[name] ? name : 'piano', ...over };
}

export interface BassPresetInfo {
  label: string;
  patch: BassPatch;
}

export const BASS_PRESETS: Record<string, BassPresetInfo> = {
  '808': {
    label: '808',
    patch: { preset: '808', type: '808', decay: 1.5, punch: 0.5, drive: 0.22, glide: 0.08, tone: 0.55, gain: -3 },
  },
  '808dist': {
    label: '808 saturée',
    patch: { preset: '808dist', type: '808', decay: 1.7, punch: 0.6, drive: 0.75, glide: 0.09, tone: 0.7, gain: -6 },
  },
  sub: {
    label: 'Sub',
    patch: { preset: 'sub', type: 'sub', decay: 0, punch: 0, drive: 0.05, glide: 0.04, tone: 0.3, gain: -3 },
  },
  reese: {
    label: 'Reese',
    patch: { preset: 'reese', type: 'reese', decay: 0, punch: 0, drive: 0.35, glide: 0.05, tone: 0.45, gain: -9 },
  },
  synthbass: {
    label: 'Synth bass',
    patch: { preset: 'synthbass', type: 'synth', decay: 0.3, punch: 0.2, drive: 0.15, glide: 0.03, tone: 0.45, gain: -6 },
  },
  logdrum: {
    label: 'Log drum',
    patch: { preset: 'logdrum', type: 'log', decay: 0.45, punch: 0.7, drive: 0.25, glide: 0.06, tone: 0.55, gain: -4 },
  },
  upright: {
    label: 'Contrebasse',
    patch: { preset: 'upright', type: 'upright', decay: 0.7, punch: 0.25, drive: 0.05, glide: 0.02, tone: 0.35, gain: -3 },
  },
};

export function bassPreset(name: string, over: Partial<BassPatch> = {}): BassPatch {
  const p = BASS_PRESETS[name] ?? BASS_PRESETS['808'];
  return { ...p.patch, ...over };
}
