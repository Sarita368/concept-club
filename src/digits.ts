import { CanvasTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat } from 'three';

type Point = [number, number];

const arc = (x: number, y: number, r: number, from: number, to: number): Point[] =>
  Array.from({ length: 49 }, (_, i) => {
    const a = ((from + ((to - from) * i) / 48) * Math.PI) / 180;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  });

const six: Point[][] = [arc(0.55, -0.45, 0.55, 0, 360), [[0.074, -0.175], [0.75, 1]]];

/** Digits 0 to 9 as strokes, 1.1 wide and 2 tall, matching the lettering of the sign. */
const strokes: Point[][][] = [
  [[...arc(0.55, 0.45, 0.55, 0, 180), ...arc(0.55, -0.45, 0.55, 180, 360), [1.1, 0.45]]],
  [[[0.2, 0.62], [0.62, 1], [0.62, -1]]],
  [[...arc(0.55, 0.45, 0.55, 170, -37), [0, -1], [1.1, -1]]],
  [arc(0.52, 0.5, 0.5, 150, -90), arc(0.52, -0.5, 0.5, 90, -150)],
  [[[0.82, -1], [0.82, 1], [0, -0.42], [1.15, -0.42]]],
  [[[1, 1], [0.18, 1], [0.114, 0.06], ...arc(0.5, -0.4, 0.6, 130, -145)]],
  six,
  [[[0, 1], [1.1, 1], [0.36, -1]]],
  [arc(0.55, 0.55, 0.45, 0, 360), arc(0.55, -0.45, 0.55, 0, 360)],
  six.map((s) => s.map(([x, y]): Point => [1.1 - x, -y])),
];

/** The same strokes as an SVG path, with y pointing down. */
export const digitPath = (n: number): string =>
  strokes[n].map((line) => 'M' + line.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join('L')).join('');

function distance(x: number, y: number, lines: Point[][]): number {
  let best = 9;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const bx = line[i][0] - ax;
      const by = line[i][1] - ay;
      const t = Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1)));
      best = Math.min(best, Math.hypot(x - ax - bx * t, y - ay - by * t));
    }
  }
  return best;
}

const W = 72;
const H = 96;

/** Distance to each digit, ten cells side by side. Each cell spans x -0.6..1.7 and y -1.6..1.6. */
export function digitAtlas(): DataTexture {
  const data = new Uint16Array(W * 10 * H);
  strokes.forEach((lines, n) => {
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const d = distance(-0.6 + ((i + 0.5) / W) * 2.3, -1.6 + ((j + 0.5) / H) * 3.2, lines);
        data[j * W * 10 + n * W + i] = DataUtils.toHalfFloat(d);
      }
    }
  });
  const t = new DataTexture(data, W * 10, H, RedFormat, HalfFloatType);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** White text on black, for a label that is lit by the room. */
export function labelTexture(text: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#fff';
  g.font = "600 84px Sora, system-ui, sans-serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 66);
  return new CanvasTexture(c);
}
