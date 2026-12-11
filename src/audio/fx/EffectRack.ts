import { dbToGain, type EffectType, type TrackEffect } from '../types';

interface EffectUnit {
  id: string;
  type: EffectType;
  input: GainNode;
  output: GainNode;
  update: (params: Record<string, number | string>, bpm: number) => void;
  dispose: () => void;
}

const impulseCache = new Map<string, AudioBuffer>();

function getOrCreateImpulse(
  ctx: BaseAudioContext,
  preset: string,
  decaySec: number,
): AudioBuffer {
  const roundedDecay = Math.round(decaySec * 5) / 5;
  const key = `${ctx.sampleRate}_${preset}_${roundedDecay}`;
  const cached = impulseCache.get(key);
  if (cached) return cached;

  const length = Math.max(1024, Math.floor(ctx.sampleRate * Math.max(0.2, roundedDecay)));
  const buf = ctx.createBuffer(2, length, ctx.sampleRate);

  const dampFactor = preset === 'room' ? 3.2 : preset === 'hall' ? 1.8 : 2.4;
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    const alpha = preset === 'hall' ? 0.35 : preset === 'room' ? 0.25 : 0.55;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, dampFactor);
      const white = Math.random() * 2 - 1;
      lp = lp + alpha * (white - lp);
      data[i] = lp * env;
    }
  }

  impulseCache.set(key, buf);
  return buf;
}

function makeSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = 1 + amount * 36;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

function divisionToSeconds(division: string, bpm: number): number {
  const beat = 60 / Math.max(30, bpm);
  switch (division) {
    case '1/16':
      return beat * 0.25;
    case '1/8':
      return beat * 0.5;
    case '1/8D':
      return beat * 0.75;
    case '1/4':
      return beat;
    case '1/2':
      return beat * 2;
    default:
      return beat * 0.5;
  }
}

function createEffectUnit(ctx: BaseAudioContext, fx: TrackEffect): EffectUnit {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const nodes: AudioNode[] = [input, output];

  if (fx.type === 'eq3') {
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 120;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1000;
    mid.Q.value = 1.0;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 6500;

    input.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(output);
    nodes.push(low, mid, high);

    return {
      id: fx.id,
      type: fx.type,
      input,
      output,
      update: (p) => {
        const now = ctx.currentTime;
        low.gain.setTargetAtTime(Number(p.lowDb ?? 0), now, 0.015);
        mid.gain.setTargetAtTime(Number(p.midDb ?? 0), now, 0.015);
        mid.frequency.setTargetAtTime(
          Math.max(200, Math.min(6000, Number(p.midFreq ?? 1000))),
          now,
          0.02,
        );
        high.gain.setTargetAtTime(Number(p.highDb ?? 0), now, 0.015);
      },
      dispose: () => nodes.forEach((n) => n.disconnect()),
    };
  }

  if (fx.type === 'delay') {
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const delay = ctx.createDelay(2.5);
    const feedback = ctx.createGain();
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';

    input.connect(dry);
    dry.connect(output);

    input.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(wet);
    wet.connect(output);
    nodes.push(dry, wet, delay, feedback, damp);

    return {
      id: fx.id,
      type: fx.type,
      input,
      output,
      update: (p, bpm) => {
        const now = ctx.currentTime;
        const mix = Math.max(0, Math.min(1, Number(p.mix ?? 0.28)));
        const fb = Math.max(0, Math.min(0.88, Number(p.feedback ?? 0.35)));
        const delaySec = Math.min(
          2.4,
          divisionToSeconds(String(p.division ?? '1/8'), bpm),
        );
        delay.delayTime.setTargetAtTime(delaySec, now, 0.03);
        feedback.gain.setTargetAtTime(fb, now, 0.02);
        damp.frequency.setTargetAtTime(
          Math.max(500, Math.min(16000, Number(p.dampHz ?? 4500))),
          now,
          0.02,
        );
        dry.gain.setTargetAtTime(1 - mix * 0.4, now, 0.015);
        wet.gain.setTargetAtTime(mix * 1.15, now, 0.015);
      },
      dispose: () => nodes.forEach((n) => n.disconnect()),
    };
  }

  if (fx.type === 'reverb') {
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const preDelay = ctx.createDelay(0.15);
    preDelay.delayTime.value = 0.018;
    const convolver = ctx.createConvolver();
    let lastIrKey = '';

    input.connect(dry);
    dry.connect(output);

    input.connect(preDelay);
    preDelay.connect(convolver);
    convolver.connect(wet);
    wet.connect(output);
    nodes.push(dry, wet, preDelay, convolver);

    return {
      id: fx.id,
      type: fx.type,
      input,
      output,
      update: (p) => {
        const now = ctx.currentTime;
        const preset = String(p.preset ?? 'plate');
        const decay = Math.max(0.3, Math.min(5.0, Number(p.decay ?? 1.8)));
        const mix = Math.max(0, Math.min(1, Number(p.mix ?? 0.35)));
        const irKey = `${preset}_${Math.round(decay * 5) / 5}`;
        if (irKey !== lastIrKey) {
          convolver.buffer = getOrCreateImpulse(ctx, preset, decay);
          lastIrKey = irKey;
        }
        dry.gain.setTargetAtTime(1 - mix * 0.45, now, 0.015);
        wet.gain.setTargetAtTime(mix * 1.45, now, 0.015);
      },
      dispose: () => nodes.forEach((n) => n.disconnect()),
    };
  }

  if (fx.type === 'compressor') {
    const comp = ctx.createDynamicsCompressor();
    const makeup = ctx.createGain();

    input.connect(comp);
    comp.connect(makeup);
    makeup.connect(output);
    nodes.push(comp, makeup);

    return {
      id: fx.id,
      type: fx.type,
      input,
      output,
      update: (p) => {
        const now = ctx.currentTime;
        comp.threshold.setTargetAtTime(
          Math.max(-60, Math.min(0, Number(p.threshold ?? -18))),
          now,
          0.015,
        );
        comp.ratio.setTargetAtTime(
          Math.max(1, Math.min(20, Number(p.ratio ?? 4))),
          now,
          0.015,
        );
        comp.attack.setTargetAtTime(
          Math.max(0.001, Math.min(0.25, Number(p.attack ?? 10) / 1000)),
          now,
          0.015,
        );
        comp.release.setTargetAtTime(
          Math.max(0.02, Math.min(1.0, Number(p.release ?? 150) / 1000)),
          now,
          0.015,
        );
        makeup.gain.setTargetAtTime(
          dbToGain(Number(p.makeupDb ?? 0)),
          now,
          0.015,
        );
      },
      dispose: () => nodes.forEach((n) => n.disconnect()),
    };
  }

  if (fx.type === 'filter') {
    const filter = ctx.createBiquadFilter();
    input.connect(filter);
    filter.connect(output);
    nodes.push(filter);

    return {
      id: fx.id,
      type: fx.type,
      input,
      output,
      update: (p) => {
        const now = ctx.currentTime;
        const mode = String(p.mode ?? 'lowpass');
        if (mode === 'lowpass' || mode === 'highpass' || mode === 'bandpass') {
          filter.type = mode;
        }
        filter.frequency.setTargetAtTime(
          Math.max(40, Math.min(18000, Number(p.freq ?? 2400))),
          now,
          0.015,
        );
        filter.Q.setTargetAtTime(
          Math.max(0.4, Math.min(18, Number(p.q ?? 1.2))),
          now,
          0.015,
        );
      },
      dispose: () => nodes.forEach((n) => n.disconnect()),
    };
  }

  // Overdrive / Warm Saturation
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const shaper = ctx.createWaveShaper();
  shaper.oversample = '2x';
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  let lastDrive = -1;

  input.connect(dry);
  dry.connect(output);

  input.connect(shaper);
  shaper.connect(tone);
  tone.connect(wet);
  wet.connect(output);
  nodes.push(dry, wet, shaper, tone);

  return {
    id: fx.id,
    type: fx.type,
    input,
    output,
    update: (p) => {
      const now = ctx.currentTime;
      const drive = Math.max(0, Math.min(1, Number(p.drive ?? 0.35)));
      const mix = Math.max(0, Math.min(1, Number(p.mix ?? 0.4)));
      if (Math.abs(drive - lastDrive) > 0.005) {
        shaper.curve = makeSaturationCurve(drive);
        lastDrive = drive;
      }
      tone.frequency.setTargetAtTime(
        Math.max(600, Math.min(16000, Number(p.toneHz ?? 4200))),
        now,
        0.02,
      );
      dry.gain.setTargetAtTime(1 - mix * 0.5, now, 0.015);
      wet.gain.setTargetAtTime(mix * 0.85, now, 0.015);
    },
    dispose: () => nodes.forEach((n) => n.disconnect()),
  };
}

