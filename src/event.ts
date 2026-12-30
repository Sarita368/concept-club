/** What the club is counting down to. Change the special here to promote something else. */
export interface ClubEvent {
  name: string;
  about: string;
  when: string;
  start: Date;
  end: Date;
  /** Thrown liquid lands as hearts. */
  hearts: boolean;
}

const HOURS = 6; // 10pm to 4am

/** A clock time in London, whatever time zone the visitor is in. */
function london(year: number, month: number, day: number, hour: number): Date {
  const utc = Date.UTC(year, month - 1, day, hour);
  const shown = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(utc);
  const ahead = (Number(shown) - hour + 24) % 24; // 1 in summer time, otherwise 0
  return new Date(utc - ahead * 3_600_000);
}

const lasting = (start: Date) => new Date(start.getTime() + HOURS * 3_600_000);

const opening = london(2027, 2, 13, 22);
const special: ClubEvent = {
  name: 'Melting Point',
  about: 'The Valentine’s party',
  when: 'Saturday 13 February, 10pm to 4am',
  start: opening,
  end: lasting(opening),
  hearts: true,
};

/** The special until it ends, then the next ordinary Saturday, so the page never goes stale. */
export function nextEvent(now = new Date()): ClubEvent {
  if (now < special.end) return special;
  // Start from yesterday, in case last night's party is still going.
  for (let i = -1; i < 8; i++) {
    const d = new Date(now.getTime() + i * 86_400_000);
    const start = london(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 22);
    if (d.getUTCDay() === 6 && now < lasting(start)) {
      const date = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      });
      return {
        name: 'Saturday Pour',
        about: 'Every Saturday night',
        when: `${date.format(start)}, 10pm to 4am`,
        start,
        end: lasting(start),
        hearts: false,
      };
    }
  }
  return special;
}

/** Days, hours, minutes and seconds left; all zero once the doors are open. */
export function timeLeft(event: ClubEvent, now = Date.now()): [number, number, number, number] {
  const s = Math.max(0, Math.ceil((event.start.getTime() - now) / 1000));
  return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
}
