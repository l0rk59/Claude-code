// The project model. Everything an agent or the user can change lives here,
// as plain JSON, so it can be saved, undone, sent to Claude and diffed.
// Audio data (samples) is kept apart, in the sample store, by id.

import type { ProductionProfile } from '../audio/dsp/listen';

export type TrackKind = 'drum' | 'synth' | 'bass' | 'sampler';

/** What a track does in the beat: agents and the mixer reason with it. */
export type TrackRole =
  | 'kick'
  | 'snare'
  | 'clap'
  | 'hat'
  | 'openhat'
  | 'perc'
  | 'cymbal'
  | 'fx'
  | 'bass'
  | 'chords'
  | 'melody'
  | 'counter'
  | 'pad'
  | 'arp'
  | 'sample'
  | 'chops';

export type DrumType =
  | 'kick'
  | 'kick808'
  | 'snare'
  | 'clap'
  | 'snap'
  | 'rim'
  | 'hat'
  | 'openhat'
  | 'ride'
  | 'crash'
  | 'tom'
  | 'conga'
  | 'perc'
  | 'cowbell'
  | 'shaker'
  | 'woodblock'
  | 'riser'
  | 'impact';

/** A synthesized drum sound. It is rendered once to a sample and played back. */
export interface DrumSound {
  type: DrumType;
  /** semitones */
  tune: number;
  /** length multiplier, 0.2 to 3 */
  decay: number;
  /** brightness 0..1 */
  tone: number;
  /** transient / click 0..1 */
  punch: number;
  /** saturation 0..1 */
  drive: number;
  /** noise amount 0..1 (snare wires, hat air) */
  noise: number;
  /** variation seed: two sounds with different seeds differ slightly */
  seed: number;
}

export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle';

/** Instruments modelled from how the real ones make sound (rendered per note). */
export type InstrumentModel = 'piano' | 'epiano' | 'bell' | 'musicbox' | 'kalimba' | 'marimba' | 'guitar' | 'harp';

export interface SynthPatch {
  preset: string;
  /** when set, notes come from the modelled instrument; filter, envelope and gain still apply */
  model?: InstrumentModel;
  wave1: Wave;
  wave2: Wave;
  /** octave offset of oscillator 2 */
  oct2: number;
  /** cents */
  detune2: number;
  /** level of oscillator 2, 0..1 */
  mix2: number;
  /** voices for oscillator 1 (1 to 7) */
  unison: number;
  /** unison spread in cents */
  spread: number;
  /** FM index: oscillator 2 modulates oscillator 1 when > 0 */
  fm: number;
  fmRatio: number;
  /** seconds for the FM index to fall */
  fmDecay: number;
  /** sub oscillator (sine, one octave down) 0..1 */
  sub: number;
  /** noise 0..1 */
  noise: number;
  filterType: 'lowpass' | 'highpass' | 'bandpass';
  /** Hz */
  cutoff: number;
  /** resonance (Q) */
  reso: number;
  /** filter envelope depth in octaves, 0..6 */
  envAmt: number;
  fAttack: number;
  fDecay: number;
  fSustain: number;
  fRelease: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  /** portamento seconds (mono) */
  glide: number;
  mono: boolean;
  vibRate: number;
  /** cents */
  vibDepth: number;
  /** output gain in dB */
  gain: number;
}

export type BassType = '808' | 'sub' | 'reese' | 'synth' | 'log' | 'upright';

export interface BassPatch {
  preset: string;
  type: BassType;
  /** seconds of tail for 808 / log drum */
  decay: number;
  /** attack pitch drop amount 0..1 */
  punch: number;
  /** distortion 0..1 */
  drive: number;
  /** slide time in seconds */
  glide: number;
  /** brightness 0..1 */
  tone: number;
  /** dB */
  gain: number;
}

export type SamplerMode = 'oneshot' | 'chromatic' | 'slices';

