export type TrackType = 'audio' | 'instrument' | 'drums' | 'group';

export type SidebarTab =
  | 'add'
  | 'sounds'
  | 'instruments'
  | 'inspector'
  | 'fx'
  | 'settings';

export type BottomPanelTab = 'mixer' | 'pianoRoll';

export type TimelineTool = 'select' | 'split';

export type InstrumentType =
  | 'polySynth'
  | 'electricKeys'
  | 'drumMachine'
  | 'pluckBass'
  | 'sampledPack';

export interface OnlineInstrumentPack {
  id: string;
  soundfontName: string;
  label: string;
  category: 'Keys' | 'Guitar & Bass' | 'Orchestral' | 'Winds & Brass' | 'Mallet & Pad';
}

export const ONLINE_INSTRUMENT_PACKS: OnlineInstrumentPack[] = [
  { id: 'grand_piano', soundfontName: 'acoustic_grand_piano', label: 'Acoustic Grand Piano', category: 'Keys' },
  { id: 'rhodes_ep', soundfontName: 'electric_piano_1', label: 'Electric Piano (Rhodes)', category: 'Keys' },
  { id: 'nylon_guitar', soundfontName: 'acoustic_guitar_nylon', label: 'Acoustic Nylon Guitar', category: 'Guitar & Bass' },
  { id: 'clean_guitar', soundfontName: 'electric_guitar_clean', label: 'Clean Electric Guitar', category: 'Guitar & Bass' },
  { id: 'finger_bass', soundfontName: 'electric_bass_finger', label: 'Fingered Electric Bass', category: 'Guitar & Bass' },
  { id: 'strings', soundfontName: 'string_ensemble_1', label: 'Orchestral Strings', category: 'Orchestral' },
  { id: 'violin', soundfontName: 'violin', label: 'Solo Violin', category: 'Orchestral' },
  { id: 'tenor_sax', soundfontName: 'tenor_sax', label: 'Tenor Saxophone', category: 'Winds & Brass' },
  { id: 'trumpet', soundfontName: 'trumpet', label: 'Studio Trumpet', category: 'Winds & Brass' },
  { id: 'flute', soundfontName: 'flute', label: 'Concert Flute', category: 'Winds & Brass' },
  { id: 'marimba', soundfontName: 'marimba', label: 'Warm Marimba', category: 'Mallet & Pad' },
  { id: 'warm_pad', soundfontName: 'pad_2_warm', label: 'Analog Warm Pad', category: 'Mallet & Pad' },
];

export interface InstrumentConfig {
  type: InstrumentType;
  preset: string;
  /** Online Soundfont instrument ID when type === 'sampledPack' */
  onlinePackId?: string;
  waveform: OscillatorType;
  cutoffHz: number;
  resonance: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  detune: number;
}

export interface MidiNote {
  id: string;
  /** MIDI pitch 0..127 (60 = C4) */
  pitch: number;
  /** Beat offset relative to clip start */
  startBeat: number;
  /** Duration in beats */
  durationBeats: number;
  /** Velocity 0..1 */
  velocity: number;
  /** Muted/deactivated note (Ableton '0' key) */
  muted?: boolean;
}

export interface MidiClip {
  id: string;
  trackId: string;
  name: string;
  /** Position on the timeline in seconds */
  startTime: number;
  /** Visible/audible clip duration on the timeline in seconds */
  duration: number;
  /** Single loop cycle length in beats (Ableton clip loop length) */
  loopLengthBeats?: number;
  /** Deactivated/muted (Ableton '0' key) */
  disabled: boolean;
  notes: MidiNote[];
  color?: string;
}

export const DRUM_PADS: { pitch: number; name: string; short: string }[] = [
  { pitch: 36, name: 'Kick', short: 'KCK' },
  { pitch: 38, name: 'Snare', short: 'SNR' },
  { pitch: 39, name: 'Clap', short: 'CLP' },
  { pitch: 42, name: 'Closed Hat', short: 'CHH' },
  { pitch: 46, name: 'Open Hat', short: 'OHH' },
  { pitch: 45, name: 'Low Tom', short: 'TOM' },
  { pitch: 49, name: 'Crash', short: 'CRS' },
  { pitch: 56, name: 'Cowbell', short: 'CWB' },
];

