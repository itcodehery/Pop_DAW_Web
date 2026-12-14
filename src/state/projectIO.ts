import { audioEngine } from '../audio/AudioEngine';
import { downloadBlob, encodeWav, getProjectEndSeconds, renderMix } from '../audio/OfflineRenderer';
import { project } from './project.svelte';
import { collab } from './collab.svelte';
import {
  deleteProjectRecord,
  getStoredAudioKeys,
  listProjects,
  loadAudioForProject,
  loadProjectRecord,
  putAudio,
  renameProjectRecord,
  saveProjectRecord,
  type ProjectMeta,
  type SerializedProject,
  type StoredAudio,
} from './persistence';

export { listProjects, deleteProjectRecord, renameProjectRecord };
export type { ProjectMeta };

let lastSignature = '';
let autosaveTimer: number | null = null;
let saving = false;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function snapshot(): SerializedProject {
  const tracks = JSON.parse(JSON.stringify(project.tracks)) as SerializedProject['tracks'];
  for (const t of tracks) t.level = 0;
  return {
    version: 1,
    id: project.projectId,
    name: project.name,
    bpm: project.bpm,
    timeSigNumerator: project.timeSigNumerator,
    timeSigDenominator: project.timeSigDenominator,
    isLooping: project.isLooping,
    loopStart: project.loopStart,
    loopEnd: project.loopEnd,
    masterVolumeDb: project.masterVolumeDb,
    scaleRoot: project.scaleRoot,
    scaleId: project.scaleId,
    scaleHighlightEnabled: project.scaleHighlightEnabled,
    tracks,
  };
}

function usedBufferIds(tracks: SerializedProject['tracks']): string[] {
  const ids = new Set<string>();
  for (const t of tracks) for (const c of t.clips) ids.add(c.bufferId);
  return [...ids];
}

function bufferToStored(projectId: string, bufferId: string): StoredAudio | null {
  const buf = audioEngine.getBuffer(bufferId);
  if (!buf) return null;
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    channels.push(buf.getChannelData(ch).slice());
  }
  return {
    key: `${projectId}:${bufferId}`,
    projectId,
    bufferId,
    sampleRate: buf.sampleRate,
    channels,
  };
}

function storedToBuffer(item: { sampleRate: number; channels: Float32Array[] }): AudioBuffer {
  const length = item.channels[0]?.length ?? 1;
  const buf = new AudioBuffer({
    length,
    numberOfChannels: item.channels.length,
    sampleRate: item.sampleRate,
  });
  item.channels.forEach((data, ch) => buf.copyToChannel(data as Float32Array<ArrayBuffer>, ch));
  return buf;
}

function buildMeta(data: SerializedProject, createdAt: number): ProjectMeta {
  return {
    id: data.id,
    name: data.name,
    createdAt,
    updatedAt: Date.now(),
    bpm: data.bpm,
    trackCount: data.tracks.length,
    durationSec: getProjectEndSeconds(data.tracks),
    colors: data.tracks.map((t) => t.color).slice(0, 6),
  };
}

export async function saveCurrentProject(): Promise<void> {
  if (saving) return;
  saving = true;
  project.saveStatus = 'saving';
  try {
    const data = snapshot();
    const sig = JSON.stringify(data);
    const existing = await loadProjectRecord(data.id);
    const stored = await getStoredAudioKeys(data.id);
    const missing = usedBufferIds(data.tracks)
      .filter((id) => !stored.has(`${data.id}:${id}`))
      .map((id) => bufferToStored(data.id, id))
      .filter((x): x is StoredAudio => x !== null);
    await putAudio(missing);
    await saveProjectRecord(data, buildMeta(data, existing?.meta.createdAt ?? Date.now()));
    lastSignature = sig;
    project.saveStatus = 'saved';
  } catch (err) {
    console.error('Save failed', err);
    project.saveStatus = 'unsaved';
    project.showToast('Could not save project (storage unavailable?)');
  } finally {
    saving = false;
  }
}

export function startAutosave(): void {
  if (autosaveTimer !== null) return;
  autosaveTimer = window.setInterval(() => {
    if (project.view !== 'studio' || saving) return;
    if (collab.connected && !collab.isHost) return;
    const sig = JSON.stringify(snapshot());
    if (sig !== lastSignature) {
      project.saveStatus = 'unsaved';
      void saveCurrentProject();
    }
  }, 2500);
}

function applySerialized(data: SerializedProject): void {
  project.resetProject(data.name);
  project.projectId = data.id;
  project.bpm = data.bpm;
  project.timeSigNumerator = data.timeSigNumerator;
  project.timeSigDenominator = data.timeSigDenominator;
  project.isLooping = data.isLooping;
  project.loopStart = data.loopStart;
  project.loopEnd = data.loopEnd;
  project.masterVolumeDb = data.masterVolumeDb;
  project.scaleRoot = data.scaleRoot ?? 0;
  project.scaleId = data.scaleId ?? 'major';
  project.scaleHighlightEnabled = data.scaleHighlightEnabled ?? true;
  project.tracks = data.tracks;
  project.selectedTrackId = data.tracks[0]?.id ?? null;
  project.clearHistory();

  audioEngine.setBpm(data.bpm);
  audioEngine.setTimeSignature(data.timeSigNumerator);
  audioEngine.setLoop(data.isLooping, data.loopStart, data.loopEnd);
  audioEngine.setMasterVolumeDb(data.masterVolumeDb);
  audioEngine.syncTracks(project.tracks);
}

export async function openProjectById(id: string): Promise<boolean> {
  const rec = await loadProjectRecord(id);
  if (!rec) {
    project.showToast('Project not found');
    return false;
  }
  const audio = await loadAudioForProject(id);
  for (const item of audio) {
    audioEngine.registerBuffer(item.bufferId, storedToBuffer(item));
  }
  applySerialized(rec.data);
  project.view = 'studio';
  lastSignature = JSON.stringify(snapshot());
  project.saveStatus = 'saved';
  return true;
}

