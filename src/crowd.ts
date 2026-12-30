import {
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import type { IUniform, ShaderMaterial } from 'three';
import { DANCES, danceTexture } from './dance';
import peopleUrl from './people.bin?url';

interface Person {
  geometry: BufferGeometry;
  joints: Vector3[];
}

/** Reads the file written by tools/build-people.py. */
function read(buffer: ArrayBuffer): Person[] {
  const view = new DataView(buffer);
  const count = view.getUint32(4, true);
  const bones = view.getUint32(8, true);
  let at = 12;
  const pad = () => (at = (at + 3) & ~3);
  return Array.from({ length: count }, () => {
    const verts = view.getUint32(at, true);
    const indices = view.getUint32(at + 4, true);
    at += 8;
    const j = new Float32Array(buffer, at, bones * 3);
    at += bones * 12;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Int16Array(buffer, at, verts * 3), 3, true));
    at += verts * 6;
    pad();
    g.setAttribute('aNormal', new BufferAttribute(new Int8Array(buffer, at, verts * 4), 4, true));
    at += verts * 4;
    g.setAttribute('aBone', new BufferAttribute(new Uint8Array(buffer, at, verts * 4), 4));
    at += verts * 4;
    g.setAttribute('aWeight', new BufferAttribute(new Uint8Array(buffer, at, verts * 4), 4, true));
    at += verts * 4;
    g.setIndex(new BufferAttribute(new Uint16Array(buffer, at, indices), 1));
    at += indices * 2;
    pad();
    return { geometry: g, joints: Array.from({ length: bones }, (_, i) => new Vector3().fromArray(j, i * 3)) };
  });
}

interface Style {
  skin: [string, string]; // each dancer falls somewhere between these two
  hair: string;
  outfits: [top: string, bottom: string, sparkle?: number][];
  dances: number[];
  heels?: boolean;
  often?: number;
}

// Who everyone is and what they are wearing, in the same order as PEOPLE in build-people.py.
const STYLE: Style[] = [
  // Black woman, long braids, fitted party dress
  { skin: ['#5a3322', '#7d4a30'], hair: '#140c0a', heels: true, dances: [3, 1, 0, 3], often: 1.3,
    outfits: [['#e0a92e', '#e0a92e', 1], ['#1fa37a', '#1fa37a'], ['#f2f0ff', '#f2f0ff', 0.6]] },
  // Black woman, afro, halter dress with an open back
  { skin: ['#4a2a1d', '#6e4029'], hair: '#1a100c', heels: true, dances: [3, 0, 4, 1], often: 1.2,
    outfits: [['#ff5a36', '#ff5a36'], ['#c9cede', '#c9cede', 1], ['#f5c518', '#f5c518']] },
  // Black woman, high bun, mini dress
  { skin: ['#6b3f29', '#8f5a3c'], hair: '#120b0a', heels: true, dances: [0, 3, 1, 4],
    outfits: [['#2f56e0', '#2f56e0', 0.7], ['#ff6fa8', '#ff6fa8'], ['#d8b06a', '#d8b06a', 1]] },
  // White woman, long hair, swing dress
  { skin: ['#e3b193', '#f0c9ae'], hair: '#8a5a2e', heels: true, dances: [3, 1, 0, 4],
    outfits: [['#0f8f6a', '#0f8f6a'], ['#c7ccdc', '#c7ccdc', 1], ['#7b4be0', '#7b4be0']] },
  // East Asian woman, sleek ponytail, long satin dress
  { skin: ['#dba985', '#eec4a0'], hair: '#0e0a0c', heels: true, dances: [3, 1, 4, 0],
    outfits: [['#f3e3d0', '#f3e3d0', 0.3], ['#e0457f', '#e0457f', 0.3], ['#39b6c9', '#39b6c9', 0.3]] },
  // South Asian woman, very long hair, sparkly top and wide trousers
  { skin: ['#99623f', '#bd8258'], hair: '#160d0b', heels: true, dances: [1, 3, 4, 0],
    outfits: [['#e6c15a', '#ede6da', 1], ['#d7dbe8', '#1a1a26', 1], ['#e36bd0', '#2a2440', 0.8]] },
  // Black man, fade, dress shirt with the sleeves rolled
  { skin: ['#4d2c1e', '#74452d'], hair: '#0d0808', dances: [2, 0, 5, 1], often: 1.3,
    outfits: [['#f4f4fa', '#1c1d2b'], ['#1d1e28', '#8d7a5e'], ['#8fb4e8', '#20222f']] },
  // Black man, locs, blazer
  { skin: ['#5a3423', '#80502f'], hair: '#1c110c', dances: [5, 0, 2, 5], often: 1.2,
    outfits: [['#2546a8', '#1b2036'], ['#b98a4e', '#2a2320'], ['#e9e4da', '#e0dace']] },
  // Black man, short afro, knitted polo
  { skin: ['#462819', '#6a3e28'], hair: '#120b09', dances: [2, 4, 0, 1],
    outfits: [['#efe6d2', '#3a2d24'], ['#0f7f68', '#17181f'], ['#d9803a', '#2a2a34']] },
  // White man, short hair, blazer
  { skin: ['#dda888', '#efc6aa'], hair: '#3a2416', dances: [0, 5, 2, 1], often: 0.9,
    outfits: [['#1f2a4d', '#1f2a4d'], ['#7d8296', '#23242e'], ['#5b1f4e', '#17151f']] },
  // East Asian man, wavy hair, open silk shirt
  { skin: ['#d9a680', '#ebc09a'], hair: '#0e0b0d', dances: [5, 2, 0, 1],
    outfits: [['#20202a', '#20202a', 0.25], ['#dfe3f0', '#24242e', 0.25], ['#3e8f9e', '#e8e2d6', 0.25]] },
  // Middle Eastern man, curly hair, short-sleeved shirt
  { skin: ['#b07a55', '#cf9a72'], hair: '#1b110d', dances: [2, 1, 0, 5],
    outfits: [['#f0a23a', '#25232c'], ['#efeff6', '#2c3a5a'], ['#2b8c5a', '#e3dccd']] },
];

