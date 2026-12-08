// Glue between the store, the audio engine, the agents and storage:
// autosave, opening projects, running the crew (local or Claude).

import type { Project } from '../core/types';
import { newProject, normalizeProject } from '../core/project';
import { engine } from '../audio/engine/engine';
import { renderProject } from '../audio/engine/render';
import { samples } from '../audio/samples';
import { interpretPrompt, produceBeat, reviseBeat } from '../agents/producer';
import { biasFor, emptyTaste, recordFeedback, type Taste } from '../agents/taste';
import type { AgentContext, Brief } from '../agents/types';
import { ClaudeCrew, describeApiError } from '../agents/claude/crew';
import type { Workspace } from '../agents/claude/tools';
import { useStore } from './store';
import { db } from './db';
import { unpackProject } from './files';
import { DEMO } from '../platform';
import { loadSecretKey } from './settings';
import { initSecureStore } from '../platform';
import { describeReference } from '../audio/reference';

let saveTimer: ReturnType<typeof setTimeout> | null = null;
const savedSampleVersions = new Map<string, number>();
let run: AbortController | null = null;
let crew: ClaudeCrew | null = null;
let crewProjectId = '';

function scheduleSave(): void {
  if (!db.available()) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void saveNow(), 1200);
}

export async function saveNow(): Promise<void> {
  if (!db.available()) return;
  const { project, settings, setSettings } = useStore.getState();
  try {
    await db.saveProject(project);
    for (const meta of samples.list()) {
      const e = samples.get(meta.id)!;
      if (savedSampleVersions.get(meta.id) !== e.version) {
        await db.saveSample(meta, e.data);
        savedSampleVersions.set(meta.id, e.version);
      }
    }
    if (settings.lastProjectId !== project.id) setSettings({ lastProjectId: project.id });
  } catch (e) {
    console.warn('autosave failed', e);
  }
}

/** Wires everything once at startup. */
export async function boot(): Promise<void> {
  engine.bind(() => useStore.getState().project);
  engine.subscribe(() => useStore.getState().setPlaying(engine.playing));
  useStore.subscribe((s, prev) => {
    if (s.project !== prev.project) {
      engine.sync(s.project);
      scheduleSave();
    }
    if (s.settings.metronome !== prev.settings.metronome) engine.metronome = s.settings.metronome;
  });
  samples.subscribe(() => {
    const st = useStore.getState();
    st.bumpSamples();
    const ids = samples.list().map((m) => m.id);
    const lib = st.project.library ?? [];
    if (ids.length !== lib.length || ids.some((id) => !lib.includes(id))) {
      st.replaceProject({ ...st.project, library: ids }, { history: false });
    }
    scheduleSave();
  });
  engine.metronome = useStore.getState().settings.metronome;
  await initSecureStore();
  const stored = await loadSecretKey();
  if (stored) useStore.getState().setSettings({ apiKey: stored });
  else if (useStore.getState().settings.apiKey) useStore.getState().setSettings({}); // moves a clear-text key into the secure store
  const last = useStore.getState().settings.lastProjectId;
  if (db.available() && last) {
    try {
      const p = await db.loadProject(last);
      if (p) await openProject(normalizeProject(p), { fromDb: true });
    } catch (e) {
      console.warn('could not reopen the last project', e);
    }
  }
}

async function loadSamplesFor(p: Project): Promise<void> {
  samples.clear();
  savedSampleVersions.clear();
  const ids = new Set([...(p.library ?? []), ...p.tracks.map((t) => t.sampleId).filter((x): x is string => !!x)]);
  for (const id of ids) {
    const rec = await db.loadSample(id).catch(() => undefined);
    if (rec) {
      samples.add({ sampleRate: rec.sampleRate, channels: rec.channels }, { ...rec.meta });
      savedSampleVersions.set(id, 1);
    }
  }
}

export async function openProject(p: Project, opts: { fromDb?: boolean } = {}): Promise<void> {
  engine.stop();
  if (opts.fromDb && db.available()) await loadSamplesFor(p);
  const st = useStore.getState();
  st.replaceProject(p, { history: false });
  useStore.setState({ past: [], future: [], patternId: p.patterns[0].id, selectedTrackId: p.tracks[0]?.id ?? null, page: 0 });
  crew = null;
  if (!opts.fromDb) scheduleSave();
}

