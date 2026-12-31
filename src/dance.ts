import { DataTexture, DataUtils, Euler, HalfFloatType, Quaternion, RGBAFormat, Vector3 } from 'three';

/**
 * The dances. Some are recordings of real people (moves.bin); the rest are functions of time
 * in beats that say where the hips, back, arms and feet should be. The joints are worked out
 * once and stored in a texture, so the graphics card can move the whole crowd by itself.
 */
export const BEATS = 8; // every dance repeats after this many beats
export const FRAMES = 96;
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
const ease = (a: number, b: number, v: number) => {
  const t = Math.min(1, max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Relaxed moves written by hand. Weight changes sides every two beats, as in a slow two-step. */
const written: ((t: number) => Pose)[] = [
  // Two-step: step out, bring the other foot in
  (t) => {
    const s = sin((PI * t) / 2);
    const settle = down(t) * 0.6;
    const touch = sin((PI * t) / 2 + 0.7);
    const swing = (k: number): Arm => ({ upper: [0.26, -0.95, 0.04 + 0.16 * k], fore: [-0.12, -0.18 + 0.16 * k, 0.9] });
    return {
      hips: [0.13 * s, -0.028 * settle - 0.02, 0.01 * s],
      hipTurn: [0.03, 0.1 * touch, 0.06 * s],
      back: [0.05 + 0.02 * settle, -0.14 * touch, -0.1 * s],
      head: [0.05 * settle, 0.08 * s, 0.05 * s],
      left: swing(touch),
      right: swing(-touch),
      lift: [0.045 * max(0, -touch) ** 2, 0.045 * max(0, touch) ** 2],
      heel: [0.42 * max(0, -touch), 0.42 * max(0, touch)],
    };
  },
  // Easy sway with loose arms and a nod
  (t) => {
    const s = sin((PI * t) / 2);
    const late = sin((PI * t) / 2 - 0.6);
    const d = down(t);
    const loose = (k: number): Arm => ({ upper: [0.24, -0.97, 0.06 * k], fore: [0.02, -0.72, 0.5 + 0.12 * k] });
    return {
      hips: [0.09 * s, -0.018 * d - 0.012, 0],
      hipTurn: [0.02, 0.07 * s, 0.07 * s],
      back: [0.04 + 0.025 * d, 0.1 * late, -0.11 * late],
      head: [0.09 * d, -0.05 * s, 0.05 * late],
      left: loose(late),
      right: loose(-late),
      lift: [0, 0],
      heel: [0.3 * max(0, -s), 0.3 * max(0, s)],
    };
  },
  // Slow hips, hands resting low, one drifting up now and then
  (t) => {
    const s = sin((PI * t) / 2);
    const c = cos((PI * t) / 2);
    const low: Arm = { upper: [0.36, -0.9, -0.02 + 0.06 * c], fore: [-0.42, -0.3, 0.75] };
    const up: Arm = { upper: [0.62, 0.05 + 0.08 * s, 0.35], fore: [-0.5, 0.75, 0.2] };
    const swap = ease(2.5, 4, t) - ease(6, 7.5, t);
    return {
      hips: [0.12 * s, -0.03, 0.035 * c],
      hipTurn: [0.04 * c, 0.14 * c, 0.14 * s],
      back: [-0.03 - 0.02 * c, -0.12 * c, -0.2 * s],
      head: [-0.03, 0.08 * s, 0.09 * s],
      left: mixArm(low, up, swap),
      right: low,
      lift: [0, 0],
      heel: [0.4 * max(0, -s), 0.4 * max(0, s)],
    };
  },
  // Slow dance, hands round a partner's waist
  (t) => together(t, 1, { upper: [0.42, -0.78, 0.42], fore: [-0.72, 0.02, 0.62] }),
  // Slow dance, arms round a partner's neck
  (t) => together(t, -1, { upper: [0.4, 0.22, 0.86], fore: [-0.85, 0.42, 0.3] }),
];

/** Partners face each other, so one sways left as the other sways right. */
function together(t: number, way: number, arm: Arm): Pose {
  const s = sin((PI * t) / 2) * way;
  const slow = sin((PI * t) / 4);
  return {
    hips: [0.075 * s, -0.02, 0.012 * slow],
    hipTurn: [0.02, 0.04 * s, 0.05 * s],
    back: [0.06, -0.03 * s, -0.07 * s],
    head: [0.14 + 0.03 * slow, 0.12 * way, 0.1 * way + 0.03 * s],
    left: arm,
    right: arm,
    lift: [0.02 * max(0, -s), 0.02 * max(0, s)],
    heel: [0.3 * max(0, -s), 0.3 * max(0, s)],
  };
}

/** Where each dance is found, by name. Recordings follow the written ones, in build-moves.py's order. */
export const MOVE = {
  twoStep: 0,
  sway: 1,
  hips: 2,
  holdWaist: 3,
  holdNeck: 4,
  groove: 5,
  grooveB: 6,
  stepA: 7,
  stepB: 8,
  stepC: 9,
  stepD: 10,
  salsaA: 11,
  salsaB: 12,
};
export const DANCES = Object.keys(MOVE).length;
const VALUES = 47; // numbers per frame of a recording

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
    const goal = this.rest[thigh + 2].clone().add(new Vector3(sign * 0.015, lift + heel * 0.09, heel * 0.03));
    this.reach(thigh, goal, new Vector3(sign * 0.28, 0, 1), new Quaternion().setFromEuler(new Euler(heel * 0.7, 0, 0)));
  }

  /** Bend one leg so that its ankle is at the goal and its knee points the given way. */
  private reach(thigh: B, goal: Vector3, knees: Vector3, turn: Quaternion) {
    const foot = thigh + 2;
    this.hang(thigh, B.Hips);
    const start = this.pos[thigh];
    const a = this.rest[thigh].distanceTo(this.rest[thigh + 1]);
    const b = this.rest[thigh + 1].distanceTo(this.rest[foot]);
    const line = goal.clone().sub(start);
    const len = Math.min(line.length(), (a + b) * 0.999);
    line.normalize();
    const along = (a * a - b * b + len * len) / (2 * len);
    const out = Math.sqrt(max(0, a * a - along * along));
    const forward = knees.clone();
    forward.addScaledVector(line, -forward.dot(line)).normalize();
    const knee = start.clone().addScaledVector(line, along).addScaledVector(forward, out);
    this.point(thigh, B.Hips, thigh + 1, knee.clone().sub(start));
    this.point(thigh + 1, thigh, foot, goal.clone().sub(knee));
    this.hang(foot, thigh + 1);
    this.rot[foot].copy(turn);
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

  /** The same, from one frame of a recording. Distances there are in leg lengths. */
  setRecorded(v: Float32Array) {
    const size = this.rest[B.ThighL].distanceTo(this.rest[B.ShinL]) + this.rest[B.ShinL].distanceTo(this.rest[B.FootL]);
    const quat = (i: number) => new Quaternion(v[i], v[i + 1], v[i + 2], v[i + 3]).normalize();
    const vec = (i: number) => new Vector3(v[i], v[i + 1], v[i + 2]);
    const half = (q: Quaternion) => new Quaternion().slerp(q, 0.5);

    this.pos[B.Hips].set(v[0] * size, this.rest[B.Hips].y + v[1] * size - 0.01 + this.heels * 0.09, v[2] * size);
    this.rot[B.Hips].copy(quat(3));
    for (const [bone, parent, q] of [
      [B.Spine, B.Hips, half(quat(7))],
      [B.Chest, B.Spine, half(quat(7))],
      [B.Neck, B.Chest, half(quat(11))],
      [B.Head, B.Neck, half(quat(11))],
    ] as [B, B, Quaternion][]) {
      this.hang(bone, parent);
      this.rot[bone].copy(this.rot[parent]).multiply(q);
    }
    const arm = (i: number): Arm => ({ upper: [v[i], v[i + 1], v[i + 2]], fore: [v[i + 3], v[i + 4], v[i + 5]] });
    this.arm(B.ClavL, 1, arm(15));
    this.arm(B.ClavR, -1, arm(21));
    for (const [thigh, i] of [
      [B.ThighL, 27],
      [B.ThighR, 37],
    ] as [B, number][]) {
      const foot = vec(i).multiplyScalar(size);
      foot.y = this.rest[thigh + 2].y + max(0, foot.y) + this.heels * 0.09;
      const turn = quat(i + 6).multiply(new Quaternion().setFromEuler(new Euler(this.heels * 0.7, 0, 0)));
      this.reach(thigh, foot, vec(i + 3), turn);
    }
  }
}

/** Three texels per bone. Dances and their frames run down the texture, people run across it. */
export function danceTexture(people: { joints: Vector3[]; heels: boolean }[], recordings: ArrayBuffer): DataTexture {
  const raw = new Int16Array(recordings, 8);
  const recorded = Float32Array.from(raw, (x) => (x / 32767) * 4);
  const w = BONES * 3 * people.length;
  const h = DANCES * FRAMES;
  const data = new Uint16Array(w * h * 4);
  const x = new Vector3();
  const y = new Vector3();
  const z = new Vector3();
  const move = new Vector3();
  people.forEach(({ joints: rest, heels }, who) => {
    const body = new Skeleton(rest, heels ? 0.5 : 0);
    for (let d = 0; d < DANCES; d++) {
      for (let f = 0; f < FRAMES; f++) {
        if (d >= written.length) {
          const at = ((d - written.length) * FRAMES + f) * VALUES;
          body.setRecorded(recorded.subarray(at, at + VALUES));
        } else {
          const t = (f / FRAMES) * BEATS;
          const pose = written[d](t);
          if (d !== MOVE.holdWaist && d !== MOVE.holdNeck) {
            // Nobody moves like a machine: the head looks around and the weight wanders.
            const drift = (PI * t) / 4;
            pose.head = [pose.head[0] + 0.05 * sin(drift * 2 + 1), pose.head[1] + 0.2 * sin(drift + 0.6), pose.head[2] + 0.04 * sin(drift)];
            pose.back = [pose.back[0] + 0.02 * sin(drift * 2), pose.back[1] + 0.07 * sin(drift + 2), pose.back[2] + 0.03 * sin(drift + 1)];
            pose.hips = [pose.hips[0] + 0.02 * sin(drift + 1), pose.hips[1], pose.hips[2] + 0.02 * sin(drift)];
          }
          body.set(pose);
        }
        let o = ((d * FRAMES + f) * w + who * BONES * 3) * 4;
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
  });
  const t = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
  t.needsUpdate = true;
  return t;
}
