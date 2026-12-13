import { audioEngine } from './AudioEngine';
import { TrackNode } from './TrackNode';
import { instrumentEngine } from './instruments/InstrumentEngine';
import {
  createDefaultInstrument,
  createReversedBuffer,
  dbToGain,
  type AudioClip,
  type Track,
} from './types';

export interface RenderOptions {
  bpm: number;
  masterVolumeDb: number;
  /** Project time (seconds) where the bounce starts */
  startSec: number;
  /** Project time (seconds) where the bounce ends (before tail) */
  endSec: number;
  sampleRate?: number;
  /** Seconds of reverb/delay tail appended after endSec */
  tailSec?: number;
  /** When provided, only these tracks are audible (used for stem export) */
  onlyTrackIds?: string[];
}

const PRE_ROLL = 0.3;

export function getProjectEndSeconds(tracks: Track[]): number {
  let end = 0;
  for (const t of tracks) {
    for (const c of t.clips) end = Math.max(end, c.startTime + c.duration);
    for (const m of t.midiClips) end = Math.max(end, m.startTime + m.duration);
  }
  return end;
}

/**
 * Faithful offline bounce of the whole project (audio clips, MIDI instruments,
 * per-track FX, volume/pan/mute/solo, master limiter) using OfflineAudioContext.
 */
export async function renderMix(tracks: Track[], opts: RenderOptions): Promise<AudioBuffer> {
  const sampleRate = opts.sampleRate ?? 44100;
  const tail = opts.tailSec ?? 2.0;
  const span = Math.max(0.25, opts.endSec - opts.startSec);
  const totalSec = PRE_ROLL + span + tail;
  const frames = Math.ceil(totalSec * sampleRate);

  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const beatDur = 60 / opts.bpm;

  // Master chain mirrors the live engine
  const master = ctx.createGain();
  master.gain.value = dbToGain(opts.masterVolumeDb);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.0;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.12;
  master.connect(limiter);
  limiter.connect(ctx.destination);

  const anySolo = tracks.some((t) => t.solo);
  const reversedCache = new Map<string, AudioBuffer>();
  const offsetT = (projectSec: number) => projectSec - opts.startSec + PRE_ROLL;

  // First instantiate all group bus nodes so child tracks can route into them
  const groupNodes = new Map<string, TrackNode>();
  for (const track of tracks) {
    if (track.type !== 'group') continue;
    const audible = opts.onlyTrackIds
      ? opts.onlyTrackIds.includes(track.id)
      : anySolo
        ? track.solo && !track.mute
        : !track.mute;
    const gNode = new TrackNode(track.id, ctx, master);
    gNode.setVolumeDb(track.volumeDb);
    gNode.setPan(track.pan);
    gNode.setAudible(audible);
    gNode.syncEffects(track.effects ?? [], opts.bpm);
    groupNodes.set(track.id, gNode);
  }

  for (const track of tracks) {
    if (track.type === 'group') continue;
    const isChildOfSoloedGroup =
      !!track.groupId && tracks.some((g) => g.id === track.groupId && g.solo);
    const audible = opts.onlyTrackIds
      ? opts.onlyTrackIds.includes(track.id) ||
        (!!track.groupId && opts.onlyTrackIds.includes(track.groupId))
      : anySolo
        ? (track.solo || isChildOfSoloedGroup) && !track.mute
        : !track.mute;
    if (!audible) continue;

    const parentGroup = track.groupId ? groupNodes.get(track.groupId) : undefined;
    const node = new TrackNode(track.id, ctx, parentGroup ? parentGroup.input : master);
    node.setVolumeDb(track.volumeDb);
    node.setPan(track.pan);
    node.setAudible(true);
    node.syncEffects(track.effects ?? [], opts.bpm);

    // Audio clips
    for (const clip of track.clips) {
      if (clip.disabled) continue;
      scheduleAudioClip(ctx, clip, node.input, opts, reversedCache, offsetT);
    }

    // MIDI clips (with Ableton-style loop cycles)
    const inst =
      track.instrument ??
      createDefaultInstrument(track.type === 'drums' ? 'drumMachine' : 'polySynth');
    for (const mClip of track.midiClips ?? []) {
      if (mClip.disabled) continue;
      const clipEnd = mClip.startTime + mClip.duration;
      if (clipEnd <= opts.startSec || mClip.startTime >= opts.endSec) continue;

      const cycleBeats = Math.max(0.5, mClip.loopLengthBeats ?? mClip.duration / beatDur);
      const cycleSec = cycleBeats * beatDur;
      const numCycles = Math.max(1, Math.ceil(mClip.duration / cycleSec));

      for (let cyc = 0; cyc < numCycles; cyc++) {
        const cycleStart = mClip.startTime + cyc * cycleSec;
        if (cycleStart >= clipEnd - 0.001) break;
        for (const note of mClip.notes) {
          if (note.muted || note.startBeat >= cycleBeats - 0.001) continue;
          const noteStart = cycleStart + note.startBeat * beatDur;
          if (noteStart >= clipEnd - 0.001) continue;
          if (noteStart < opts.startSec || noteStart >= opts.endSec) continue;
          const dur = Math.max(0.04, Math.min(note.durationBeats * beatDur, clipEnd - noteStart));
          instrumentEngine.scheduleNote(
            ctx,
            node.input,
            inst,
            note.pitch,
            note.velocity,
            offsetT(noteStart),
            dur,
          );
        }
      }
    }
  }

  const rendered = await ctx.startRendering();

  // Trim the pre-roll off the front
  const skip = Math.floor(PRE_ROLL * sampleRate);
  const outLen = Math.max(1, rendered.length - skip);
  const out = new AudioBuffer({
    length: outLen,
    numberOfChannels: rendered.numberOfChannels,
    sampleRate,
  });
  for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
    out.copyToChannel(rendered.getChannelData(ch).subarray(skip), ch);
  }
  return out;
}