/**
 * Manages a track's serial insert FX chain with glitch-free live parameter updates.
 */
export class EffectRack {
  private ctx: BaseAudioContext;
  readonly input: GainNode;
  readonly output: GainNode;
  private units = new Map<string, EffectUnit>();
  private lastTopologyKey = '';

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.input.connect(this.output);
  }

  sync(effects: TrackEffect[], bpm: number): void {
    const validIds = new Set(effects.map((e) => e.id));

    // Dispose removed units
    for (const [id, unit] of this.units.entries()) {
      if (!validIds.has(id)) {
        unit.dispose();
        this.units.delete(id);
      }
    }

    // Create missing units & update all params
    for (const fx of effects) {
      let unit = this.units.get(fx.id);
      if (!unit) {
        unit = createEffectUnit(this.ctx, fx);
        this.units.set(fx.id, unit);
      }
      unit.update(fx.params, bpm);
    }

    // Rewire topology only when order or enabled state changes
    const activeEffects = effects.filter((e) => e.enabled);
    const topologyKey = activeEffects.map((e) => e.id).join('>');
    if (topologyKey !== this.lastTopologyKey) {
      this.rewire(activeEffects);
      this.lastTopologyKey = topologyKey;
    }
  }

  private rewire(activeEffects: TrackEffect[]): void {
    this.input.disconnect();
    for (const unit of this.units.values()) {
      unit.output.disconnect();
    }

    let cursor: AudioNode = this.input;
    for (const fx of activeEffects) {
      const unit = this.units.get(fx.id);
      if (!unit) continue;
      cursor.connect(unit.input);
      cursor = unit.output;
    }
    cursor.connect(this.output);
  }

  dispose(): void {
    this.input.disconnect();
    this.output.disconnect();
    for (const unit of this.units.values()) {
      unit.dispose();
    }
    this.units.clear();
  }
}
