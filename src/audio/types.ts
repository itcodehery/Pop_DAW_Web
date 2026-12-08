export type TrackType = 'audio' | 'instrument' | 'drums';

export type SidebarTab =
  | 'add'
  | 'sounds'
  | 'instruments'
  | 'inspector'
  | 'fx'
  | 'settings';

export type BottomPanelTab = 'mixer' | 'pianoRoll';

export type TimelineTool = 'select' | 'split';

export interface AudioClip {
  id: string;
  trackId: string;
  name: string;
  bufferId: string;
  /** Position on the timeline in seconds */
  startTime: number;
  /** Offset into the source audio buffer in seconds */
  offset: number;
  /** Visible/audible clip duration on the timeline in seconds */
  duration: number;
  /** Full source buffer duration in seconds */
  sourceDuration: number;
  /** Clip gain in dB (-48 to +12) */
  gainDb: number;
  /** Playback speed multiplier (0.25 to 4.0) */
  speed: number;
  /** Fade-in duration in seconds */
  fadeIn: number;
  /** Fade-out duration in seconds */
  fadeOut: number;
  /** Whether clip playback is reversed */
  reversed: boolean;
  /** Precomputed normalized waveform peaks (0..1) */
  peaks: number[];
  color?: string;
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  color: string;
  mute: boolean;
  solo: boolean;
  armed: boolean;
  volumeDb: number;
  pan: number; // -1..1
  level: number; // 0..1 live meter
  clips: AudioClip[];
}

export interface ProjectSnapshot {
  name: string;
  bpm: number;
  timeSigNumerator: number;
  timeSigDenominator: number;
  tracks: Track[];
}

export function dbToGain(db: number): number {
  if (db <= -60) return 0;
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  if (gain <= 0.001) return -60;
  return Math.max(-60, 20 * Math.log10(gain));
}

export function extractWaveformPeaks(buffer: AudioBuffer, bucketCount = 160): number[] {
  const channelData = buffer.getChannelData(0);
  const sampleCount = channelData.length;
  if (sampleCount === 0) return new Array(bucketCount).fill(0);

  const blockSize = Math.max(1, Math.floor(sampleCount / bucketCount));
  const peaks: number[] = [];

  for (let i = 0; i < bucketCount; i++) {
    const start = i * blockSize;
    const end = Math.min(start + blockSize, sampleCount);
    let max = 0;
    for (let j = start; j < end; j++) {
      const val = Math.abs(channelData[j]);
      if (val > max) max = val;
    }
    peaks.push(Math.min(1, max));
  }
  return peaks;
}

export function createReversedBuffer(ctx: BaseAudioContext, source: AudioBuffer): AudioBuffer {
  const reversed = ctx.createBuffer(
    source.numberOfChannels,
    source.length,
    source.sampleRate,
  );
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = reversed.getChannelData(ch);
    for (let i = 0, len = srcData.length; i < len; i++) {
      dstData[i] = srcData[len - 1 - i];
    }
  }
  return reversed;
}
