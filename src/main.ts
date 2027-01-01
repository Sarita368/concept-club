import './club/journey.js';
import { setUpBooking } from './booking';
import { nextEvent, timeLeft } from './event';

/** The words on the page: the event, the countdown and the booking panel. The club itself is in club/journey.js. */

let event = nextEvent();
const set = (id: string, text: string) => (document.getElementById(id)!.textContent = text);
const timer = document.getElementById('timer')!;
const UNITS = ['day', 'hour', 'min', 'sec'];
const boxes = UNITS.map(() => {
  const box = document.createElement('span');
  box.append(document.createElement('b'), document.createTextNode(''));
  timer.append(box);
  return box;
});

function announce() {
  set('event-name', event.name);
  set('event-about', `${event.about}.`);
  set('event-when', `${event.when}.`);
}

function tick() {
  const next = nextEvent();
  if (next.start.getTime() !== event.start.getTime()) {
    event = next;
    announce();
  }
  timeLeft(event).forEach((n, i) => {
    boxes[i].firstChild!.textContent = i ? String(n).padStart(2, '0') : String(n);
    boxes[i].lastChild!.textContent = i < 2 && n !== 1 ? `${UNITS[i]}s` : UNITS[i];
  });
  // Just after the next second turns over.
  setTimeout(tick, 1005 - (Date.now() % 1000));
}

announce();
tick();
setUpBooking(
  () => event,
  () => {},
);
