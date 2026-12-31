import './style.css';
import { gels } from './gels';
import { Sound } from './sound';
import { setUpBooking } from './booking';
import { nextEvent, timeLeft } from './event';
import type { ClubScene } from './scene';

type Stage = 'door' | 'opening' | 'inside';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('stage');
const enter = $<HTMLButtonElement>('enter');
const hint = $('hint');
const fade = $('fade');
const live = $('live');

const sound = new Sound();
let stage: Stage = 'door';
let gel = 0;

/* ---- Motion: follows the device setting until the visitor chooses ---- */

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const saved = (() => {
  try {
    return localStorage.getItem('liquid-state-motion');
  } catch {
    return null;
  }
})();
let motionChoice = saved;
const calm = () => (motionChoice ? motionChoice === 'off' : reduced.matches);

function applyMotion() {
  $('motion').querySelector('span')!.textContent = calm() ? 'off' : 'on';
  club?.setCalm(calm());
}

/* ---- Stages ---- */

function setStage(next: Stage) {
  stage = next;
  document.body.dataset.stage = next;
  const touch = matchMedia('(pointer: coarse)').matches;
  hint.textContent =
    next === 'inside'
      ? touch
        ? 'Tap to throw liquid. Drag to pour it.'
        : 'Click to throw liquid. Drag to pour it.'
      : '';
}

function arrive() {
  setStage('inside');
  history.replaceState(null, '', '#inside');
  $('title').focus({ preventScroll: true });
  live.textContent = 'You are inside Liquid State.';
}

/** Cut straight to a stage behind a short fade. */
let cutting = false;
async function cut(to: 'door' | 'inside') {
  if (cutting) return;
  cutting = true;
  fade.classList.add('on');
  await new Promise((r) => setTimeout(r, 320));
  await ready;
  club?.jump(to === 'inside');
  if (!club) sound.setOpen(to === 'inside' ? 1 : 0);
  if (to === 'inside') arrive();
  else {
    setStage('door');
    history.replaceState(null, '', location.pathname);
    enter.focus({ preventScroll: true });
  }
  fade.classList.remove('on');
  cutting = false;
}

async function openDoor() {
  if (stage !== 'door' || cutting) return;
  if (calm()) return cut('inside');
  setStage('opening');
  await ready;
  if (!club) return cut('inside');
  await club.open();
  // Skip may have finished the journey first.
  if ((stage as Stage) === 'opening' && !cutting) arrive();
}

/* ---- Event and countdown ---- */

let event = nextEvent();

function showEvent() {
  $('event-name').textContent = event.name;
  $('event-about').textContent = `${event.about}.`;
  $('event-when').textContent = event.when;
  club?.setHearts(event.hearts);
}

function tick() {
  const now = Date.now();
  if (now >= event.end.getTime()) {
    event = nextEvent();
    showEvent();
  }
  const left = timeLeft(event, now);
  club?.setCountdown(left);
  const units = ['day', 'hour', 'minute', 'second'];
  $('timer').textContent = left.some(Boolean)
    ? `${left.map((n, i) => `${n} ${units[i]}${n === 1 ? '' : 's'}`).join(', ')} to go`
    : 'The doors are open now';
  // Wake just after the next whole second.
  setTimeout(tick, 1005 - (Date.now() % 1000));
}

/* ---- Buttons ---- */

enter.addEventListener('click', openDoor);
$('skip').addEventListener('click', () => cut('inside'));
$('back').addEventListener('click', () => cut('door'));

function nextGel() {
  gel = (gel + 1) % gels.length;
  const g = gels[gel];
  club?.setGel(g, !calm());
  document.documentElement.style.setProperty('--gel-a', g.a);
  document.documentElement.style.setProperty('--gel-b', g.b);
  live.textContent = `Lights: ${g.name}`;
}
$('colour').addEventListener('click', nextGel);
$('spill').addEventListener('click', () => club?.spill());
setUpBooking(
  () => event,
  () => club?.spill(),
);

$('sound').addEventListener('click', async () => {
  const on = await sound.toggle();
  $('sound').querySelector('span')!.textContent = on ? 'on' : 'off';
});

$('motion').addEventListener('click', () => {
  motionChoice = calm() ? 'on' : 'off';
  try {
    localStorage.setItem('liquid-state-motion', motionChoice);
  } catch {
    /* Private browsing: the choice lasts for this visit. */
  }
  applyMotion();
  if (stage === 'opening' && calm()) void cut('inside');
});
reduced.addEventListener('change', applyMotion);
document.addEventListener('visibilitychange', () => sound.hidden(document.hidden));

/* ---- Steering ---- */

let down: { x: number; y: number; t: number } | null = null;

function point(e: PointerEvent) {
  club?.point((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, down !== null);
}

canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return;
  down = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  canvas.setPointerCapture(e.pointerId);
  point(e);
});
addEventListener('pointermove', (e) => {
  if (e.isPrimary) point(e);
});
canvas.addEventListener('pointerup', (e) => {
  if (!e.isPrimary || !down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  if (stage === 'inside' && moved < 10 && e.timeStamp - down.t < 350) club?.drop();
  down = null;
  club?.release();
});
canvas.addEventListener('pointercancel', () => {
  down = null;
  club?.release();
});

const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-0.15, 0],
  ArrowRight: [0.15, 0],
  ArrowUp: [0, 0.15],
  ArrowDown: [0, -0.15],
};
addEventListener('keydown', (e) => {
  if ($<HTMLDialogElement>('booking').open) return;
  if (e.key === 'Escape' && stage !== 'inside') void cut('inside');
  if (stage === 'inside' && arrows[e.key]) {
    e.preventDefault();
    club?.nudge(...arrows[e.key]);
  }
});
addEventListener('keyup', (e) => {
  if (arrows[e.key]) club?.release();
});

/* ---- Start: the page is usable first, then the 3D scene loads ---- */

let club: ClubScene | undefined;
const noGl = () => {
  club = undefined;
  document.body.classList.add('no-gl');
};
setStage('door');
applyMotion();
showEvent();
tick();

const ready = import('./scene')
  .then(({ ClubScene }) => {
    club = new ClubScene({
      canvas,
      beat: () => sound.beat(),
      onOpen: (v) => sound.setOpen(v),
      onLost: noGl,
    });
    applyMotion();
    club.setHearts(event.hearts);
    club.setCountdown(timeLeft(event));
  })
  .catch((err) => {
    console.warn('3D scene unavailable, showing the still version.', err);
    noGl();
  });

// Adding #inside to the address goes straight to the room.
if (location.hash === '#inside') {
  void ready.then(() => {
    club?.jump(true);
    arrive();
  });
}
