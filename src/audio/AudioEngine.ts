import { Metronome } from './Metronome';
import { TrackNode } from './TrackNode';
import { instrumentEngine } from './instruments/InstrumentEngine';
import {
  createDefaultInstrument,
  createReversedBuffer,
  dbToGain,
  evaluateAutomation,
  type AudioClip,
  type InstrumentConfig,
  type Track,
} from './types';

interface ScheduledSource {
  source: AudioBufferSourceNode;
  gain: GainNode;
  clipId: string;
}

export interface EngineMeterFrame {
  positionSeconds: number;
  masterLevel: number;
  trackLevels: Record<string, number>;
}

/**
 * Native Web Audio API DAW Engine.
 * Handles master bus, per-track routing, lookahead clip & metronome scheduling,
 * loop playback, and real-time level metering.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterMuteGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterMeterData: Float32Array<ArrayBuffer> | null = null;
  private masterSmoothedLevel = 0;

  private metronome: Metronome | null = null;
  private trackNodes = new Map<string, TrackNode>();
  private buffers = new Map<string, AudioBuffer>();
  private reversedBuffers = new Map<string, AudioBuffer>();

  // Transport state
  private _isPlaying = false;
  private _positionSeconds = 0;
  private playStartContextTime = 0;
  private playStartOffsetSeconds = 0;

  private bpm = 120;
  private timeSigNumerator = 4;
  private isLooping = false;
  private loopStart = 0;
  private loopEnd = 8;
  private metronomeEnabled = false;
  private masterVolumeDb = 0;
  private masterMuted = false;

  // Scheduling
  private schedulerTimer: number | null = null;
  private readonly lookaheadSeconds = 0.12;
  private readonly scheduleIntervalMs = 25;
  private lastScheduledUntil = 0;
  private nextMetronomeBeatIndex = 0;
  private activeSources = new Set<ScheduledSource>();
  private scheduledClipIdsInCycle = new Set<string>();
  private scheduledMidiNoteKeys = new Set<string>();

  // External state getter so scheduler always sees fresh tracks/clips
  private getTracksCallback: () => Track[] = () => [];
  private onFrameCallback: ((frame: EngineMeterFrame) => void) | null = null;
  private rafId: number | null = null;

  bindState(
    getTracks: () => Track[],
    onFrame: (frame: EngineMeterFrame) => void,
  ): void {
    this.getTracksCallback = getTracks;
    this.onFrameCallback = onFrame;
    this.startMeterLoop();
  }

  /** Lazily create and unlock the AudioContext on a user gesture. */
  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.masterGain = this.ctx.createGain();
      this.masterMuteGain = this.ctx.createGain();
      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -1.0;
      this.masterLimiter.knee.value = 6;
      this.masterLimiter.ratio.value = 12;
      this.masterLimiter.attack.value = 0.003;
      this.masterLimiter.release.value = 0.12;

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;
      this.masterMeterData = new Float32Array(
        new ArrayBuffer(this.masterAnalyser.fftSize * 4),
      );

      this.masterGain.connect(this.masterMuteGain);
      this.masterMuteGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);

      this.masterGain.gain.value = dbToGain(this.masterVolumeDb);
      this.masterMuteGain.gain.value = this.masterMuted ? 0 : 1;

      this.metronome = new Metronome(this.ctx, this.masterLimiter);

      // Sync existing tracks into the newly created AudioContext
      this.syncTracks(this.getTracksCallback());
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    return this.ctx;
  }

  getContext(): AudioContext | null {
    return this.ctx;
  }

  registerBuffer(bufferId: string, buffer: AudioBuffer): void {
    this.buffers.set(bufferId, buffer);
    this.reversedBuffers.delete(bufferId);
  }

  getBuffer(bufferId: string): AudioBuffer | undefined {
    return this.buffers.get(bufferId);
  }

  async decodeAudioFile(file: File): Promise<{ bufferId: string; buffer: AudioBuffer }> {
    const ctx = await this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arrayBuffer);
    const bufferId = `buf_${crypto.randomUUID().slice(0, 8)}`;
    this.registerBuffer(bufferId, buffer);
    return { bufferId, buffer };
  }

  syncTracks(tracks: Track[]): void {
    if (!this.ctx || !this.masterGain) return;

    const validIds = new Set(tracks.map((t) => t.id));
    for (const [id, node] of this.trackNodes.entries()) {
      if (!validIds.has(id)) {
        node.dispose();
        this.trackNodes.delete(id);
      }
    }

    const anySolo = tracks.some((t) => t.solo);

    // Ensure every TrackNode exists first (so group buses are available as destinations)
    for (const track of tracks) {
      if (!this.trackNodes.has(track.id)) {
        const node = new TrackNode(track.id, this.ctx, this.masterGain);
        this.trackNodes.set(track.id, node);
      }
    }

    // Wire routing (track -> group bus or master) & update params/FX
    for (const track of tracks) {
      const node = this.trackNodes.get(track.id);
      if (!node) continue;

      const groupNode =
        track.type !== 'group' && track.groupId
          ? this.trackNodes.get(track.groupId)
          : undefined;
      node.setDestination(groupNode ? groupNode.input : this.masterGain);

      node.setVolumeDb(track.volumeDb);
      node.setPan(track.pan);
      const isChildOfSoloedGroup =
        !!track.groupId && tracks.some((g) => g.id === track.groupId && g.solo);
      const audible = anySolo
        ? (track.solo || isChildOfSoloedGroup) && !track.mute
        : !track.mute;
      node.setAudible(audible);
      node.syncEffects(track.effects ?? [], this.bpm);
    }
  }

  setBpm(bpm: number): void {
    const clamped = Math.max(30, Math.min(300, bpm));
    if (this._isPlaying) {
      // Preserve current musical position cleanly
      this._positionSeconds = this.getCurrentPositionSeconds();
      this.playStartOffsetSeconds = this._positionSeconds;
      if (this.ctx) {
        this.playStartContextTime = this.ctx.currentTime;
      }
      const beatDuration = 60 / clamped;
      this.nextMetronomeBeatIndex = Math.ceil(this._positionSeconds / beatDuration);
    }
    this.bpm = clamped;
    this.syncTracks(this.getTracksCallback());
  }

  setTimeSignature(numerator: number): void {
    this.timeSigNumerator = Math.max(1, Math.min(16, numerator));
  }

  setLoop(enabled: boolean, start: number, end: number): void {
    this.isLooping = enabled;
    this.loopStart = Math.max(0, start);
    this.loopEnd = Math.max(this.loopStart + 0.5, end);
  }

  setMetronomeEnabled(enabled: boolean): void {
    this.metronomeEnabled = enabled;
  }

  setMasterVolumeDb(db: number): void {
    this.masterVolumeDb = db;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(dbToGain(db), this.ctx.currentTime, 0.015);
    }
  }

  setMasterMute(muted: boolean): void {
    this.masterMuted = muted;
    if (this.ctx && this.masterMuteGain) {
      this.masterMuteGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.01);
    }
  }

  get isPlaying(): boolean {
    return this._isPlaying;
  }

  getCurrentPositionSeconds(): number {
    if (!this._isPlaying || !this.ctx) {
      return this._positionSeconds;
    }
    const elapsed = this.ctx.currentTime - this.playStartContextTime;
    return Math.max(0, this.playStartOffsetSeconds + elapsed);
  }

  async play(): Promise<void> {
    if (this._isPlaying) return;
    const ctx = await this.ensureContext();
    this.syncTracks(this.getTracksCallback());

    this._isPlaying = true;
    this.playStartOffsetSeconds = this._positionSeconds;
    this.playStartContextTime = ctx.currentTime;
    this.lastScheduledUntil = this._positionSeconds;
    this.scheduledClipIdsInCycle.clear();
    this.scheduledMidiNoteKeys.clear();

    const beatDuration = 60 / this.bpm;
    this.nextMetronomeBeatIndex = Math.ceil(this._positionSeconds / beatDuration - 0.0001);

    // Immediately trigger any clips that are already active at the current playhead
    this.scheduleClipsAtStart(this._positionSeconds, ctx.currentTime);
    this.schedulerTick();

    this.schedulerTimer = window.setInterval(
      () => this.schedulerTick(),
      this.scheduleIntervalMs,
    );
  }

  pause(): void {
    if (!this._isPlaying) return;
    this._positionSeconds = this.getCurrentPositionSeconds();
    this.stopPlaybackInternal();
  }

  stop(): void {
    this.stopPlaybackInternal();
    this._positionSeconds = this.isLooping ? this.loopStart : 0;
  }

  seek(seconds: number): void {
    const target = Math.max(0, seconds);
    const wasPlaying = this._isPlaying;
    if (wasPlaying) {
      this.stopPlaybackInternal();
    }
    this._positionSeconds = target;
    if (wasPlaying) {
      void this.play();
    }
  }

  private stopPlaybackInternal(): void {
    this._isPlaying = false;
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    for (const item of this.activeSources) {
      try {
        item.source.stop();
        item.source.disconnect();
        item.gain.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    this.scheduledClipIdsInCycle.clear();
    this.scheduledMidiNoteKeys.clear();
  }

  /** Trigger a live instrument note on a track (QWERTY, Piano Roll preview, or Web MIDI). */
  async triggerLiveNoteOn(
    trackId: string,
    config: InstrumentConfig,
    pitch: number,
    velocity = 0.85,
  ): Promise<void> {
    const ctx = await this.ensureContext();
    this.syncTracks(this.getTracksCallback());
    const trackNode = this.trackNodes.get(trackId);
    if (!trackNode) return;
    instrumentEngine.noteOn(trackId, ctx, trackNode.input, config, pitch, velocity);
  }

  triggerLiveNoteOff(trackId: string, pitch: number): void {
    if (!this.ctx) return;
    instrumentEngine.noteOff(trackId, this.ctx, pitch);
  }

  private schedulerTick(): void {
    if (!this._isPlaying || !this.ctx) return;

    const now = this.ctx.currentTime;
    let currentPos = this.playStartOffsetSeconds + (now - this.playStartContextTime);

    // Handle loop wraparound
    if (this.isLooping && currentPos >= this.loopEnd) {
      this.stopActiveSourcesOnly();
      this.playStartOffsetSeconds = this.loopStart;
      this.playStartContextTime = now;
      currentPos = this.loopStart;
      this.lastScheduledUntil = this.loopStart;
      this.scheduledClipIdsInCycle.clear();
      this.scheduledMidiNoteKeys.clear();

      const beatDuration = 60 / this.bpm;
      this.nextMetronomeBeatIndex = Math.ceil(this.loopStart / beatDuration - 0.0001);

      this.scheduleClipsAtStart(this.loopStart, now);
    }

    const windowEnd = currentPos + this.lookaheadSeconds;
    const effectiveEnd =
      this.isLooping && windowEnd > this.loopEnd ? this.loopEnd : windowEnd;

    // 1. Schedule metronome clicks
    if (this.metronomeEnabled && this.metronome) {
      const beatDuration = 60 / this.bpm;
      while (this.nextMetronomeBeatIndex * beatDuration < effectiveEnd) {
        const beatTimeSec = this.nextMetronomeBeatIndex * beatDuration;
        if (beatTimeSec >= currentPos - 0.01) {
          const ctxTime =
            this.playStartContextTime + (beatTimeSec - this.playStartOffsetSeconds);
          const isDownbeat =
            this.nextMetronomeBeatIndex % this.timeSigNumerator === 0;
          this.metronome.scheduleClick(Math.max(now, ctxTime), isDownbeat);
        }
        this.nextMetronomeBeatIndex++;
      }
    } else {
      const beatDuration = 60 / this.bpm;
      this.nextMetronomeBeatIndex = Math.ceil(effectiveEnd / beatDuration);
    }

    // 2. Schedule audio clips & MIDI notes starting in [lastScheduledUntil, effectiveEnd]
    const tracks = this.getTracksCallback();
    const beatDur = 60 / this.bpm;
    const anySolo = tracks.some((t) => t.solo);
    for (const track of tracks) {
      const trackNode = this.trackNodes.get(track.id);
      if (!trackNode) continue;

      // Apply live parameter automation lanes at current playhead position
      if (track.automations) {
        let fxDirty = false;
        for (const [paramId, points] of Object.entries(track.automations)) {
          const val = evaluateAutomation(points, currentPos);
          if (val === null) continue;
          if (paramId === 'volume') {
            trackNode.setVolumeDb(val);
          } else if (paramId === 'pan') {
            trackNode.setPan(val);
          } else if (paramId === 'mute') {
            const isMuted = val < 0.5;
            const audible = anySolo ? track.solo && !isMuted : !isMuted;
            trackNode.setAudible(audible);
          } else if (paramId.startsWith('inst:') && track.instrument) {
            const key = paramId.slice(5) as keyof InstrumentConfig;
            if (typeof track.instrument[key] === 'number') {
              (track.instrument as unknown as Record<string, number>)[key] = val;
            }
          } else if (paramId.startsWith('fx:')) {
            const parts = paramId.split(':');
            const fxId = parts[1];
            const key = parts[2];
            const fx = track.effects.find((e) => e.id === fxId);
            if (fx && key) {
              fx.params[key] = val;
              fxDirty = true;
            }
          }
        }
        if (fxDirty) {
          trackNode.syncEffects(track.effects, this.bpm);
        }
      }

      for (const clip of track.clips) {
        if (this.scheduledClipIdsInCycle.has(clip.id)) continue;
        if (
          clip.startTime >= this.lastScheduledUntil - 0.005 &&
          clip.startTime < effectiveEnd
        ) {
          const ctxStartTime =
            this.playStartContextTime + (clip.startTime - this.playStartOffsetSeconds);
          this.scheduleClip(clip, trackNode, Math.max(now, ctxStartTime), 0);
          this.scheduledClipIdsInCycle.add(clip.id);
        }
      }

      // Schedule MIDI clip notes
      const midiClips = track.midiClips ?? [];
      if (midiClips.length > 0) {
        const instConfig =
          track.instrument ??
          createDefaultInstrument(track.type === 'drums' ? 'drumMachine' : 'polySynth');

        for (const mClip of midiClips) {
          if (mClip.disabled) continue;
          const clipEnd = mClip.startTime + mClip.duration;
          if (clipEnd < this.lastScheduledUntil || mClip.startTime > effectiveEnd) continue;

          const clipTotalBeats = mClip.duration / beatDur;
          const cycleBeats = Math.max(
            0.5,
            mClip.loopLengthBeats ?? clipTotalBeats,
          );
          const cycleSec = cycleBeats * beatDur;
          const numCycles = Math.max(1, Math.ceil(mClip.duration / cycleSec));

          for (let cyc = 0; cyc < numCycles; cyc++) {
            const cycleStartSec = mClip.startTime + cyc * cycleSec;
            if (cycleStartSec >= clipEnd - 0.001) break;
            if (cycleStartSec + cycleSec < this.lastScheduledUntil - 0.01) continue;
            if (cycleStartSec > effectiveEnd) break;

            for (const note of mClip.notes) {
              if (note.muted) continue;
              if (note.startBeat >= cycleBeats - 0.001) continue;
              const noteStartSec = cycleStartSec + note.startBeat * beatDur;
              if (noteStartSec >= clipEnd - 0.001) continue;
              if (
                noteStartSec >= this.lastScheduledUntil - 0.005 &&
                noteStartSec < effectiveEnd
              ) {
                const key = `${mClip.id}:${cyc}:${note.id}`;
                if (this.scheduledMidiNoteKeys.has(key)) continue;
                this.scheduledMidiNoteKeys.add(key);

                const noteDurSec = Math.min(
                  note.durationBeats * beatDur,
                  clipEnd - noteStartSec,
                );
                const ctxStartTime =
                  this.playStartContextTime + (noteStartSec - this.playStartOffsetSeconds);
                instrumentEngine.scheduleNote(
                  this.ctx,
                  trackNode.input,
                  instConfig,
                  note.pitch,
                  note.velocity,
                  Math.max(now, ctxStartTime),
                  Math.max(0.04, noteDurSec),
                );
              }
            }
          }
        }
      }
    }

    this.lastScheduledUntil = effectiveEnd;
  }

  private scheduleClipsAtStart(posSec: number, ctxNow: number): void {
    const tracks = this.getTracksCallback();
    for (const track of tracks) {
      const trackNode = this.trackNodes.get(track.id);
      if (!trackNode) continue;

      for (const clip of track.clips) {
        const clipEnd = clip.startTime + clip.duration;
        if (clip.startTime <= posSec && clipEnd > posSec) {
          const intoClip = posSec - clip.startTime;
          this.scheduleClip(clip, trackNode, ctxNow, intoClip);
          this.scheduledClipIdsInCycle.add(clip.id);
        }
      }
    }
  }

  private scheduleClip(
    clip: AudioClip,
    trackNode: TrackNode,
    whenCtxTime: number,
    skipIntoClipSec: number,
  ): void {
    if (!this.ctx || clip.disabled) return;
    let buffer = this.buffers.get(clip.bufferId);
    if (!buffer) return;

    if (clip.reversed) {
      let rev = this.reversedBuffers.get(clip.bufferId);
      if (!rev) {
        rev = createReversedBuffer(this.ctx, buffer);
        this.reversedBuffers.set(clip.bufferId, rev);
      }
      buffer = rev;
    }

    const remainingDuration = clip.duration - skipIntoClipSec;
    if (remainingDuration <= 0.005) return;

    // Trim at loopEnd if looping
    let playDuration = remainingDuration;
    if (this.isLooping) {
      const clipPlayStartSec = clip.startTime + skipIntoClipSec;
      if (clipPlayStartSec < this.loopEnd && clipPlayStartSec + playDuration > this.loopEnd) {
        playDuration = this.loopEnd - clipPlayStartSec;
      }
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const speed = Math.max(0.25, Math.min(4.0, clip.speed || 1));
    source.playbackRate.value = speed;
    const totalDetune = (clip.pitchSemitones || 0) * 100 + (clip.detuneCents || 0);
    if (totalDetune !== 0) {
      source.detune.value = totalDetune;
    }

    const clipGain = this.ctx.createGain();
    const baseGain = dbToGain(clip.gainDb);
    clipGain.gain.setValueAtTime(baseGain, whenCtxTime);

    // Apply Fade In if starting near clip beginning
    if (clip.fadeIn > 0.005 && skipIntoClipSec < clip.fadeIn) {
      const fadeRemaining = clip.fadeIn - skipIntoClipSec;
      const startRatio = skipIntoClipSec / clip.fadeIn;
      clipGain.gain.setValueAtTime(Math.max(0.0001, baseGain * startRatio), whenCtxTime);
      clipGain.gain.linearRampToValueAtTime(baseGain, whenCtxTime + fadeRemaining);
    }

    // Apply Fade Out
    if (clip.fadeOut > 0.005) {
      const fadeOutStart = whenCtxTime + Math.max(0, playDuration - clip.fadeOut);
      const fadeOutEnd = whenCtxTime + playDuration;
      clipGain.gain.setValueAtTime(baseGain, fadeOutStart);
      clipGain.gain.linearRampToValueAtTime(0.0001, fadeOutEnd);
    }

    source.connect(clipGain);
    clipGain.connect(trackNode.input);

    const singleCycleSrcDur = Math.max(0.05, buffer.duration - clip.offset);
    const totalSrcNeeded = playDuration * speed;
    const isLooped =
      clip.duration * speed > singleCycleSrcDur + 0.01 ||
      skipIntoClipSec * speed >= singleCycleSrcDur;

    let bufferOffset: number;
    if (isLooped) {
      source.loop = true;
      source.loopStart = clip.offset;
      source.loopEnd = buffer.duration;
      bufferOffset = clip.offset + ((skipIntoClipSec * speed) % singleCycleSrcDur);
    } else {
      bufferOffset = clip.offset + skipIntoClipSec * speed;
      if (bufferOffset >= buffer.duration) return;
    }

    const entry: ScheduledSource = { source, gain: clipGain, clipId: clip.id };
    this.activeSources.add(entry);
    source.onended = () => {
      this.activeSources.delete(entry);
      try {
        source.disconnect();
        clipGain.disconnect();
      } catch {
        // ignore
      }
    };

    if (isLooped) {
      source.start(whenCtxTime, bufferOffset);
      source.stop(whenCtxTime + playDuration + 0.005);
    } else {
      source.start(whenCtxTime, bufferOffset, Math.min(totalSrcNeeded, buffer.duration - bufferOffset));
    }
  }

  private stopActiveSourcesOnly(): void {
    for (const item of this.activeSources) {
      try {
        item.source.stop();
        item.source.disconnect();
        item.gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
  }

  private getMasterLevel(): number {
    if (!this.masterAnalyser || !this.masterMeterData) return 0;
    this.masterAnalyser.getFloatTimeDomainData(this.masterMeterData);
    let peak = 0;
    for (let i = 0; i < this.masterMeterData.length; i++) {
      const abs = Math.abs(this.masterMeterData[i]);
      if (abs > peak) peak = abs;
    }
    const clamped = Math.min(1, peak * 1.15);
    this.masterSmoothedLevel =
      clamped > this.masterSmoothedLevel
        ? clamped
        : this.masterSmoothedLevel * 0.86 + clamped * 0.14;
    if (this.masterSmoothedLevel < 0.001) this.masterSmoothedLevel = 0;
    return this.masterSmoothedLevel;
  }

  private startMeterLoop(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      if (this.onFrameCallback) {
        const trackLevels: Record<string, number> = {};
        for (const [id, node] of this.trackNodes.entries()) {
          trackLevels[id] = node.getLevel();
        }
        this.onFrameCallback({
          positionSeconds: this.getCurrentPositionSeconds(),
          masterLevel: this.getMasterLevel(),
          trackLevels,
        });
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    this.stop();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const node of this.trackNodes.values()) {
      node.dispose();
    }
    this.trackNodes.clear();
    this.metronome?.dispose();
    void this.ctx?.close();
    this.ctx = null;
  }
}

export const audioEngine = new AudioEngine();
