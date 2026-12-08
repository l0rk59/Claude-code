import { DEFAULT_MODEL, type Effort } from '../agents/claude/models';

export type AgentMode = 'local' | 'claude';

export interface Settings {
  apiKey: string;
  model: string;
  specialistModel: string;
  effort: Effort;
  specialistEffort: Effort;
  maxTurns: number;
  agentMode: AgentMode;
  metronome: boolean;
  /** note names in the piano roll: C D E or Do Ré Mi */
  frenchNotes: boolean;
  lastProjectId?: string;
}

const KEY = 'beatcrew.settings';

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: DEFAULT_MODEL,
  specialistModel: DEFAULT_MODEL,
  effort: 'high',
  specialistEffort: 'medium',
  maxTurns: 40,
  agentMode: 'local',
  metronome: false,
  frenchNotes: false,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or disabled */
  }
}
