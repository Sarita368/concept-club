import type { ClubEvent } from './event';

/** The booking panel. It is a demonstration: nothing typed here is sent or stored. */

const TABLES = [
  { id: 1, seats: 4, from: 200 },
  { id: 2, seats: 4, from: 200 },
  { id: 3, seats: 6, from: 350, taken: true },
  { id: 4, seats: 6, from: 350 },
  { id: 5, seats: 10, from: 700 },
  { id: 6, seats: 10, from: 700, taken: true },
  { id: 7, seats: 8, from: 500 },
  { id: 8, seats: 8, from: 500 },
];

const TICKETS = [
  { id: 'early', name: 'Early entry', note: 'Arrive before 11pm', price: 12 },
  { id: 'general', name: 'General entry', note: 'Arrive any time', price: 18 },
  { id: 'vip', name: 'VIP entry', note: 'Skip the queue, private bar', price: 45 },
];

const pounds = (n: number) => `£${n.toLocaleString('en-GB')}`;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function setUpBooking(getEvent: () => ClubEvent, onBooked: () => void) {
  const dialog = document.getElementById('booking') as HTMLDialogElement;
  const find = <T extends HTMLElement>(q: string) => dialog.querySelector<T>(q)!;
  const all = <T extends HTMLElement>(q: string) => [...dialog.querySelectorAll<T>(q)];
  const pass = find('.pass-view');
  const choose = find('.choose');

  find('.tables').innerHTML = TABLES.map(
    (t) => `<label class="table t${t.id}">
      <input type="radio" name="table" value="${t.id}" ${t.taken ? 'disabled' : ''} required />
      <span><b>${t.id}</b><small>${t.taken ? 'Taken' : `${t.seats} seats`}</small></span>
    </label>`,
  ).join('');

  find('.ticket-types').innerHTML = TICKETS.map(
    (t) => `<div class="row">
      <label for="qty-${t.id}"><b>${t.name}, ${pounds(t.price)}</b><small>${t.note}</small></label>
      <div class="stepper"><input id="qty-${t.id}" name="${t.id}" type="number" inputmode="numeric" min="0" max="8" value="${t.id === 'general' ? 1 : 0}" required /></div>
    </div>`,
  ).join('');

  // Minus and plus buttons either side of each number.
  for (const box of all('.stepper')) {
    const input = box.querySelector('input')!;
    const name = dialog.querySelector(`label[for="${input.id}"] b`)?.textContent ?? 'number';
    const button = (by: number) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = by < 0 ? '−' : '+';
      b.setAttribute('aria-label', `${by < 0 ? 'Fewer' : 'More'}: ${name}`);
      b.addEventListener('click', () => {
        const value = (Number(input.value) || 0) + by;
        input.value = String(Math.min(Number(input.max), Math.max(Number(input.min), value)));
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      return b;
    };
    input.before(button(-1));
    input.after(button(1));
  }

  /* ---- Tabs ---- */

  const tabs = all<HTMLButtonElement>('[role=tab]');
  const show = (tab: HTMLButtonElement, focus = false) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')!)!.hidden = !on;
    }
    if (focus) tab.focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(t));
    t.addEventListener('keydown', (e) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (by) show(tabs[(i + by + tabs.length) % tabs.length], true);
    });
  });

  /* ---- Table and ticket sums ---- */

  const tableForm = find<HTMLFormElement>('#form-table');
  const people = find<HTMLInputElement>('#table-people');
  const picked = () => TABLES.find((t) => String(t.id) === new FormData(tableForm).get('table'));
  function updateTables() {
    const size = Number(people.value) || 1;
    for (const t of TABLES) {
      const input = find<HTMLInputElement>(`input[name=table][value="${t.id}"]`);
      const small = !t.taken && t.seats < size;
      input.disabled = Boolean(t.taken) || small;
      if (input.disabled) input.checked = false;
      input.parentElement!.querySelector('small')!.textContent = t.taken ? 'Taken' : small ? 'Too small' : `${t.seats} seats`;
    }
    const t = picked();
    find('#table-note').textContent = t
      ? `Table ${t.id} seats up to ${t.seats}, with a minimum spend of ${pounds(t.from)}.`
      : 'Choose a table on the floor plan.';
  }
  tableForm.addEventListener('input', updateTables);

  const ticketForm = find<HTMLFormElement>('#form-tickets');
  const basket = () => TICKETS.map((t) => ({ ...t, count: Number(new FormData(ticketForm).get(t.id)) || 0 })).filter((t) => t.count);
  function updateTickets() {
    const total = basket().reduce((s, t) => s + t.count * t.price, 0);
    find('#ticket-total').textContent = pounds(total);
    find<HTMLInputElement>('#qty-early').setCustomValidity(total ? '' : 'Choose at least one ticket.');
  }
  ticketForm.addEventListener('input', updateTickets);

  /* ---- The pass ---- */

  function finish(kind: string, name: string, detail: string) {
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const code = Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => letters[n % letters.length]).join('');
    const event = getEvent();
    // textContent, because the name is whatever the visitor typed.
    find('#pass-kind').textContent = kind;
    find('#pass-name').textContent = name;
    find('#pass-detail').textContent = detail;
    find('#pass-event').textContent = event.name;
    find('#pass-when').textContent = event.when;
    find('#pass-code').textContent = `LS ${code}`;
    choose.hidden = true;
    pass.hidden = false;
    dialog.scrollTop = 0;
    find('#pass-title').focus();
    onBooked();
  }

  const nameIn = (form: HTMLFormElement) => String(new FormData(form).get('name')).trim();
  const onSubmit = (form: HTMLFormElement, done: () => void) =>
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      done();
    });

  const vipForm = find<HTMLFormElement>('#form-vip');
  onSubmit(vipForm, () => {
    const guests = Number(new FormData(vipForm).get('guests')) || 0;
    finish('VIP list', nameIn(vipForm), guests ? `Plus ${plural(guests, 'guest')}` : 'Just you');
  });
  onSubmit(tableForm, () => finish(`Table ${picked()!.id}`, nameIn(tableForm), `Party of ${people.value}`));
  onSubmit(ticketForm, () =>
    finish(
      plural(basket().reduce((s, t) => s + t.count, 0), 'ticket'),
      nameIn(ticketForm),
      basket().map((t) => `${t.count} × ${t.name}`).join(', '),
    ),
  );

  // A name of only spaces would leave an empty pass.
  for (const input of all<HTMLInputElement>('input[name=name]')) {
    input.addEventListener('input', () => input.setCustomValidity(input.value.trim() ? '' : 'Enter your name.'));
  }

  /* ---- Opening and closing ---- */

  const reset = () => {
    pass.hidden = true;
    choose.hidden = false;
  };
  for (const opener of document.querySelectorAll<HTMLElement>('[data-book]')) {
    opener.addEventListener('click', () => {
      reset();
      const tab = document.getElementById(`tab-${opener.dataset.book || 'vip'}`);
      show(tab as HTMLButtonElement);
      find('#booking-event').textContent = `${getEvent().name}, ${getEvent().when}`;
      dialog.showModal();
      dialog.scrollTop = 0;
    });
  }
  for (const b of all('[data-close]')) b.addEventListener('click', () => dialog.close());
  find('#pass-again').addEventListener('click', () => {
    reset();
    tabs.find((t) => t.getAttribute('aria-selected') === 'true')?.focus();
  });
  // A press on the dark area outside closes it. Checking where the press began stops a
  // drag that starts in a text box from closing the panel by accident.
  let outside = false;
  dialog.addEventListener('pointerdown', (e) => (outside = e.target === dialog));
  dialog.addEventListener('click', (e) => {
    if (outside && e.target === dialog) dialog.close();
  });
  updateTables();
  updateTickets();
}
