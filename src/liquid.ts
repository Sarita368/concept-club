import {
  Color,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type { Texture, WebGLRenderer } from 'three';
import * as sh from './shaders';

/** Room size in metres. The three walls are unrolled into one strip: left, back, right. */
export const ROOM = { w: 22, d: 24, h: 10 };
export const STRIP = ROOM.d * 2 + ROOM.w;

const MAX = 8; // stamps per simulation step
const STEP = 1 / 60;

interface Stamp {
  at: Vector4; // position, radius, ripple strength
  dye: Vector2; // amount of colour a and colour b
}

/** One simulated surface: two textures, each step reads one and writes the other. */
class Surface {
  private targets: [WebGLRenderTarget, WebGLRenderTarget];
  readonly material: ShaderMaterial;
  readonly queue: Stamp[] = [];
  private at = Array.from({ length: MAX }, () => new Vector4());
  private dye = Array.from({ length: MAX }, () => new Vector2());

  constructor(w: number, h: number, frag: string, extra: Record<string, { value: unknown }>) {
    const make = () =>
      new WebGLRenderTarget(w, h, {
        type: HalfFloatType,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
      });
    this.targets = [make(), make()];
    this.material = new ShaderMaterial({
      vertexShader: sh.simVert,
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTex: { value: null },
        uTexel: { value: new Vector2(1 / w, 1 / h) },
        uAt: { value: this.at },
        uDye: { value: this.dye },
        ...extra,
      },
    });
  }

  get texture(): Texture {
    return this.targets[0].texture;
  }

  step(renderer: WebGLRenderer, draw: (m: ShaderMaterial) => void) {
    for (let i = 0; i < MAX; i++) {
      const s = this.queue.shift();
      this.at[i].copy(s?.at ?? ZERO4);
      this.dye[i].copy(s?.dye ?? ZERO2);
    }
    this.material.uniforms.uTex.value = this.targets[0].texture;
    renderer.setRenderTarget(this.targets[1]);
    draw(this.material);
    this.targets.reverse();
  }

  clear(renderer: WebGLRenderer) {
    this.queue.length = 0;
    // Alpha holds colour b, so "empty" has to mean zero in all four channels.
    const colour = renderer.getClearColor(new Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const t of this.targets) {
      renderer.setRenderTarget(t);
      renderer.clear();
    }
    renderer.setClearColor(colour, alpha);
  }
}

const ZERO4 = new Vector4();
const ZERO2 = new Vector2();

export class Liquid {
  /** Read by the room and floor shaders. */
  readonly floor = { value: null as Texture | null };
  readonly walls = { value: null as Texture | null };

  private pool: Surface;
  private wall: Surface;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new Mesh(new PlaneGeometry(2, 2));
  private time = { value: 0 };
  private flow = { value: 1 };
  private debt = 0;

  constructor(private renderer: WebGLRenderer) {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const shared = { uTime: this.time, uFlow: this.flow };
    // Finer where the device can afford it: this is what makes the drips crisp.
    const fine = !matchMedia('(pointer: coarse)').matches;
    this.wall = new Surface(fine ? 4096 : 2048, fine ? 576 : 320, sh.wallSim, shared);
    this.pool = new Surface(264, 288, sh.floorSim, { ...shared, uWalls: this.walls });
    this.clear();
  }

  /** x and z in metres; which: 0 = colour a, 1 = colour b. A negative radius stamps a heart. */
  onFloor(x: number, z: number, radius: number, amount: number, which: number, ripple: number) {
    this.pool.queue.push(this.stamp(x, z, radius, ripple, amount, which));
  }

  /** u runs along the unrolled walls, y is height. */
  onWall(u: number, y: number, radius: number, amount: number, which: number) {
    this.wall.queue.push(this.stamp(u, y, radius, 0, amount, which));
  }

  private stamp(x: number, y: number, r: number, ripple: number, amount: number, which: number): Stamp {
    return { at: new Vector4(x, y, r, ripple), dye: new Vector2(which ? 0 : amount, which ? amount : 0) };
  }

  /** With flow off, liquid stays exactly where it is put. */
  update(dt: number, flow: boolean) {
    this.flow.value = flow ? 1 : 0;
    this.debt = Math.min(this.debt + dt, STEP * 3);
    while (this.debt >= STEP) {
      this.debt -= STEP;
      this.step();
    }
  }

  /** Run ahead unseen, so a room entered directly already has liquid in it. */
  settle(steps: number) {
    this.flow.value = 1;
    for (let i = 0; i < steps; i++) this.step();
  }

  clear() {
    this.pool.clear(this.renderer);
    this.wall.clear(this.renderer);
    this.renderer.setRenderTarget(null);
    this.expose();
  }

  private step() {
    this.time.value += STEP;
    const draw = (m: ShaderMaterial) => {
      this.quad.material = m;
      this.renderer.render(this.scene, this.camera);
    };
    this.wall.step(this.renderer, draw);
    this.walls.value = this.wall.texture;
    this.pool.step(this.renderer, draw);
    this.renderer.setRenderTarget(null);
    this.expose();
  }

  private expose() {
    this.floor.value = this.pool.texture;
    this.walls.value = this.wall.texture;
  }
}
