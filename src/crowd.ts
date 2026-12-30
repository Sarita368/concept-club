import {
  BufferAttribute,
  BufferGeometry,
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

// Which dances suit which person, in the order they appear in build-people.py.
const STYLE = [
  [3, 1, 0, 3],
  [2, 0, 5, 1],
  [3, 0, 4, 1],
  [2, 5, 1, 4],
  [1, 3, 4, 0],
  [5, 2, 0, 1],
  [0, 3, 1, 4],
];

export async function loadCrowd(
  makeMaterial: (extra: Record<string, IUniform>) => ShaderMaterial,
): Promise<InstancedMesh[]> {
  const res = await fetch(peopleUrl);
  if (!res.ok) throw new Error(`Crowd file: ${res.status}`);
  const people = read(await res.arrayBuffer());
  const uBones = { value: danceTexture(people.map((p) => p.joints)) };

  // Seeded, so the crowd stands in the same place every visit.
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const spots = people.map(() => [] as { m: Matrix4; who: number[] }[]);
  let last = -1;
  for (let row = 0; row < 5; row++) {
    const n = 17 + (row % 2);
    for (let i = 0; i < n; i++) {
      let k = Math.floor(rnd() * people.length);
      if (k === last) k = (k + 1 + Math.floor(rnd() * (people.length - 1))) % people.length;
      last = k;
      const size = 0.96 + rnd() * 0.08;
      const m = new Matrix4().compose(
        new Vector3(((i + 0.5) / n - 0.5) * 19 + (rnd() - 0.5) * 0.5, -0.06, -13 - row * 0.95 + (rnd() - 0.5) * 0.5),
        // Facing the stage, some half turned to a friend.
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI + (rnd() - 0.5) * (rnd() > 0.8 ? 2 : 0.8)),
        new Vector3(rnd() > 0.5 ? size : size * 0.97, size, size),
      );
      const dance = STYLE[k][Math.floor(rnd() * 4)];
      // Whole beats apart, give or take, so everyone is on the beat but nobody matches.
      spots[k].push({ m, who: [k * DANCES + dance, Math.floor(rnd() * 8) + (rnd() - 0.5) * 0.14, rnd(), rnd()] });
    }
  }

  const material = makeMaterial({ uBones });
  return people.map((p, k) => {
    // Shuffled, so removing some on a slow device thins the crowd evenly.
    const mine = spots[k].sort(() => rnd() - 0.5);
    p.geometry.setAttribute('aWho', new InstancedBufferAttribute(new Float32Array(mine.flatMap((s) => s.who)), 4));
    const mesh = new InstancedMesh(p.geometry, material, mine.length);
    mine.forEach((s, i) => mesh.setMatrixAt(i, s.m));
    mesh.frustumCulled = false;
    return mesh;
  });
}