export const INSTRUMENT_PRESETS: Record<InstrumentType, Record<string, Partial<InstrumentConfig>>> = {
  polySynth: {
    'Warm Pad': { waveform: 'sawtooth', cutoffHz: 1800, resonance: 1.5, attack: 0.14, decay: 0.3, sustain: 0.72, release: 0.55, detune: 12 },
    'Neon Lead': { waveform: 'sawtooth', cutoffHz: 4800, resonance: 3.5, attack: 0.01, decay: 0.2, sustain: 0.65, release: 0.18, detune: 8 },
    'Pluck Bell': { waveform: 'triangle', cutoffHz: 3400, resonance: 2.0, attack: 0.005, decay: 0.28, sustain: 0.12, release: 0.35, detune: 5 },
    '80s Brass': { waveform: 'sawtooth', cutoffHz: 2600, resonance: 2.2, attack: 0.06, decay: 0.25, sustain: 0.7, release: 0.25, detune: 16 },
    'Square Retro': { waveform: 'square', cutoffHz: 2400, resonance: 1.8, attack: 0.01, decay: 0.18, sustain: 0.55, release: 0.15, detune: 4 },
  },
  electricKeys: {
    'Classic Rhodes': { waveform: 'sine', cutoffHz: 3200, resonance: 0.8, attack: 0.008, decay: 0.55, sustain: 0.35, release: 0.45, detune: 4 },
    'Wurli Funk': { waveform: 'triangle', cutoffHz: 4200, resonance: 1.4, attack: 0.005, decay: 0.35, sustain: 0.28, release: 0.28, detune: 6 },
    'Lo-Fi Dusty': { waveform: 'triangle', cutoffHz: 1500, resonance: 0.9, attack: 0.015, decay: 0.45, sustain: 0.3, release: 0.4, detune: 14 },
  },
  drumMachine: {
    'Classic 909': { waveform: 'sine', cutoffHz: 9000, resonance: 1.0, attack: 0.002, decay: 0.22, sustain: 0.0, release: 0.12, detune: 0 },
    'Trap 808': { waveform: 'sine', cutoffHz: 6000, resonance: 1.5, attack: 0.002, decay: 0.48, sustain: 0.0, release: 0.25, detune: -6 },
    'Lo-Fi Dusty': { waveform: 'triangle', cutoffHz: 3600, resonance: 1.2, attack: 0.004, decay: 0.18, sustain: 0.0, release: 0.1, detune: -12 },
  },
  pluckBass: {
    'Sub 808': { waveform: 'sine', cutoffHz: 420, resonance: 1.2, attack: 0.008, decay: 0.35, sustain: 0.6, release: 0.22, detune: 0 },
    'Analog Acid': { waveform: 'sawtooth', cutoffHz: 950, resonance: 6.5, attack: 0.006, decay: 0.22, sustain: 0.35, release: 0.14, detune: 4 },
    'Funk Pluck': { waveform: 'square', cutoffHz: 1400, resonance: 2.5, attack: 0.004, decay: 0.18, sustain: 0.18, release: 0.12, detune: 3 },
  },
  sampledPack: {
    'Acoustic Grand Piano': { onlinePackId: 'grand_piano', cutoffHz: 14000, resonance: 0.7, attack: 0.005, decay: 0.3, sustain: 0.85, release: 0.35, detune: 0 },
    'Electric Piano (Rhodes)': { onlinePackId: 'rhodes_ep', cutoffHz: 12000, resonance: 0.7, attack: 0.005, decay: 0.3, sustain: 0.85, release: 0.4, detune: 0 },
    'Acoustic Nylon Guitar': { onlinePackId: 'nylon_guitar', cutoffHz: 12000, resonance: 0.7, attack: 0.005, decay: 0.3, sustain: 0.8, release: 0.3, detune: 0 },
    'Clean Electric Guitar': { onlinePackId: 'clean_guitar', cutoffHz: 12000, resonance: 0.7, attack: 0.005, decay: 0.3, sustain: 0.8, release: 0.3, detune: 0 },
    'Fingered Electric Bass': { onlinePackId: 'finger_bass', cutoffHz: 8000, resonance: 0.7, attack: 0.005, decay: 0.3, sustain: 0.8, release: 0.2, detune: 0 },
    'Orchestral Strings': { onlinePackId: 'strings', cutoffHz: 12000, resonance: 0.7, attack: 0.08, decay: 0.3, sustain: 0.9, release: 0.55, detune: 0 },
    'Solo Violin': { onlinePackId: 'violin', cutoffHz: 12000, resonance: 0.7, attack: 0.06, decay: 0.3, sustain: 0.9, release: 0.4, detune: 0 },
    'Tenor Saxophone': { onlinePackId: 'tenor_sax', cutoffHz: 12000, resonance: 0.7, attack: 0.02, decay: 0.3, sustain: 0.85, release: 0.25, detune: 0 },
    'Studio Trumpet': { onlinePackId: 'trumpet', cutoffHz: 12000, resonance: 0.7, attack: 0.02, decay: 0.3, sustain: 0.85, release: 0.22, detune: 0 },
    'Concert Flute': { onlinePackId: 'flute', cutoffHz: 12000, resonance: 0.7, attack: 0.03, decay: 0.3, sustain: 0.85, release: 0.25, detune: 0 },
    'Warm Marimba': { onlinePackId: 'marimba', cutoffHz: 12000, resonance: 0.7, attack: 0.004, decay: 0.3, sustain: 0.75, release: 0.3, detune: 0 },
    'Analog Warm Pad': { onlinePackId: 'warm_pad', cutoffHz: 10000, resonance: 0.7, attack: 0.12, decay: 0.3, sustain: 0.9, release: 0.65, detune: 0 },
  },
};

