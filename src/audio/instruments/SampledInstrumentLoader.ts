import { ONLINE_INSTRUMENT_PACKS } from '../types';

const CDN_BASE = 'https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM';

// Note names matching gleitz midi-js-soundfonts (uses flats: Db, Eb, Gb, Ab, Bb)
const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Sample every minor 3rd across C2..C6 (17 compact MP3s per instrument)
// Sample every minor third from C1 (24) to C7 (96); notes down to C0 (12) and up to C8 (108) pitch-shift smoothly from the nearest anchor
const ANCHOR_PITCHES = [
  24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84, 87, 90, 93, 96,
];

function pitchToSoundfontNote(pitch: number): string {
  const octave = Math.floor(pitch / 12) - 1;
  return `${NOTE_NAMES[pitch % 12]}${octave}`;
}

export type PackLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Streams and caches real multi-sampled online instrument packs (FluidR3_GM)
 * with pitch-shifted nearest-anchor playback and automatic offline fallback.
 */
export class SampledInstrumentLoader {
  private packs = new Map<string, Map<number, AudioBuffer>>();
  private statusMap = new Map<string, PackLoadStatus>();
  private inFlight = new Map<string, Promise<boolean>>();
  private listeners = new Set<() => void>();

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  getStatus(packId: string): PackLoadStatus {
    return this.statusMap.get(packId) ?? 'idle';
  }

  async loadPack(ctx: AudioContext, packId: string): Promise<boolean> {
    if (this.statusMap.get(packId) === 'ready') return true;
    const existing = this.inFlight.get(packId);
    if (existing) return existing;

    const meta = ONLINE_INSTRUMENT_PACKS.find((p) => p.id === packId);
    if (!meta) return false;

    this.statusMap.set(packId, 'loading');
    this.notify();

    const promise = (async () => {
      const sampleMap = this.packs.get(packId) ?? new Map<number, AudioBuffer>();
      this.packs.set(packId, sampleMap);

      let loadedCount = 0;
      await Promise.all(
        ANCHOR_PITCHES.map(async (pitch) => {
          if (sampleMap.has(pitch)) {
            loadedCount++;
            return;
          }
          const noteName = pitchToSoundfontNote(pitch);
          const url = `${CDN_BASE}/${meta.soundfontName}-mp3/${noteName}.mp3`;
          try {
            const res = await fetch(url, { mode: 'cors' });
            if (!res.ok) return;
            const arr = await res.arrayBuffer();
            const buf = await ctx.decodeAudioData(arr);
            sampleMap.set(pitch, buf);
            loadedCount++;
          } catch {
            // Skip failed single note gracefully
          }
        }),
      );

      const ok = loadedCount >= 4;
      this.statusMap.set(packId, ok ? 'ready' : 'error');
      this.inFlight.delete(packId);
      this.notify();
      return ok;
    })();

    this.inFlight.set(packId, promise);
    return promise;
  }

  /**
   * Finds the nearest loaded AudioBuffer for the requested MIDI pitch
   * and returns the buffer plus the exact playbackRate to tune it.
   */
  getSampleForPitch(
    packId: string,
    targetPitch: number,
  ): { buffer: AudioBuffer; playbackRate: number } | null {
    const sampleMap = this.packs.get(packId);
    if (!sampleMap || sampleMap.size === 0) return null;

    let bestPitch = -1;
    let bestDist = Infinity;
    for (const p of sampleMap.keys()) {
      const dist = Math.abs(p - targetPitch);
      if (dist < bestDist) {
        bestDist = dist;
        bestPitch = p;
      }
    }

    const buffer = sampleMap.get(bestPitch);
    if (!buffer) return null;

    const semitoneDiff = targetPitch - bestPitch;
    const playbackRate = Math.pow(2, semitoneDiff / 12);
    return { buffer, playbackRate };
  }
}

export const sampledInstrumentLoader = new SampledInstrumentLoader();
