// Liquid State: a scroll journey through one building.
// Each room is a path-traced picture with an exact depth map. The browser turns the pair back into a place you can
// move through, floods it with liquid chrome that reflects that place, and carries you between rooms on a wave of it.
import { padV, padF, sceneV, sceneF, leafV, leafF, joinF, simF, fullV, mainF } from './shaders.js';
import { sound } from './sound.js';
import { entry } from './entry.js';

const BASE = `${import.meta.env.BASE_URL}rooms/`;

const FLOORS = { door: 0, hall: 0, bar: 0, vip: 7.2, stage: 0 };
// from, to: how high the liquid is above the floor at the start and end of a room. wait: how much of the walk is done
// before it starts to rise. eyes: the pictures taken along the walk, in order. Where each one stood is in cams.json.
const ROOMS = [
  { id: 'door', eyes: ['door', 'mid'], from: .03, to: .03, on: true }, // runs straight on into the hall
  { id: 'hall', eyes: ['mid', 'hall', 'hall2', 'hall3', 'hall4'], from: .03, wait: .77 },
  { id: 'bar', eyes: ['bar4', 'bar5', 'bar', 'bar3', 'bar2'], from: .03, wait: .78 },
  { id: 'vip', eyes: ['vip', 'vip2', 'vip3', 'vip4'], from: -7.17, wait: .36 }, // the hall below fills first, then the balcony
  { id: 'stage', eyes: ['stage3', 'stage', 'stage2', 'stage4'], from: .03, to: .5 },
];
const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const canvas = $('#c'), sections = $$('section'), says = $$('.say'), links = $$('nav a');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
if (gl && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) start().catch(flat); else flat();

/** No WebGL, or something failed: the same rooms as still pictures. */
function flat(err) {
  if (err) console.error(err);
  document.documentElement.classList.add('flat', 'ready');
  sections.forEach((s, i) => { const p = new Image(); p.className = 'pic'; p.alt = ''; p.src = `${BASE}${ROOMS[i].id === 'door' ? 'shut' : ROOMS[i].id}_${innerHeight > innerWidth ? 't' : 'w'}.jpg`; s.prepend(p); });
  const show = () => { const p = where(); captions(p); requestAnimationFrame(show); }; show();
}