export async function newEmptyProject(): Promise<void> {
  samples.clear();
  savedSampleVersions.clear();
  await openProject(newProject());
  useStore.getState().clearLog();
}

export async function openStoredProject(id: string): Promise<void> {
  await saveNow();
  const p = await db.loadProject(id);
  if (!p) throw new Error('Projet introuvable');
  await openProject(normalizeProject(p), { fromDb: true });
}

export async function importProject(bytes: Uint8Array): Promise<void> {
  const { project, samples: list } = unpackProject(bytes);
  samples.clear();
  savedSampleVersions.clear();
  for (const s of list) samples.add(s.data, { ...s.meta });
  await openProject(project);
}

function agentContext(signal: AbortSignal): AgentContext {
  const st = useStore.getState();
  return {
    samples,
    signal,
    render: (p, o) => renderProject(p, o),
    log: (agent, kind, text, detail) => st.pushLog({ agent, kind, text, detail }),
  };
}

export function stopCrew(): void {
  run?.abort();
}

function claudeReady(): boolean {
  const s = useStore.getState().settings;
  return !DEMO && s.agentMode === 'claude' && !!s.apiKey;
}

function getCrew(ctx: AgentContext): ClaudeCrew {
  const st = useStore.getState();
  const s = st.settings;
  const ws: Workspace = {
    project: st.project,
    ctx,
    commit: (p) => {
      ws.project = p;
      useStore.getState().replaceProject(p, { history: false });
    },
  };
  if (!crew || crewProjectId !== st.project.id) {
    crew = new ClaudeCrew({ apiKey: s.apiKey, model: s.model, specialistModel: s.specialistModel, effort: s.effort, specialistEffort: s.specialistEffort, maxTurns: s.maxTurns }, ws);
    crewProjectId = st.project.id;
    crew.onUsage = (u) => useStore.getState().setUsage(u);
  } else {
    crew.setWorkspace(ws);
  }
  return crew;
}

async function withRun(label: string, fn: (ctx: AgentContext) => Promise<void>): Promise<void> {
  const st = useStore.getState();
  if (st.busy) return;
  run = new AbortController();
  st.setBusy(true, label);
  const ctx = agentContext(run.signal);
  try {
    await fn(ctx);
  } catch (e) {
    if ((e as Error).name === 'AbortError') {
      st.pushLog({ agent: 'producer', kind: 'warn', text: 'Arrêté à ta demande. Ce qui a déjà été fait reste (annuler pour revenir en arrière).' });
    } else {
      const msg = describeApiError(e);
      st.pushLog({ agent: 'producer', kind: 'error', text: msg });
      st.toast(msg, 'error');
      console.error(e);
    }
  } finally {
    run = null;
    useStore.getState().setBusy(false);
  }
}

// ---------------------------------------------------------------- taste

const TASTE_KEY = 'beatcrew.taste';

export function loadTaste(): Taste {
  try {
    const raw = localStorage.getItem(TASTE_KEY);
    return raw ? { ...emptyTaste(), ...(JSON.parse(raw) as Partial<Taste>) } : emptyTaste();
  } catch {
    return emptyTaste();
  }
}

function saveTaste(t: Taste): void {
  try {
    localStorage.setItem(TASTE_KEY, JSON.stringify(t));
  } catch {
    /* storage full or disabled */
  }
}

/** "J'aime" / "Pas pour moi" on the current beat: Visio will lean on it for this style. */
export function rateBeat(liked: boolean): void {
  const st = useStore.getState();
  const p = st.project;
  const t = recordFeedback(loadTaste(), p, liked);
  saveTaste(t);
  const g = t.genres[p.genre ?? ''];
  st.toast(liked
    ? `Noté : Visio penchera vers « ${p.crew?.vision?.lane ?? 'cette direction'} » pour tes prochains beats (${g?.likes ?? 1} j’aime sur ce style).`
    : `Noté : Visio s’éloignera de « ${p.crew?.vision?.lane ?? 'cette direction'} » la prochaine fois.`);
}

export function resetTaste(): void {
  saveTaste(emptyTaste());
}

