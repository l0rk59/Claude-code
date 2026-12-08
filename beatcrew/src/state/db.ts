// Local storage of projects and samples (IndexedDB): works offline on the
// phone and on the PC, nothing leaves the device.

import type { AudioData, Project, SampleMeta } from '../core/types';

const DB_NAME = 'beatcrew';
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('samples')) db.createObjectStore('samples', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export interface ProjectInfo {
  id: string;
  name: string;
  genre?: string;
  bpm: number;
  updatedAt: number;
}

export interface StoredSample {
  id: string;
  meta: SampleMeta;
  sampleRate: number;
  channels: Float32Array[];
}

export const db = {
  available(): boolean {
    return typeof indexedDB !== 'undefined';
  },
  saveProject(p: Project): Promise<IDBValidKey> {
    return tx('projects', 'readwrite', (s) => s.put(p));
  },
  loadProject(id: string): Promise<Project | undefined> {
    return tx('projects', 'readonly', (s) => s.get(id) as IDBRequest<Project | undefined>);
  },
  deleteProject(id: string): Promise<undefined> {
    return tx('projects', 'readwrite', (s) => s.delete(id) as IDBRequest<undefined>);
  },
  async listProjects(): Promise<ProjectInfo[]> {
    const all = await tx('projects', 'readonly', (s) => s.getAll() as IDBRequest<Project[]>);
    return all
      .map((p) => ({ id: p.id, name: p.name, genre: p.genre, bpm: p.bpm, updatedAt: p.updatedAt }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
  saveSample(meta: SampleMeta, data: AudioData): Promise<IDBValidKey> {
    const rec: StoredSample = { id: meta.id, meta, sampleRate: data.sampleRate, channels: data.channels };
    return tx('samples', 'readwrite', (s) => s.put(rec));
  },
  loadSample(id: string): Promise<StoredSample | undefined> {
    return tx('samples', 'readonly', (s) => s.get(id) as IDBRequest<StoredSample | undefined>);
  },
  deleteSample(id: string): Promise<undefined> {
    return tx('samples', 'readwrite', (s) => s.delete(id) as IDBRequest<undefined>);
  },
};
