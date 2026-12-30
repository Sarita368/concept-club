import { DataTexture, DataUtils, Euler, HalfFloatType, Quaternion, RGBAFormat, Vector3 } from 'three';

/**
 * The dances. Each is a function of time in beats that says where the hips, back, arms and
 * feet should be; the joints are worked out from that and stored in a texture, so the
 * graphics card can move the whole crowd by itself.
 */
export const BEATS = 8; // every dance repeats after this many beats
export const FRAMES = 64;
export const BONES = 19;

type V = [number, number, number];

interface Arm {
  upper: V; // direction of the upper arm; x points outwards from the body
  fore: V; // direction of the forearm
}
interface Pose {
  hips: V; // shift in metres
  hipTurn: V; // tilt forward, turn, lean
  back: V;
  head: V;
  left: Arm;
  right: Arm;
  lift: [number, number]; // how far each foot leaves the floor
  heel: [number, number]; // how far each heel is raised
}

const { sin, cos, max, PI } = Math;
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mixArm = (a: Arm, b: Arm, t: number): Arm => ({ upper: mix(a.upper, b.upper, t), fore: mix(a.fore, b.fore, t) });
const down = (t: number) => 0.5 + 0.5 * cos(2 * PI * t); // 1 on the beat, 0 between beats
const side = (t: number) => cos(PI * t); // one side, then the other
const ease = (a: number, b: number, v: number) => {
  const t = Math.min(1, max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const dances: ((t: number) => Pose)[] = [
  // Two-step
  (t) => {
    const s = side(t);
    const d = down(t);
    const swing = (k: number): Arm => ({ upper: [0.32, -0.9, 0.1 + 0.32 * k], fore: [-0.18, 0.12 + 0.3 * k, 0.9] });
    return {
      hips: [0.1 * s, -0.05 * d - 0.015, 0],
      hipTurn: [0.05, 0.16 * s, 0.05 * s],
      back: [0.06 + 0.04 * d, -0.26 * s, -0.09 * s],
      head: [0.08 * d, 0.1 * s, 0.05 * s],
      left: swing(s),
      right: swing(-s),
      lift: [0.07 * max(0, -s) ** 3, 0.07 * max(0, s) ** 3],
      heel: [0.5 * max(0, -s), 0.5 * max(0, s)],
    };
  },
  // Hands in the air
  (t) => {
    const s = side(t / 2);
    const d = down(t);
    const up = (k: number): Arm => ({ upper: [0.42 + 0.22 * k, 0.88, 0.12], fore: [0.02 + 0.42 * k, 0.95, 0.12 + 0.1 * d] });
    return {
      hips: [0.05 * s, 0.035 - 0.085 * d, 0],
      hipTurn: [0.02, 0.08 * s, 0.03 * s],
      back: [-0.04 + 0.06 * d, 0.06 * s, -0.09 * s],
      head: [-0.12 + 0.1 * d, 0, -0.06 * s],
      left: up(s),
      right: up(-s),
      lift: [0, 0],
      heel: [0.55 * (1 - d), 0.55 * (1 - d)],
    };
  },
  // Fist pump, changing arms halfway
  (t) => {
    const d = down(t);
    const s = side(t / 2);
    const pump: Arm = { upper: [0.34, 0.42 + 0.5 * d, 0.42 - 0.25 * d], fore: [-0.05, 0.95, 0.45 - 0.35 * d] };
    const rest: Arm = { upper: [0.42, -0.88, -0.05 + 0.1 * d], fore: [-0.2, -0.05 + 0.2 * d, 0.9] };
    const swap = ease(3.6, 4.4, t) - ease(7.6, 8, t);
    return {
      hips: [0.05 * s, 0.02 - 0.075 * d, 0],
      hipTurn: [0.06, 0.1 * s, 0],
      back: [0.08 * d, (0.2 - 0.4 * swap) * (0.5 + 0.5 * d), 0.05 * s],
      head: [0.14 * d, 0, 0],
      left: mixArm(rest, pump, swap),
      right: mixArm(pump, rest, swap),
      lift: [0, 0],
      heel: [0.35 * (1 - d), 0.35 * (1 - d)],
    };
  },
  // Slow hips, one arm overhead and the other by the hair
  (t) => {
    const s = sin((PI * t) / 2);
    const c = cos((PI * t) / 2);
    const d = down(t);
    const high: Arm = { upper: [0.3 + 0.12 * s, 0.9, 0.05], fore: [-0.5 + 0.25 * c, 0.8, 0.05] };
    const hair: Arm = { upper: [0.85, 0.36 + 0.1 * s, 0.08], fore: [-0.62, 0.72, -0.12] };
    const swap = ease(3, 5, t) - ease(7, 8, t);
    return {
      hips: [0.12 * s, -0.035 - 0.02 * d, 0.05 * c],
      hipTurn: [0.05 * c, 0.2 * c, 0.17 * s],
      back: [-0.04 - 0.04 * c, -0.16 * c, -0.24 * s],
      head: [-0.06, 0.1 * s, 0.12 * s],
      left: mixArm(high, hair, swap),
      right: mixArm(hair, high, swap),
      lift: [0, 0],
      heel: [0.4 * max(0, -s), 0.4 * max(0, s)],
    };
  },
  // Clapping overhead, hands meeting on the beat
  (t) => {
    const d = down(t);
    const s = side(t / 2);
    const arm: Arm = { upper: [0.5 - 0.12 * d, 0.84, 0.3], fore: [0.18 - 0.62 * d, 0.85, 0.12] };
    return {
      hips: [0.06 * s, 0.02 - 0.06 * d, 0],
      hipTurn: [0.03, 0.1 * s, 0.05 * s],
      back: [0.05 * d, -0.08 * s, -0.09 * s],
      head: [0.05 * d - 0.08, 0, 0.04 * s],
      left: arm,
      right: arm,
      lift: [0, 0],
      heel: [0.4 * max(0, -s), 0.4 * max(0, s)],
    };
  },
  // Shoulder groove, arms loose
  (t) => {
    const s = side(t);
    const s2 = side(t / 2);
    const d = down(t);
    const loose = (k: number): Arm => ({ upper: [0.3, -0.94, 0.08 * k], fore: [0.06, -0.62, 0.6 + 0.2 * k] });
    return {
      hips: [0.07 * s2, -0.04 * d - 0.01, 0],
      hipTurn: [0.04, 0.12 * s2, 0.06 * s2],
      back: [0.07 + 0.05 * d, 0.2 * s, -0.12 * s2],
      head: [0.16 * d, -0.1 * s, 0.06 * s2],
      left: loose(s),
      right: loose(-s),
      lift: [0, 0],
      heel: [0.35 * max(0, -s2), 0.35 * max(0, s2)],
    };
  },
];

export const DANCES = dances.length;

const enum B {
  Hips, Spine, Chest, Neck, Head,
  ClavL, ArmL, ForeL, HandL, ClavR, ArmR, ForeR, HandR,
  ThighL, ShinL, FootL, ThighR, ShinR, FootR,
}

/** Joint rotations and positions for one body in one pose. */
class Skeleton {
  readonly rot = Array.from({ length: BONES }, () => new Quaternion());
  readonly pos = Array.from({ length: BONES }, () => new Vector3());
  private q = new Quaternion();

  constructor(
    readonly rest: Vector3[],
    private heels: number,
  ) {}

  private hang(bone: B, parent: B) {
    this.pos[bone].copy(this.rest[bone]).sub(this.rest[parent]).applyQuaternion(this.rot[parent]).add(this.pos[parent]);
  }

  private bend(bone: B, parent: B, [x, y, z]: V, amount = 1) {
    this.hang(bone, parent);
    this.q.setFromEuler(new Euler(x * amount, y * amount, z * amount, 'YXZ'));
    this.rot[bone].copy(this.rot[parent]).multiply(this.q);
  }

  /** Turn a bone from its parent's orientation so that it points along a direction. */
  private point(bone: B, parent: B, next: B, dir: Vector3) {
    this.hang(bone, parent);
    const from = this.rest[next].clone().sub(this.rest[bone]).normalize();
    const to = dir.clone().normalize().applyQuaternion(this.q.copy(this.rot[parent]).invert());
    this.rot[bone].copy(this.rot[parent]).multiply(new Quaternion().setFromUnitVectors(from, to));
  }

  private arm(clav: B, sign: number, arm: Arm) {
    const world = ([x, y, z]: V) => new Vector3(x * sign, y, z).normalize().applyQuaternion(this.rot[B.Chest]);
    // The shoulder rises with the arm.
    this.bend(clav, B.Chest, [0, 0, sign * 0.5 * max(0, new Vector3(...arm.upper).normalize().y)]);
    this.point(clav + 1, clav, clav + 2, world(arm.upper));
    this.point(clav + 2, clav + 1, clav + 3, world(arm.fore));
    // Loose wrists: hands fall back a little when raised and droop when lowered.
    this.bend(clav + 3, clav + 2, [arm.fore[1] > 0.5 ? -0.25 : 0.3, 0, sign * -0.12]);
  }

  /** Feet stay where they are put; the knees bend to reach. */
  private leg(thigh: B, sign: number, lift: number, raised: number) {
    const heel = this.heels + raised * (1 - this.heels * 0.6);
    const foot = thigh + 2;
    this.hang(thigh, B.Hips);
    const start = this.pos[thigh];
    const goal = this.rest[foot].clone().add(new Vector3(sign * 0.015, lift + heel * 0.09, heel * 0.03));
    const a = this.rest[thigh].distanceTo(this.rest[thigh + 1]);
    const b = this.rest[thigh + 1].distanceTo(this.rest[foot]);
    const line = goal.clone().sub(start);
    const len = Math.min(line.length(), (a + b) * 0.999);
    line.normalize();
    const along = (a * a - b * b + len * len) / (2 * len);
    const out = Math.sqrt(max(0, a * a - along * along));
    const forward = new Vector3(sign * 0.28, 0, 1);
    forward.addScaledVector(line, -forward.dot(line)).normalize();
    const knee = start.clone().addScaledVector(line, along).addScaledVector(forward, out);
    this.point(thigh, B.Hips, thigh + 1, knee.clone().sub(start));
    this.point(thigh + 1, thigh, foot, goal.clone().sub(knee));
    this.hang(foot, thigh + 1);
    this.rot[foot].setFromEuler(new Euler(heel * 0.7, 0, 0));
  }

  set(p: Pose) {
    this.pos[B.Hips].copy(this.rest[B.Hips]).add(new Vector3(...p.hips));
    this.pos[B.Hips].y += this.heels * 0.09;
    this.rot[B.Hips].setFromEuler(new Euler(...p.hipTurn, 'YXZ'));
    this.bend(B.Spine, B.Hips, p.back, 0.5);
    this.bend(B.Chest, B.Spine, p.back, 0.5);
    this.bend(B.Neck, B.Chest, p.head, 0.5);
    this.bend(B.Head, B.Neck, p.head, 0.5);
    this.arm(B.ClavL, 1, p.left);
    this.arm(B.ClavR, -1, p.right);
    this.leg(B.ThighL, 1, p.lift[0], p.heel[0]);
    this.leg(B.ThighR, -1, p.lift[1], p.heel[1]);
  }
}

/** One row per frame, three texels per bone: person, then dance, then frame. */
export function danceTexture(people: { joints: Vector3[]; heels: boolean }[]): DataTexture {
  const w = BONES * 3;
  const h = people.length * DANCES * FRAMES;
  const data = new Uint16Array(w * h * 4);
  let o = 0;
  const x = new Vector3();
  const y = new Vector3();
  const z = new Vector3();
  const move = new Vector3();
  for (const { joints: rest, heels } of people) {
    const body = new Skeleton(rest, heels ? 0.5 : 0);
    for (const dance of dances) {
      for (let f = 0; f < FRAMES; f++) {
        const t = (f / FRAMES) * BEATS;
        const pose = dance(t);
        // Nobody moves like a machine: the head looks around and the weight wanders.
        const drift = (PI * t) / 4;
        pose.head = [pose.head[0] * 0.8 + 0.05 * sin(drift * 2 + 1), pose.head[1] + 0.22 * sin(drift + 0.6), pose.head[2] + 0.05 * sin(drift)];
        pose.back = [pose.back[0] + 0.03 * sin(drift * 2), pose.back[1] + 0.09 * sin(drift + 2), pose.back[2] + 0.03 * sin(drift + 1)];
        pose.hips = [pose.hips[0] + 0.02 * sin(drift + 1), pose.hips[1], pose.hips[2] + 0.025 * sin(drift)];
        body.set(pose);
        for (let b = 0; b < BONES; b++) {
          const q = body.rot[b];
          x.set(1, 0, 0).applyQuaternion(q);
          y.set(0, 1, 0).applyQuaternion(q);
          z.set(0, 0, 1).applyQuaternion(q);
          move.copy(rest[b]).applyQuaternion(q).negate().add(body.pos[b]);
          for (const row of [x.x, y.x, z.x, move.x, x.y, y.y, z.y, move.y, x.z, y.z, z.z, move.z]) {
            data[o++] = DataUtils.toHalfFloat(row);
          }
        }
      }
    }
  }
  const t = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
  t.needsUpdate = true;
  return t;
}