/** Makes a new beat from a brief, then (Claude mode) lets Maestro refine it. */
export async function generateBeat(brief: Brief, autoplay = true): Promise<void> {
  await withRun('L’équipe fabrique ton beat…', async (ctx) => {
    engine.stop();
    const st = useStore.getState();
    st.clearLog();
    samples.clear();
    savedSampleVersions.clear();
    // the style the brief really asks for (the prompt can name another one), and what the user liked in it
    const genreId = interpretPrompt(brief.prompt ?? '').genre ?? brief.genre;
    const project = await produceBeat({ ...brief, taste: brief.taste ?? biasFor(loadTaste(), genreId) }, ctx);
    project.library = samples.list().map((m) => m.id);
    st.replaceProject(project);
    useStore.setState({ patternId: project.patterns[0].id, selectedTrackId: project.tracks[0]?.id ?? null, page: 0, playMode: brief.structure === 'song' ? 'song' : 'pattern' });
    crew = null;
    if (claudeReady()) {
      st.pushLog({ agent: 'producer', kind: 'info', text: 'Premier jet prêt. Je passe la main à l’équipe Claude pour le peaufiner.' });
      if (autoplay) void engine.play(useStore.getState().playMode, project.patterns[0].id);
      const c = getCrew(ctx);
      await c.ask(
        `Brief de l'utilisateur : style ${brief.genre}, ambiance ${brief.mood}, ${brief.structure === 'song' ? 'morceau complet' : 'boucle'}, énergie ${Math.round(brief.energy * 100)} %, complexité ${Math.round(brief.complexity * 100)} %${brief.prompt ? `. Sa demande : « ${brief.prompt} »` : ''}.\n` +
          (brief.reference ? `Morceau de référence mesuré sur l'appareil (« ${brief.reference.name} ») : ${describeReference(brief.reference)}. Vise sa couleur et son énergie sans rien copier.\n` : '') +
          'La première version a été faite par les moteurs locaux de l’équipe (ci-dessous). Fais-en un beat qui colle parfaitement au brief : réécris ce qui est faible (mélodie et batterie en priorité), délègue aux spécialistes quand il faut du savoir-faire, garde ce qui marche, vérifie le mix à l’écoute. Termine par un résumé court.',
      );
    } else if (autoplay) {
      void engine.play(useStore.getState().playMode, project.patterns[0].id);
    }
  });
}

/** A change request in plain words, to the local crew or to Claude. */
export async function askCrew(text: string): Promise<void> {
  await withRun('L’équipe travaille…', async (ctx) => {
    const st = useStore.getState();
    if (claudeReady()) {
      st.replaceProject({ ...st.project }, { history: true });
      st.pushLog({ agent: 'producer', kind: 'start', text: `« ${text} »` });
      await getCrew(ctx).ask(text);
      return;
    }
    const r = await reviseBeat(st.project, text, ctx);
    if (r.restart) {
      const wasPlaying = engine.playing;
      engine.stop();
      samples.clear();
      savedSampleVersions.clear();
      const project = await produceBeat(r.restart, ctx);
      project.library = samples.list().map((m) => m.id);
      st.replaceProject(project);
      useStore.setState({ patternId: project.patterns[0].id, selectedTrackId: project.tracks[0]?.id ?? null, page: 0 });
      if (wasPlaying) void engine.play(useStore.getState().playMode, project.patterns[0].id);
      return;
    }
    st.replaceProject(r.project);
  });
}

/** Runs one local agent from its card (quick actions). */
export async function quickAction(kind: 'drums' | 'bass' | 'melody' | 'harmony' | 'sample' | 'mix' | 'master' | 'song'): Promise<void> {
  const phrases: Record<typeof kind, string> = {
    drums: 'refais la batterie',
    bass: 'refais la basse',
    melody: 'nouvelle mélodie',
    harmony: 'nouvelle grille d’accords',
    sample: 'digge un nouveau sample',
    mix: 'refais le mix',
    master: 'refais le master',
    song: 'fais-en un morceau complet avec une structure',
  };
  await withRun('L’équipe travaille…', async (ctx) => {
    const st = useStore.getState();
    const r = await reviseBeat(st.project, phrases[kind], ctx);
    st.replaceProject(r.project);
  });
}

export function busy(): boolean {
  return useStore.getState().busy;
}
