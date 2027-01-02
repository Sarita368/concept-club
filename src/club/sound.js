// One track, heard from wherever you are: soft and muffled through the doors, full and bright by the stage speakers.
// "DESIRES" from Pixabay. It plays from the first moment the browser allows, and stays off for
// anyone who has pressed Mute.
const button = document.querySelector('#sound');
// Each place: position on the journey, top end in Hz, loudness, how much of the room you hear, low cut in Hz, bass in dB.
// The bass is held right back at the door, where a muffled track is otherwise nothing but thump, and comes in room by room.
const PLACES = [
  [0, 620, .42, 0, 150, -12], [1, 1400, .44, .3, 85, -10], [1.9, 2000, .47, .26, 65, -8], [2.2, 5200, .56, .18, 40, -5], [2.9, 6000, .59, .18, 38, -4.5],
  [3.2, 8500, .7, .16, 32, -3.5], [3.9, 9500, .74, .14, 30, -3], [4.2, 15000, .84, .09, 26, -1.5], [5, 19000, .93, .05, 24, -1],
];
let ctx, song, low, cut, bass, dry, wet, out, ear, bins, on = false, now = 0;
function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)(); song = new Audio(`${import.meta.env.BASE_URL}desires.mp3`); song.loop = true; song.preload = 'auto';
  low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 620, Q: -2 }); cut = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 150, Q: -3 }); bass = new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 140, gain: -12 }); dry = ctx.createGain(); dry.gain.value = PLACES[0][2]; wet = ctx.createGain(); wet.gain.value = 0; out = ctx.createGain(); out.gain.value = 0; ear = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: .3 }); bins = new Uint8Array(ear.frequencyBinCount);
  const n = ctx.sampleRate * 2.2, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; }
  const hall = new ConvolverNode(ctx, { buffer: b }), src = ctx.createMediaElementSource(song), safe = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 6 });
  src.connect(ear); src.connect(low).connect(cut).connect(bass); bass.connect(dry).connect(out); bass.connect(hall).connect(wet).connect(out); out.connect(safe).connect(ctx.destination);
}
function tell() { button.textContent = on ? 'Mute' : 'Play music'; }
async function play(want) {
  try { if (!ctx) build(); on = want; tell(); if (on) { await Promise.race([ctx.resume(), new Promise((_, no) => setTimeout(no, 1500))]); await song.play(); } out.gain.setTargetAtTime(on ? .8 : 0, ctx.currentTime, on ? .9 : .15); // drifts in, never bursts in
     if (!on) setTimeout(() => on || song.pause(), 700); }
  catch { on = false; tell(); }
}
const memory = { get muted() { try { return localStorage.getItem('muted') === '1'; } catch { return this.now; } }, set muted(v) { this.now = v; try { localStorage.setItem('muted', v ? '1' : '0'); } catch {} }, now: false };
button.addEventListener('click', () => { memory.muted = on; play(!on); });
/** Start the music unless the visitor has chosen quiet. */
const start = async () => { if (!on && !memory.muted) await play(true); };
/** On arrival: play at once if the browser lets us. Most wait for a touch, so otherwise the first one anywhere starts it. */
async function arrive() {
  if (memory.muted || on) return; try { if (!ctx) build(); ctx.resume().catch(() => {}); } catch { return; }
  await new Promise((r) => setTimeout(r, 250)); if (ctx.state === 'running') await start(); if (on) return;
  const events = ['pointerdown', 'pointerup', 'touchend', 'keydown'], first = async (e) => {
    if (e.target.closest?.('#sound')) return; await start(); if (on || memory.muted) for (const n of events) removeEventListener(n, first, true);
  };
  for (const n of events) addEventListener(n, first, true);
}
document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) song.pause(); else if (on) song.play().catch(() => {}); });
/** A short sound made on the spot: the scan, and the air as the doors part. */
function effect(kind) {
  if (!ctx || !on) return; const t = ctx.currentTime, g = ctx.createGain(); g.connect(ctx.destination);
  if (kind === 'scan') { const o = new OscillatorNode(ctx, { type: 'sine', frequency: 320 }); o.frequency.exponentialRampToValueAtTime(940, t + 1.1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035, t + .1); g.gain.linearRampToValueAtTime(0, t + 1.15); o.connect(g); o.start(t); o.stop(t + 1.2); return () => g.gain.setTargetAtTime(0, ctx.currentTime, .04); }
  for (const [f, d] of [[784, 0], [1175, .11]]) { const o = new OscillatorNode(ctx, { frequency: f }), e = ctx.createGain(); e.gain.setValueAtTime(0, t + d); e.gain.linearRampToValueAtTime(.07, t + d + .01); e.gain.exponentialRampToValueAtTime(.0005, t + d + .5); o.connect(e).connect(ctx.destination); o.start(t + d); o.stop(t + d + .6); }
  const n = ctx.sampleRate * 1.8, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = new AudioBufferSourceNode(ctx, { buffer: b }), f = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 2600, Q: .6 }); f.frequency.exponentialRampToValueAtTime(420, t + 1.7); g.gain.setValueAtTime(0, t + .15); g.gain.linearRampToValueAtTime(.09, t + .3); g.gain.exponentialRampToValueAtTime(.001, t + 1.8); s.connect(f).connect(g); s.start(t + .1);
}
export const sound = {
  start, arrive, effect, get on() { return on; },
  /** Move the listener: `p` is the position along the journey, `open` how far the doors are open. */
  at(p, open) {
    if (!ctx || !on || performance.now() - now < 60) return; now = performance.now(); if (p < 1) p = Math.max(p, open * .55);
    let k = 1; while (k < PLACES.length - 1 && PLACES[k][0] < p) k++; const a = PLACES[k - 1], b = PLACES[k], m = Math.min(1, Math.max(0, (p - a[0]) / (b[0] - a[0]))), t = ctx.currentTime;
    const mix = (n) => a[n] + (b[n] - a[n]) * m;
    low.frequency.setTargetAtTime(a[1] * (b[1] / a[1]) ** m, t, .18); dry.gain.setTargetAtTime(mix(2), t, .2); wet.gain.setTargetAtTime(mix(3) * .6, t, .2); cut.frequency.setTargetAtTime(mix(4), t, .2); bass.gain.setTargetAtTime(mix(5), t, .2);
  },
  beat() { if (!ctx || !on) return 0; ear.getByteFrequencyData(bins); return Math.max(0, (bins[1] + bins[2]) / 510 - .62) * 2.4; },
};
