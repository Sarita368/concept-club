import { findRhythm } from './tempo';

/** The music, from the public folder. Any MP3 works: its beat is found when it loads. */
const TRACK = '/desires.mp3';

/**
 * Plays the track, muffled while the door is shut. If the file is missing, a simple
 * built-in R&B groove plays instead. This also owns the beat clock: the lights and
 * dancers follow beat() whether or not sound is on.
 */
const BPM = 92;
const SPB = 60 / BPM;

/** MIDI note number to frequency. */
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// Two per bar: Dbmaj9, C7 with a sharp fifth, Fm9, then Ebm9 to Ab13. Smooth, late-night R&B.
const CHORDS = [
  { root: 37, notes: [53, 56, 60, 63] },
  { root: 37, notes: [53, 58, 60, 63] },
  { root: 36, notes: [52, 58, 60, 63] },
  { root: 36, notes: [52, 56, 58, 63] },
  { root: 41, notes: [51, 56, 60, 67] },
  { root: 41, notes: [51, 58, 60, 65] },
  { root: 39, notes: [54, 58, 61, 65] },
  { root: 32, notes: [54, 58, 60, 65] },
];

// One line per bar: sixteenth-note position, then the note. Short answers between the chords.
const MELODY: Record<number, number>[] = [
  { 6: 75, 7: 77, 10: 80, 13: 77 },
  { 3: 75, 6: 72, 10: 68 },
  { 6: 72, 8: 75, 11: 79, 14: 77 },
  { 2: 75, 5: 73, 8: 72, 11: 70, 14: 68 },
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
  private track?: { start: number; bpm: number; from: number };
  private loading?: Promise<void>;
  private timer = 0;
  private nextStep = 0;
  private origin = performance.now() / 1000;
  private open = 0;

  beat(): number {
    if (this.track && this.ctx) {
      // What is being heard now, allowing for the delay on wireless headphones.
      const heard = this.ctx.currentTime - (this.ctx.outputLatency || 0) - this.track.start;
      return this.track.from + (heard * this.track.bpm) / 60;
    }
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
      await (this.loading ??= this.loadTrack());
      if (this.on && !this.track) this.startGroove();
    } else {
      clearInterval(this.timer);
    }
    this.master.gain.setTargetAtTime(this.on ? 0.85 : 0, ctx.currentTime, 0.12);
    return this.on;
  }

  /** Fetched the first time sound is turned on, so nobody downloads music they don't hear. */
  private async loadTrack() {
    const ctx = this.ctx!;
    try {
      const res = await fetch(TRACK);
      const audio = await ctx.decodeAudioData(await res.arrayBuffer());
      const { bpm, first, loopEnd } = findRhythm(audio);
      const source = new AudioBufferSourceNode(ctx, { buffer: audio, loop: true, loopStart: first, loopEnd });
      source.connect(new GainNode(ctx, { gain: 0.8 })).connect(this.wall);
      // Join the dancing at the start of an eight-beat phrase.
      const from = Math.ceil(this.beat() / 8) * 8;
      const start = ctx.currentTime + 0.05;
      source.start(start, first);
      this.track = { start, bpm, from };
    } catch (err) {
      console.warn(`${TRACK} could not be played, using the built-in groove.`, err);
    }
  }

  private startGroove() {
    clearInterval(this.timer);
    this.nextStep = Math.ceil(this.beat() * 4) + 1;
    this.timer = window.setInterval(() => this.schedule(), 40);
  }

  /** Pause with the tab, without changing the visitor's choice. */
  hidden(h: boolean) {
    if (!this.ctx || !this.on) return;
    if (h) void this.ctx.suspend();
    else {
      void this.ctx.resume();
      if (!this.track) this.nextStep = Math.ceil(this.beat() * 4) + 1;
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
    const part = Math.floor(bar / 4) % 4; // four bars each: chords and beat, melody, full, stripped back
    const chord = CHORDS[(bar % 4) * 2 + (s < 8 ? 0 : 1)];
    // Off-beat sixteenths sit late, which gives the laid-back swing.
    const t = time + (s % 2 ? SPB * 0.045 : 0);
    const drums = part !== 3 || bar % 4 > 1;

    if (s === 0 || (s === 10 && drums)) this.kick(t, s ? 0.8 : 0.95);
    if (s === 7 && bar % 2 && drums) this.kick(t, 0.5);
    if (s === 4 || s === 12) {
      this.snap(t);
      // The snare lands just behind the beat.
      if (drums) this.snare(t + 0.008, 0.6);
    }
    if (drums) {
      if (s % 2 === 0) this.hat(t, s % 4 === 2 ? 0.17 : 0.11);
      if (s === 9 || s === 15) this.hat(t, 0.06);
      // A quick triplet roll now and then.
      if (s === 14 && bar % 2) for (const k of [1, 2]) this.hat(t + (k * SPB) / 6, 0.09);
    }

    const root = hz(chord.root > 38 ? chord.root - 12 : chord.root);
    if (s === 0) this.bass(t, root, SPB * 1.6);
    if (s === 7) this.bass(t, root, SPB * 0.4);
    if (s === 10 || (s === 8 && bar % 4 === 3)) this.bass(t, root, SPB * 1.1);

    if (s === 0 || s === 8) {
      if (s === 0 || bar % 4 === 3) this.pad(t, chord.notes, SPB * (bar % 4 === 3 ? 2 : 4));
      chord.notes.forEach((m, i) => this.keys(t + i * 0.016, hz(m), s ? 0.075 : 0.1, 2.1, (i - 1.5) * 0.32));
    }
    if (s === 14) chord.notes.slice(1).forEach((m, i) => this.keys(t + i * 0.01, hz(m), 0.045, 0.6, (i - 1) * 0.4));

    if (part > 0) {
      const note = MELODY[bar % 4][s];
      if (note) this.pluck(t, hz(note), part === 2 ? 0.17 : 0.13);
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

  private snap(t: number) {
    const g = this.env(t, 0.5, 0.05, this.duck);
    this.hiss(t, 0.07, 'bandpass', 2700, 5).connect(g);
    g.connect(this.room);
  }

  private hat(t: number, peak: number) {
    this.hiss(t, 0.06, 'highpass', 8000).connect(this.env(t, peak, 0.035, this.duck));
  }

  /** Slow, soft strings under the chords. */
  private pad(t: number, notes: number[], len: number) {
    const f = new BiquadFilterNode(this.ctx!, { type: 'lowpass', frequency: 750, Q: 0.4 });
    const g = new GainNode(this.ctx!, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.45);
    g.gain.setValueAtTime(0.05, t + len - 0.2);
    g.gain.linearRampToValueAtTime(0, t + len + 0.5);
    f.connect(g);
    g.connect(this.duck);
    g.connect(this.room);
    for (const m of notes) for (const wide of [0.997, 1.003]) this.tone(t, hz(m) * wide, len + 0.6, 'sawtooth').connect(f);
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
