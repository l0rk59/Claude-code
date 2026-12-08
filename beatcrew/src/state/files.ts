// Exports (WAV, stems, MIDI, project file) and imports.

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { AudioData, Project, SampleMeta } from '../core/types';
import { normalizeProject } from '../core/project';
import { keyShort } from '../core/theory';
import type { PlayMode } from '../core/timeline';
import { decodeWav, encodeWav, type WavInfo } from '../audio/dsp/wav';
import { projectToMidi } from '../audio/midi';
import { renderProject, renderStems } from '../audio/engine/render';
import { samples } from '../audio/samples';
import { decodeAudioFile } from '../audio/io';
import { saveFile } from '../platform';

export function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'beat';
}

export function baseName(p: Project): string {
  return safeName(`${p.name} - ${Math.round(p.bpm)}bpm - ${keyShort(p.key)}`);
}

/**
 * What every exported file says about itself: its title, and that it was
 * made with AI agents (machine-readable marking of generated content).
 */
export function wavInfo(p: Project, part?: string): WavInfo {
  return {
    title: part ? `${p.name} — ${part}` : p.name,
    genre: p.genre,
    software: 'BeatCrew',
    comment: 'Créé avec BeatCrew : composition générée avec l’assistance d’agents d’IA (AI-generated content), puis éditable par l’utilisateur.',
    date: new Date(p.updatedAt || Date.now()).toISOString().slice(0, 10),
  };
}

export async function exportWav(p: Project, mode: PlayMode, patternId?: string, bits: 16 | 24 = 24): Promise<string | null> {
  const audio = await renderProject(p, { mode, patternId, loops: mode === 'pattern' ? 2 : 1, sampleRate: 44100, tail: 2 });
  return saveFile(`${baseName(p)}${mode === 'pattern' ? ' (boucle)' : ''}.wav`, encodeWav(audio, bits, wavInfo(p)), 'audio/wav');
}

export async function exportStems(p: Project, mode: PlayMode, patternId: string | undefined, onProgress?: (done: number, total: number) => void): Promise<string | null> {
  const stems = await renderStems(p, { mode, patternId, loops: mode === 'pattern' ? 2 : 1, sampleRate: 44100, tail: 2 }, onProgress);
  const files: Record<string, Uint8Array> = {};
  stems.forEach((s, i) => {
    files[`${String(i + 1).padStart(2, '0')} ${safeName(s.track.name)}.wav`] = encodeWav(s.audio, 24, wavInfo(p, s.track.name));
  });
  const zip = zipSync(files, { level: 0 });
  return saveFile(`${baseName(p)} (stems).zip`, zip, 'application/zip');
}

export async function exportMidi(p: Project, mode: PlayMode, patternId?: string): Promise<string | null> {
  return saveFile(`${baseName(p)}.mid`, projectToMidi(p, mode, patternId), 'audio/midi');
}

/** A .beatcrew file: the project and every sample of its library, zipped. */
export function packProject(p: Project): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const ids = new Set([...(p.library ?? []), ...p.tracks.map((t) => t.sampleId).filter((x): x is string => !!x)]);
  const metas: SampleMeta[] = [];
  for (const id of ids) {
    const e = samples.get(id);
    if (!e) continue;
    files[`samples/${id}.wav`] = encodeWav(e.data, 24);
    metas.push(e.meta);
  }
  files['project.json'] = strToU8(JSON.stringify({ app: 'BeatCrew', format: 1, project: p, samples: metas }));
  return zipSync(files, { level: 6 });
}

export async function exportProjectFile(p: Project): Promise<string | null> {
  return saveFile(`${safeName(p.name)}.beatcrew`, packProject(p), 'application/zip');
}

export interface UnpackedProject {
  project: Project;
  samples: Array<{ meta: SampleMeta; data: AudioData }>;
}

export function unpackProject(bytes: Uint8Array): UnpackedProject {
  const files = unzipSync(bytes);
  const json = files['project.json'];
  if (!json) throw new Error('Ce fichier n’est pas un projet BeatCrew.');
  const doc = JSON.parse(strFromU8(json)) as { project: unknown; samples?: SampleMeta[] };
  const project = normalizeProject(doc.project);
  const out: UnpackedProject['samples'] = [];
  for (const meta of doc.samples ?? []) {
    const wav = files[`samples/${meta.id}.wav`];
    const data = wav ? decodeWav(wav) : null;
    if (data) out.push({ meta, data });
  }
  return { project, samples: out };
}

/** Imports audio files into the sample library. */
export async function importAudio(files: File[]): Promise<SampleMeta[]> {
  const out: SampleMeta[] = [];
  for (const f of files) {
    const data = await decodeAudioFile(f);
    out.push(samples.add(data, { name: f.name.replace(/\.[^.]+$/, ''), source: 'import' }));
  }
  return out;
}
