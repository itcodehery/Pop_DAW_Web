import { midiToFreq, type InstrumentConfig } from '../types';
import { sampledInstrumentLoader } from './SampledInstrumentLoader';

interface LiveVoice {
  stop: (now: number) => void;
}

/**
 * Native Web Audio Synthesizer & Drum Machine Engine.
 * Supports both scheduled MIDI clip playback and live polyphonic noteOn/noteOff.
 */
export class InstrumentEngine {
  private noiseBuffer: AudioBuffer | null = null;
  private liveVoices = new Map<string, LiveVoice>();

  private getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /** Schedule a single MIDI note for playback at exact Web Audio time. */
  scheduleNote(
    ctx: BaseAudioContext,
    destination: AudioNode,
    config: InstrumentConfig,
    pitch: number,
    velocity: number,
    startTime: number,
    durationSec: number,
  ): void {
    const vel = Math.max(0.05, Math.min(1, velocity));
    if (config.type === 'drumMachine') {
      this.triggerDrum(ctx, destination, config, pitch, vel, startTime);
      return;
    }

    const dur = Math.max(0.04, durationSec);
    if (config.type === 'sampledPack' && config.onlinePackId) {
      const sample = sampledInstrumentLoader.getSampleForPitch(
        config.onlinePackId,
        pitch,
      );
      if (sample) {
        this.scheduleSampledNote(
          ctx,
          destination,
          config,
          sample.buffer,
          sample.playbackRate,
          vel,
          startTime,
          dur,
        );
        return;
      }
      // Trigger lazy load in background & fall back to electricKeys so audio never drops
      void sampledInstrumentLoader.loadPack(ctx, config.onlinePackId);
      this.scheduleElectricKeys(ctx, destination, config, pitch, vel, startTime, dur);
      return;
    }

    if (config.type === 'electricKeys') {
      this.scheduleElectricKeys(ctx, destination, config, pitch, vel, startTime, dur);
    } else if (config.type === 'pluckBass') {
      this.schedulePluckBass(ctx, destination, config, pitch, vel, startTime, dur);
    } else {
      this.schedulePolySynth(ctx, destination, config, pitch, vel, startTime, dur);
    }
  }

