export class Metronome {
  private ctx: AudioContext;
  private output: AudioNode;
  private gainNode: GainNode;

  constructor(ctx: AudioContext, output: AudioNode) {
    this.ctx = ctx;
    this.output = output;
    this.gainNode = ctx.createGain();
    this.gainNode.gain.value = 0.25;
    this.gainNode.connect(this.output);
  }

  /** Schedule a crisp woodblock/click sound at an exact AudioContext time. */
  scheduleClick(time: number, isDownbeat: boolean): void {
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isDownbeat ? 1320 : 880, time);
    osc.frequency.exponentialRampToValueAtTime(isDownbeat ? 660 : 440, time + 0.028);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(isDownbeat ? 0.9 : 0.55, time + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    osc.connect(env);
    env.connect(this.gainNode);

    osc.start(time);
    osc.stop(time + 0.05);
  }

  setVolume(level: number): void {
    this.gainNode.gain.setTargetAtTime(
      Math.max(0, Math.min(1, level)),
      this.ctx.currentTime,
      0.015,
    );
  }

  dispose(): void {
    this.gainNode.disconnect();
  }
}
