// The mix engineer and the mastering engineer. Both start from rules of the
// style, then listen (offline renders) and correct with measurements.

import type { ChannelSettings, MasterSettings, Project, TrackRole } from '../../core/types';
import { measureLoudness, spectralBalance } from '../../audio/dsp/analysis';
import type { GenreProfile } from '../genres';
import { checkAborted, type AgentContext } from '../types';

const ROLE_RULES: Record<TrackRole, Partial<ChannelSettings>> = {
  kick: { lowCut: 25, eqLow: 1, comp: 0.25 },
  snare: { lowCut: 90, reverb: 0.16, comp: 0.2, eqHigh: 1 },
  clap: { lowCut: 160, reverb: 0.2 },
  hat: { lowCut: 380, reverb: 0.04, eqHigh: 1.5 },
  openhat: { lowCut: 320, reverb: 0.06 },
  perc: { lowCut: 200, reverb: 0.12 },
  cymbal: { lowCut: 400, reverb: 0.1 },
  fx: { reverb: 0.3 },
  bass: { lowCut: 22, comp: 0.2 },
  chords: { lowCut: 170, reverb: 0.22, eqLow: -2, chorus: 0.15 },
  melody: { lowCut: 220, reverb: 0.24 },
  counter: { lowCut: 250, reverb: 0.35 },
  pad: { lowCut: 200, reverb: 0.4, chorus: 0.35, eqLow: -3 },
  arp: { lowCut: 250, reverb: 0.2, delay: 0.18 },
  sample: { lowCut: 110, reverb: 0.06, eqLow: -1.5 },
  chops: { lowCut: 110, reverb: 0.06, eqLow: -1.5 },
};

/** Loudness of each role relative to the kick, in LU. */
const ROLE_TARGET: Record<TrackRole, number> = {
  kick: 0,
  bass: -1.5,
  snare: -2.5,
  clap: -3.5,
  hat: -10,
  openhat: -12,
  perc: -11,
  cymbal: -14,
  fx: -10,
  chords: -8,
  melody: -6.5,
  counter: -11,
  pad: -12,
  arp: -9,
  sample: -4,
  chops: -4,
};

const PANS: Partial<Record<TrackRole, number[]>> = {
  hat: [0.18, -0.15],
  openhat: [-0.25, 0.22],
  perc: [0.4, -0.35, 0.3],
  cymbal: [0.3],
  counter: [-0.3, 0.3],
  arp: [0.25, -0.25],
};

function targetFor(role: TrackRole, genre: GenreProfile): number {
  let t = ROLE_TARGET[role];
  if (genre.id === 'lofi' && (role === 'chords' || role === 'melody')) t += 2.5;
  if ((genre.id === 'boombap' || genre.id === 'lofi') && (role === 'chops' || role === 'sample')) t += 1.5;
  if (['house', 'ukg', 'amapiano', 'afrobeats'].includes(genre.id) && role === 'bass') t -= 2.5;
  if (genre.id === 'dnb' && role === 'bass') t -= 1;
  return t;
}

/** Applies the style's rules to every channel (no listening). */
export function ruleMix(project: Project, genre: GenreProfile): Project {
  const hasBass = project.tracks.some((t) => t.role === 'bass');
  const counters: Partial<Record<TrackRole, number>> = {};
  const tracks = project.tracks.map((t) => {
    const k = counters[t.role] ?? 0;
    counters[t.role] = k + 1;
    const rule = ROLE_RULES[t.role];
    const pans = PANS[t.role];
    const m: ChannelSettings = {
      ...t.mixer,
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      reverb: 0,
      delay: 0,
      chorus: 0,
      comp: 0,
      drive: 0,
      sidechain: 0,
      pan: pans ? pans[k % pans.length] : 0,
      ...rule,
    };
    if (!hasBass && (t.role === 'chords' || t.role === 'pad' || t.role === 'chops' || t.role === 'sample')) m.lowCut = 40;
    if (t.role === 'kick' || t.role === 'snare' || t.role === 'clap') m.drive = genre.mix.drumDrive;
    if (t.role === 'bass') m.sidechain = genre.mix.sidechain;
    if (t.role === 'pad' || t.role === 'chords') m.sidechain = genre.mix.sidechain * (t.role === 'pad' ? 1 : 0.5);
    if (t.role === 'melody' && genre.hatRolls >= 0.3) m.delay = 0.14;
    if (genre.id === 'lofi' && t.role !== 'kick' && t.role !== 'bass') m.highCut = 9000;
    return { ...t, mixer: m };
  });
  return {
    ...project,
    tracks,
    fx: { ...project.fx, reverbSize: genre.mix.reverbSize, delaySteps: genre.mix.delaySteps },
  };
}

export interface MixReport {
  project: Project;
  lines: string[];
}

