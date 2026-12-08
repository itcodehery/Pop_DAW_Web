import { extractWaveformPeaks } from './types';

export interface GeneratedStem {
  name: string;
  trackName: string;
  trackType: 'drums' | 'instrument' | 'audio';
  color: string;
  buffer: AudioBuffer;
  peaks: number[];
  duration: number;
}

/**
 * Generates a clean 4-bar starter demo (Drums, Warm Chords, Sub Bass)
 * purely with OfflineAudioContext so Phase 1 is immediately playable out of the box.
 */
export async function generateStarterDemo(bpm = 120): Promise<GeneratedStem[]> {
  const sampleRate = 44100;
  const beatDur = 60 / bpm;
  const bars = 4;
  const duration = bars * 4 * beatDur;
  const frameCount = Math.ceil(duration * sampleRate);

  const [drumsBuf, chordsBuf, bassBuf] = await Promise.all([
    renderDrums(frameCount, sampleRate, beatDur),
    renderChords(frameCount, sampleRate, beatDur),
    renderBass(frameCount, sampleRate, beatDur),
  ]);

  return [
    {
      name: '909 Groove (4 Bar)',
      trackName: 'Drums — 909',
      trackType: 'drums',
      color: '#f28482',
      buffer: drumsBuf,
      peaks: extractWaveformPeaks(drumsBuf, 140),
      duration,
    },
    {
      name: 'Warm Rhodes Chords',
      trackName: 'Keys — Electric',
      trackType: 'instrument',
      color: '#7ab3ff',
      buffer: chordsBuf,
      peaks: extractWaveformPeaks(chordsBuf, 140),
      duration,
    },
    {
      name: 'Sub Bass Pulse',
      trackName: 'Bass — Analog',
      trackType: 'instrument',
      color: '#7ce68f',
      buffer: bassBuf,
      peaks: extractWaveformPeaks(bassBuf, 140),
      duration,
    },
  ];
}

async function renderDrums(
  frames: number,
  sampleRate: number,
  beatDur: number,
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const totalBeats = 16;

  // Noise buffer for snare & hi-hat
  const noiseBuf = ctx.createBuffer(1, sampleRate * 0.5, sampleRate);
  const noiseData = noiseBuf.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  for (let b = 0; b < totalBeats; b++) {
    const t = b * beatDur;
    const beatInBar = b % 4;

    // Kick on 0, 2, and syncopated 2.5 on even bars
    if (beatInBar === 0 || beatInBar === 2) {
      triggerKick(ctx, t);
    }
    if (beatInBar === 2 && Math.floor(b / 4) % 2 === 1) {
      triggerKick(ctx, t + beatDur * 0.75);
    }

    // Snare on 1 and 3
    if (beatInBar === 1 || beatInBar === 3) {
      triggerSnare(ctx, noiseBuf, t);
    }

    // 8th-note hi-hats
    triggerHat(ctx, noiseBuf, t, 0.16);
    triggerHat(ctx, noiseBuf, t + beatDur * 0.5, 0.1);
  }

  return ctx.startRendering();
}

function triggerKick(ctx: OfflineAudioContext, time: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(145, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);

  gain.gain.setValueAtTime(0.85, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.25);
}

function triggerSnare(
  ctx: OfflineAudioContext,
  noiseBuf: AudioBuffer,
  time: number,
): void {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 1100;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.36, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start(time);
  noise.stop(time + 0.15);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(200, time);
  body.frequency.exponentialRampToValueAtTime(110, time + 0.06);
  bodyGain.gain.setValueAtTime(0.32, time);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
  body.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  body.start(time);
  body.stop(time + 0.1);
}

function triggerHat(
  ctx: OfflineAudioContext,
  noiseBuf: AudioBuffer,
  time: number,
  amp: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 7200;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(amp, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(time);
  src.stop(time + 0.05);
}

async function renderChords(
  frames: number,
  sampleRate: number,
  beatDur: number,
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1900;
  filter.Q.value = 0.8;
  filter.connect(ctx.destination);

  // Cmaj7 -> Am7 -> Fmaj7 -> G6
  const chords = [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66, 329.63],
  ];

  chords.forEach((notes, barIdx) => {
    const start = barIdx * 4 * beatDur;
    const len = 3.85 * beatDur;

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.value = freq;
      osc2.frequency.value = freq * 1.003; // gentle chorus detune

      const noteStart = start + i * 0.014;
      env.gain.setValueAtTime(0.0001, noteStart);
      env.gain.linearRampToValueAtTime(0.11, noteStart + 0.04);
      env.gain.exponentialRampToValueAtTime(0.06, noteStart + len * 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, start + len);

      osc.connect(env);
      osc2.connect(env);
      env.connect(filter);

      osc.start(noteStart);
      osc2.start(noteStart);
      osc.stop(start + len + 0.05);
      osc2.stop(start + len + 0.05);
    });
  });

  return ctx.startRendering();
}

async function renderBass(
  frames: number,
  sampleRate: number,
  beatDur: number,
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 340;
  filter.connect(ctx.destination);

  const roots = [65.41, 55.0, 43.65, 49.0]; // C2, A1, F1, G1
  roots.forEach((freq, barIdx) => {
    const barStart = barIdx * 4 * beatDur;
    const hits = [0, 1.5, 2, 3.25];
    hits.forEach((offsetBeats) => {
      const t = barStart + offsetBeats * beatDur;
      const dur = beatDur * 0.65;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.38, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(env);
      env.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  });

  return ctx.startRendering();
}
