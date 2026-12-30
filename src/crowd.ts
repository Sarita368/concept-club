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

// Who everyone is and what they are wearing. The dress code is black and white, with the odd
// pink or red dress so the theme stays tight. In the same order as PEOPLE in build-people.py.
const STYLE: Style[] = [
  // Black woman, long braids, fitted party dress
  { skin: ['#5a3322', '#7d4a30'], hair: '#140c0a', heels: true, dances: [3, 0, 3, 1], often: 1.3,
    outfits: [['#0b0b10', '#0b0b10', 0.8], ['#f1eef2', '#f1eef2'], ['#0b0b10', '#0b0b10'], ['#c4122f', '#c4122f']] },
  // Black woman, afro, halter dress with an open back
  { skin: ['#4a2a1d', '#6e4029'], hair: '#1a100c', heels: true, dances: [3, 0, 5, 1], often: 1.2,
    outfits: [['#f1eef2', '#f1eef2'], ['#0b0b10', '#0b0b10'], ['#ee5f97', '#ee5f97'], ['#0b0b10', '#0b0b10', 0.8]] },
  // Black woman, high bun, mini dress
  { skin: ['#6b3f29', '#8f5a3c'], hair: '#120b0a', heels: true, dances: [0, 3, 3, 4],
    outfits: [['#c4122f', '#c4122f'], ['#0b0b10', '#0b0b10'], ['#f1eef2', '#f1eef2', 0.6], ['#0b0b10', '#0b0b10']] },
  // White woman, long hair, swing dress
  { skin: ['#e3b193', '#f0c9ae'], hair: '#8a5a2e', heels: true, dances: [3, 0, 1, 0],
    outfits: [['#0b0b10', '#0b0b10'], ['#f1eef2', '#f1eef2'], ['#0b0b10', '#0b0b10', 0.8]] },
  // East Asian woman, sleek ponytail, long satin dress
  { skin: ['#dba985', '#eec4a0'], hair: '#0e0a0c', heels: true, dances: [3, 0, 3, 5],
    outfits: [['#0b0b10', '#0b0b10', 0.25], ['#c4122f', '#c4122f', 0.25], ['#f1eef2', '#f1eef2', 0.25]] },
  // South Asian woman, very long hair, strapless top and wide trousers
  { skin: ['#99623f', '#bd8258'], hair: '#160d0b', heels: true, dances: [0, 3, 4, 3],
    outfits: [['#f1eef2', '#0d0d13', 0.5], ['#0b0b10', '#0d0d13', 0.8], ['#ee5f97', '#0d0d13', 0.4]] },
  // Black man, fade, dress shirt with the sleeves rolled
  { skin: ['#4d2c1e', '#74452d'], hair: '#0d0808', dances: [0, 5, 2, 0], often: 1.3,
    outfits: [['#ecebf0', '#0d0d13'], ['#0f0f15', '#0d0d13'], ['#ecebf0', '#17171f']] },
  // Black man, locs, blazer
  { skin: ['#5a3423', '#80502f'], hair: '#1c110c', dances: [5, 0, 5, 0], often: 1.2,
    outfits: [['#101016', '#0d0d13'], ['#24242e', '#121218']] },
  // Black man, short afro, polo shirt
  { skin: ['#462819', '#6a3e28'], hair: '#120b09', dances: [5, 2, 0, 1],
    outfits: [['#0f0f15', '#0d0d13'], ['#ecebf0', '#0d0d13']] },
  // White man, short hair, blazer
  { skin: ['#dda888', '#efc6aa'], hair: '#3a2416', dances: [0, 5, 0, 5], often: 0.9,
    outfits: [['#101016', '#0d0d13'], ['#24242e', '#121218']] },
  // East Asian man, wavy hair, silk shirt
  { skin: ['#d9a680', '#ebc09a'], hair: '#0e0b0d', dances: [5, 0, 2, 0],
    outfits: [['#0f0f15', '#0d0d13', 0.2], ['#ecebf0', '#0d0d13', 0.2]] },
  // Middle Eastern man, curly hair, short-sleeved shirt
  { skin: ['#b07a55', '#cf9a72'], hair: '#1b110d', dances: [0, 1, 5, 0],
    outfits: [['#ecebf0', '#0d0d13'], ['#0f0f15', '#17171f']] },
];

export interface Crowd {
  meshes: InstancedMesh[];
  /** Draw only the people who can be seen; keep (0 to 1) thins them out on slow devices. */
  arrange(halfWidth: number, keep: number): void;
}

export async function loadCrowd(
  makeMaterial: (extra: Record<string, IUniform>) => ShaderMaterial,
): Promise<Crowd> {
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
    x: number;
    luck: number;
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
      const x = ((i + 0.5) / n - 0.5) * 19 + (rnd() - 0.5) * 0.5;
      const m = new Matrix4().compose(
        new Vector3(x, -0.04, -12.4 - row * 0.95 + (rnd() - 0.5) * 0.5),
        // Facing the stage, some half turned to a friend.
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI + (rnd() - 0.5) * (rnd() > 0.72 ? 2.4 : 0.8)),
        new Vector3(size, size, size),
      );
      const dance = style.dances[Math.floor(rnd() * 4)];
      spots[k].push({
        m,
        x,
        luck: rnd(),
        // Whole beats apart, give or take, so everyone is on the beat but nobody matches.
        who: [k * DANCES + dance, Math.floor(rnd() * 8) + (rnd() - 0.5) * 0.14],
        skin: new Color(style.skin[0]).lerp(new Color(style.skin[1]), rnd()),
        hair: new Color(style.hair),
        outfit: style.outfits[spots[k].length % style.outfits.length],
      });
    }
  }

  const material = makeMaterial({ uBones });
  const meshes = people.map((p, k) => {
    const mesh = new InstancedMesh(p.geometry, material, spots[k].length);
    const each = (name: string, size: number) =>
      p.geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(spots[k].length * size), size));
    each('aWho', 2);
    each('aSkin', 3);
    each('aHair', 3);
    each('aTop', 4);
    each('aBottom', 3);
    mesh.frustumCulled = false;
    return mesh;
  });

  return {
    meshes,
    arrange(halfWidth, keep) {
      meshes.forEach((mesh, k) => {
        const here = spots[k].filter((d) => Math.abs(d.x) < halfWidth && d.luck < keep);
        const a = mesh.geometry.attributes;
        here.forEach((d, i) => {
          mesh.setMatrixAt(i, d.m);
          a.aWho.setXY(i, d.who[0], d.who[1]);
          a.aSkin.setXYZ(i, d.skin.r, d.skin.g, d.skin.b);
          a.aHair.setXYZ(i, d.hair.r, d.hair.g, d.hair.b);
          const [top, bottom, sparkle = 0] = d.outfit;
          const t = new Color(top);
          a.aTop.setXYZW(i, t.r, t.g, t.b, sparkle);
          const b = new Color(bottom);
          a.aBottom.setXYZ(i, b.r, b.g, b.b);
        });
        for (const name of ['aWho', 'aSkin', 'aHair', 'aTop', 'aBottom']) a[name].needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.count = here.length;
      });
    },
  };
}
