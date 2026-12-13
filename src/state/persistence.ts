import type { Track } from '../audio/types';

export interface SerializedProject {
  version: 1;
  id: string;
  name: string;
  bpm: number;
  timeSigNumerator: number;
  timeSigDenominator: number;
  isLooping: boolean;
  loopStart: number;
  loopEnd: number;
  masterVolumeDb: number;
  scaleRoot?: number;
  scaleId?: string;
  scaleHighlightEnabled?: boolean;
  tracks: Track[];
}

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  bpm: number;
  trackCount: number;
  durationSec: number;
  colors: string[];
}

export interface StoredAudio {
  key: string; // `${projectId}:${bufferId}`
  projectId: string;
  bufferId: string;
  sampleRate: number;
  channels: Float32Array[];
}

interface StoredProject {
  id: string;
  meta: ProjectMeta;
  data: SerializedProject;
}

const DB_NAME = 'pop-daw-web';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('audio')) {
        const store = db.createObjectStore('audio', { keyPath: 'key' });
        store.createIndex('projectId', 'projectId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function listProjects(): Promise<ProjectMeta[]> {
  const db = await openDb();
  const tx = db.transaction('projects', 'readonly');
  const all = (await reqToPromise(tx.objectStore('projects').getAll())) as StoredProject[];
  return all.map((p) => p.meta).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProjectRecord(
  data: SerializedProject,
  meta: ProjectMeta,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('projects', 'readwrite');
  tx.objectStore('projects').put({ id: data.id, meta, data } satisfies StoredProject);
  await txDone(tx);
}

export async function loadProjectRecord(id: string): Promise<StoredProject | null> {
  const db = await openDb();
  const tx = db.transaction('projects', 'readonly');
  const rec = (await reqToPromise(tx.objectStore('projects').get(id))) as
    | StoredProject
    | undefined;
  return rec ?? null;
}

export async function deleteProjectRecord(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['projects', 'audio'], 'readwrite');
  tx.objectStore('projects').delete(id);
  const idx = tx.objectStore('audio').index('projectId');
  const keys = (await reqToPromise(idx.getAllKeys(id))) as IDBValidKey[];
  for (const k of keys) tx.objectStore('audio').delete(k);
  await txDone(tx);
}

export async function renameProjectRecord(id: string, name: string): Promise<void> {
  const rec = await loadProjectRecord(id);
  if (!rec) return;
  rec.data.name = name;
  rec.meta.name = name;
  rec.meta.updatedAt = Date.now();
  await saveProjectRecord(rec.data, rec.meta);
}

export async function getStoredAudioKeys(projectId: string): Promise<Set<string>> {
  const db = await openDb();
  const tx = db.transaction('audio', 'readonly');
  const keys = (await reqToPromise(
    tx.objectStore('audio').index('projectId').getAllKeys(projectId),
  )) as string[];
  return new Set(keys);
}

export async function putAudio(items: StoredAudio[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDb();
  const tx = db.transaction('audio', 'readwrite');
  for (const item of items) tx.objectStore('audio').put(item);
  await txDone(tx);
}

export async function loadAudioForProject(projectId: string): Promise<StoredAudio[]> {
  const db = await openDb();
  const tx = db.transaction('audio', 'readonly');
  return (await reqToPromise(
    tx.objectStore('audio').index('projectId').getAll(projectId),
  )) as StoredAudio[];
}
