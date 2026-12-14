import { audioEngine } from '../audio/AudioEngine';

/**
 * Plays a crisp, minimal metallic bell "kling" notification chime using Web Audio.
 * Zero external audio assets required.
 */
export async function playKlingSound(): Promise<void> {
  try {
    const ctx = await audioEngine.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.14, now + 0.008);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    master.connect(ctx.destination);

    // Fundamental + fifth + bright shimmer overtone for a crisp "kling"
    const partials: { freq: number; gain: number; decay: number; type: OscillatorType }[] = [
      { freq: 1318.5, gain: 0.65, decay: 0.38, type: 'sine' }, // E6
      { freq: 1975.5, gain: 0.42, decay: 0.32, type: 'triangle' }, // B6
      { freq: 3951.0, gain: 0.22, decay: 0.16, type: 'sine' }, // B7 sparkle
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(p.freq, now);
      g.gain.setValueAtTime(p.gain, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }
  } catch {
    // AudioContext may be blocked before first user gesture
  }
}
