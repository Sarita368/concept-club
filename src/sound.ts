/**
 * A small synthesised club loop, so there are no audio files to load or license.
 * It also owns the beat clock: the lights follow beat() whether or not sound is on.
 */
const BPM = 122;
const SPB = 60 / BPM;

export class Sound {
  on = false;
  private ctx?: AudioContext;
  private master!: GainNode;
  private wall!: BiquadFilterNode;
  private duck!: GainNode;
  private noise!: AudioBuffer;
  private timer = 0;
  private nextStep = 0;
  private origin = performance.now() / 1000;
  private open = 0;

  beat(): number {
    return (performance.now() / 1000 - this.origin) / SPB;
  }

  /** 0 = outside with the door shut (muffled), 1 = in the room. */
  setOpen(v: number) {
    this.open = v;
    if (!this.ctx) return;
    this.wall.frequency.setTargetAtTime(170 * Math.pow(100, v), this.ctx.currentTime, 0.08);
  }

  async toggle(): Promise<boolean> {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    this.on = !this.on;
    if (this.on) {
      await ctx.resume();
      this.nextStep = Math.ceil(this.beat() * 4) + 1;
      this.timer = window.setInterval(() => this.schedule(), 40);
    } else {
      clearInterval(this.timer);
    }
    this.master.gain.setTargetAtTime(this.on ? 0.5 : 0, ctx.currentTime, 0.12);
    return this.on;
  }

  /** Pause with the tab, without changing the visitor's choice. */
  hidden(h: boolean) {
    if (!this.ctx || !this.on) return;
    if (h) void this.ctx.suspend();
    else {
      void this.ctx.resume();
      this.nextStep = Math.ceil(this.beat() * 4) + 1;
    }
  }

  private build() {
    const ctx = (this.ctx = new AudioContext());
    this.master = new GainNode(ctx, { gain: 0 });
    this.wall = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 170, Q: 0.6 });
    this.duck = new GainNode(ctx, { gain: 1 });
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 8 });
    this.duck.connect(this.wall);
    this.wall.connect(limiter).connect(this.master).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.setOpen(this.open);
  }

  private schedule() {
    const ctx = this.ctx!;
    const now = this.beat() * 4;
    while (this.nextStep < now + 1.6) {
      const at = ctx.currentTime + ((this.nextStep - now) / 4) * SPB;
      if (at > ctx.currentTime) this.step(this.nextStep, at);
      this.nextStep++;
    }
  }

  private step(n: number, t: number) {
    const s = n % 16;
    const bar = Math.floor(n / 16) % 4;
    const root = [43.65, 43.65, 51.91, 38.89][bar];
    if (s % 4 === 0) this.kick(t);
    if (s % 4 === 2) this.hat(t, 0.16, 0.09);
    if (s % 2 === 1) this.hat(t, 0.04, 0.03);
    if (s % 4 !== 0) this.voice(t, s % 8 === 7 ? root * 2 : root, 'sawtooth', 0.16, 0.13, 320);
    if (s === 0 || s === 6 || s === 11)
      for (const r of [4, 4.757, 5.993]) this.voice(t, root * r, 'triangle', 0.075, 0.32, 2400);
  }

  private env(t: number, peak: number, len: number, out: AudioNode): GainNode {
    const g = new GainNode(this.ctx!, { gain: 0 });
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + len);
    g.connect(out);
    return g;
  }

  private kick(t: number) {
    const o = new OscillatorNode(this.ctx!, { frequency: 150 });
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    o.connect(this.env(t, 0.9, 0.34, this.wall));
    o.start(t);
    o.stop(t + 0.36);
    this.duck.gain.setValueAtTime(0.25, t);
    this.duck.gain.linearRampToValueAtTime(1, t + 0.26);
  }

  private hat(t: number, peak: number, len: number) {
    const n = new AudioBufferSourceNode(this.ctx!, { buffer: this.noise });
    const f = new BiquadFilterNode(this.ctx!, { type: 'highpass', frequency: 7500 });
    n.connect(f).connect(this.env(t, peak, len, this.duck));
    n.start(t);
    n.stop(t + len);
  }

  private voice(t: number, hz: number, type: OscillatorType, peak: number, len: number, cut: number) {
    const o = new OscillatorNode(this.ctx!, { type, frequency: hz });
    const f = new BiquadFilterNode(this.ctx!, { type: 'lowpass', frequency: cut, Q: 3 });
    o.connect(f).connect(this.env(t, peak, len, this.duck));
    o.start(t);
    o.stop(t + len);
  }
}
