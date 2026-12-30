export interface Rhythm {
  bpm: number;
  /** Seconds to the first beat. */
  first: number;
  /** Where to jump back from, a whole number of bars later and before any fade-out. */
  loopEnd: number;
}

const HOP = 512;

/** Finds the beat of a track, so the lights and dancers can follow any music dropped in. */
export function findRhythm(audio: AudioBuffer): Rhythm {
  const rate = audio.sampleRate;
  const a = audio.getChannelData(0);
  const b = audio.getChannelData(Math.min(1, audio.numberOfChannels - 1));
  const frames = Math.floor(a.length / HOP);
  const hits = new Float32Array(frames);
  const loud = new Float32Array(frames);
  const thump = new Float32Array(frames); // like hits, but big drums count for more than small ones
  let low = 0;
  let lastBass = 0;
  let lastRest = 0;
  // How suddenly each moment gets louder, counting drums in the bass and in everything above it.
  for (let f = 0; f < frames; f++) {
    let bass = 0;
    let rest = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i++) {
      const s = (a[i] + b[i]) / 2;
      low += (s - low) * 0.02;
      bass += low * low;
      rest += (s - low) * (s - low);
    }
    loud[f] = bass + rest;
    const lb = Math.log(1e-3 + bass);
    const lr = Math.log(1e-3 + rest);
    if (f) thump[f] = Math.max(0, Math.sqrt(loud[f]) - Math.sqrt(loud[f - 1]));
    if (f) hits[f] = Math.max(0, lb - lastBass) + 0.6 * Math.max(0, lr - lastRest);
    lastBass = lb;
    lastRest = lr;
  }
  const mean = hits.reduce((s, x) => s + x, 0) / frames;

  // How strongly the hits repeat at a given speed.
  const pulse = (bpm: number): number => {
    const step = (2 * Math.PI * bpm * HOP) / (60 * rate);
    let re = 0;
    let im = 0;
    for (let f = 0; f < frames; f++) {
      const h = hits[f] - mean;
      re += h * Math.cos(step * f);
      im += h * Math.sin(step * f);
    }
    return Math.hypot(re, im);
  };
  const score = (bpm: number) => {
    // People tend to feel the beat somewhere around 100 a minute.
    const comfort = Math.exp(-0.5 * (Math.log2(bpm / 100) / 0.45) ** 2);
    // A real beat also divides neatly into halves and quarters; a chance match doesn't.
    return comfort * (pulse(bpm) + 0.6 * pulse(bpm * 2) + 0.8 * pulse(bpm * 4));
  };
  let bpm = 100;
  let best = 0;
  const search = (from: number, to: number, by: number) => {
    for (let x = from; x <= to; x += by) {
      const s = score(x);
      if (s > best) [best, bpm] = [s, x];
    }
  };
  search(68, 146, 0.2);
  search(bpm - 0.2, bpm + 0.2, 0.02);

  const beat = 60 / bpm;
  // The first beat is wherever a steady count lands on the most hits.
  let first = 0;
  let most = -1;
  for (let k = 0; k < 48; k++) {
    const from = (k / 48) * beat;
    let sum = 0;
    for (let t = from; t < audio.duration; t += beat) {
      const f = Math.round((t * rate) / HOP);
      sum += Math.max(thump[f - 1] ?? 0, thump[f] ?? 0, thump[f + 1] ?? 0);
    }
    if (sum > most) [most, first] = [sum, from];
  }
  const bar = beat * 4;
  const energy = (from: number) => {
    let sum = 0;
    const end = Math.min(frames, Math.floor(((from + bar) * rate) / HOP));
    for (let f = Math.floor((from * rate) / HOP); f < end; f++) sum += loud[f];
    return sum;
  };
  let bars = Math.max(1, Math.floor((audio.duration - first) / bar));
  const usual = Array.from({ length: bars }, (_, i) => energy(first + i * bar)).sort((x, y) => x - y)[bars >> 1];
  while (bars > 4 && energy(first + (bars - 1) * bar) < usual * 0.75) bars--;
  return { bpm, first, loopEnd: first + bars * bar };
}