/** Which room, and how far through it: 2.25 is a quarter of the way through the third. */
function where() {
  const y = scrollY; let i = sections.length - 1; while (i && sections[i].offsetTop > y + 1) i--;
  const s = sections[i], room = s.offsetHeight - (i === sections.length - 1 ? innerHeight : 0);
  return i + clamp((y - s.offsetTop) / room, 0, .99999);
}
const PASS = .8; // from here to the end of a room, the chrome climbs to the ceiling and then lifts away
const COVER = .56; // how far through that the picture is all chrome, and one room can become the next
const HIDDEN = PASS + (1 - PASS) * COVER, LEAD = 1 - HIDDEN;
/** How far along its walk a room is. You are already moving when the chrome uncovers it, and still moving when it closes. */
const stroll = (i, f) => { const last = i === ROOMS.length - 1, lead = i > 0 && !ROOMS[i - 1].on ? LEAD : 0; return ROOMS[i].on ? f : 1 - (1 - clamp((f + lead) / ((last ? 1 : HIDDEN) + lead))) ** 1.25; };
function captions(p) {
  const i = Math.floor(p), f = p - i, last = i === ROOMS.length - 1, on = ROOMS[i].on;
  says.forEach((s, k) => {
    let o = 0;
    if (k === i) o = (i ? ease((f - .05) / .08) : 1) * (last ? 1 : on ? 1 - ease(f / .12) : 1 - ease((f - .5) / .1));
    s.style.opacity = o; s.style.visibility = o > .01 ? 'visible' : 'hidden';
  });
  const at = !last && !on && f > PASS + .1 ? i + 1 : i;
  links.forEach((a, k) => (k === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
}

async function start() {
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n' + src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  const program = (v, f) => {
    const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const at = {}; return { use: () => gl.useProgram(p), set(name, ...v) { const l = (at[name] ??= gl.getUniformLocation(p, name)); if (l) gl['uniform' + v.length + 'f'](l, ...v); }, tex(name, unit, t) { const l = (at[name] ??= gl.getUniformLocation(p, name)); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, unit); } };
  };
  const scene = program(sceneV, sceneF), leafs = program(leafV, leafF), pads = program(padV, padF), join = program(fullV, joinF), sim = program(fullV, simF), main = program(fullV, mainF);
  const texture = (filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const target = (w, h, depth) => {
    const t = texture(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    let r; if (depth) { r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    return { t, f, w, h, free() { gl.deleteTexture(t); gl.deleteFramebuffer(f); if (r) gl.deleteRenderbuffer(r); } };
  };

  // ---- the rooms
  const cams = await (await fetch(BASE + 'cams.json')).json();
  const store = {}; let done = 0;
  const picture = async (url) => createImageBitmap(await (await fetch(BASE + url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const file = (n, s) => n.replace(/^([a-z]+)(\d?)$/, `$1_${s}$2`);
  const colour = async (n) => { const pic = await picture(n + '.jpg'); gl.activeTexture(gl.TEXTURE7); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); const c = texture(gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, pic); gl.generateMipmap(gl.TEXTURE_2D); return c; };
  const looks = {}; const eye = (n) => (looks[n] ??= (async () => {
    const [c, dep] = await Promise.all([colour(n), picture(n + '_d.png')]); gl.activeTexture(gl.TEXTURE7); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const d = texture(gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, dep); $('#load').style.setProperty('--p', clamp(++done / 2));
    return { c, d, dw: dep.width, dh: dep.height, cam: cams[n] };
  })());
  const load = (i, shape) => (store[i + shape] ??= (async () => {
    const R = ROOMS[i], room = await Promise.all(R.eyes.map((n) => eye(file(n, shape))));
    const c = room[0].cam, s = c.fwd.map((k, a) => k * (a < 2 ? 1 : .25)), m = s.reduce((q, k) => q + k * k, 0);
    room.walk = Math.max(...(room.at = room.map(({ cam }) => cam.pos.reduce((q, k, a) => q + (k - c.pos[a]) * s[a], 0) / m))); room.at = room.at.map((d) => d / room.walk); // metres, then how far along each picture is
    if (R.id === 'door') {
      room.shut = await colour(`shut_${shape}`); const pic = await createImageBitmap(await (await fetch(`${BASE}ped_${shape}.webp`)).blob(), { premultiplyAlpha: 'premultiply' });
      gl.activeTexture(gl.TEXTURE7); room.pad = texture(gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); gl.generateMipmap(gl.TEXTURE_2D); room.padCam = cams[`ped_${shape}`];
    }
    store[i + shape].room = room; return room;
  })());

  /** Keep this room and the ones either side ready, and let go of the rest: phones have little room for pictures. */
  let centre = -1; const settle = async (i) => {
    if (i === centre) return; centre = i; const near = [i, i + 1, i - 1].filter((k) => ROOMS[k]), keep = new Set(near.flatMap((k) => ROOMS[k].eyes.map((n) => file(n, shape))));
    for (const k of Object.keys(store)) if (!near.some((q) => q + shape === k)) { const old = store[k]; delete store[k]; old.then((room) => { for (const t of [room.shut, room.pad]) if (t) gl.deleteTexture(t); }).catch(() => {}); }
    for (const n of Object.keys(looks)) if (!keep.has(n)) { const old = looks[n]; delete looks[n]; old.then((e) => { gl.deleteTexture(e.c); gl.deleteTexture(e.d); }).catch(() => {}); }
    for (const k of near) { if (centre !== i) return; await load(k, shape).catch((e) => { console.error(e); delete store[k + shape]; }); }
  };

  // ---- a fine net that each picture is draped over
  const grids = {}; const grid = (shape) => (grids[shape] ??= (() => {
    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches ? 80 : 60, nx = (shape === 'w' ? 16 : 9) * fine, ny = (shape === 'w' ? 9 : 16) * fine, v = new Float32Array((nx + 1) * (ny + 1) * 2), f = new Uint32Array(nx * ny * 6); let k = 0, q = 0;
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) { v[k++] = x / nx; v[k++] = y / ny; }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + nx + 1; f.set([a, b, a + 1, a + 1, b, b + 1], q); q += 6; }
    const o = gl.createVertexArray(); gl.bindVertexArray(o); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, f, gl.STATIC_DRAW); gl.bindVertexArray(null); return { o, n: q };
  })());
  const blank = gl.createVertexArray();

  // ---- size and sharpness
  let W = 0, H = 0, desk = matchMedia('(hover: hover) and (pointer: fine)').matches, ratio = desk ? clamp((devicePixelRatio || 1) * 1.4, 1.5, 2) : Math.min(devicePixelRatio || 1, 2), shape = 'w', views = [], eyes = [];
  const resize = () => {
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio)), h = Math.max(1, Math.round(canvas.clientHeight * ratio)); if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h; shape = h > w ? 't' : 'w'; [...views, ...eyes].forEach((v) => v.free()); views = [target(W, H), target(W, H)]; eyes = [target(W, H, true), target(W, H, true)];
    for (const v of views) { gl.bindTexture(gl.TEXTURE_2D, v.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
  };

  // ---- ripples, kept for the patch of liquid in front of you
  const SIM = 320; let waves = [target(SIM, SIM), target(SIM, SIM)]; const touch = { x: 0, y: 0, on: 0, lx: 0, ly: 0, px: 0, py: 0, sx: 0, sy: 0 }; const pokes = [];
  const PATCH = { door: 22, hall: 22, bar: 14, vip: 44, stage: 24 };
  let pace = 0, glide = 0, open = 0, beat = 0, lastY = scrollY, shown = where();
  const aim = (e) => { touch.px = e.clientX / innerWidth * 2 - 1; touch.py = 1 - e.clientY / innerHeight * 2; };
  addEventListener('pointermove', (e) => { aim(e); pokes.push([touch.px, touch.py, e.pointerType === 'mouse' ? .5 : .8]); if (pokes.length > 6) pokes.shift(); }, { passive: true });
  addEventListener('pointerdown', (e) => { aim(e); pokes.push([touch.px, touch.py, 3.2]); }, { passive: true });

  const view = (i, at) => { const f = stroll(i, at), up = clamp(at / PASS);
    const room = store[i + shape]?.room; if (!room) return null; const R = ROOMS[i], c = room[0].cam, way = calm.matches ? 0 : clamp(f), walk = calm.matches ? 0 : room.walk * f;
    const lens = room.reduce((a, b) => (b.cam.tx < a.cam.tx ? b : a)).cam, ar = lens.tx / lens.ty; // some pictures are wider than the view needs
    const lean = calm.matches ? 0 : 1, k = W / H < ar ? .95 : .95 * ar / (W / H), ty = lens.ty * k, tx = ty * W / H;
    const sway = R.id === 'bar' || R.id === 'vip' ? .16 : .34, ox = (touch.sx * sway) * lean, oz = touch.sy * .1 * lean;
    const pos = c.pos.map((p, a) => p + c.fwd[a] * walk * (a < 2 ? 1 : .25) + c.right[a] * ox + c.up[a] * oz);
    const floor = FLOORS[R.id], eye = pos[2] - floor, top = R.on || R.id === 'stage' ? R.to : eye - .03 /* right up to your eyes: from there the waterline climbs the room */;
    const level = calm.matches ? floor + R.from : floor + R.from + (top - R.from) * (i === ROOMS.length - 1 ? ease(at) : ease((up - (R.wait || .08)) / (1 - (R.wait || .08))));
    const size = PATCH[R.id], flatF = Math.hypot(c.fwd[0], c.fwd[1]), cx = pos[0] + c.fwd[0] / flatF * size * .46, cy = pos[1] + c.fwd[1] / flatF * size * .46;
    return { i, room, way, c, pos, tx, ty, level, size, cx, cy };
  };
  const camera = (p, v) => { p.set('pos', ...v.pos); p.set('right', ...v.c.right); p.set('up', ...v.c.up); p.set('fwd', ...v.c.fwd); p.set('tan_', v.tx, v.ty); };
  const leaf = gl.createVertexArray();
  const drape = (v, to) => {
    const g = grid(shape), at = v.room.at; let n = 0; while (n < at.length - 2 && v.way >= at[n + 1]) n++;
    const way = clamp((v.way - at[n]) / (at[n + 1] - at[n])), isDoor = v.room.shut;
    [0, 1].forEach((e) => {
      if (way === 1 - e) return; const eye = v.room[n + e], cam = eye.cam;
      gl.bindFramebuffer(gl.FRAMEBUFFER, eyes[e].f); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.clearColor(.002, .006, .018, -200); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      scene.use(); camera(scene, v); scene.set('from', ...cam.pos); scene.set('ctan', cam.tx, cam.ty); scene.tex('pic', 0, eye.c); scene.tex('dep', 1, eye.d); scene.set('dsize', eye.dw, eye.dh); gl.bindVertexArray(g.o);
      scene.set('doorY', isDoor ? v.room[0].cam.door[1] - .02 : -1e4); scene.tex('shut', 2, isDoor && !e ? v.room.shut : eye.c); scene.set('lit', isDoor && !e ? 1 - ease(open) : 0);
      for (const loose of [1, 0]) { scene.set('loose', loose); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0); if (loose) gl.clear(gl.DEPTH_BUFFER_BIT); }
      if (isDoor && !e && open < 1) { // the two doors, sliding apart into the wall
        leafs.use(); camera(leafs, v); leafs.set('from', ...cam.pos); leafs.set('ctan', cam.tx, cam.ty); leafs.set('door', ...cam.door); leafs.set('open', ease(open)); leafs.tex('pic', 0, v.room.shut); gl.bindVertexArray(leaf); gl.drawArrays(gl.TRIANGLES, 0, 12);
      }
      gl.disable(gl.DEPTH_TEST);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.bindVertexArray(blank); join.use(); const only = way === 0 ? 0 : way === 1 ? 1 : -1;
    join.tex('one', 0, eyes[only === 1 ? 1 : 0].t); join.tex('two', 1, eyes[only === 0 ? 0 : 1].t); join.set('way', ease((way - .3) / .4)); const far = v.room[n + 1].cam; camera(join, v); join.set('from2', ...far.pos); join.set('tan2', far.tx, far.ty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, to.t); gl.generateMipmap(gl.TEXTURE_2D);
  };
  let held = null; // where the ripple patch was last frame, so ripples stay put as you walk
  const ripple = (v, slosh, t) => {
    const hits = pokes.splice(0).map(([x, y, s]) => {
      const d = [0, 1, 2].map((a) => v.c.fwd[a] + v.c.right[a] * x * v.tx + v.c.up[a] * y * v.ty); const k = (v.level - v.pos[2]) / d[2];
      return k > 0 && k < 40 ? [(v.pos[0] + d[0] * k - v.cx) / v.size + .5, (v.pos[1] + d[1] * k - v.cy) / v.size + .5, s] : null;
    }).filter(Boolean);
    const same = held && held.i === v.i; const shift = same ? [(v.cx - held.cx) / v.size, (v.cy - held.cy) / v.size] : [0, 0]; held = { i: v.i, cx: v.cx, cy: v.cy };
    gl.viewport(0, 0, SIM, SIM); gl.bindVertexArray(blank); sim.use();
    for (let n = 0; n < 2; n++) {
      const h = hits[n ? hits.length - 1 : 0]; gl.bindFramebuffer(gl.FRAMEBUFFER, waves[1].f); sim.tex('was', 0, waves[0].t); sim.set('px', 1 / SIM); sim.set('keep', same ? 1 : 0);
      sim.set('shift', ...(n ? [0, 0] : shift)); sim.set('poke', ...(h ? [h[0], h[1], h[2] * (hits.length > 1 || !n ? 1 : 0)] : [0, 0, 0])); sim.set('slosh', slosh, t); gl.drawArrays(gl.TRIANGLES, 0, 3); waves.reverse();
    }
  };

  // ---- each frame
  resize(); addEventListener('resize', () => { const was = shape; resize(); if (shape !== was) centre = -1; });
  for (const a of links) a.addEventListener('click', async (e) => { // straight to a room: dip to dark, rather than racing through everything between
    e.preventDefault(); if (a.hash !== '#door') { entry.free = true; entry.lock(false); } const go = () => { scrollTo(0, document.querySelector(a.hash).offsetTop + (a.hash === '#door' ? 0 : innerHeight * .25)); shown = where(); glide = 0; };
    if (calm.matches) { go(); return; }
    await canvas.animate({ opacity: [1, 0] }, { duration: 260, fill: 'forwards', easing: 'ease-in' }).finished; go(); await load(ROOMS.findIndex((R) => R.id === (a.hash === '#balcony' ? 'vip' : a.hash.slice(1))), shape).catch(() => {}); setTimeout(() => canvas.animate({ opacity: [0, 1] }, { duration: 650, fill: 'forwards', easing: 'ease-out' }), 60);
  });
  const first = Math.floor(where()); await load(first, shape); document.documentElement.classList.add('ready'); sound.arrive();
  const begin = () => {
  let last = performance.now(), slow = 0, settled = last + 3500, frames = 0, since = 0;
  const tick = (now) => {
    requestAnimationFrame(tick); if (document.hidden) { last = now; return; } const dt = Math.min(.05, (now - last) / 1000); last = now; const t = calm.matches ? 0 : now / 1000; resize();
    // drop a little sharpness only if the device is steadily struggling
    if (now > settled) { frames++; since += dt; if (since > 2) { slow = frames / since < 50 ? slow + 1 : 0; frames = since = 0; if (slow > 1 && ratio > 1) { ratio = Math.max(desk ? 1 : 1.25, ratio * .82); slow = 0; settled = now + 2000; } } }
    const want = where(); entry.lock(!entry.free && !entry.done && want < .02); if (want > .05) entry.free = true; open = calm.matches ? (want > .02 || entry.done ? 1 : 0) : clamp(open + dt / 1.9 * (entry.done || want > .1 ? 1 : want < .02 ? -1 : 0)); if (shown < 1) open = Math.max(open, clamp((shown - .1) / .4)); else open = 1; beat += (sound.beat() - beat) * (1 - Math.exp(-dt * (sound.beat() > beat ? 40 : 7)));
    
    if (calm.matches || Math.abs(want - shown) > 3) { shown = want; glide = 0; } else for (let n = 0; n < 4; n++) { glide += ((want - shown) * 42 - glide * 13) * dt / 4; const top = .24 + Math.max(0, Math.abs(want - shown) - .5) * .6; glide = clamp(glide, -top, top); shown += glide * dt / 4; } // a soft spring with a speed limit, so a hard flick still gives you time to look
    shown = clamp(shown, 0, ROOMS.length - 1e-5); captions(shown);
    touch.sx += (touch.px - touch.sx) * (1 - Math.exp(-dt * 2.5)); touch.sy += (touch.py - touch.sy) * (1 - Math.exp(-dt * 2.5));
    pace += (clamp(Math.abs(scrollY - lastY) / Math.max(dt, .008) / 2600) - pace) * (1 - Math.exp(-dt * 3)); lastY = scrollY;
    const i = Math.min(ROOMS.length - 1, Math.floor(shown)), f = shown - i, on = ROOMS[i].on, end = i === ROOMS.length - 1 || on; settle(i);
    const a = view(i, f); if (!a) return; const over = end ? 0 : clamp((f - PASS) / (1 - PASS)); const b = over > 0 ? view(i + 1, f - 1) : null;
    const wave = b ? over : 0, mostlyB = wave > .5; if (wave < .98) drape(a, views[0]); if (b) drape(b, views[1]);
    ripple(mostlyB ? b : a, calm.matches ? 0 : pace, t);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.bindVertexArray(blank); main.use();
    for (const [n, v] of [['A', a], ['B', b || a]]) { main.set('pos' + n, ...v.pos); main.set('right' + n, ...v.c.right); main.set('up' + n, ...v.c.up); main.set('fwd' + n, ...v.c.fwd); main.set('tan' + n, v.tx, v.ty); main.set('show' + n, ROOMS[v.i].id === 'stage' ? 1 : 0); main.set('pool' + n, v.level, v.cx, v.cy, v.size); }
    main.tex('viewA', 0, views[0].t); main.tex('viewB', 1, views[1].t); main.tex('rip', 2, waves[0].t); main.set('ripB', mostlyB ? 1 : 0); main.set('res', W, H); main.set('t', t); main.set('wave', wave); main.set('pace', pace); main.set('calm', calm.matches ? 1 : 0); main.set('beat', calm.matches ? 0 : beat); sound.at(shown, ease(open)); entry.place(a, i, f);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (a.room.pad) { // the scanner stands in front of everything, until you walk past it
      const c = a.room.padCam, at = c.pad, d = (q, b) => q.reduce((s, x, k) => s + (x - b[k]) * c.fwd[k], 0), far = d(at, c.pos), near = d(at, a.pos), b = c.box;
      if (near > .25) {
        const o = [0, 1, 2].map((k) => c.pos[k] + c.fwd[k] * far), X = (x) => (x * 2 - 1) * c.tx * far, Y = (y) => (1 - y * 2) * c.ty * far;
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); pads.use(); camera(pads, a); pads.set('at', ...o); pads.set('box', X(b[0]), Y(b[1]), X(b[2]), Y(b[3])); pads.set('fade', ease((near - .25) / .5)); pads.tex('pic', 0, a.room.pad); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disable(gl.BLEND);
      }
    }
  };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  requestAnimationFrame(tick);
  };
  begin();
}
