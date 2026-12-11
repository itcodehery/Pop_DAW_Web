import { extractWaveformPeaks, midiToFreq } from './types';

export type SampleGenre = 'Lo-Fi' | 'Trap' | 'House' | 'Indie Pop';
export type SampleCategory = 'Drums' | 'Chords' | 'Bass' | 'Melody' | 'FX';

export interface SampleLoopItem {
  id: string;
  name: string;
  pack: SampleGenre;
  category: SampleCategory;
  bars: number;
  color: string;
}

export const SAMPLE_LIBRARY: SampleLoopItem[] = [
  // Lo-Fi Chill
  { id: 'lofi_drums', name: 'Dusty Boom-Bap', pack: 'Lo-Fi', category: 'Drums', bars: 2, color: '#c9a8ff' },
  { id: 'lofi_chords', name: 'Vinyl Rhodes Chords', pack: 'Lo-Fi', category: 'Chords', bars: 4, color: '#c9a8ff' },
  { id: 'lofi_bass', name: 'Warm Lo-Fi Sub', pack: 'Lo-Fi', category: 'Bass', bars: 2, color: '#c9a8ff' },
  { id: 'lofi_vinyl', name: 'Rain & Vinyl Texture', pack: 'Lo-Fi', category: 'FX', bars: 2, color: '#c9a8ff' },

  // Trap / 808 Essentials
  { id: 'trap_drums', name: '808 Trap Beat', pack: 'Trap', category: 'Drums', bars: 2, color: '#ff9fb2' },
  { id: 'trap_hats', name: 'Rolling Hi-Hat Pattern', pack: 'Trap', category: 'Drums', bars: 2, color: '#ff9fb2' },
  { id: 'trap_808', name: 'Deep 808 Slide Bass', pack: 'Trap', category: 'Bass', bars: 2, color: '#ff9fb2' },
  { id: 'trap_bells', name: 'Dark Pluck Bells', pack: 'Trap', category: 'Melody', bars: 2, color: '#ff9fb2' },

  // House & Electronic
  { id: 'house_drums', name: 'Four-on-the-Floor', pack: 'House', category: 'Drums', bars: 2, color: '#a5c0ff' },
  { id: 'house_stabs', name: 'Deep House Stabs', pack: 'House', category: 'Chords', bars: 2, color: '#a5c0ff' },
  { id: 'house_bass', name: 'Acid 303 Bassline', pack: 'House', category: 'Bass', bars: 2, color: '#a5c0ff' },
  { id: 'house_riser', name: 'White Noise Riser', pack: 'House', category: 'FX', bars: 2, color: '#a5c0ff' },

  // Indie Pop
  { id: 'pop_drums', name: 'Organic Pop Groove', pack: 'Indie Pop', category: 'Drums', bars: 2, color: '#a8e6c1' },
  { id: 'pop_pad', name: 'Dreamy Synth Pad', pack: 'Indie Pop', category: 'Chords', bars: 4, color: '#a8e6c1' },
  { id: 'pop_bass', name: 'Funky Pluck Bass', pack: 'Indie Pop', category: 'Bass', bars: 2, color: '#a8e6c1' },
  { id: 'pop_arp', name: 'Sparkle Synth Arp', pack: 'Indie Pop', category: 'Melody', bars: 2, color: '#a8e6c1' },
];

const renderCache = new Map<string, { buffer: AudioBuffer; peaks: number[] }>();

/**
 * Renders any built-in sample pack loop at the exact project BPM using OfflineAudioContext.
 * Results are cached per (sampleId, bpm) for instant preview & timeline drop.
 */
