import { InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { ShaderMaterial } from 'three';
import { ROOM } from './liquid';
import type { Liquid } from './liquid';

const COUNT = 64;
const GRAVITY = 17;
const UP = new Vector3(0, 1, 0);

interface Drop {
  live: boolean;
  p: Vector3;
  v: Vector3;
  r: number;
  which: number;
  wall: boolean;
}

/** Turns a point on a wall into a position along the unrolled strip. */
export function stripU(p: Vector3): number {
  if (p.z < -ROOM.d + 0.05) return ROOM.d + p.x + ROOM.w / 2;
  return p.x < 0 ? -p.z : ROOM.d + ROOM.w + (p.z + ROOM.d);
}

/** Liquid in the air: falls, gets thrown, and becomes ripples or runs when it lands. */
export class Drops {
  hearts = false;
  readonly mesh: InstancedMesh;
  private drops: Drop[] = Array.from({ length: COUNT }, () => ({
    live: false,
    p: new Vector3(),
    v: new Vector3(),
    r: 0,
    which: 0,
    wall: false,
  }));
  private mix = new InstancedBufferAttribute(new Float32Array(COUNT), 1);
  private m = new Matrix4();
  private q = new Quaternion();
  private s = new Vector3();
  private dir = new Vector3();

  constructor(
    private liquid: Liquid,
    material: ShaderMaterial,
  ) {
    const geo = new SphereGeometry(1, 18, 14);
    // Narrow the trailing half into a tail.
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const k = y < 0 ? 1 + y * 0.7 : 1;
      pos.setXYZ(i, pos.getX(i) * k, y < 0 ? y * 1.35 : y, pos.getZ(i) * k);
    }
    geo.setAttribute('aMix', this.mix);
    this.mesh = new InstancedMesh(geo, material, COUNT);
    this.mesh.frustumCulled = false;
    this.draw();
  }

  fall(x: number, y: number, z: number, r: number, which: number) {
    this.add(new Vector3(x, y, z), new Vector3(), r, which, false);
  }

  /** Lob a blob so that it reaches the target on a wall. */
  throwAt(from: Vector3, to: Vector3, r: number, which: number) {
    const t = 0.35 + from.distanceTo(to) * 0.022;
    const v = to.clone().sub(from).divideScalar(t);
    v.y += 0.5 * GRAVITY * t;
    this.add(from.clone(), v, r, which, true);
  }

  clear() {
    this.drops.forEach((d) => (d.live = false));
    this.draw();
  }

  update(dt: number) {
    for (const d of this.drops) {
      if (!d.live) continue;
      d.v.y -= GRAVITY * dt;
      d.p.addScaledVector(d.v, dt);
      const hitWall = Math.abs(d.p.x) >= ROOM.w / 2 || d.p.z <= -ROOM.d;
      if (d.p.y <= 0) {
        d.live = false;
        this.splash(d);
      } else if (hitWall) {
        d.live = false;
        if (d.wall) splat(this.liquid, d.p, d.r, d.which, this.hearts);
      }
    }
    this.draw();
  }

  private splash(d: Drop) {
    const big = d.r > 0.12;
    const heart = this.hearts && d.r > 0.2;
    if (heart) this.liquid.onFloor(d.p.x, d.p.z, -d.r * 9, 1.2, d.which, 0);
    this.liquid.onFloor(d.p.x, d.p.z, d.r * (big ? 3.2 : 2.4), heart ? 0 : big ? 1.1 : 0.5, d.which, big ? -0.55 : -0.12);
    if (!big) return;
    const n = 7 + Math.round(d.r * 12);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const out = 1.1 + Math.random() * 1.6;
      this.add(
        new Vector3(d.p.x + Math.cos(a) * d.r, 0.05, d.p.z + Math.sin(a) * d.r),
        new Vector3(Math.cos(a) * out, 3.2 + Math.random() * 3.2, Math.sin(a) * out),
        d.r * (0.16 + Math.random() * 0.2),
        d.which,
        false,
      );
    }
  }

  private add(p: Vector3, v: Vector3, r: number, which: number, wall: boolean) {
    const d = this.drops.find((x) => !x.live);
    if (d) Object.assign(d, { live: true, p, v, r, which, wall });
  }

  private draw() {
    this.drops.forEach((d, i) => {
      // Fast drops stretch along their path.
      const speed = d.v.length();
      const stretch = d.live ? 1 + Math.min(1.3, speed * 0.075) : 0;
      this.q.setFromUnitVectors(UP, speed > 0.01 ? this.dir.copy(d.v).divideScalar(speed) : UP);
      const thin = stretch ? d.r / Math.sqrt(stretch) : 0;
      this.s.set(thin, d.r * stretch, thin);
      this.mesh.setMatrixAt(i, this.m.compose(d.p, this.q, this.s));
      this.mix.setX(i, d.which);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mix.needsUpdate = true;
  }
}

/** A main blot, or a heart, with smaller ones thrown around it. */
export function splat(liquid: Liquid, p: Vector3, r: number, which: number, heart: boolean) {
  const u = stripU(p);
  liquid.onWall(u, p.y, heart ? -r * 10 : r * 3, 1.5, which);
  for (let i = 0; i < 7; i++) {
    const a = Math.random() * Math.PI * 2;
    const far = r * ((heart ? 6 : 3) + Math.random() * 4.5);
    liquid.onWall(u + Math.cos(a) * far, p.y + Math.sin(a) * far, r * (0.5 + Math.random() * 0.9), 1.2, which);
  }
}
