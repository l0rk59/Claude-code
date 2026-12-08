import { DEFAULT_MODEL, type Effort } from '../agents/claude/models';
import { hasSecureStore, secretGet, secretSet } from '../platform';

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

const SECRET = 'anthropic-api-key';

export function saveSettings(s: Settings): void {
  // on the desktop app the key is encrypted by the system and never kept in clear
  const secure = hasSecureStore();
  try {
    localStorage.setItem(KEY, JSON.stringify(secure ? { ...s, apiKey: '' } : s));
  } catch {
    /* storage full or disabled */
  }
  if (secure) void secretSet(SECRET, s.apiKey);
}

/** The API key from the system's encrypted store (desktop app), if any. */
export async function loadSecretKey(): Promise<string | null> {
  if (!hasSecureStore()) return null;
  return secretGet(SECRET);
}
