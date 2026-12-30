/**
 * A synthesised Afrobeats and R&B groove, so there are no audio files to load or license.
 * The drums play a 3-3-2 rhythm rather than a kick on every beat.
 * It also owns the beat clock: the lights follow beat() whether or not sound is on.
 */
const BPM = 104;
const SPB = 60 / BPM;

/** MIDI note number to frequency. */
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// Dmaj9, C#m7, F#m9, E6: warm and unresolved, so it can go round all night.
const CHORDS = [
  { root: 38, fifth: 7, notes: [54, 57, 61, 64] },
  { root: 37, fifth: 7, notes: [52, 56, 59, 64] },
  { root: 42, fifth: -5, notes: [52, 57, 61, 68] },
  { root: 40, fifth: 7, notes: [52, 56, 61, 66] },
];

// One line per bar: sixteenth-note position, then the note.
const MELODY: Record<number, number>[] = [
  { 2: 73, 5: 76, 8: 73, 11: 71, 14: 69 },
  { 0: 71, 3: 68, 6: 71, 12: 73 },
  { 2: 69, 5: 73, 8: 76, 10: 78, 13: 76 },
  { 0: 73, 3: 71, 6: 68, 11: 66, 14: 68 },
];

export class Sound {
  on = false;
  private ctx?: AudioContext;
  private master!: GainNode;
  private wall!: BiquadFilterNode;
  private duck!: GainNode;
  private noise!: AudioBuffer;
  private room!: AudioNode;
  private echo!: AudioNode;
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
    this.wall.frequency.setTargetAtTime(220 * Math.pow(82, v), this.ctx.currentTime, 0.08);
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
    this.master.gain.setTargetAtTime(this.on ? 0.85 : 0, ctx.currentTime, 0.12);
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
    this.wall = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 220, Q: 0.6 });
    this.duck = new GainNode(ctx, { gain: 1 });
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 8 });
    this.duck.connect(this.wall);
    this.wall.connect(limiter).connect(this.master).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // A small room and a dotted echo, both generated.
    const tail = ctx.createBuffer(2, ctx.sampleRate * 1.7, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const t = tail.getChannelData(c);
      for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / t.length, 3.2);
    }
    const reverb = new ConvolverNode(ctx, { buffer: tail });
    this.room = new GainNode(ctx, { gain: 0.32 });
    this.room.connect(reverb).connect(this.duck);
    const delay = new DelayNode(ctx, { maxDelayTime: 2, delayTime: SPB * 0.75 });
    const back = new GainNode(ctx, { gain: 0.36 });
    const dull = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2600 });
    this.echo = new GainNode(ctx, { gain: 0.35 });
    this.echo.connect(delay).connect(dull).connect(back).connect(delay);
    dull.connect(this.duck);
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

  private step(n: number, time: number) {
    const s = n % 16;
    const bar = Math.floor(n / 16);
    const part = Math.floor(bar / 4) % 4; // four bars each: groove, melody, full, breakdown
    const chord = CHORDS[bar % 4];
    // Off-beat sixteenths sit a little late, which gives the shuffle.
    const t = time + (s % 2 ? SPB * 0.035 : 0);
    const drums = part !== 3 || bar % 4 === 3;

    if (s === 0 || s === 8) this.kick(t, 0.95);
    if (s === 10 && bar % 2) this.kick(t, 0.5);
    if (drums) {
      if (s === 3 || s === 11) this.rim(t);
      if (s === 6 || s === 14) this.snare(t, part === 2 ? 0.8 : 0.62);
      if (bar % 4 === 3 && s === 15) this.snare(t, 0.35);
    }
    this.shaker(t, [0.13, 0.06, 0.19, 0.08][s % 4]);
    const conga = { 2: 196, 5: 262, 7: 262, 10: 196, 13: 294, 15: 262 }[s];
    if (conga && (part > 0 || bar % 2)) this.conga(t, conga, s === 13 ? 0.2 : 0.13);

    const bass = { 0: [0, 4.5], 6: [0, 1.6], 10: [chord.fifth, 2.6], 14: [12, 1.5] }[s];
    if (bass) this.bass(t, hz(chord.root + bass[0]), (bass[1] * SPB) / 4);

    const stab = { 0: [0.11, 1.9], 6: [0.075, 0.5], 11: [0.085, 0.9] }[s];
    if (stab) chord.notes.forEach((m, i) => this.keys(t + i * 0.009, hz(m), stab[0], stab[1], (i - 1.5) * 0.32));

    if (part > 0) {
      const note = MELODY[bar % 4][s];
      if (note) this.pluck(t, hz(note), part === 3 ? 0.17 : 0.22);
    }
  }

  private env(t: number, peak: number, len: number, out: AudioNode, attack = 0.002): GainNode {
    const g = new GainNode(this.ctx!, { gain: 0 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0004, t + attack + len);
    g.connect(out);
    return g;
  }

  private tone(t: number, freq: number, len: number, type: OscillatorType = 'sine'): OscillatorNode {
    const o = new OscillatorNode(this.ctx!, { type, frequency: freq });
    o.start(t);
    o.stop(t + len);
    return o;
  }

  private hiss(t: number, len: number, type: BiquadFilterType, freq: number, q = 0.7): AudioNode {
    const n = new AudioBufferSourceNode(this.ctx!, { buffer: this.noise });
    n.start(t);
    n.stop(t + Math.min(len, 0.19));
    return n.connect(new BiquadFilterNode(this.ctx!, { type, frequency: freq, Q: q }));
  }

  private kick(t: number, peak: number) {
    const o = this.tone(t, 125, 0.42);
    o.frequency.setValueAtTime(125, t);
    o.frequency.exponentialRampToValueAtTime(47, t + 0.075);
    o.connect(this.env(t, peak, 0.36, this.wall));
    this.duck.gain.setValueAtTime(0.62, t);
    this.duck.gain.linearRampToValueAtTime(1, t + 0.2);
  }

  private snare(t: number, peak: number) {
    // Three quick bursts, like several hands.
    for (const [late, v] of [[0, 0.5], [0.011, 0.6], [0.022, 1]]) {
      const g = this.env(t + late, peak * v, late > 0.02 ? 0.13 : 0.02, this.duck);
      this.hiss(t + late, 0.16, 'bandpass', 1700, 0.8).connect(g);
      if (late > 0.02) g.connect(this.room);
    }
    this.tone(t, 185, 0.1).connect(this.env(t, peak * 0.4, 0.08, this.duck));
  }

  private rim(t: number) {
    this.tone(t, 1720, 0.05, 'triangle').connect(this.env(t, 0.3, 0.035, this.duck));
    this.tone(t, 820, 0.04).connect(this.env(t, 0.12, 0.03, this.duck));
  }

  private shaker(t: number, peak: number) {
    this.hiss(t, 0.09, 'highpass', 6200).connect(this.env(t, peak, 0.05, this.duck, 0.014));
  }

  private conga(t: number, freq: number, peak: number) {
    const o = this.tone(t, freq * 1.25, 0.24);
    o.frequency.setValueAtTime(freq * 1.25, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.03);
    const g = this.env(t, peak, 0.17, this.duck);
    o.connect(g);
    g.connect(this.room);
  }

  private bass(t: number, freq: number, len: number) {
    const g = this.env(t, 0.34, len + 0.12, this.duck, 0.012);
    this.tone(t, freq, len + 0.2).connect(g);
    // A quiet octave above, so the line is heard on phone speakers too.
    this.tone(t, freq * 2, len + 0.2, 'triangle').connect(this.env(t, 0.13, len, this.duck, 0.01));
  }

  /** Electric piano: one sine wave bending another. */
  private keys(t: number, freq: number, peak: number, len: number, pan: number) {
    const p = new StereoPannerNode(this.ctx!, { pan });
    p.connect(this.duck);
    p.connect(this.room);
    const o = this.tone(t, freq, len + 0.1);
    const bend = new GainNode(this.ctx!, { gain: 0 });
    bend.gain.setValueAtTime(freq * 1.5, t);
    bend.gain.exponentialRampToValueAtTime(freq * 0.12, t + 0.45);
    this.tone(t, freq, len + 0.1).connect(bend).connect(o.frequency);
    o.connect(this.env(t, peak, len, p, 0.006));
    this.tone(t, freq * 6, 0.12).connect(this.env(t, peak * 0.12, 0.1, p));
  }

  /** A muted guitar-like pluck for the melody. */
  private pluck(t: number, freq: number, peak: number) {
    const f = new BiquadFilterNode(this.ctx!, { type: 'lowpass', frequency: 3200, Q: 2 });
    f.frequency.setValueAtTime(3600, t);
    f.frequency.exponentialRampToValueAtTime(600, t + 0.22);
    const g = this.env(t, peak, 0.34, this.duck, 0.004);
    this.tone(t, freq, 0.4, 'triangle').connect(f);
    this.tone(t, freq * 1.004, 0.4, 'sawtooth').connect(new GainNode(this.ctx!, { gain: 0.22 })).connect(f);
    f.connect(g);
    g.connect(this.echo);
    g.connect(this.room);
  }
}