function scheduleAudioClip(
  ctx: OfflineAudioContext,
  clip: AudioClip,
  destination: AudioNode,
  opts: RenderOptions,
  reversedCache: Map<string, AudioBuffer>,
  offsetT: (t: number) => number,
): void {
  let buffer = audioEngine.getBuffer(clip.bufferId);
  if (!buffer) return;

  const clipEnd = clip.startTime + clip.duration;
  if (clipEnd <= opts.startSec || clip.startTime >= opts.endSec) return;

  if (clip.reversed) {
    let rev = reversedCache.get(clip.bufferId);
    if (!rev) {
      rev = createReversedBuffer(ctx, buffer);
      reversedCache.set(clip.bufferId, rev);
    }
    buffer = rev;
  }

  const speed = Math.max(0.25, Math.min(4, clip.speed || 1));
  const playFrom = Math.max(clip.startTime, opts.startSec);
  const playTo = Math.min(clipEnd, opts.endSec);
  const skipInto = playFrom - clip.startTime;
  const playDuration = playTo - playFrom;
  if (playDuration <= 0.005) return;

  const when = offsetT(playFrom);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = speed;
  const detune = (clip.pitchSemitones || 0) * 100 + (clip.detuneCents || 0);
  if (detune !== 0) source.detune.value = detune;

  const gain = ctx.createGain();
  const base = dbToGain(clip.gainDb);
  gain.gain.setValueAtTime(base, when);

  if (clip.fadeIn > 0.005 && skipInto < clip.fadeIn) {
    const startRatio = skipInto / clip.fadeIn;
    gain.gain.setValueAtTime(Math.max(0.0001, base * startRatio), when);
    gain.gain.linearRampToValueAtTime(base, when + (clip.fadeIn - skipInto));
  }
  if (clip.fadeOut > 0.005 && clipEnd <= opts.endSec + 0.001) {
    const fadeStart = when + Math.max(0, playDuration - clip.fadeOut);
    gain.gain.setValueAtTime(base, fadeStart);
    gain.gain.linearRampToValueAtTime(0.0001, when + playDuration);
  }

  source.connect(gain);
  gain.connect(destination);

  const cycleSrc = Math.max(0.05, buffer.duration - clip.offset);
  const looped = clip.duration * speed > cycleSrc + 0.01 || skipInto * speed >= cycleSrc;
  if (looped) {
    source.loop = true;
    source.loopStart = clip.offset;
    source.loopEnd = buffer.duration;
    source.start(when, clip.offset + ((skipInto * speed) % cycleSrc));
    source.stop(when + playDuration + 0.005);
  } else {
    const offset = clip.offset + skipInto * speed;
    if (offset >= buffer.duration) return;
    source.start(when, offset, Math.min(playDuration * speed, buffer.duration - offset));
  }
}

/** Encode an AudioBuffer to an interleaved PCM WAV (16 or 24-bit). */
export function encodeWav(buffer: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  const bytes = bitDepth / 8;
  const dataSize = length * channels * bytes;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * bytes, true);
  view.setUint16(32, channels * bytes, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const data: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) data.push(buffer.getChannelData(ch));

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < channels; ch++) {
      const s = Math.max(-1, Math.min(1, data[ch][i]));
      if (bitDepth === 16) {
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      } else {
        const v = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
        view.setUint8(offset, v & 0xff);
        view.setUint8(offset + 1, (v >> 8) & 0xff);
        view.setUint8(offset + 2, (v >> 16) & 0xff);
        offset += 3;
      }
    }
  }

  return new Blob([ab], { type: 'audio/wav' });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