export function createDefaultInstrument(type: InstrumentType): InstrumentConfig {
  const presetNames = Object.keys(INSTRUMENT_PRESETS[type]);
  const preset = presetNames[0];
  const base = INSTRUMENT_PRESETS[type][preset];
  return {
    type,
    preset,
    onlinePackId: base.onlinePackId,
    waveform: base.waveform ?? 'sawtooth',
    cutoffHz: base.cutoffHz ?? 2400,
    resonance: base.resonance ?? 1.5,
    attack: base.attack ?? 0.01,
    decay: base.decay ?? 0.25,
    sustain: base.sustain ?? 0.6,
    release: base.release ?? 0.25,
    detune: base.detune ?? 6,
  };
}

export function midiToFreq(pitch: number): number {
  return 440 * Math.pow(2, (pitch - 69) / 12);
}

export function midiToNoteName(pitch: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const octave = Math.floor(pitch / 12) - 1;
  return `${names[pitch % 12]}${octave}`;
}

export type EffectType =
  | 'eq3'
  | 'delay'
  | 'reverb'
  | 'compressor'
  | 'filter'
  | 'overdrive';

export interface TrackEffect {
  id: string;
  type: EffectType;
  name: string;
  enabled: boolean;
  params: Record<string, number | string>;
}

export const EFFECT_LABELS: Record<EffectType, string> = {
  eq3: '3-Band EQ',
  delay: 'Stereo Delay',
  reverb: 'Reverb',
  compressor: 'Compressor',
  filter: 'Filter',
  overdrive: 'Warm Overdrive',
};