export interface SamplerSettings {
  mode: SamplerMode;
  /** MIDI note playing the sample at its own pitch (chromatic mode) */
  rootNote: number;
  /** region of the sample, 0..1 */
  start: number;
  end: number;
  /** slice start points in seconds (slices mode: pitch 60 + i plays slice i) */
  slices: number[];
  attack: number;
  release: number;
  loop: boolean;
  reverse: boolean;
  /** dB */
  gain: number;
  /** semitones */
  pitch: number;
  /** a new note cuts the previous one */
  choke: boolean;
  /** tempo the sample was made at, for "fit to tempo" */
  sampleBpm?: number;
}

export interface ChannelSettings {
  /** dB, -60..+6 */
  volume: number;
  /** -1..1 */
  pan: number;
  mute: boolean;
  solo: boolean;
  /** send levels 0..1 */
  reverb: number;
  delay: number;
  /** EQ in dB, -12..+12 */
  eqLow: number;
  eqMid: number;
  eqHigh: number;
  /** high-pass in Hz (20 = off) */
  lowCut: number;
  /** low-pass in Hz (20000 = off) */
  highCut: number;
  /** saturation 0..1 */
  drive: number;
  /** compression amount 0..1 */
  comp: number;
  /** ducking depth when the kick hits, 0..1 */
  sidechain: number;
  /** chorus / stereo width 0..1 */
  chorus: number;
  /**
   * stereo spread 0..1: a decorrelated side signal above ~250 Hz, so a mono
   * source opens up without losing anything when the mix is summed to mono
   */
  width?: number;
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  role: TrackRole;
  color: string;
  drum?: DrumSound;
  synth?: SynthPatch;
  bass?: BassPatch;
  sampler?: SamplerSettings;
  /** sample used by sampler tracks, or replacing the drum synth on drum tracks */
  sampleId?: string;
  /** tracks of the same choke group cut each other (closed / open hat) */
  chokeGroup?: number;
  mixer: ChannelSettings;
}

export interface Note {
  /** start in sixteenth steps from the pattern start (can be fractional) */
  step: number;
  /** length in sixteenth steps */
  len: number;
  /** MIDI pitch. Drum tracks: 60 = the sound's own pitch */
  pitch: number;
  /** velocity 0..1 */
  vel: number;
  /** glide from the previous note (bass, mono synths) */
  slide?: boolean;
}

/** What a pattern is for in the song: agents write each part differently. */
export type PartKind = 'loop' | 'intro' | 'hook' | 'verse' | 'bridge' | 'outro' | 'build' | 'drop' | 'break';

export interface Pattern {
  id: string;
  name: string;
  /** length in sixteenth steps (16 = one bar of 4/4) */
  length: number;
  notes: Record<string, Note[]>;
  /** the part of the song this pattern plays (set by the agents) */
  part?: PartKind;
  /** 0..1 intensity the arranger planned for it */
  energy?: number;
}

export interface SectionFx {
  /** low-pass the whole mix, then open it during the section */
  filterSweep?: boolean;
  /** noise riser over the last two bars */
  riser?: boolean;
  /** cymbal / boom on the first beat */
  impact?: boolean;
  /** silence on the last beat (drop) */
  dropLastBeat?: boolean;
  /** reversed cymbal swelling into the first beat of the section */
  swell?: boolean;
  /** the mix fades out over the section (outro) */
  fadeOut?: boolean;
}

export interface Section {
  id: string;
  name: string;
  patternId: string;
  bars: number;
  muted: string[];
  fx: SectionFx;
}

