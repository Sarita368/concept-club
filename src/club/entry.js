// The scanner by the doors. Hold it and it "reads" your finger, then the doors open and you walk in.
// It is only for show: nothing is read, stored or sent. It is the only way through the doors, apart from
// the room links at the side. Once you have been in, you can come and go by scrolling.
import { sound } from './sound.js';
const pad = document.querySelector('#pad'), note = document.querySelector('#note'), HOLD = 1000;
const ASK = matchMedia('(hover: hover) and (pointer: fine)').matches ? 'Press and hold the scanner' : 'Hold your finger on the glass'; note.textContent = ASK;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let timer, hush, down = 0, tries = 0;
function walk() { // stroll into the hall, unless the visitor takes over
  const to = document.querySelector('#hall').offsetTop + innerHeight * 1.1, from = scrollY, t0 = performance.now() + 900, long = 7500; let stop = false;
  const quit = () => { stop = true; }; for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, quit, { once: true, passive: true });
  if (calm.matches) { scrollTo(0, to); return; }
  const step = (now) => { if (stop) return; const x = Math.min(1, Math.max(0, (now - t0) / long)), k = x * x * x * (x * (x * 6 - 15) + 10); if (now > t0) scrollTo(0, from + (to - from) * k); if (x < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
}
function begin() { if (entry.done || timer) return; sound.play(true).then(() => { if (timer) hush = sound.effect('scan'); }); pad.classList.add('on'); note.textContent = 'Reading…'; timer = setTimeout(pass, HOLD); }
function cancel() { if (!timer) return; clearTimeout(timer); timer = 0; hush?.(); pad.classList.remove('on'); note.textContent = 'Keep holding for a second'; }
function pass() { timer = 0; entry.done = true; entry.lock(false); entry.free = true; pad.classList.add('ok'); note.textContent = 'You’re in'; sound.effect('open'); navigator.vibrate?.(30); walk(); }
pad.addEventListener('pointerdown', (e) => { e.preventDefault(); down = e.timeStamp; pad.setPointerCapture?.(e.pointerId); begin(); });
// Go by when the finger really went down and up, so a slow phone never misses a good hold. After two short tries, let them in anyway.
for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, (e) => { if (!timer) return; if (e.timeStamp - down > HOLD * .85 || (n === 'pointerup' && ++tries > 2)) { clearTimeout(timer); pass(); } else cancel(); });
pad.addEventListener('click', (e) => { if (!e.detail) begin(); }); // keyboard and screen readers: one press is enough
pad.addEventListener('contextmenu', (e) => e.preventDefault());
let locked = false, calmDown;
/** Somebody is trying to scroll past closed doors: show them the scanner. */
function nudge(e) {
  if (!locked || timer) return; if (e.type === 'keydown' && !['ArrowDown', 'PageDown', 'End', ' '].includes(e.key)) return; if (e.type === 'keydown' && e.target.closest?.('button, a, input, dialog')) return;
  if (e.target.closest?.('dialog')) return; if (e.cancelable) e.preventDefault(); if (calmDown) return;
  note.textContent = 'The doors open with your fingerprint. ' + ASK; pad.classList.add('nudge'); calmDown = setTimeout(() => { calmDown = 0; pad.classList.remove('nudge'); }, 1300);
}
export const entry = {
  done: false,
  free: false, // has been let in once
  /** Hold the page still while the doors are shut. */
  lock(on) { if (on === locked) return; locked = on; for (const e of ['wheel', 'touchmove', 'keydown']) (on ? addEventListener : removeEventListener)(e, nudge, { passive: false }); // gone once inside, so scrolling stays smooth
    document.documentElement.classList.toggle('locked', on); },
  /** Keep the fingerprint sitting on the glass as the view moves. */
  place(v, i, f) {
    const show = i === 0 && f < .1; if (i > 0 || f > .2) { if (entry.done && i > 0) { entry.done = false; pad.classList.remove('on', 'ok'); note.textContent = ASK; } }
    pad.style.visibility = show ? 'visible' : 'hidden'; if (!show) return; const c = v.c; if (!c.pad) return;
    const d = c.pad.map((p, a) => p - v.pos[a]), dot = (b) => d[0] * b[0] + d[1] * b[1] + d[2] * b[2], z = dot(c.fwd), box = document.querySelector('#c');
    const x = (dot(c.right) / (z * v.tx) * .5 + .5) * box.clientWidth, y = (.5 - dot(c.up) / (z * v.ty) * .5) * box.clientHeight, s = c.padr * 2 / (z * v.ty * 2) * box.clientHeight;
    pad.style.width = pad.style.height = s + 'px'; pad.style.transform = `translate(${x - s / 2}px,${y - s / 2}px) scaleX(.96)`; pad.style.opacity = 1 - Math.min(1, f / .08);
  },
};