export function createDefaultEffect(type: EffectType, id: string): TrackEffect {
  switch (type) {
    case 'eq3':
      return {
        id,
        type,
        name: EFFECT_LABELS[type],
        enabled: true,
        params: { lowDb: 0, midDb: 0, highDb: 0, midFreq: 1000 },
      };
    case 'delay':
      return {
        id,
        type,
        name: EFFECT_LABELS[type],
        enabled: true,
        params: { division: '1/8', feedback: 0.35, dampHz: 4500, mix: 0.28 },
      };
    case 'reverb':
      return {
        id,
        type,
        name: EFFECT_LABELS[type],
        enabled: true,
        params: { preset: 'plate', decay: 1.8, mix: 0.28 },
      };
    case 'compressor':
      return {
        id,
        type,
        name: EFFECT_LABELS[type],
        enabled: true,
        params: { threshold: -18, ratio: 4, attack: 10, release: 150, makeupDb: 0 },
      };
    case 'filter':
      return {
        id,
        type,
        name: EFFECT_LABELS[type],
        enabled: true,
        params: { mode: 'lowpass', freq: 2400, q: 1.2 },
      };
    case 'overdrive':
      return {
        id,
        type,
        name: EFFECT_LABELS[type],
        enabled: true,
        params: { drive: 0.35, toneHz: 4200, mix: 0.4 },
      };
  }
}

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
  /** Pitch transpose in semitones (-24 to +24) */
  pitchSemitones: number;
  /** Fine detune in cents (-50 to +50) */
  detuneCents: number;
  /** Playback speed multiplier (0.25 to 4.0) */
  speed: number;
  /** Fade-in duration in seconds */
  fadeIn: number;
  /** Fade-out duration in seconds */
  fadeOut: number;
  /** Whether clip playback is reversed */
  reversed: boolean;
  /** Whether clip is deactivated/muted (Ableton '0' key) */
  disabled: boolean;
  /** Whether clip stretches & locks to project BPM changes (Ableton Warp) */
  warpEnabled: boolean;
  /** Precomputed normalized waveform peaks (0..1) */
  peaks: number[];
  color?: string;
}

export interface AutomationPoint {
  id: string;
  timeSec: number;
  /** Real parameter value in [param.min, param.max] */
  value: number;
}

export interface AutomatableParam {
  id: string;
  label: string;
  min: number;
  max: number;
  defaultValue: number;
  format: (v: number) => string;
}

export function getTrackAutomatableParams(track: Track): AutomatableParam[] {
  const params: AutomatableParam[] = [
    {
      id: 'volume',
      label: 'Volume',
      min: -60,
      max: 6,
      defaultValue: track.volumeDb,
      format: (v) => (v <= -59.5 ? '-∞' : `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`),
    },
    {
      id: 'pan',
      label: 'Pan',
      min: -1,
      max: 1,
      defaultValue: track.pan,
      format: (v) =>
        Math.abs(v) < 0.03 ? 'C' : v < 0 ? `${Math.round(-v * 100)}L` : `${Math.round(v * 100)}R`,
    },
    {
      id: 'mute',
      label: 'Track On/Off',
      min: 0,
      max: 1,
      defaultValue: track.mute ? 0 : 1,
      format: (v) => (v >= 0.5 ? 'On' : 'Muted'),
    },
  ];

  // Instrument parameters
  if (track.instrument) {
    const inst = track.instrument;
    params.push(
      {
        id: 'inst:cutoffHz',
        label: 'Synth: Cutoff',
        min: 100,
        max: 14000,
        defaultValue: inst.cutoffHz,
        format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`),
      },
      {
        id: 'inst:resonance',
        label: 'Synth: Reso',
        min: 0.5,
        max: 12,
        defaultValue: inst.resonance,
        format: (v) => `Q ${v.toFixed(1)}`,
      },
      {
        id: 'inst:attack',
        label: 'Synth: Attack',
        min: 0.002,
        max: 0.8,
        defaultValue: inst.attack,
        format: (v) => `${Math.round(v * 1000)} ms`,
      },
      {
        id: 'inst:decay',
        label: 'Synth: Decay',
        min: 0.04,
        max: 1.5,
        defaultValue: inst.decay,
        format: (v) => `${v.toFixed(2)} s`,
      },
      {
        id: 'inst:release',
        label: 'Synth: Release',
        min: 0.03,
        max: 1.8,
        defaultValue: inst.release,
        format: (v) => `${v.toFixed(2)} s`,
      },
      {
        id: 'inst:detune',
        label: 'Synth: Detune',
        min: -24,
        max: 30,
        defaultValue: inst.detune,
        format: (v) => `${Math.round(v)} ct`,
      },
    );
  }

  // Every numeric parameter on every effect in the track's FX rack
  const fxRanges: Record<string, { label: string; min: number; max: number; fmt: (v: number) => string }> = {
    lowDb: { label: 'Low', min: -12, max: 12, fmt: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB` },
    midDb: { label: 'Mid', min: -12, max: 12, fmt: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB` },
    highDb: { label: 'High', min: -12, max: 12, fmt: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB` },
    midFreq: { label: 'Mid Freq', min: 200, max: 6000, fmt: (v) => `${Math.round(v)} Hz` },
    feedback: { label: 'Feedback', min: 0, max: 0.85, fmt: (v) => `${Math.round(v * 100)}%` },
    dampHz: { label: 'Damp', min: 600, max: 14000, fmt: (v) => `${Math.round(v)} Hz` },
    mix: { label: 'Mix', min: 0, max: 1, fmt: (v) => `${Math.round(v * 100)}%` },
    decay: { label: 'Decay', min: 0.3, max: 5, fmt: (v) => `${v.toFixed(1)} s` },
    threshold: { label: 'Thresh', min: -50, max: 0, fmt: (v) => `${v.toFixed(0)} dB` },
    ratio: { label: 'Ratio', min: 1, max: 20, fmt: (v) => `${v.toFixed(1)}:1` },
    attack: { label: 'Attack', min: 1, max: 200, fmt: (v) => `${Math.round(v)} ms` },
    release: { label: 'Release', min: 20, max: 900, fmt: (v) => `${Math.round(v)} ms` },
    makeupDb: { label: 'Makeup', min: -6, max: 18, fmt: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB` },
    freq: { label: 'Cutoff', min: 60, max: 16000, fmt: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`) },
    q: { label: 'Reso', min: 0.5, max: 14, fmt: (v) => `Q ${v.toFixed(1)}` },
    drive: { label: 'Drive', min: 0, max: 1, fmt: (v) => `${Math.round(v * 100)}%` },
    toneHz: { label: 'Tone', min: 800, max: 14000, fmt: (v) => `${(v / 1000).toFixed(1)} kHz` },
  };

  for (const fx of track.effects ?? []) {
    for (const [key, val] of Object.entries(fx.params)) {
      if (typeof val !== 'number') continue;
      const meta = fxRanges[key];
      if (!meta) continue;
      params.push({
        id: `fx:${fx.id}:${key}`,
        label: `${fx.name}: ${meta.label}`,
        min: meta.min,
        max: meta.max,
        defaultValue: val,
        format: meta.fmt,
      });
    }
  }

  return params;
}