export async function renderSampleLoop(
  sampleId: string,
  bpm: number,
): Promise<{ buffer: AudioBuffer; peaks: number[]; item: SampleLoopItem } | null> {
  const item = SAMPLE_LIBRARY.find((s) => s.id === sampleId);
  if (!item) return null;

  const roundedBpm = Math.round(bpm);
  const cacheKey = `${sampleId}_${roundedBpm}`;
  const cached = renderCache.get(cacheKey);
  if (cached) {
    return { ...cached, item };
  }

  const sampleRate = 44100;
  const beatDur = 60 / roundedBpm;
  const duration = item.bars * 4 * beatDur;
  const frames = Math.ceil(duration * sampleRate);
  const ctx = new OfflineAudioContext(2, frames, sampleRate);

  const noiseBuf = createNoise(ctx, sampleRate);

  switch (sampleId) {
    case 'lofi_drums':
      synthDrums(ctx, noiseBuf, beatDur, item.bars, 'lofi');
      break;
    case 'trap_drums':
      synthDrums(ctx, noiseBuf, beatDur, item.bars, 'trap');
      break;
    case 'trap_hats':
      synthTrapHats(ctx, noiseBuf, beatDur, item.bars);
      break;
    case 'house_drums':
      synthDrums(ctx, noiseBuf, beatDur, item.bars, 'house');
      break;
    case 'pop_drums':
      synthDrums(ctx, noiseBuf, beatDur, item.bars, 'pop');
      break;
    case 'lofi_chords':
      synthChords(ctx, beatDur, [
        [57, 60, 64, 67],
        [53, 57, 60, 64],
        [60, 64, 67, 71],
        [55, 59, 62, 64],
      ], 1400, 'triangle');
      break;
    case 'house_stabs':
      synthHouseStabs(ctx, beatDur, item.bars);
      break;
    case 'pop_pad':
      synthChords(ctx, beatDur, [
        [60, 64, 67, 71],
        [55, 59, 62, 67],
        [57, 60, 64, 69],
        [53, 57, 60, 64],
      ], 2600, 'sawtooth');
      break;
    case 'lofi_bass':
      synthBass(ctx, beatDur, [45, 45, 41, 43], 'sine', 300);
      break;
    case 'trap_808':
      synth808Bass(ctx, beatDur, item.bars);
      break;
    case 'house_bass':
      synthBass(ctx, beatDur, [45, 48, 43, 45, 41, 45, 43, 40], 'sawtooth', 780);
      break;
    case 'pop_bass':
      synthBass(ctx, beatDur, [48, 48, 43, 45, 41, 41, 43, 45], 'square', 920);
      break;
    case 'trap_bells':
      synthArp(ctx, beatDur, [72, 75, 79, 75, 72, 70, 74, 79], 'sine', 4200, 0.45);
      break;
    case 'pop_arp':
      synthArp(ctx, beatDur, [60, 64, 67, 71, 72, 71, 67, 64], 'triangle', 3800, 0.25);
      break;
    case 'lofi_vinyl':
      synthVinylTexture(ctx, noiseBuf, duration);
      break;
    case 'house_riser':
      synthRiser(ctx, noiseBuf, duration);
      break;
  }

  const buffer = await ctx.startRendering();
  const peaks = extractWaveformPeaks(buffer, 140);
  renderCache.set(cacheKey, { buffer, peaks });
  return { buffer, peaks, item };
}

function createNoise(ctx: OfflineAudioContext, sampleRate: number): AudioBuffer {
  const buf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function synthDrums(
  ctx: OfflineAudioContext,
  noiseBuf: AudioBuffer,
  beatDur: number,
  bars: number,
  style: 'lofi' | 'trap' | 'house' | 'pop',
): void {
  const master = ctx.createBiquadFilter();
  master.type = 'lowpass';
  master.frequency.value = style === 'lofi' ? 4200 : 16000;
  master.connect(ctx.destination);

  const totalSteps = bars * 16;
  const stepDur = beatDur * 0.25;

  for (let s = 0; s < totalSteps; s++) {
    const t = s * stepDur;
    const stepInBar = s % 16;

    const kickSteps =
      style === 'house'
        ? [0, 4, 8, 12]
        : style === 'trap'
          ? [0, 6, 10]
          : style === 'lofi'
            ? [0, 7, 10]
            : [0, 8, 10];

    const snareSteps =
      style === 'trap' ? [8] : [4, 12];

    if (kickSteps.includes(stepInBar)) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(style === 'trap' ? 130 : 155, t);
      osc.frequency.exponentialRampToValueAtTime(40, t + 0.09);
      g.gain.setValueAtTime(0.85, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (style === 'trap' ? 0.35 : 0.22));
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.38);
    }

    if (snareSteps.includes(stepInBar)) {
      const n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1100;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.36, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      n.connect(hp);
      hp.connect(g);
      g.connect(master);
      n.start(t);
      n.stop(t + 0.16);
    }

    // Hi-hats
    const hatHit =
      style === 'house'
        ? stepInBar % 4 === 2
        : style === 'trap'
          ? stepInBar % 2 === 0 || stepInBar === 13 || stepInBar === 15
          : stepInBar % 2 === 0;
    if (hatHit) {
      const n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7200;
      const g = ctx.createGain();
      const isOpen = style === 'house' && stepInBar % 4 === 2;
      g.gain.setValueAtTime(isOpen ? 0.2 : 0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (isOpen ? 0.18 : 0.045));
      n.connect(hp);
      hp.connect(g);
      g.connect(master);
      n.start(t);
      n.stop(t + 0.2);
    }
  }
}