export function startNewProject(name = 'Untitled Song'): void {
  project.resetProject(name);
  project.view = 'studio';
  lastSignature = JSON.stringify(snapshot());
  project.saveStatus = 'saved';
}

export async function startDemoProject(): Promise<void> {
  project.resetProject('Neon Sketch (Demo)');
  project.view = 'studio';
  lastSignature = '';
  await project.loadStarterDemo();
}

export async function goToWelcome(): Promise<void> {
  if (project.isPlaying || project.isRecording) project.stop();
  if (JSON.stringify(snapshot()) !== lastSignature) {
    await saveCurrentProject();
  }
  project.view = 'welcome';
}

// ───────────── .popdaw bundle (JSON header + raw Float32 audio) ─────────────

const MAGIC = 'POPDAW01';

interface BundleAudioEntry {
  bufferId: string;
  sampleRate: number;
  channels: number;
  length: number;
  offset: number; // bytes, relative to data start
}

export function exportPopdaw(): void {
  const data = snapshot();
  const entries: BundleAudioEntry[] = [];
  const blobs: Float32Array[] = [];
  let offset = 0;

  for (const bufferId of usedBufferIds(data.tracks)) {
    const buf = audioEngine.getBuffer(bufferId);
    if (!buf) continue;
    entries.push({
      bufferId,
      sampleRate: buf.sampleRate,
      channels: buf.numberOfChannels,
      length: buf.length,
      offset,
    });
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const arr = buf.getChannelData(ch).slice();
      blobs.push(arr);
      offset += arr.byteLength;
    }
  }

  const json = new TextEncoder().encode(JSON.stringify({ project: data, audio: entries }));
  const padded = new Uint8Array(Math.ceil(json.length / 4) * 4);
  padded.set(json);
  const header = new Uint8Array(12);
  header.set(new TextEncoder().encode(MAGIC), 0);
  new DataView(header.buffer).setUint32(8, padded.length, true);

  const blob = new Blob([header, padded, ...blobs.map((b) => b as BlobPart)], {
    type: 'application/octet-stream',
  });
  downloadBlob(blob, `${safeName(project.name)}.popdaw`);
  project.showToast('Exported project bundle (.popdaw)');
}

export async function importPopdaw(file: File): Promise<boolean> {
  try {
    const ab = await file.arrayBuffer();
    const magic = new TextDecoder().decode(new Uint8Array(ab, 0, 8));
    if (magic !== MAGIC) throw new Error('Not a .popdaw file');
    const jsonLen = new DataView(ab).getUint32(8, true);
    const parsed = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 12, jsonLen))) as {
      project: SerializedProject;
      audio: BundleAudioEntry[];
    };
    const dataStart = 12 + jsonLen;

    // Fresh id so imports never overwrite an existing project
    const newId = uid('proj');
    parsed.project.id = newId;

    const stored: StoredAudio[] = [];
    let cursor = 0;
    for (const entry of parsed.audio) {
      const channels: Float32Array[] = [];
      for (let ch = 0; ch < entry.channels; ch++) {
        const byteOff = dataStart + entry.offset + ch * entry.length * 4;
        channels.push(new Float32Array(ab.slice(byteOff, byteOff + entry.length * 4)));
      }
      cursor += 1;
      stored.push({
        key: `${newId}:${entry.bufferId}`,
        projectId: newId,
        bufferId: entry.bufferId,
        sampleRate: entry.sampleRate,
        channels,
      });
    }
    void cursor;

    await putAudio(stored);
    await saveProjectRecord(parsed.project, buildMeta(parsed.project, Date.now()));
    return await openProjectById(newId);
  } catch (err) {
    console.error(err);
    project.showToast('Could not open that file — is it a .popdaw project?');
    return false;
  }
}

// ───────────── Audio export (WAV mixdown + stems) ─────────────

export interface AudioExportOptions {
  range: 'project' | 'loop';
  bitDepth: 16 | 24;
  sampleRate: 44100 | 48000;
  stems: boolean;
}

export async function exportAudio(
  opts: AudioExportOptions,
  onProgress?: (msg: string) => void,
): Promise<void> {
  const tracks = JSON.parse(JSON.stringify(project.tracks)) as typeof project.tracks;
  const projectEnd = Math.max(getProjectEndSeconds(tracks), project.barDurationSeconds);

  const startSec = opts.range === 'loop' ? project.loopStart : 0;
  const endSec = opts.range === 'loop' ? project.loopEnd : projectEnd;
  const base = safeName(project.name);

  const common = {
    bpm: project.bpm,
    masterVolumeDb: project.masterVolumeDb,
    startSec,
    endSec,
    sampleRate: opts.sampleRate,
    tailSec: opts.range === 'loop' ? 0.1 : 2.5,
  };

  onProgress?.('Rendering mixdown…');
  const mix = await renderMix(tracks, common);
  downloadBlob(encodeWav(mix, opts.bitDepth), `${base}.wav`);

  if (opts.stems) {
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      onProgress?.(`Rendering stem ${i + 1}/${tracks.length}: ${t.name}…`);
      const stem = await renderMix(tracks, { ...common, onlyTrackIds: [t.id] });
      downloadBlob(encodeWav(stem, opts.bitDepth), `${base} - ${safeName(t.name)}.wav`);
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  project.showToast(opts.stems ? 'Exported mixdown + stems' : 'Exported WAV mixdown');
}

function safeName(name: string): string {
  return name.replace(/[^\w\- ()]+/g, '').trim() || 'Pop Project';
}