export function evaluateAutomation(
  points: AutomationPoint[] | undefined,
  timeSec: number,
): number | null {
  if (!points || points.length === 0) return null;
  if (points.length === 1) return points[0].value;
  if (timeSec <= points[0].timeSec) return points[0].value;
  const last = points[points.length - 1];
  if (timeSec >= last.timeSec) return last.value;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const span = b.timeSec - a.timeSec;
      if (span <= 0.0001) return b.value;
      const t = (timeSec - a.timeSec) / span;
      return a.value + (b.value - a.value) * t;
    }
  }
  return last.value;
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
  height?: number; // individual lane height in px (default 68)
  clips: AudioClip[];
  midiClips: MidiClip[];
  effects: TrackEffect[];
  instrument?: InstrumentConfig;
  /** Parent group track ID when this track is routed into a Group bus */
  groupId?: string;
  /** Fold state when type === 'group' */
  collapsed?: boolean;
  /** Per-parameter automation breakpoint curves */
  automations?: Record<string, AutomationPoint[]>;
  /** Currently selected automation parameter shown in Automation Mode */
  activeAutomationParam?: string;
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

/**
 * Computes the peak amplitude of an AudioBuffer within an optional [offset, offset + length] range
 * and returns the gain in dB needed to normalize to targetDb (default -0.3 dBFS).
 */
export function computeNormalizeGainDb(
  buffer: AudioBuffer,
  offsetSec = 0,
  lengthSec?: number,
  targetDb = -0.3,
): number {
  const sr = buffer.sampleRate;
  const startSample = Math.max(0, Math.floor(offsetSec * sr));
  const endSample = Math.min(
    buffer.length,
    lengthSec !== undefined ? Math.ceil((offsetSec + lengthSec) * sr) : buffer.length,
  );

  let peak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = startSample; i < endSample; i++) {
      const abs = Math.abs(data[i]);
      if (abs > peak) peak = abs;
    }
  }

  if (peak <= 0.0001) return 0;
  const currentDb = 20 * Math.log10(peak);
  const delta = targetDb - currentDb;
  return Math.max(-24, Math.min(24, Math.round(delta * 10) / 10));
}