  /** Trigger a live sustained note (QWERTY, on-screen piano, or Web MIDI). */
  noteOn(
    trackId: string,
    ctx: BaseAudioContext,
    destination: AudioNode,
    config: InstrumentConfig,
    pitch: number,
    velocity = 0.85,
  ): void {
    const now = ctx.currentTime;
    const vel = Math.max(0.05, Math.min(1, velocity));

    if (config.type === 'drumMachine') {
      this.triggerDrum(ctx, destination, config, pitch, vel, now);
      return;
    }

    const key = `${trackId}:${pitch}`;
    const existing = this.liveVoices.get(key);
    if (existing) {
      existing.stop(now);
      this.liveVoices.delete(key);
    }

    // Online multi-sampled instrument pack live voice
    if (config.type === 'sampledPack' && config.onlinePackId) {
      const sample = sampledInstrumentLoader.getSampleForPitch(
        config.onlinePackId,
        pitch,
      );
      if (sample) {
        const src = ctx.createBufferSource();
        src.buffer = sample.buffer;
        src.playbackRate.value = sample.playbackRate;
        src.detune.value = config.detune;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = config.cutoffHz;
        filter.Q.value = config.resonance;

        const env = ctx.createGain();
        const peak = 0.85 * vel;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(peak, now + Math.max(0.004, config.attack));

        src.connect(filter);
        filter.connect(env);
        env.connect(destination);
        src.start(now);

        this.liveVoices.set(key, {
          stop: (stopTime: number) => {
            const rel = Math.max(0.05, config.release);
            env.gain.cancelScheduledValues(stopTime);
            env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), stopTime);
            env.gain.exponentialRampToValueAtTime(0.0001, stopTime + rel);
            try {
              src.stop(stopTime + rel + 0.03);
            } catch {
              // ignore
            }
          },
        });
        return;
      }
      void sampledInstrumentLoader.loadPack(ctx, config.onlinePackId);
    }

    const freq = midiToFreq(pitch);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    if (config.type === 'electricKeys') {
      // FM Rhodes-like tine
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.value = freq;
      osc2.type = 'triangle';
      osc2.frequency.value = freq * 2;
      mod.type = 'sine';
      mod.frequency.value = freq * 7;
      modGain.gain.setValueAtTime(freq * 0.65 * vel, now);
      modGain.gain.exponentialRampToValueAtTime(0.5, now + 0.16);

      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.14;

      filter.type = 'lowpass';
      filter.frequency.value = config.cutoffHz;
      filter.Q.value = config.resonance;

      mod.connect(modGain);
      modGain.connect(osc1.frequency);
      osc1.connect(filter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      filter.connect(env);
      env.connect(destination);

      const peak = 0.34 * vel;
      const sustain = Math.max(0.01, peak * config.sustain);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + Math.max(0.004, config.attack));
      env.gain.exponentialRampToValueAtTime(sustain, now + Math.max(0.05, config.decay));

      osc1.start(now);
      osc2.start(now);
      mod.start(now);

      this.liveVoices.set(key, {
        stop: (stopTime: number) => {
          const rel = Math.max(0.04, config.release);
          env.gain.cancelScheduledValues(stopTime);
          env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), stopTime);
          env.gain.exponentialRampToValueAtTime(0.0001, stopTime + rel);
          osc1.stop(stopTime + rel + 0.02);
          osc2.stop(stopTime + rel + 0.02);
          mod.stop(stopTime + rel + 0.02);
        },
      });
      return;
    }

    // Poly Synth or Pluck Bass
    osc1.type = config.waveform;
    osc2.type = config.type === 'pluckBass' ? 'sine' : config.waveform;
    osc1.frequency.value = freq;
    osc2.frequency.value = config.type === 'pluckBass' ? freq * 0.5 : freq;
    osc1.detune.value = -config.detune * 0.5;
    osc2.detune.value = config.detune * 0.5;

    filter.type = 'lowpass';
    const baseCutoff = Math.max(80, Math.min(18000, config.cutoffHz));
    filter.Q.value = config.resonance;
    filter.frequency.setValueAtTime(
      Math.min(18000, baseCutoff * (config.type === 'pluckBass' ? 3.2 : 1.8)),
      now,
    );
    filter.frequency.exponentialRampToValueAtTime(
      baseCutoff,
      now + Math.max(0.04, config.decay),
    );

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    env.connect(destination);

    const peak = (config.type === 'pluckBass' ? 0.42 : 0.24) * vel;
    const sustain = Math.max(0.005, peak * config.sustain);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + Math.max(0.004, config.attack));
    env.gain.exponentialRampToValueAtTime(sustain, now + Math.max(0.04, config.attack + config.decay));

    osc1.start(now);
    osc2.start(now);

    this.liveVoices.set(key, {
      stop: (stopTime: number) => {
        const rel = Math.max(0.03, config.release);
        env.gain.cancelScheduledValues(stopTime);
        env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), stopTime);
        env.gain.exponentialRampToValueAtTime(0.0001, stopTime + rel);
        osc1.stop(stopTime + rel + 0.02);
        osc2.stop(stopTime + rel + 0.02);
      },
    });
  }

  noteOff(trackId: string, ctx: BaseAudioContext, pitch: number): void {
    const key = `${trackId}:${pitch}`;
    const voice = this.liveVoices.get(key);
    if (voice) {
      voice.stop(ctx.currentTime);
      this.liveVoices.delete(key);
    }
  }

  stopAllLiveVoices(ctx: BaseAudioContext | null): void {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const voice of this.liveVoices.values()) {
      voice.stop(now);
    }
    this.liveVoices.clear();
  }

  private scheduleSampledNote(
    ctx: BaseAudioContext,
    destination: AudioNode,
    config: InstrumentConfig,
    buffer: AudioBuffer,
    playbackRate: number,
    vel: number,
    t: number,
    dur: number,
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;
    src.detune.value = config.detune;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = config.cutoffHz;
    filter.Q.value = config.resonance;

    const env = ctx.createGain();
    const peak = 0.85 * vel;
    const atk = Math.min(dur * 0.4, Math.max(0.004, config.attack));
    const rel = Math.max(0.05, config.release);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + atk);
    env.gain.setValueAtTime(peak, t + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);

    src.connect(filter);
    filter.connect(env);
    env.connect(destination);

    src.start(t);
    src.stop(t + dur + rel + 0.03);
  }

  private schedulePolySynth(
    ctx: BaseAudioContext,
    destination: AudioNode,
    config: InstrumentConfig,
    pitch: number,
    vel: number,
    t: number,
    dur: number,
  ): void {
    const freq = midiToFreq(pitch);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc1.type = config.waveform;
    osc2.type = config.waveform;
    osc1.frequency.value = freq;
    osc2.frequency.value = freq;
    osc1.detune.value = -config.detune * 0.5;
    osc2.detune.value = config.detune * 0.5;

    filter.type = 'lowpass';
    const baseCutoff = Math.max(80, Math.min(18000, config.cutoffHz));
    filter.Q.value = config.resonance;
    filter.frequency.setValueAtTime(Math.min(18000, baseCutoff * 1.9), t);
    filter.frequency.exponentialRampToValueAtTime(baseCutoff, t + Math.min(dur, Math.max(0.05, config.decay)));

    const peak = 0.24 * vel;
    const sustain = Math.max(0.005, peak * config.sustain);
    const atk = Math.min(dur * 0.5, Math.max(0.004, config.attack));
    const decEnd = Math.min(t + dur, t + atk + Math.max(0.03, config.decay));
    const rel = Math.max(0.03, config.release);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + atk);
    env.gain.exponentialRampToValueAtTime(sustain, decEnd);
    env.gain.setValueAtTime(sustain, t + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    env.connect(destination);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + rel + 0.02);
    osc2.stop(t + dur + rel + 0.02);
  }

  private scheduleElectricKeys(
    ctx: BaseAudioContext,
    destination: AudioNode,
    config: InstrumentConfig,
    pitch: number,
    vel: number,
    t: number,
    dur: number,
  ): void {
    const freq = midiToFreq(pitch);
    const carrier = ctx.createOscillator();
    const tine = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const tineGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.value = freq;
    tine.type = 'triangle';
    tine.frequency.value = freq * 2;
    tine.detune.value = config.detune;
    tineGain.gain.value = 0.14;

    mod.type = 'sine';
    mod.frequency.value = freq * 7;
    modGain.gain.setValueAtTime(freq * 0.7 * vel, t);
    modGain.gain.exponentialRampToValueAtTime(0.5, t + 0.15);

    filter.type = 'lowpass';
    filter.frequency.value = config.cutoffHz;
    filter.Q.value = config.resonance;

    const peak = 0.34 * vel;
    const sustain = Math.max(0.008, peak * config.sustain);
    const atk = Math.max(0.004, config.attack);
    const rel = Math.max(0.05, config.release);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + atk);
    env.gain.exponentialRampToValueAtTime(sustain, t + Math.min(dur, Math.max(0.08, config.decay)));
    env.gain.setValueAtTime(sustain, t + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    tine.connect(tineGain);
    tineGain.connect(filter);
    filter.connect(env);
    env.connect(destination);

    carrier.start(t);
    tine.start(t);
    mod.start(t);
    carrier.stop(t + dur + rel + 0.02);
    tine.stop(t + dur + rel + 0.02);
    mod.stop(t + dur + rel + 0.02);
  }

  private schedulePluckBass(
    ctx: BaseAudioContext,
    destination: AudioNode,
    config: InstrumentConfig,
    pitch: number,
    vel: number,
    t: number,
    dur: number,
  ): void {
    const freq = midiToFreq(pitch);
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = config.waveform;
    osc.frequency.value = freq;
    sub.type = 'sine';
    sub.frequency.value = freq * 0.5;

    filter.type = 'lowpass';
    const baseCutoff = Math.max(80, Math.min(6000, config.cutoffHz));
    filter.Q.value = config.resonance;
    filter.frequency.setValueAtTime(Math.min(10000, baseCutoff * 3.5), t);
    filter.frequency.exponentialRampToValueAtTime(baseCutoff, t + Math.min(dur, Math.max(0.05, config.decay)));

    const peak = 0.42 * vel;
    const sustain = Math.max(0.008, peak * config.sustain);
    const rel = Math.max(0.03, config.release);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + Math.max(0.004, config.attack));
    env.gain.exponentialRampToValueAtTime(sustain, t + Math.min(dur, Math.max(0.05, config.decay)));
    env.gain.setValueAtTime(sustain, t + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(env);
    env.connect(destination);

    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + rel + 0.02);
    sub.stop(t + dur + rel + 0.02);
  }

  /** Synthesized 808 / 909 / Lo-Fi Drum Machine mapped to GM drum pitches. */
  private triggerDrum(
    ctx: BaseAudioContext,
    destination: AudioNode,
    config: InstrumentConfig,
    pitch: number,
    vel: number,
    t: number,
  ): void {
    const noiseBuf = this.getNoiseBuffer(ctx);
    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = config.cutoffHz;
    toneFilter.connect(destination);

    const pitchScale = Math.pow(2, config.detune / 120);
    const decayScale = Math.max(0.4, config.decay / 0.22);

    switch (pitch) {
      case 36: {
        // Kick
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(155 * pitchScale, t);
        osc.frequency.exponentialRampToValueAtTime(42 * pitchScale, t + 0.08);
        gain.gain.setValueAtTime(0.95 * vel, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28 * decayScale);
        osc.connect(gain);
        gain.connect(toneFilter);
        osc.start(t);
        osc.stop(t + 0.3 * decayScale);
        break;
      }
      case 38: {
        // Snare
        const noise = ctx.createBufferSource();
        noise.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1100;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.42 * vel, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16 * decayScale);
        noise.connect(hp);
        hp.connect(nGain);
        nGain.connect(toneFilter);
        noise.start(t);
        noise.stop(t + 0.18 * decayScale);

        const body = ctx.createOscillator();
        const bGain = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(210 * pitchScale, t);
        body.frequency.exponentialRampToValueAtTime(115 * pitchScale, t + 0.06);
        bGain.gain.setValueAtTime(0.4 * vel, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        body.connect(bGain);
        bGain.connect(toneFilter);
        body.start(t);
        body.stop(t + 0.12);
        break;
      }
      case 39: {
        // Clap (multi-burst noise)
        for (let i = 0; i < 3; i++) {
          const offset = i * 0.011;
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1350;
          bp.Q.value = 1.2;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.35 * vel, t + offset);
          g.gain.exponentialRampToValueAtTime(0.001, t + offset + (i === 2 ? 0.16 : 0.025));
          src.connect(bp);
          bp.connect(g);
          g.connect(toneFilter);
          src.start(t + offset);
          src.stop(t + offset + 0.18);
        }
        break;
      }
      case 42: {
        // Closed Hi-Hat
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 7200;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.26 * vel, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        src.connect(hp);
        hp.connect(g);
        g.connect(toneFilter);
        src.start(t);
        src.stop(t + 0.06);
        break;
      }
      case 46: {
        // Open Hi-Hat
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 6400;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.28 * vel, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28 * decayScale);
        src.connect(hp);
        hp.connect(g);
        g.connect(toneFilter);
        src.start(t);
        src.stop(t + 0.3 * decayScale);
        break;
      }
      case 45: {
        // Low Tom
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(165 * pitchScale, t);
        osc.frequency.exponentialRampToValueAtTime(75 * pitchScale, t + 0.16);
        g.gain.setValueAtTime(0.65 * vel, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22 * decayScale);
        osc.connect(g);
        g.connect(toneFilter);
        osc.start(t);
        osc.stop(t + 0.25 * decayScale);
        break;
      }
      case 49: {
        // Crash
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 4800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.32 * vel, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        src.connect(hp);
        hp.connect(g);
        g.connect(toneFilter);
        src.start(t);
        src.stop(t + 0.58);
        break;
      }
      default: {
        // Cowbell / Rim / Percussion fallback
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc1.type = 'square';
        osc2.type = 'square';
        osc1.frequency.value = 540 * pitchScale;
        osc2.frequency.value = 805 * pitchScale;
        bp.type = 'bandpass';
        bp.frequency.value = 700;
        g.gain.setValueAtTime(0.28 * vel, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc1.connect(bp);
        osc2.connect(bp);
        bp.connect(g);
        g.connect(toneFilter);
        osc1.start(t);
        osc2.start(t);
        osc1.stop(t + 0.15);
        osc2.stop(t + 0.15);
        break;
      }
    }
  }
}

export const instrumentEngine = new InstrumentEngine();
