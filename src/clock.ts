import { digitPath } from './digits';

const SVG = 'http://www.w3.org/2000/svg';
const LABELS = ['days', 'hours', 'minutes', 'seconds'];

const make = (name: string, attrs: Record<string, string | number>, parent: Element) => {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return parent.appendChild(e);
};

/**
 * The countdown as vector shapes laid over the 3D room, so it is sharp on every screen whatever
 * resolution the room is drawn at. The room draws its own copy only for the floor to reflect.
 */
export class Clock {
  private svg: SVGSVGElement;
  private digits: { place: Element; paths: Element[]; level: Element; shown: number; full: number }[] = [];
  private labels: Element[];

  constructor() {
    this.svg = document.createElementNS(SVG, 'svg');
    this.svg.id = 'clock';
    this.svg.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 8; i++) {
      // Each digit is an empty glass outline with a lit copy inside, revealed from the bottom up.
      const clip = make('clipPath', { id: `fill${i}` }, this.svg);
      const level = make('rect', { x: -0.6, width: 2.4, height: 3, y: -1.5 }, clip);
      const place = make('g', {}, this.svg);
      const glass = make('path', { class: 'glass' }, place);
      const lit = make('path', { class: 'lit' }, make('g', { 'clip-path': `url(#fill${i})` }, place));
      this.digits.push({ place, paths: [glass, lit], level, shown: -1, full: -1 });
    }
    this.labels = LABELS.map((word) => {
      const t = make('text', {}, this.svg);
      t.textContent = word;
      return t;
    });
    document.getElementById('stage')!.after(this.svg);
  }

  /** Positions are in metres, as in the scene; y points up there and down here. */
  layout(digits: { x: number; y: number }[], labels: { x: number; y: number }[], size: { x: number; y: number }, scale: number) {
    this.svg.setAttribute('viewBox', `${-size.x / 2} ${-size.y / 2} ${size.x} ${size.y}`);
    this.svg.style.width = `${size.x * scale}px`;
    this.svg.style.height = `${size.y * scale}px`;
    this.digits.forEach((d, i) => d.place.setAttribute('transform', `translate(${digits[i].x} ${-digits[i].y})`));
    this.labels.forEach((t, i) => {
      t.setAttribute('x', String(labels[i].x));
      t.setAttribute('y', String(-labels[i].y + 0.17));
    });
  }

  draw(x: number, y: number, show: number, shown: number[], fills: ArrayLike<number>) {
    this.svg.style.opacity = String(show);
    this.svg.style.visibility = show > 0.01 ? 'visible' : 'hidden';
    if (show <= 0.01) return;
    this.svg.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%)`;
    this.digits.forEach((d, i) => {
      if (d.shown !== shown[i]) {
        d.shown = shown[i];
        d.paths.forEach((p) => p.setAttribute('d', digitPath(d.shown)));
      }
      if (d.full !== fills[i]) {
        d.full = fills[i];
        d.level.setAttribute('y', (1.3 - 2.6 * d.full).toFixed(3));
      }
    });
  }

  remove() {
    this.svg.remove();
  }
}