function synthTrapHats(
  ctx: OfflineAudioContext,
  noiseBuf: AudioBuffer,
  beatDur: number,
  bars: number,
): void {
  const totalSteps = bars * 16;
  const stepDur = beatDur * 0.25;
  for (let s = 0; s < totalSteps; s++) {
    const t = s * stepDur;
    const isRoll = s % 16 === 11 || s % 16 === 14;
    const count = isRoll ? 2 : 1;
    for (let r = 0; r < count; r++) {
      const rt = t + r * (stepDur * 0.5);
      const n = ctx.createBufferSource();
      n.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 8200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(isRoll ? 0.15 : 0.22, rt);
      g.gain.exponentialRampToValueAtTime(0.001, rt + 0.04);
      n.connect(hp);
      hp.connect(g);
      g.connect(ctx.destination);
      n.start(rt);
      n.stop(rt + 0.05);
    }
  }
}

function synthChords(
  ctx: OfflineAudioContext,
  beatDur: number,
  chords: number[][],
  cutoff: number,
  wave: OscillatorType,
): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  lp.connect(ctx.destination);

  chords.forEach((notes, barIdx) => {
    const start = barIdx * 4 * beatDur;
    const len = 3.85 * beatDur;
    notes.forEach((p, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = midiToFreq(p);
      osc.detune.value = (idx - 1.5) * 4;
      const nt = start + idx * 0.015;
      env.gain.setValueAtTime(0.0001, nt);
      env.gain.linearRampToValueAtTime(0.11, nt + 0.06);
      env.gain.exponentialRampToValueAtTime(0.05, nt + len * 0.7);
      env.gain.exponentialRampToValueAtTime(0.0001, start + len);
      osc.connect(env);
      env.connect(lp);
      osc.start(nt);
      osc.stop(start + len + 0.05);
    });
  });
}

function synthHouseStabs(ctx: OfflineAudioContext, beatDur: number, bars: number): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2100;
  lp.connect(ctx.destination);

  const chord = [57, 60, 64, 67, 71];
  const hits = [0, 1.5, 3, 4.5, 6, 7.25];
  for (const h of hits) {
    if (h >= bars * 4) continue;
    const t = h * beatDur;
    chord.forEach((p) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = midiToFreq(p);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + beatDur * 0.45);
      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + beatDur * 0.5);
    });
  }
}

function synthBass(
  ctx: OfflineAudioContext,
  beatDur: number,
  notes: number[],
  wave: OscillatorType,
  cutoff: number,
): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  lp.Q.value = 3.2;
  lp.connect(ctx.destination);

  const stepBeats = (2 * 4) / notes.length;
  notes.forEach((p, idx) => {
    const t = idx * stepBeats * beatDur;
    const dur = stepBeats * beatDur * 0.78;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = midiToFreq(p);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.36, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(lp);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  });
}

function synth808Bass(ctx: OfflineAudioContext, beatDur: number, bars: number): void {
  const hits = [
    { b: 0, p: 36, len: 1.5 },
    { b: 1.5, p: 36, len: 1.0 },
    { b: 2.5, p: 39, len: 1.4 },
    { b: 4, p: 34, len: 1.5 },
    { b: 5.5, p: 41, len: 1.0 },
    { b: 6.5, p: 36, len: 1.4 },
  ];
  for (const h of hits) {
    if (h.b >= bars * 4) continue;
    const t = h.b * beatDur;
    const dur = h.len * beatDur;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const f = midiToFreq(h.p);
    osc.frequency.setValueAtTime(f * 1.4, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.045);
    g.gain.setValueAtTime(0.65, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}

function synthArp(
  ctx: OfflineAudioContext,
  beatDur: number,
  notes: number[],
  wave: OscillatorType,
  cutoff: number,
  decayRatio: number,
): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  lp.connect(ctx.destination);

  const step = beatDur * 0.5;
  for (let i = 0; i < 16; i++) {
    const p = notes[i % notes.length];
    const t = i * step;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = midiToFreq(p);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + step * (1 + decayRatio));
    osc.connect(g);
    g.connect(lp);
    osc.start(t);
    osc.stop(t + step * (1 + decayRatio) + 0.02);
  }
}

function synthVinylTexture(
  ctx: OfflineAudioContext,
  noiseBuf: AudioBuffer,
  duration: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1800;
  bp.Q.value = 0.7;
  const g = ctx.createGain();
  g.gain.value = 0.06;
  src.connect(bp);
  bp.connect(g);
  g.connect(ctx.destination);
  src.start(0);
  src.stop(duration);
}

function synthRiser(
  ctx: OfflineAudioContext,
  noiseBuf: AudioBuffer,
  duration: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 3.5;
  bp.frequency.setValueAtTime(220, 0);
  bp.frequency.exponentialRampToValueAtTime(7500, duration);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.01, 0);
  g.gain.exponentialRampToValueAtTime(0.32, duration * 0.96);
  g.gain.linearRampToValueAtTime(0.001, duration);
  src.connect(bp);
  bp.connect(g);
  g.connect(ctx.destination);
  src.start(0);
  src.stop(duration);
}