/** Rules, then levels from what each track actually sounds like. */
export async function autoMix(project: Project, genre: GenreProfile, ctx: AgentContext, patternId?: string): Promise<MixReport> {
  let p = ruleMix(project, genre);
  const lines: string[] = ['EQ, panoramique, envois et sidechain réglés pour le style.'];
  const pattern = p.patterns.find((x) => x.id === patternId) ?? p.patterns[0];
  if (!ctx.render || !pattern) return { project: p, lines };
  const loud = new Map<string, number>();
  const toListen = p.tracks.filter((t) => (pattern.notes[t.id]?.length ?? 0) > 0);
  const span = Math.min(pattern.length, 32);
  // a few renders at a time: each offline context renders on its own thread
  for (let i = 0; i < toListen.length; i += 3) {
    checkAborted(ctx.signal);
    const batch = toListen.slice(i, i + 3);
    const levels = await Promise.all(
      batch.map(async (t) => {
        const audio = await ctx.render!(p, { mode: 'pattern', patternId: pattern.id, loops: 1, toStep: span, tracks: new Set([t.id]), neutralMaster: true, sampleRate: 22050, tail: 0.3 });
        return [t.id, measureLoudness(audio).lufs] as const;
      }),
    );
    for (const [id, l] of levels) if (l > -69) loud.set(id, l);
  }
  if (loud.size === 0) return { project: p, lines };
  const kick = p.tracks.find((t) => t.role === 'kick' && loud.has(t.id));
  const refId = kick?.id ?? [...loud.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const ref = loud.get(refId)!;
  // the kick sits at -6 dB: the mix keeps headroom for the master chain
  const refFader = -6;
  const tracks = p.tracks.map((t) => {
    const l = loud.get(t.id);
    if (l === undefined) return t;
    const target = targetFor(t.role, genre);
    const fader = Math.max(-30, Math.min(6, refFader + target - (l - ref)));
    lines.push(`${t.name} : ${l.toFixed(1)} LUFS seul → fader ${fader >= 0 ? '+' : ''}${fader.toFixed(1)} dB`);
    return { ...t, mixer: { ...t.mixer, volume: Math.round(fader * 10) / 10 } };
  });
  p = { ...p, tracks };
  return { project: p, lines };
}

export interface MasterReport {
  project: Project;
  lines: string[];
  lufs?: number;
}

/** Sets the master chain and drives the limiter to the style's loudness. */
export async function autoMaster(project: Project, genre: GenreProfile, ctx: AgentContext): Promise<MasterReport> {
  const master: MasterSettings = {
    ...project.master,
    glue: genre.mix.glue,
    saturation: genre.id === 'phonk' || genre.id === 'rage' ? 0.3 : 0.15,
    lofi: genre.mix.lofi,
    // the limiter works on samples: 0.4 dB of margin keeps inter-sample peaks under -1 dBTP
    ceiling: -1.4,
    width: genre.id === 'lofi' || genre.id === 'boombap' ? 0.95 : ['house', 'dnb', 'ukg', 'amapiano'].includes(genre.id) ? 1.15 : 1.05,
    drive: 0,
    eqLow: 0,
    eqHigh: 0,
    volume: 0,
  };
  let p: Project = { ...project, master };
  const lines: string[] = [`Chaîne master : glue ${Math.round(master.glue * 100)} %, saturation ${Math.round(master.saturation * 100)} %${master.lofi ? `, vinyle ${Math.round(master.lofi * 100)} %` : ''}, plafond ${master.ceiling} dBFS.`];
  if (!ctx.render) return { project: p, lines };
  // the loudest part (the hook) decides the level; four bars of it are enough to measure
  const hook = p.patterns.find((x) => x.part === 'hook' || x.part === 'drop' || x.part === 'loop') ?? p.patterns[0];
  const patternId = hook?.id;
  const toStep = Math.min(hook?.length ?? 64, 64);
  const measure = async () => {
    const audio = await ctx.render!(p, { mode: 'pattern', patternId, loops: 1, sampleRate: 22050, tail: 0.3, toStep });
    return { loud: measureLoudness(audio), balance: spectralBalance(audio, 80) };
  };
  checkAborted(ctx.signal);
  let m = await measure();
  const target = genre.mix.lufs;
  lines.push(`Écoute avant mastering : ${m.loud.lufs.toFixed(1)} LUFS, crête ${m.loud.truePeakDb.toFixed(1)} dBTP.`);
  // tone: tame or lift the extremes
  const lowShare = m.balance.sub + m.balance.low;
  if (lowShare > 0.72) master.eqLow = -1.5;
  else if (lowShare < 0.35) master.eqLow = 1.5;
  if (m.balance.high + m.balance.air < 0.04 && genre.id !== 'lofi') master.eqHigh = 1.5;
  else if (m.balance.high + m.balance.air > 0.3) master.eqHigh = -1;
  for (let i = 0; i < 4; i++) {
    const delta = target - m.loud.lufs;
    if (Math.abs(delta) < 0.4) break;
    master.drive = Math.round(Math.max(-20, Math.min(16, master.drive + delta * (i === 0 ? 1 : 0.85))) * 10) / 10;
    p = { ...p, master: { ...master } };
    checkAborted(ctx.signal);
    m = await measure();
  }
  lines.push(`Après : ${m.loud.lufs.toFixed(1)} LUFS (cible ${target}), crête ${m.loud.truePeakDb.toFixed(1)} dBTP, gain dans le limiteur ${master.drive >= 0 ? '+' : ''}${master.drive.toFixed(1)} dB.`);
  return { project: { ...p, master: { ...master } }, lines, lufs: m.loud.lufs };
}