export interface MasterSettings {
  /** dB after the limiter */
  volume: number;
  /** gain into the limiter, dB */
  drive: number;
  /** glue compression 0..1 */
  glue: number;
  /** tape saturation 0..1 */
  saturation: number;
  /** vinyl crackle and wow 0..1 */
  lofi: number;
  eqLow: number;
  /** peaking cut or boost around 350 Hz (mud / warmth), dB */
  eqLowMid?: number;
  /** peaking cut or boost around 3 kHz (presence / harshness), dB */
  eqPresence?: number;
  eqHigh: number;
  /** limiter ceiling in dBFS */
  ceiling: number;
  /** stereo width 0..2 (1 = unchanged) */
  width: number;
  /**
   * what the mastering engineer aims at: streaming (dynamic, about -13 LUFS),
   * balanced (default: loud but punchy) or loud (club / beat store level)
   */
  loudness?: LoudnessGoal;
}

export type LoudnessGoal = 'streaming' | 'balanced' | 'loud';

export interface FxReturns {
  /** seconds */
  reverbSize: number;
  /** 0..1 */
  reverbTone: number;
  /** delay time in sixteenth steps (3 = dotted eighth) */
  delaySteps: number;
  delayFeedback: number;
  /** 0..1 */
  delayTone: number;
}

export type ScaleName =
  | 'major'
  | 'minor'
  | 'harmonicMinor'
  | 'melodicMinor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'minorPentatonic'
  | 'majorPentatonic'
  | 'blues';

export interface KeySignature {
  /** 0 = C, 1 = C#... */
  root: number;
  scale: ScaleName;
}

/** What the harmony agent decided, kept so other agents can follow it. */
export interface ChordInfo {
  /** pitch classes, root first */
  tones: number[];
  /** display name, for example "Fm7" */
  name: string;
  /** bar index in the pattern */
  bar: number;
  /** length in bars */
  bars: number;
}

/** The art direction of a beat, decided before anyone plays a note. */
export interface ArtDirection {
  /** the lane inside the style, for example "Trap mélodique" */
  lane: string;
  /** the sound in three or four words */
  color: string[];
  /** the detail people remember */
  signature: string;
  /** instruments chosen for each role */
  palette: Partial<Record<TrackRole, string>>;
  /** groove family learned from real drummers, and how much of it */
  feel: { family: string; pocket: number; loose: number; dynamics: number; realGrooves: number; realFills: number };
  /** chords per bar in the hook */
  harmonicRhythm: number;
  /** what each part does, in the order of the song */
  plan: string[];
  /** a few lines from the art director */
  notes: string[];
}

/** What the agents remember about how they made the beat. */
export interface CrewMeta {
  energy: number;
  complexity: number;
  seed: number;
  structure: 'loop' | 'song';
  dig?: { sampleId: string; style: string; bpm: number; shift: number };
  /** the art direction the crew followed */
  vision?: ArtDirection;
  /** last listening session: scores 0..100 by criterion */
  review?: Record<string, number>;
  /** the reference track the beat was made after (measurements only) */
  reference?: ReferenceTrack;
}

/** A reference track, as the crew's ear measured it on the device: no audio, only figures. */
export interface ReferenceTrack {
  name: string;
  profile: ProductionProfile;
}

export interface Project {
  version: 1;
  id: string;
  name: string;
  bpm: number;
  /** MPC-style swing, 50 (straight) to 75 */
  swing: number;
  /** swung note value: 1 = sixteenths (default), 2 = eighths */
  swingUnit?: 1 | 2;
  key: KeySignature;
  genre?: string;
  mood?: string;
  tracks: Track[];
  patterns: Pattern[];
  sections: Section[];
  master: MasterSettings;
  fx: FxReturns;
  /** progression per pattern id, written by the harmony agent */
  chords: Record<string, ChordInfo[]>;
  crew?: CrewMeta;
  /** ids of the samples in this project's library */
  library?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SampleMeta {
  id: string;
  name: string;
  sampleRate: number;
  duration: number;
  channels: number;
  /** where it came from: import, micro, digger, resample, render */
  source: 'import' | 'mic' | 'digger' | 'resample' | 'render';
  bpm?: number;
  key?: string;
  createdAt: number;
}

/** Raw audio, independent of any AudioContext (works in tests too). */
export interface AudioData {
  sampleRate: number;
  channels: Float32Array[];
}
