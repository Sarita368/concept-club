import {
  BackSide,
  BoxGeometry,
  CapsuleGeometry,
  Color,
  ColorManagement,
  CustomBlending,
  CylinderGeometry,
  Group,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusDstColorFactor,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import type { BufferGeometry, IUniform } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as sh from './shaders';
import { digitAtlas, labelTexture } from './digits';
import { Drops, splat, stripU } from './drops';
import { Liquid, ROOM, STRIP } from './liquid';
import { gels } from './gels';
import type { Gel } from './gels';

// Every material here is a custom shader working directly in display colours.
ColorManagement.enabled = false;

const RING = 12; // overhead lights
const FAN = 7; // floor lights behind the sign
const DOOR_R = 3;
const OPEN_SECONDS = 4.6;
const RIG = new Vector3(0, 7.6, -13);

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

interface Light {
  cone: Mesh<BufferGeometry, ShaderMaterial>;
  flare: Mesh<BufferGeometry, ShaderMaterial>;
  aim: Vector3;
  want: Vector3;
}

export interface SceneOptions {
  canvas: HTMLCanvasElement;
  beat: () => number;
  onOpen: (amount: number) => void;
  onLost: () => void;
}

export class ClubScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(50, 1, 0.1, 80);
  private ray = new Raycaster();
  private ring: Light[] = [];
  private fan: Light[] = [];
  private pools = Array.from({ length: RING }, () => new Vector4());
  private door!: Mesh;
  private sign!: Mesh;
  private counter = new Group();
  private digits!: Mesh;
  private labels: Mesh[] = [];
  private shown = [0, 0, 0, 0, 0, 0, 0, 0];
  private fills = [1, 1, 1, 1, 1, 1, 1, 1];
  private swap = 0; // 0 = the club's name on the wall, 1 = the countdown
  private hearts = false;
  private crowds: InstancedMesh[] = [];
  private floor!: Mesh;
  private liquid: Liquid;
  private drops!: Drops;
  private mirror = new PerspectiveCamera();
  private mirrorMatrix = { value: new Matrix4() };
  private mirrorTarget = new WebGLRenderTarget(4, 4);

  // Shared by reference between materials, so one write updates them all.
  private u = {
    uA: { value: new Color(gels[0].a) },
    uB: { value: new Color(gels[0].b) },
    uPulse: { value: 0.5 },
    uTime: { value: 0 },
    uBeat: { value: 0 },
    uDance: { value: 1 },
    uOpen: { value: 0 },
    uLit: { value: 0 },
    uStack: { value: 0 },
    uSignShow: { value: 1 },
    uCountShow: { value: 0 },
    uSize: { value: new Vector2(17, 5) },
    uAtDigit: { value: Array.from({ length: 8 }, () => new Vector2()) },
    uDigit: { value: new Array<number>(8).fill(0) },
    uFill: { value: new Array<number>(8).fill(0) },
    uTorch: { value: new Vector2(-1.5, 2) },
  } satisfies Record<string, IUniform>;

  private wantA = new Color(gels[0].a);
  private wantB = new Color(gels[0].b);
  private calm = false;
  private progress = 0; // 0 = at the door, 1 = in the room
  private opening?: { resolve: () => void };
  private pointer = new Vector2(0, 0);
  private steer = 0;
  private gather = 0;
  private lastSteer = -1e9;
  private held = false;
  private flash = 0;
  private doorDistance = 8;
  private last = 0;
  private wake = 0;
  private dpr: number;
  private slow = 0;
  private frames = 0;

  constructor(private opt: SceneOptions) {
    this.renderer = new WebGLRenderer({
      canvas: opt.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.setClearColor('#07041f');
    this.dpr = Math.min(devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.75 : 2);
    this.liquid = new Liquid(this.renderer);
    this.build();
    this.resize();
    addEventListener('resize', () => this.resize());
    opt.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.renderer.setAnimationLoop(null);
      this.opening?.resolve();
      opt.onLost();
    });
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  /* ---- Controls used by main.ts ---- */

  open(): Promise<void> {
    return new Promise((resolve) => (this.opening = { resolve }));
  }

  jump(inside: boolean) {
    this.opening?.resolve();
    this.opening = undefined;
    this.progress = inside ? 1 : 0;
    this.liquid.clear();
    this.drops.clear();
    this.spilled = inside;
    this.swap = inside ? 1 : 0;
    if (inside) {
      this.seed();
      this.liquid.settle(150);
    }
    this.poke();
  }

  setCalm(v: boolean) {
    this.calm = v;
    this.poke();
  }

  setHearts(v: boolean) {
    this.hearts = this.drops.hearts = v;
  }

  /** Days, hours, minutes, seconds. A digit refills when it changes. */
  setCountdown(parts: number[]) {
    const next = parts.flatMap((n) => [Math.floor(n / 10) % 10, n % 10]);
    next.forEach((n, i) => {
      if (n === this.shown[i]) return;
      this.shown[i] = n;
      this.u.uDigit.value[i] = n;
      if (!this.calm) this.fills[i] = 0;
    });
    // With motion off nothing else redraws the room, so show the new time once.
    this.wake = Math.max(this.wake, performance.now() + 60);
  }

  setGel(g: Gel, flash = true) {
    this.wantA.set(g.a);
    this.wantB.set(g.b);
    if (flash) this.flash = 1;
    this.poke();
  }

  /** x and y run from -1 to 1 across the screen. */
  point(x: number, y: number, held: boolean) {
    this.pointer.set(x, y);
    this.held = held;
    this.lastSteer = performance.now();
    this.poke();
  }

  nudge(dx: number, dy: number) {
    this.point(clamp(this.pointer.x + dx, -1, 1), clamp(this.pointer.y + dy, -1, 1), true);
  }

  release() {
    this.held = false;
    this.lastPour = undefined;
  }

  /** A tap: drop liquid from above onto the floor, or throw it at a wall. */
  drop() {
    if (this.progress < 1) return;
    const hit = this.hit();
    const which = (this.which = 1 - this.which);
    if (this.calm) this.stain(hit, 0.3, which);
    else if (hit.on === 'floor') this.drops.fall(hit.p.x, 8.5, hit.p.z, 0.22, which);
    else if (hit.on === 'ceiling') this.drops.fall(hit.p.x, 9.6, hit.p.z, 0.22, which);
    else {
      const from = this.camera.position.clone().add(new Vector3(this.pointer.x * 0.8, -1.3, -1.6));
      this.drops.throwAt(from, hit.p, 0.24, which);
    }
    this.poke();
  }

  /** The big one: liquid over the top of every wall, and a shower onto the floor. */
  spill() {
    this.which = 1 - this.which;
    for (let i = 0; i < 9; i++) {
      this.pourWall(((i + Math.random()) / 9) * STRIP, 1.1 + Math.random() * 1.3, (i + this.which) % 2);
    }
    for (let i = 0; i < 9; i++) {
      const x = (Math.random() - 0.5) * 11;
      const z = -4.5 - Math.random() * 8;
      if (this.calm) this.liquid.onFloor(x, z, 0.5 + Math.random() * 0.7, 1.1, i % 2, 0);
      else this.drops.fall(x, 9 + i * 1.3, z, 0.16 + Math.random() * 0.22, i % 2);
    }
    this.poke();
  }

  private which = 0;
  private spilled = false;
  private lastPour?: { on: string; p: Vector3 };
  private lastBeat = 0;

  private seed() {
    for (let i = 0; i < 6; i++) this.pourWall(((i + 0.2 + Math.random() * 0.6) / 6) * STRIP, 1.2 + Math.random(), i % 2);
    this.liquid.onFloor(-2.6, -8.5, 1.1, 1.3, 1, -0.4);
    this.liquid.onFloor(2.9, -10.5, 1.4, 1.3, 0, -0.4);
  }

  /** A few overlapping blots along the top edge of a wall. */
  private pourWall(u: number, width: number, which: number) {
    for (let i = 0; i < 4; i++) {
      this.liquid.onWall(u + (Math.random() - 0.5) * width * 2, 10, width * (0.45 + Math.random() * 0.5), 1.5, which);
    }
  }

  /** Where the pointer meets the room. */
  private hit(): { on: 'floor' | 'wall' | 'ceiling'; p: Vector3 } {
    this.ray.setFromCamera(this.pointer, this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    const ty = d.y < 0 ? -o.y / d.y : (ROOM.h - o.y) / Math.max(d.y, 1e-6);
    const tx = (Math.sign(d.x) * (ROOM.w / 2) - o.x) / (d.x || 1e-6);
    const tz = (-ROOM.d - o.z) / d.z;
    const t = Math.min(ty, tx > 0 ? tx : Infinity, tz > 0 ? tz : Infinity);
    const p = o.clone().addScaledVector(d, t);
    return { on: t === ty ? (d.y < 0 ? 'floor' : 'ceiling') : 'wall', p };
  }

  private stain(hit: { on: string; p: Vector3 }, r: number, which: number) {
    if (hit.on === 'wall') splat(this.liquid, hit.p, r * 0.8, which, this.hearts);
    else this.liquid.onFloor(hit.p.x, hit.p.z, this.hearts ? -r * 7 : r * 3, 1.1, which, 0);
  }

  /** Holding pours a line of liquid; just moving a mouse only disturbs the surface. */
  private pour(dt: number, now: number) {
    const moved = now - this.lastSteer < 60;
    if (this.progress < 1 || !(this.held || moved)) return;
    const hit = this.hit();
    const from = this.lastPour?.on === hit.on ? this.lastPour.p : hit.p;
    const gap = Math.min(from.distanceTo(hit.p), 6);
    const n = this.held ? Math.min(6, 1 + Math.floor(gap / 0.3)) : 1;
    for (let i = 1; i <= n; i++) {
      const p = from.clone().lerp(hit.p, i / n);
      if (hit.on === 'floor') {
        const push = this.calm ? 0 : -0.05 - Math.min(0.1, gap * 0.08);
        this.liquid.onFloor(p.x, p.z, 0.42, this.held ? 5 * dt + gap * 0.12 : 0, this.which, gap > 0.01 || this.held ? push : 0);
      } else if (hit.on === 'wall' && this.held) {
        this.liquid.onWall(stripU(p), p.y, 0.42, 5 * dt + gap * 0.14, this.which);
      } else if (this.held && !this.calm && i === n && Math.random() < dt * 14) {
        this.drops.fall(p.x, 9.6, p.z, 0.1 + Math.random() * 0.1, this.which);
      }
    }
    this.lastPour = hit;
  }

  /** The room leaks in time with the music. */
  private leak(beat: number) {
    const b = Math.floor(beat);
    if (b === this.lastBeat) return;
    this.lastBeat = b;
    if (b % 2 === 0) {
      const a = Math.random() * Math.PI;
      this.drops.fall(Math.cos(a) * 5.4, RIG.y, RIG.z + 1 + Math.sin(a) * 6 * 0.9, 0.13 + Math.random() * 0.09, (b / 2) % 2);
    }
    if (this.hearts && b % 10 === 5) {
      this.liquid.onWall(Math.random() * STRIP, 3.5 + Math.random() * 4.5, -1.1 - Math.random() * 0.9, 1.4, (b / 5) % 2 > 1 ? 1 : 0);
    }
    if (b % 6 === 0) this.pourWall(Math.random() * STRIP, 0.6 + Math.random() * 0.9, (b / 6) % 2);
  }

  /** With motion off we only draw for a moment after something changes. */
  private poke() {
    this.wake = performance.now() + 1500;
  }

  /* ---- Building ---- */

  private material(s: { vert: string; frag: string }, uniforms: Record<string, IUniform>, additive = false) {
    return new ShaderMaterial({
      vertexShader: s.vert,
      fragmentShader: s.frag,
      uniforms,
      ...(additive && { 
        transparent: true,
        // Screen blending: overlapping beams get brighter without clipping to flat white.
        blending: CustomBlending,
        blendSrc: OneMinusDstColorFactor,
        blendDst: OneFactor,
        depthWrite: false,
        side: DoubleSide,
      }),
    });
  }

  private build() {
    const { uA, uB, uPulse, uTime, uBeat, uDance, uOpen, uLit, uStack, uTorch } = this.u;
    const s = this.scene;

    this.door = new Mesh(
      new PlaneGeometry(50, 50),
      this.material(sh.door, { uA, uB, uPulse, uOpen, uTorch, uR: { value: DOOR_R } }),
    );
    this.door.position.y = DOOR_R;
    s.add(this.door);

    const roomMat = this.material(sh.room, { uA, uB, uPulse, uWalls: this.liquid.walls });
    roomMat.side = BackSide;
    const box = new Mesh(new BoxGeometry(22, 10, 24), roomMat);
    box.position.set(0, 5, -12);
    s.add(box);

    this.floor = new Mesh(
      new PlaneGeometry(22, 24),
      this.material(sh.floorS, {
        uA,
        uB,
        uPulse,
        uPools: { value: this.pools },
        uFloor: this.liquid.floor,
        uReflect: { value: this.mirrorTarget.texture },
        uMirror: this.mirrorMatrix,
      }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(0, 0.01, -12);
    s.add(this.floor);

    this.drops = new Drops(this.liquid, this.material(sh.drop, { uA, uB }));
    s.add(this.drops.mesh);

    this.sign = new Mesh(new PlaneGeometry(26, 11), this.material(sh.sign, { uA, uPulse, uLit, uStack, uTime, uShow: this.u.uSignShow }, true));
    s.add(this.sign);
    this.buildCounter();

    const ringGlow = new Mesh(new PlaneGeometry(15, 15), this.material(sh.glowRing, { uA, uPulse }, true));
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.copy(RIG).y += 0.15;
    s.add(ringGlow);

    // A cone from the origin along +Z, one unit long; scaled to each beam's length.
    const cone = new CylinderGeometry(1, 0.09, 1, 28, 1, true);
    cone.translate(0, 0.5, 0).rotateX(Math.PI / 2);
    const quad = new PlaneGeometry(1, 1);
    const makeLight = (color: IUniform, size: number): Light => {
      const uPower = { value: 0 };
      const c = new Mesh(cone, this.material(sh.beam, { uColor: color, uPower, uLen: { value: 1 }, uTime }, true));
      const f = new Mesh(
        quad,
        this.material(sh.flare, { uColor: color, uPower: { value: 0 }, uSize: { value: size } }, true),
      );
      c.frustumCulled = f.frustumCulled = false;
      s.add(c, f);
      return { cone: c, flare: f, aim: new Vector3(0, 0, -13), want: new Vector3() };
    };
    for (let i = 0; i < RING; i++) {
      const l = makeLight(uA, 1.5);
      const a = (i / RING) * Math.PI * 2 + Math.PI / RING;
      l.cone.position.set(RIG.x + Math.cos(a) * 6, RIG.y, RIG.z + Math.sin(a) * 6);
      l.flare.position.copy(l.cone.position);
      this.ring.push(l);
    }
    for (let i = 0; i < FAN; i++) {
      const l = makeLight(uB, 2.2);
      l.cone.position.set(lerp(-9, 9, i / (FAN - 1)), 0.4, -22);
      l.flare.position.copy(l.cone.position);
      l.aim.set(l.cone.position.x * 1.4, 9, -8);
      this.fan.push(l);
    }

    this.buildCrowd({ uA, uB, uPulse, uBeat, uDance });
  }

  private buildCounter() {
    const { uA, uPulse, uTime, uSize, uAtDigit, uDigit, uFill, uCountShow: uShow } = this.u;
    this.digits = new Mesh(
      new PlaneGeometry(1, 1),
      this.material(sh.countdown, { uA, uPulse, uTime, uShow, uSize, uAtDigit, uDigit, uFill, uAtlas: { value: digitAtlas() } }, true),
    );
    this.counter.add(this.digits);
    const words = ['days', 'hours', 'minutes', 'seconds'];
    for (const word of words) {
      const uText = { value: labelTexture(word) };
      const m = new Mesh(new PlaneGeometry(3.4, 0.85), this.material(sh.label, { uA, uShow, uText }, true));
      this.labels.push(m);
      this.counter.add(m);
      // The first drawing may happen before the web font arrives.
      void document.fonts.load("600 92px 'Anybody Variable'", word).then(() => {
        uText.value.dispose();
        uText.value = labelTexture(word);
        this.poke();
      });
    }
    this.scene.add(this.counter);
  }

  /** One row of four on wide screens, two rows of two on phones. */
  private layoutCounter(aspect: number, visible: number, tan: number) {
    const grid = aspect < 0.8;
    const gapX = grid ? 4.1 : 3.95;
    const gapY = 3.4;
    for (let i = 0; i < 4; i++) {
      const x = grid ? (i % 2 ? 0.5 : -0.5) * gapX : (i - 1.5) * gapX;
      const y = grid ? (i < 2 ? 0.5 : -0.5) * gapY + 0.4 : 0;
      this.u.uAtDigit.value[i * 2].set(x - 1.325, y);
      this.u.uAtDigit.value[i * 2 + 1].set(x + 0.225, y);
      this.labels[i].position.set(x, y - 1.6, 0);
    }
    this.u.uSize.value.set(grid ? 11 : 19, grid ? 9.6 : 5.4);
    // The shader works in metres on this plane, so resize its corners rather than scale it.
    this.digits.geometry.dispose();
    this.digits.geometry = new PlaneGeometry(this.u.uSize.value.x, this.u.uSize.value.y);
    let scale = Math.min(grid ? 0.92 : 1.12, (visible * (grid ? 0.8 : 0.78)) / (grid ? 6.8 : 14.5));
    let y = 4.5;
    if (grid) {
      // Fit between the crowd and the event text, which ends about 165px down.
      const angle = Math.atan((1 - 330 / innerHeight) * tan) - Math.atan(1.2 / 15.5);
      const top = 3.2 + 15.5 * Math.tan(angle);
      scale = Math.min(scale, (top - 2.5) / 6.15);
      y = 2.5 + scale * 2.9;
    }
    this.counter.scale.setScalar(scale);
    this.counter.position.set(0, y, -17);
  }

  private buildCrowd(uniforms: Record<string, IUniform>) {
    const limb = (a: Vector3, b: Vector3, r: number) => {
      const g = new CapsuleGeometry(r, a.distanceTo(b), 3, 8);
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
      return g.applyMatrix4(new Matrix4().compose(a.clone().lerp(b, 0.5), q, new Vector3(1, 1, 1)));
    };
    const v = (x: number, y: number, z = 0) => new Vector3(x, y, z);
    const body = () => [
      new SphereGeometry(0.11, 14, 10).scale(0.95, 1.12, 1.05).translate(0, 1.625, 0),
      new SphereGeometry(0.112, 12, 8).scale(1.02, 0.95, 1.05).translate(0, 1.655, 0.03),
      limb(v(0, 1.38), v(0, 1.54), 0.068),
      limb(v(-0.17, 1.36), v(0, 1.42), 0.09),
      limb(v(0.17, 1.36), v(0, 1.42), 0.09),
      new CapsuleGeometry(0.17, 0.42, 4, 12).scale(1.3, 1, 0.8).translate(0, 1.1, 0),
      limb(v(-0.1, 0.1), v(-0.09, 0.8), 0.085),
      limb(v(0.1, 0.1), v(0.09, 0.8), 0.085),
    ];
    const relaxed = [
      ...body(),
      limb(v(-0.24, 1.33), v(-0.3, 1.02), 0.05),
      limb(v(-0.3, 1.02), v(-0.2, 0.82, -0.14), 0.042),
      limb(v(0.24, 1.33), v(0.3, 1.02), 0.05),
      limb(v(0.3, 1.02), v(0.2, 0.86, -0.16), 0.042),
    ];
    const armsUp = [
      ...body(),
      limb(v(-0.23, 1.38), v(-0.36, 1.66), 0.05),
      limb(v(-0.36, 1.66), v(-0.27, 1.94), 0.036),
      limb(v(-0.27, 1.99), v(-0.25, 2.06), 0.042),
      limb(v(0.23, 1.38), v(0.34, 1.68), 0.05),
      limb(v(0.34, 1.68), v(0.3, 1.98), 0.036),
      limb(v(0.3, 2.03), v(0.29, 2.1), 0.042),
    ];

    // Seeded, so the crowd stands in the same place every visit.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const spots: Matrix4[][] = [[], []];
    for (let row = 0; row < 5; row++) {
      const z = -13.2 - row * 0.8;
      const n = 21 + row;
      for (let i = 0; i < n; i++) {
        const half = 9.4;
        const x = lerp(-half, half, (i + 0.5) / n) + (rnd() - 0.5) * 0.55;
        const size = 0.92 + rnd() * 0.16;
        const m = new Matrix4().compose(
          v(x, -0.4, z + (rnd() - 0.5) * 0.7),
          new Quaternion().setFromAxisAngle(v(0, 1, 0), (rnd() - 0.5) * 1.1),
          v(size, size, size),
        );
        spots[rnd() > 0.62 ? 1 : 0].push(m);
      }
    }
    const mat = this.material(sh.crowd, uniforms);
    [relaxed, armsUp].forEach((parts, k) => {
      const geo = mergeGeometries(parts);
      geo.setAttribute('aPhase', new InstancedBufferAttribute(new Float32Array(spots[k].map(rnd)), 1));
      const mesh = new InstancedMesh(geo, mat, spots[k].length);
      spots[k].forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.frustumCulled = false;
      this.crowds.push(mesh);
      this.scene.add(mesh);
    });
  }

  private resize() {
    const w = innerWidth;
    const h = innerHeight;
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = lerp(68, 50, smooth(0.5, 1.2, aspect));
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);

    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    this.doorDistance = (DOOR_R + 0.55) / (tan * Math.min(1, aspect)) / (aspect > 1 ? 1 : 0.96);

    // Narrow screens get the sign on two lines so it stays large.
    const stacked = aspect < 1.5;
    this.u.uStack.value = stacked ? 1 : 0;
    const visible = 2 * tan * aspect * 15.5;
    const scale = Math.min(stacked ? 1.15 : 0.95, (visible * 0.84) / (stacked ? 10 : 20.2));
    this.layoutCounter(aspect, visible, tan);
    this.sign.scale.setScalar(scale);
    this.sign.position.set(0, stacked ? Math.max(4.9, 2.3 + scale * 2.7) : 4.1, -17);

    const shrink = Math.min(0.5 * this.dpr, 900 / Math.max(w, h));
    this.mirrorTarget.setSize(Math.round(w * shrink), Math.round(h * shrink));
    this.poke();
  }

  /* ---- Each frame ---- */

  private frame(ms: number) {
    const now = performance.now();
    const raw = (ms - this.last) / 1000;
    this.last = ms;
    if (this.calm && now > this.wake) return;
    const dt = Math.min(raw, 0.05);
    this.watchSpeed(raw);

    if (this.opening) {
      this.progress = Math.min(1, this.progress + dt / OPEN_SECONDS);
      if (this.progress === 1) {
        this.opening.resolve();
        this.opening = undefined;
      }
    }

    const u = this.u;
    const beat = this.calm ? 0 : this.opt.beat();
    // Gentle swell at about 2 per second and never full contrast: no strobing.
    u.uPulse.value = this.calm ? 0.5 : Math.pow(1 - (beat % 1), 1.8);
    u.uBeat.value = beat;
    u.uDance.value = this.calm ? 0 : 1;
    if (!this.calm) u.uTime.value += dt;
    u.uA.value.lerp(this.wantA, 1 - Math.exp(-dt * 7));
    u.uB.value.lerp(this.wantB, 1 - Math.exp(-dt * 7));
    this.flash *= Math.exp(-dt * 3.5);

    const p = this.progress;
    u.uOpen.value = smooth(0.02, 0.5, p);
    // The name drains away a few seconds after you arrive, and the countdown fills in its place.
    if (this.calm && p === 1) this.swap = 1;
    else if (p === 1) this.swap = Math.min(1, this.swap + dt / 6);
    const w = this.swap;
    u.uLit.value = smooth(0.5, 0.95, p) * (1 - smooth(0.45, 0.66, w));
    u.uSignShow.value = 1 - smooth(0.62, 0.72, w);
    u.uCountShow.value = smooth(0.7, 0.78, w);
    this.sign.visible = w < 0.72;
    this.counter.visible = w > 0.7;
    this.fills.forEach((f, i) => {
      this.fills[i] = this.calm ? 1 : Math.min(1, f + raw / 0.4);
      u.uFill.value[i] = this.fills[i] * smooth(0.74 + i * 0.012, 0.9 + i * 0.012, w);
    });
    this.opt.onOpen(u.uOpen.value);
    this.moveCamera(p, dt);
    this.aimLights(p, beat, dt, now);

    if (p > 0.55 && !this.spilled) {
      this.spilled = true;
      this.spill();
    }
    if (p > 0.05) {
      this.pour(dt, now);
      if (!this.calm) {
        if (p === 1) this.leak(beat);
        this.drops.update(dt);
      }
      this.liquid.update(dt, !this.calm);
      this.reflect();
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** Draw the room from below the floor, for the liquid surface to reflect. */
  private reflect() {
    const c = this.camera;
    const m = this.mirror;
    m.position.set(c.position.x, -c.position.y, c.position.z);
    m.up.set(0, -1, 0);
    m.lookAt(this.look.x, -this.look.y, this.look.z);
    m.projectionMatrix.copy(c.projectionMatrix);
    m.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    m.updateMatrixWorld();
    this.mirrorMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(m.projectionMatrix)
      .multiply(m.matrixWorldInverse);
    const door = this.door.visible;
    this.floor.visible = this.door.visible = false;
    this.renderer.setRenderTarget(this.mirrorTarget);
    this.renderer.render(this.scene, m);
    this.renderer.setRenderTarget(null);
    this.floor.visible = true;
    this.door.visible = door;
  }

  private look = new Vector3();
  private sway = new Vector2();

  private moveCamera(p: number, dt: number) {
    const go = smooth(0.12, 1, p);
    const k = this.calm ? 0 : 1;
    this.sway.lerp(this.pointer, 1 - Math.exp(-dt * 2.5));
    const x = this.sway.x * 0.45 * k * go;
    this.camera.position.set(x, lerp(DOOR_R, 3.2, go) + this.sway.y * 0.12 * k * go, lerp(this.doorDistance, -1.5, go));
    this.look.set(x * 0.4, lerp(DOOR_R, 2, go), -17);
    this.camera.lookAt(this.look);
    this.door.visible = this.camera.position.z > 0.05;

    // On the door, the pointer acts as a torch across the metal.
    const tan = Math.tan((this.camera.fov * Math.PI) / 360) * this.doorDistance;
    this.u.uTorch.value.lerp(
      new Vector2(this.pointer.x * tan * this.camera.aspect, this.pointer.y * tan + (this.lastSteer < 0 ? 2 : 0)),
      1 - Math.exp(-dt * 6),
    );
  }

  private target = new Vector3();
  private spot = new Vector3();
  private dir = new Vector3();

  private aimLights(p: number, beat: number, dt: number, now: number) {
    const active = this.held || now - this.lastSteer < 2600;
    const ease = 1 - Math.exp(-dt * 5);
    this.steer = lerp(this.steer, active && p > 0.9 ? 1 : 0, ease);
    this.gather = lerp(this.gather, this.held ? 1 : 0, ease);

    // Where the pointer lands in the middle of the dance floor.
    this.ray.setFromCamera(this.pointer, this.camera);
    const { origin, direction } = this.ray.ray;
    this.target.copy(direction).multiplyScalar((-11 - origin.z) / direction.z).add(origin);
    this.target.y = clamp(this.target.y, 0, 5);

    const on = smooth(0.1, 0.6, p);
    const phrase = this.calm ? 0 : beat / 16;
    const from = Math.floor(phrase);
    const mix = smooth(0.82, 1, phrase - from);
    const camPos = this.camera.position;

    this.ring.forEach((l, i) => {
      const a = (i / RING) * Math.PI * 2 + Math.PI / RING;
      this.pose(from, i, a, beat, l.want);
      this.pose(from + 1, i, a, beat, this.spot);
      l.want.lerp(this.spot, mix);
      const spread = lerp(2.4, 0.7, this.gather);
      this.spot.set(
        this.target.x + Math.cos(a) * spread,
        this.target.y,
        this.target.z + Math.sin(a) * spread,
      );
      l.want.lerp(this.spot, this.steer);
      // Each lamp follows slightly later than its neighbour.
      l.aim.lerp(l.want, 1 - Math.exp(-dt * (9 - (i % 6) * 0.9)));
      const hit = this.place(l, 0.075);
      const power = on * (0.62 + 0.28 * this.u.uPulse.value + 0.5 * this.flash) * lerp(1, 0.55, this.gather);
      this.power(l, power, camPos);
      this.pools[i].set(hit.x, hit.z, hit.y < 0.05 ? power : 0, 0);
    });

    this.fan.forEach((l, i) => {
      const c = i - (FAN - 1) / 2;
      const s = this.calm ? 0 : Math.sin(beat * 0.19 + i * 0.55);
      l.want.set(c * 3.1 + s * 2.2 + this.pointer.x * 4 * this.steer, 9.5, -9 + s);
      l.aim.lerp(l.want, 1 - Math.exp(-dt * 5));
      this.place(l, 0.05);
      this.power(l, on * (0.5 + 0.3 * this.u.uPulse.value + 0.4 * this.flash), camPos);
    });
  }

  /** The rig's own routine, changing every 16 beats. */
  private pose(n: number, i: number, a: number, beat: number, out: Vector3) {
    const t = beat * 0.16;
    switch (n % 4) {
      case 0: // crossing sweep
        out.set(Math.cos(a + Math.PI) * 4.5 + Math.sin(t * 1.7 + i) * 1.6, 0, -13 + Math.sin(a + Math.PI) * 3);
        break;
      case 1: // slow whirl
        out.set(Math.cos(a + t * 1.5) * 3.6, 0, -12 + Math.sin(a + t * 1.5) * 4.4);
        break;
      case 2: // meet in the middle
        out.set(Math.sin(t * 2) * 3.4, 1.2, -10.5 + Math.cos(t) * 1.5);
        break;
      default: // crown
        out.set(Math.cos(a) * (8.5 + Math.sin(t * 2) * 2), 0, -13 + Math.sin(a) * 9);
    }
  }

  private place(l: Light, width: number): Vector3 {
    const at = l.cone.position;
    this.dir.copy(l.aim).sub(at).normalize();
    const len = this.dir.y < -0.05 ? Math.min(20, at.y / -this.dir.y) : 13;
    l.cone.lookAt(l.aim);
    l.cone.scale.set(width * len, width * len, len);
    l.cone.material.uniforms.uLen.value = len;
    return this.spot.copy(this.dir).multiplyScalar(len).add(at);
  }

  private power(l: Light, v: number, cam: Vector3) {
    l.cone.material.uniforms.uPower.value = v;
    this.dir.copy(l.aim).sub(l.cone.position).normalize();
    const toCam = this.look2.copy(cam).sub(l.cone.position).normalize().dot(this.dir);
    l.flare.material.uniforms.uPower.value = v * (0.45 + 0.75 * clamp(toCam) ** 4);
  }
  private look2 = new Vector3();

  /** Drop resolution, then crowd size, if the device can't keep up. */
  private watchSpeed(raw: number) {
    if (raw > 0.25) return;
    this.frames++;
    this.slow += raw;
    if (this.frames < 50) return;
    const avg = this.slow / this.frames;
    this.frames = this.slow = 0;
    if (avg < 0.024) return;
    if (this.dpr > 0.9) {
      this.dpr = Math.max(0.85, this.dpr * 0.75);
      this.resize();
    } else {
      this.crowds.forEach((c) => (c.count = Math.max(12, Math.floor(c.count * 0.7))));
    }
  }
}
