/** Synthesized sound effects (no audio files). The context starts on the first user gesture. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastPickup = 0;
  muted = false;

  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  private ready(): AudioContext | null {
    return this.muted || !this.ctx || !this.master ? null : this.ctx;
  }

  private burst(opts: { dur: number; gain: number; freq: number; q?: number; type?: BiquadFilterType; sweepTo?: number }): void {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'lowpass';
    filter.frequency.setValueAtTime(opts.freq, t);
    if (opts.sweepTo) filter.frequency.exponentialRampToValueAtTime(opts.sweepTo, t + opts.dur);
    filter.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + opts.dur);
    src.connect(filter).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.5, opts.dur + 0.05);
  }

  private tone(opts: { freq: number; to?: number; dur: number; gain: number; type?: OscillatorType; delay?: number }): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'square';
    osc.frequency.setValueAtTime(opts.freq, t);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + opts.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + opts.dur);
    osc.connect(g).connect(this.master!);
    osc.start(t);
    osc.stop(t + opts.dur + 0.02);
  }

  shot(pitch: number, heavy: number): void {
    this.burst({ dur: 0.08 + heavy * 0.25, gain: 0.5 + heavy * 0.4, freq: pitch * 8, sweepTo: pitch, q: 0.7 });
    this.tone({ freq: pitch, to: pitch * 0.4, dur: 0.06 + heavy * 0.1, gain: 0.25, type: 'sawtooth' });
  }

  rail(): void {
    this.tone({ freq: 1400, to: 120, dur: 0.35, gain: 0.3, type: 'sawtooth' });
    this.burst({ dur: 0.3, gain: 0.5, freq: 3000, sweepTo: 200 });
  }

  hit(crit: boolean): void {
    this.tone({ freq: crit ? 1800 : 1100, to: crit ? 900 : 700, dur: 0.05, gain: 0.12, type: 'triangle' });
  }

  kill(): void {
    this.burst({ dur: 0.18, gain: 0.35, freq: 900, sweepTo: 120, type: 'bandpass', q: 2 });
  }

  explosion(): void {
    this.burst({ dur: 0.9, gain: 1.0, freq: 1200, sweepTo: 60 });
    this.tone({ freq: 90, to: 30, dur: 0.6, gain: 0.5, type: 'sine' });
  }

  pickup(): void {
    const now = performance.now();
    if (now - this.lastPickup < 40) return;
    this.lastPickup = now;
    this.tone({ freq: 880 + Math.random() * 200, to: 1400, dur: 0.06, gain: 0.08, type: 'triangle' });
  }

  hurt(): void {
    this.burst({ dur: 0.25, gain: 0.6, freq: 500, sweepTo: 80, type: 'lowpass' });
    this.tone({ freq: 160, to: 70, dur: 0.2, gain: 0.25, type: 'square' });
  }

  reload(): void {
    this.tone({ freq: 300, dur: 0.04, gain: 0.15, type: 'square' });
    this.tone({ freq: 220, dur: 0.05, gain: 0.15, type: 'square', delay: 0.12 });
  }

  empty(): void {
    this.tone({ freq: 1600, dur: 0.02, gain: 0.08, type: 'square' });
  }

  dash(): void {
    this.burst({ dur: 0.22, gain: 0.35, freq: 400, sweepTo: 2400, type: 'bandpass', q: 1.5 });
  }

  spit(): void {
    this.burst({ dur: 0.2, gain: 0.25, freq: 1800, sweepTo: 400, type: 'bandpass', q: 4 });
  }

  waveStart(boss: boolean): void {
    this.tone({ freq: boss ? 110 : 220, to: boss ? 55 : 330, dur: 0.9, gain: 0.25, type: 'sawtooth' });
    if (boss) this.tone({ freq: 82, to: 41, dur: 1.4, gain: 0.3, type: 'square', delay: 0.3 });
  }

  buy(): void {
    this.tone({ freq: 660, dur: 0.07, gain: 0.15, type: 'triangle' });
    this.tone({ freq: 990, dur: 0.1, gain: 0.15, type: 'triangle', delay: 0.07 });
  }

  denied(): void {
    this.tone({ freq: 140, dur: 0.15, gain: 0.15, type: 'square' });
  }
}
