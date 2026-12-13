import { EffectRack } from './fx/EffectRack';
import { dbToGain, type TrackEffect } from './types';

export class TrackNode {
  readonly id: string;
  private ctx: BaseAudioContext;
  readonly input: GainNode;
  private effectRack: EffectRack;
  private volumeGain: GainNode;
  private panner: StereoPannerNode;
  private muteGain: GainNode;
  private analyser: AnalyserNode;
  private meterData: Float32Array<ArrayBuffer>;
  private smoothedLevel = 0;
  private currentDestination: AudioNode;

  constructor(id: string, ctx: BaseAudioContext, destination: AudioNode) {
    this.id = id;
    this.ctx = ctx;
    this.currentDestination = destination;

    this.input = ctx.createGain();
    this.effectRack = new EffectRack(ctx);
    this.volumeGain = ctx.createGain();
    this.panner = ctx.createStereoPanner();
    this.muteGain = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.meterData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

    this.input.connect(this.effectRack.input);
    this.effectRack.output.connect(this.volumeGain);
    this.volumeGain.connect(this.panner);
    this.panner.connect(this.muteGain);
    this.muteGain.connect(this.analyser);
    this.analyser.connect(destination);
  }

  /** Re-route this track's output (e.g., into a Group bus or back to Master). */
  setDestination(destination: AudioNode): void {
    if (this.currentDestination === destination) return;
    try {
      this.analyser.disconnect(this.currentDestination);
    } catch {
      // ignore
    }
    this.currentDestination = destination;
    this.analyser.connect(destination);
  }

  syncEffects(effects: TrackEffect[], bpm: number): void {
    this.effectRack.sync(effects, bpm);
  }

  setVolumeDb(db: number): void {
    const gain = dbToGain(db);
    this.volumeGain.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.015);
  }

  setPan(pan: number): void {
    const clamped = Math.max(-1, Math.min(1, pan));
    this.panner.pan.setTargetAtTime(clamped, this.ctx.currentTime, 0.015);
  }

  setAudible(audible: boolean): void {
    this.muteGain.gain.setTargetAtTime(audible ? 1 : 0, this.ctx.currentTime, 0.01);
  }

  /** Returns a smoothed 0..1 peak level for real-time track meters. */
  getLevel(): number {
    this.analyser.getFloatTimeDomainData(this.meterData);
    let peak = 0;
    for (let i = 0; i < this.meterData.length; i++) {
      const abs = Math.abs(this.meterData[i]);
      if (abs > peak) peak = abs;
    }
    const clamped = Math.min(1, peak * 1.15);
    this.smoothedLevel =
      clamped > this.smoothedLevel
        ? clamped
        : this.smoothedLevel * 0.86 + clamped * 0.14;
    if (this.smoothedLevel < 0.001) this.smoothedLevel = 0;
    return this.smoothedLevel;
  }

  dispose(): void {
    this.input.disconnect();
    this.effectRack.dispose();
    this.volumeGain.disconnect();
    this.panner.disconnect();
    this.muteGain.disconnect();
    this.analyser.disconnect();
  }
}
