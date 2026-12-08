// The crew and what they report while they work.

import type { AudioData, KeySignature, Project, ReferenceTrack } from '../core/types';
import type { RenderOptions } from '../audio/engine/render';
import type { SampleStore } from '../audio/samples';
import type { TasteBias } from './taste';

export type AgentId =
  | 'director'
  | 'producer'
  | 'sound'
  | 'harmony'
  | 'melody'
  | 'bass'
  | 'drums'
  | 'digger'
  | 'arranger'
  | 'mix'
  | 'master'
  | 'critic';

export interface AgentInfo {
  id: AgentId;
  name: string;
  role: string;
  color: string;
  /** what the agent does, shown on its card */
  skills: string;
}

export const CREW: Record<AgentId, AgentInfo> = {
  director: { id: 'director', name: 'Visio', role: 'Directrice artistique', color: '#f4a6ff', skills: 'Fixe la direction : couleur, palette, signature, groove, plan du morceau. Écoute la version finale comme une A&R.' },
  producer: { id: 'producer', name: 'Maestro', role: 'Producteur · chef de projet', color: '#ffd166', skills: 'Lit ta demande, planifie, répartit le travail, fait passer les contrôles qualité et renvoie ce qui ne tient pas.' },
  sound: { id: 'sound', name: 'Sona', role: 'Sound designer', color: '#c3b1e1', skills: 'Fabrique les kits de batterie, la 808 et choisit les synthés.' },
  harmony: { id: 'harmony', name: 'Harmo', role: 'Harmoniste', color: '#8c9eff', skills: 'Tonalité, grilles d’accords, voicings, rythme des accords.' },
  melody: { id: 'melody', name: 'Mélo', role: 'Mélodiste', color: '#64ffda', skills: 'Motifs, mélodies, arpèges, contre-chants.' },
  bass: { id: 'bass', name: 'Subby', role: 'Bassiste', color: '#ff7eb6', skills: '808 glissées, lignes de basse, log drums.' },
  drums: { id: 'drums', name: 'Kicko', role: 'Batteur', color: '#ff5d73', skills: 'Grooves, rolls de hi-hats, ghost notes, fills.' },
  digger: { id: 'digger', name: 'Crate', role: 'Digger / sampleur', color: '#ffab91', skills: 'Presse des disques vintage libres de droits, analyse, découpe et retourne les samples.' },
  arranger: { id: 'arranger', name: 'Archi', role: 'Arrangeur', color: '#9ad1d4', skills: 'Structure du morceau, variations, transitions.' },
  mix: { id: 'mix', name: 'Mixo', role: 'Ingé mix', color: '#7bdff2', skills: 'Niveaux, EQ, panoramique, envois, sidechain.' },
  master: { id: 'master', name: 'Masta', role: 'Ingé mastering', color: '#b8f2a6', skills: 'Volume final en LUFS, limiteur, couleur.' },
  critic: { id: 'critic', name: 'Critik', role: 'Critique', color: '#ff8a65', skills: 'Écoute les versions, les note et garde la meilleure.' },
};

export type AgentEventKind = 'start' | 'info' | 'done' | 'warn' | 'error' | 'think' | 'tool';

export interface AgentEvent {
  id: number;
  agent: AgentId;
  kind: AgentEventKind;
  text: string;
  detail?: string;
  time: number;
}

export type RenderFn = (project: Project, opts: RenderOptions) => Promise<AudioData>;

/** What an agent needs from the app while it works. */
export interface AgentContext {
  log: (agent: AgentId, kind: AgentEventKind, text: string, detail?: string) => void;
  /** offline renderer; absent in tests (agents skip listening steps) */
  render?: RenderFn;
  samples: SampleStore;
  signal?: AbortSignal;
}

export type Structure = 'loop' | 'song';
export type SamplingChoice = 'auto' | 'on' | 'off';

export interface Brief {
  genre: string;
  mood: string;
  bpm?: number;
  key?: Partial<KeySignature>;
  structure: Structure;
  sampling: SamplingChoice;
  /** 0..1 how adventurous the parts are */
  complexity: number;
  /** 0..1 how busy */
  energy: number;
  seed?: number;
  /** free text from the user, read by Claude (local agents pick up keywords) */
  prompt?: string;
  name?: string;
  /** what the user liked before in this style (learned on the device) */
  taste?: TasteBias;
  /** a track the user wants the beat to feel like: only its measurements, nothing is copied */
  reference?: ReferenceTrack;
}

export type { ReferenceTrack };

export function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Arrêté', 'AbortError');
}