export async function loadCrowd(
  makeMaterial: (extra: Record<string, IUniform>) => ShaderMaterial,
): Promise<InstancedMesh[]> {
  const res = await fetch(peopleUrl);
  if (!res.ok) throw new Error(`Crowd file: ${res.status}`);
  const people = read(await res.arrayBuffer());
  const uBones = { value: danceTexture(people.map((p, i) => ({ joints: p.joints, heels: STYLE[i].heels ?? false }))) };

  // Seeded, so the crowd stands in the same place every visit.
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const total = STYLE.reduce((n, p) => n + (p.often ?? 1), 0);
  const pick = () => {
    let r = rnd() * total;
    const k = STYLE.findIndex((p) => (r -= p.often ?? 1) < 0);
    return k < 0 ? 0 : k;
  };
  interface Dancer {
    m: Matrix4;
    who: number[];
    skin: Color;
    hair: Color;
    outfit: Style['outfits'][number];
  }
  const spots = people.map(() => [] as Dancer[]);
  let last: number[] = [];
  for (let row = 0; row < 5; row++) {
    const n = 17 + (row % 2);
    for (let i = 0; i < n; i++) {
      // Nobody stands next to their double.
      let k = pick();
      while (last.includes(k)) k = pick();
      last = [k, ...last].slice(0, 4);
      const style = STYLE[k];
      const size = 0.97 + rnd() * 0.06;
      const m = new Matrix4().compose(
        new Vector3(((i + 0.5) / n - 0.5) * 19 + (rnd() - 0.5) * 0.5, -0.04, -12.4 - row * 0.95 + (rnd() - 0.5) * 0.5),
        // Facing the stage, some half turned to a friend.
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI + (rnd() - 0.5) * (rnd() > 0.72 ? 2.4 : 0.8)),
        new Vector3(size, size, size),
      );
      const dance = style.dances[Math.floor(rnd() * 4)];
      spots[k].push({
        m,
        // Whole beats apart, give or take, so everyone is on the beat but nobody matches.
        who: [k * DANCES + dance, Math.floor(rnd() * 8) + (rnd() - 0.5) * 0.14],
        skin: new Color(style.skin[0]).lerp(new Color(style.skin[1]), rnd()),
        hair: new Color(style.hair),
        outfit: style.outfits[spots[k].length % style.outfits.length],
      });
    }
  }

  const material = makeMaterial({ uBones });
  return people.map((p, k) => {
    // Shuffled, so removing some on a slow device thins the crowd evenly.
    const mine = spots[k].sort(() => rnd() - 0.5);
    const each = (name: string, size: number, get: (d: Dancer) => number[]) =>
      p.geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(mine.flatMap(get)), size));
    each('aWho', 2, (d) => d.who);
    each('aSkin', 3, (d) => d.skin.toArray());
    each('aHair', 3, (d) => d.hair.toArray());
    each('aTop', 4, (d) => [...new Color(d.outfit[0]).toArray(), d.outfit[2] ?? 0]);
    each('aBottom', 3, (d) => new Color(d.outfit[1]).toArray());
    const mesh = new InstancedMesh(p.geometry, material, mine.length);
    mine.forEach((s, i) => mesh.setMatrixAt(i, s.m));
    mesh.frustumCulled = false;
    return mesh;
  });
}
