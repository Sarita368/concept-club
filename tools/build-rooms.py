"""Liquid State: the club. One building, several rooms. Usage: python club.py ROOM WIDTH HEIGHT SAMPLES OUT"""
import bpy, math, os, random, sys
from mathutils import Vector, noise
ROOM, W, H, SPP, OUT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
random.seed(4); HERE = os.path.dirname(os.path.abspath(__file__))

# ---------- materials
def mat(name, color=(.8, .8, .8), rough=.5, metal=0, emit=None, power=0, bump=0, scale=6, trans=0, rough_var=0, spec=.5):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Specular IOR Level'].default_value = spec
    if trans: b.inputs['Transmission Weight'].default_value = trans; b.inputs['IOR'].default_value = 1.1
    if emit: b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = power
    if bump or rough_var:
        tc = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 8
        nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
        if bump:
            bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .05
            nt.links.new(n.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
        if rough_var:
            r = nt.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .35; r.inputs['From Max'].default_value = .65
            r.inputs['To Min'].default_value = max(0, rough - rough_var); r.inputs['To Max'].default_value = rough + rough_var
            nt.links.new(n.outputs['Fac'], r.inputs['Value']); nt.links.new(r.outputs['Result'], b.inputs['Roughness'])
    return m
CONC = mat('concrete', (.62, .66, .72), .55, bump=.25, scale=3.5, rough_var=.1)
DARK = mat('dark', (.012, .014, .02), .5, bump=.1, scale=8)
FLOOR = mat('floor', (.006, .009, .014), .1, rough_var=.05, scale=.5, spec=.5)
STEEL = mat('steel', (.45, .48, .52), .28, 1)
CHROME = mat('chrome', (.95, .96, .98), .015, 1)
GLASS = mat('glass', (.9, .97, 1), .02, trans=1)
STEP = mat('step', (.16, .17, .2), .4, .8)
LED = mat('led', emit=(.72, .84, 1), power=14)
LEDV = mat('ledv', emit=(.45, .42, 1), power=10)
TEAL = mat('teal', emit=(.05, .75, .85), power=5)
BLUE = mat('blue', emit=(.06, .22, 1), power=7)

def modulate(m, kind, lo, hi, scale):
    nt = m.node_tree; N = nt.nodes.new; tc = N('ShaderNodeTexCoord'); r = N('ShaderNodeMapRange'); r.inputs['To Min'].default_value = lo; r.inputs['To Max'].default_value = hi
    if kind == 'liquid':
        t = N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Distortion'].default_value = 2.2; t.inputs['Detail'].default_value = 1.5; nt.links.new(tc.outputs['Object'], t.inputs['Vector']); src = t.outputs['Fac']; r.inputs['From Min'].default_value = .38; r.inputs['From Max'].default_value = .68
    else:
        p = N('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], p.inputs[0]); a = N('ShaderNodeMath'); a.operation = 'SUBTRACT'; a.inputs[1].default_value = 1.3; nt.links.new(p.outputs['Z'], a.inputs[0])
        q = N('ShaderNodeMath'); q.operation = 'MODULO'; q.inputs[1].default_value = .58; nt.links.new(a.outputs[0], q.inputs[0]); src = q.outputs[0]; r.inputs['From Min'].default_value = .56; r.inputs['From Max'].default_value = 0
    nt.links.new(src, r.inputs['Value']); nt.links.new(r.outputs[0], nt.nodes['Principled BSDF'].inputs['Emission Strength'])
# ---------- helpers
def add(name, verts, faces, m, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); me.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return o
def box(c, s, m, rot=(0, 0, 0), bevel=0):
    x, y, z = (k / 2 for k in s)
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    o = add('box', v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
    o.location = c; o.rotation_euler = rot
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3
    return o
def tube(points, r, m, cyclic=False, res=12):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 4; cu.resolution_u = res
    sp = cu.splines.new('POLY'); sp.points.add(len(points) - 1)
    for p, q in zip(sp.points, points): p.co = (*q, 1)
    sp.use_cyclic_u = cyclic; o = bpy.data.objects.new('t', cu); S.collection.objects.link(o); cu.materials.append(m); return o
def area(loc, aim, size, power, color, size_y=None):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = power; l.color = color; l.size = size
    if size_y: l.shape = 'RECTANGLE'; l.size_y = size_y
    o = bpy.data.objects.new('a', l); S.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
def spot(loc, aim, power, color, angle=18, blend=.4, r=.15):
    l = bpy.data.lights.new('s', 'SPOT'); l.energy = power; l.color = color; l.spot_size = math.radians(angle); l.spot_blend = blend; l.shadow_soft_size = r
    o = bpy.data.objects.new('s', l); S.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
def bez(p, n=36):
    """Catmull-Rom through points."""
    out = []; p = [Vector(q) for q in p]; q = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    for i in range(1, len(q) - 2):
        for k in range(n):
            t = k / n; a, b, c, d = q[i - 1:i + 3]
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-1]]
def rib(path, y, deep, wide, m, led=None):
    """A blade-like rib following (x, z) points, `wide` across the curve and `deep` along the hall."""
    P = bez([(x, 0, z) for x, z in path]); v, f = [], []; n = len(P); edge = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized(); nrm = Vector((-t.z, 0, t.x))
        k = i / (n - 1); w = wide[0] + (wide[1] - wide[0]) * k ** .7
        for a, b in ((-1, -.55), (-.7, -1), (.7, -1), (1, -.55), (1, .55), (.7, 1), (-.7, 1), (-1, .55)):
            q = p + nrm * a * w / 2; v.append((q.x, y + b * deep / 2, q.z))
        edge.append(p - nrm * (w / 2 + .03))
    for i in range(n - 1):
        for j in range(8): a, b = i * 8 + j, i * 8 + (j + 1) % 8; f.append((a, b, b + 8, a + 8))
    o = add('rib', v, f, m, True); e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(40)
    if led: tube([(q.x, y - deep * .32, q.z) for q in edge[6:-6:3]], .035, led).name = 'flat'
    return o
def blob(name, cx, cy, cz, r, stretch, seed, detail=6, amp=.22, tail=0):
    """Liquid chrome: a sphere pushed about by smooth noise, with an optional hanging tail."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1); o = bpy.context.object; me = o.data
    for p in me.vertices:
        d = p.co.normalized(); n = noise.noise(d * 1.3 + Vector((seed, 0, 0))) +   .22 * noise.noise(d * 2.1 + Vector((0, seed, 0)))
        k = r * (1 + amp * n * 1.6); q = Vector((d.x * k * stretch[0], d.y * k * stretch[1], d.z * k * stretch[2]))
        if tail and d.z < 0: s = (-d.z) ** 3; q.z -= tail * s ** 2; q.x *= 1 - .75 * s ** 2; q.y *= 1 - .75 * s ** 2
        p.co = q
    for p in me.polygons: p.use_smooth = True
    me.materials.append(CHROME); o.location = (cx, cy, cz); return o

# ---------- the building
LANDING = (18.9, 24.6)                                  # where the escalators meet the balcony
def hall(length=86, start=-10):
    box((6, start + length / 2, -.15), (90, length + 30, .3), FLOOR)
    # leaning ribs on the left that sweep right across the roof, with a second layer crossing behind
    for i in range(int(length / 6.2)):
        y = start + 4 + i * 6.2
        rib([(-15.5, -.5), (-15.2, 5), (-12.6, 10.5), (-3, 17.5), (12, 25), (30, 33)], y, 1.1, (2.3, 1.5), CONC, LED if i % 2 == 0 else None)
        rib([(25, -.5), (25.2, 6), (23.5, 12), (15, 20), (0, 28), (-14, 34)], y + 3.1, 1.0, (1.9, 1.3), CONC)
        area((-13.3, y - 1.6, .6), (-9, y, 14), .9, 360, (.42, .72, 1) if i % 3 else (.1, .75, 1), 1.6)
        area((23, y + 1.4, .6), (17, y + 3, 16), .9, 330, (.1, .32, 1), 1.6)
    # dark louvred skin outside the ribs
    for i in range(int(length / 1.55)):
        y = start + i * 1.55; box((8, y, 31.5 + .2 * math.sin(i)), (64, .22, 1.1), DARK, (0, math.radians(3), 0))
    box((-19, start + length / 2, 14), (.3, length + 20, 34), DARK); box((30, start + length / 2, 14), (.3, length + 20, 34), DARK)
    # mezzanine on both sides with glass fronts and a line of light
    for x, w, z in ((20.5, 10, 7.2), (-17, 5, 7.2)):
        box((x, start + length / 2 + 14, z), (w, length - 26, .5), DARK)
        ex = x - w / 2 if x > 0 else x + w / 2; y0, y1 = start + 27, start + length + 1; globals()['MEZZ'] = (y0, y1)
        for p, q in (((y0, LANDING[0]), (LANDING[1], y1)) if x > 0 and y0 < LANDING[0] < y1 and ROOM != 'vip' and ROOM != 'stage' else ((y0, y1),)):   # glass, with a way through at the escalators
            box((ex, (p + q) / 2, z + .85), (.04, q - p, 1.1), GLASS); box((ex, (p + q) / 2, z + 1.42), (.07, q - p, .06), STEEL)
        box((ex, start + length / 2 + 14, z - .3), (.08, length - 26, .05), LEDV if x > 0 else LED)
def escalators(x0=13.6, y0=20.2, rise=7.45, run=12.5, count=2):
    box(((x0 + 16.2) / 2, y0 + 1.55, rise - .11), (16.2 - x0, 5.6, .22), DARK, bevel=.02); box(((x0 + 15.5) / 2, y0 + 1.55, rise + .012), (15.5 - x0, 5.3, .02), STEP)   # landing, flush with the balcony floor
    box((x0 + .02, y0 + 1.55, rise + .026), (.05, 5.3, .01), LED)
    for s in (-1, 1): box(((x0 + 15.5) / 2, y0 + 1.55 + s * 2.72, rise + .55), (15.5 - x0, .04, 1.1), GLASS); box(((x0 + 15.5) / 2, y0 + 1.55 + s * 2.72, rise + 1.12), (15.5 - x0, .07, .06), STEEL)
    for s in (-1, 1): tube([(x0 + .9, y0 + 1.55 + s * 1.9, 0), (x0 + .9, y0 + 1.55 + s * 1.9, rise - .2)], .16, CONC)   # columns that carry it
    ang = math.atan2(rise, run)
    for e in range(count):
        y = y0 + e * 3.1
        # runs to the right, up to the mezzanine
        for s in (-1, 1):
            ys = y + s * .78
            box((x0 - run / 2 - 0, ys, rise / 2 - .25), (math.hypot(run, rise) + .8, .16, .7), DARK, (0, -ang, 0), .03)
            pts = [(x0 - run - 2.0, ys, .95), (x0 - run - .6, ys, .98)] ; pts = bez([(x0 - run - 2.3, ys, .55), (x0 - run - 1.9, ys, 1.0), (x0 - run - .6, ys, 1.05), (x0 - run + 1, ys, 1.75), (x0 - 1, ys, rise + .55), (x0 + .6, ys, rise + 1.1), (x0 + 1.9, ys, rise + 1.1)], 8)
            tube([tuple(p) for p in pts], .05, STEEL); tube([(p.x, p.y + s * -.05, p.z - .16) for p in pts], .028, LED)
            n = len(pts); v = [(p.x, ys, p.z - .05) for p in pts] + [(p.x, ys, max(.05, p.z - 1.0)) for p in pts]
            add('glass', v, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], GLASS)
        steps = int(run / .4)
        for k in range(steps):
            t = (k + .5) / steps; box((x0 - run + t * run, y, t * rise - .12), (.41, 1.35, .26), STEP)
            box((x0 - run + t * run - .2, y, t * rise + .012), (.02, 1.35, .012), LED if k % 2 == 0 else STEEL)
        area((x0 - run * .55, y, rise * .55 + 2.2), (x0 - run * .5, y, rise * .4), 7, 45, (.75, .82, 1), 1.0)
SCREEN = mat('screen', emit=(.1, .42, 1), power=1); modulate(SCREEN, 'liquid', .0, 2.4, .22)
FLAT = []
def stage(y=70):
    box((3, y, 1), (24, 9, 2), DARK, bevel=.05); box((3, y - 4.55, 1.9), (24, .06, .06), LED)
    for r, m, d in ((9.2, LED, 0), (7.4, BLUE, .8), (5.6, LEDV, 1.6)):
        tube([(3 + math.cos(a) * r, y + 3 + d, 10.4 + math.sin(a) * r) for a in [i * math.tau / 96 for i in range(96)]], .13, m, True).name = 'flat'
    add('screen', [(3 + math.cos(a) * 5.4, y + 5, 10.4 + math.sin(a) * 5.4) for a in [i * math.tau / 64 for i in range(64)]], [tuple(range(64))], SCREEN)
    box((3, y - 1, 2.75), (5, 1.3, 1.5), STEEL, bevel=.08); box((3, y - 1.68, 2.9), (4.4, .03, .05), LED)
    for s in (-1, 1):
        for k in range(4): box((3 + s * 9.6, y, 3.2 + k * 2.2), (2.6, 1.8, 2), DARK, bevel=.06)
    area((3, y + 1, 11), (3, y - 30, 0), 9, 2600, (.3, .5, 1)).visible_glossy = False
    for k in range(-3, 4): spot((3 + k * 2.6, y - 2, 17.5), (3 + k * 5.5, y - 26, 0), 5200, (.55, .72, 1), 13)


def beam(a, b, r0, r1, color, power):
    """A soft shaft of light: an additive cone that fades along its length and at its edges."""
    return None                                              # the page draws these live, so they can move with the music
    a, b = Vector(a), Vector(b); L = (b - a).length; n = 40
    v = [(math.cos(t * math.tau / n) * r0, math.sin(t * math.tau / n) * r0, 0) for t in range(n)] + [(math.cos(t * math.tau / n) * r1, math.sin(t * math.tau / n) * r1, -L) for t in range(n)]
    m = bpy.data.materials.new('beam'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new
    out, addn, tr, em, tc, sep, mp, lw, inv, pw, mul = N('ShaderNodeOutputMaterial'), N('ShaderNodeAddShader'), N('ShaderNodeBsdfTransparent'), N('ShaderNodeEmission'), N('ShaderNodeTexCoord'), N('ShaderNodeSeparateXYZ'), N('ShaderNodeMapRange'), N('ShaderNodeLayerWeight'), N('ShaderNodeMath'), N('ShaderNodeMath'), N('ShaderNodeMath')
    lk = nt.links.new; em.inputs[0].default_value = (*color, 1); lw.inputs[0].default_value = .5
    lk(tc.outputs['Object'], sep.inputs[0]); lk(sep.outputs['Z'], mp.inputs['Value']); mp.inputs['From Min'].default_value = -L; mp.inputs['From Max'].default_value = 0; mp.inputs['To Min'].default_value = 0; mp.inputs['To Max'].default_value = 1
    inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1; lk(lw.outputs['Facing'], inv.inputs[1]); pw.operation = 'POWER'; lk(inv.outputs[0], pw.inputs[0]); pw.inputs[1].default_value = 2.5
    mul.operation = 'MULTIPLY'; lk(mp.outputs[0], mul.inputs[0]); lk(pw.outputs[0], mul.inputs[1]); g = N('ShaderNodeMath'); g.operation = 'MULTIPLY'; g.inputs[1].default_value = power; lk(mul.outputs[0], g.inputs[0])
    lk(g.outputs[0], em.inputs['Strength']); lk(tr.outputs[0], addn.inputs[0]); lk(em.outputs[0], addn.inputs[1]); lk(addn.outputs[0], out.inputs['Surface'])
    o = add('beam', v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], m, True); o.location = a; o.rotation_euler = (b - a).to_track_quat('-Z', 'Y').to_euler()
    o.visible_shadow = False; o.visible_diffuse = False; return o
def lathe(profile, loc, m, n=20):
    v = [(r * math.cos(k * math.tau / n), r * math.sin(k * math.tau / n), z) for r, z in profile for k in range(n)]
    f = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(profile) - 1) for k in range(n)]
    o = add('lathe', v, f, m, True); o.location = loc; e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(38); return o
def sweep(center, r, a0, a1, prof, m, n=90):
    """Sweep a closed (radius offset, height) profile round an arc."""
    k = len(prof); v = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        v += [(center[0] + math.cos(a) * (r + p), center[1] + math.sin(a) * (r + p), q) for p, q in prof]
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n) for j in range(k)]
    f += [tuple(range(k))[::-1], tuple(n * k + j for j in range(k))]; o = add('sweep', v, f, m, True)
    e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(38); return o
def soft(p, q, r=.06, n=5):
    """Rounded rectangle profile between corners p and q."""
    (x0, z0), (x1, z1) = p, q; out = []
    for cx, cz, s in ((x1 - r, z1 - r, 0), (x0 + r, z1 - r, 1), (x0 + r, z0 + r, 2), (x1 - r, z0 + r, 3)):
        out += [(cx + math.cos((s + t / n) * math.pi / 2) * r, cz + math.sin((s + t / n) * math.pi / 2) * r) for t in range(n + 1)]
    return out
def arc(center, r, a0, a1, z, rad, m, n=90): return tube([(center[0] + math.cos(a0 + (a1 - a0) * i / n) * r, center[1] + math.sin(a0 + (a1 - a0) * i / n) * r, z) for i in range(n + 1)], rad, m)
def chrome_sheet(x0, x1, y0, y1, z, amp, seed, n=260, drips=()):
    """A ceiling of liquid chrome: rolling waves with heavy drips pulling down."""
    v = []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n; q = Vector((x * .32, y * .32, seed))
            w = Vector((noise.noise(q), noise.noise(q + Vector((7, 3, 0))), 0)) * .9
            h = noise.noise(q * 1.25 + w) + .35 * noise.noise(q * 2.6 + w * 1.5)
            d = sum(L * math.exp(-((x - a) ** 2 + (y - b) ** 2) / (r * r * .55)) + L * .22 * math.exp(-((x - a) ** 2 + (y - b) ** 2) / (r * r * 9)) for a, b, r, L in drips)
            v.append((x, y, z + amp * h - d))
    return add('sheet', v, [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)], CHROME, True)
VELVET = mat('velvet', (.016, .02, .06), .75, bump=.12, scale=40); VELVET.node_tree.nodes['Principled BSDF'].inputs['Sheen Weight'].default_value = .45; VELVET.node_tree.nodes['Principled BSDF'].inputs['Sheen Tint'].default_value = (.5, .6, 1, 1)
STONE = mat('stone', (.01, .012, .018), .07, rough_var=.03, scale=2)
GLOW = mat('glow', emit=(.08, .36, 1), power=.55)
modulate(GLOW, 'shelf', .16, .9, 1)
TINTS = [mat('b%d' % i, c, .03, trans=.92) for i, c in enumerate([(.75, .93, 1), (.35, .7, 1), (.6, .55, 1), (.9, .96, 1), (.2, .85, .9)])]

def bottles(x0, x1, y, z):
    x = x0
    while x < x1:
        r = random.uniform(.04, .062); h = random.uniform(.2, .3); k = random.random()
        p = [(0, 0), (r, 0), (r, h), (r * .8, h + .035), (.016, h + .07 + k * .03), (.016, h + .16), (.021, h + .16), (.021, h + .19), (0, h + .19)] if k < .75 else [(0, 0), (r * .8, 0), (r * 1.25, h * .35), (r * 1.2, h * .6), (.016, h * .9), (.016, h + .1), (0, h + .1)]
        lathe(p, (x, y + random.uniform(-.03, .03), z), random.choice(TINTS), 16); x += r * 2 + random.uniform(.035, .1)

if ROOM in ('bar', 'vip'): exec(open(os.path.join(HERE, 'bar_kit.py')).read())
exec(open(os.path.join(HERE, 'real.py')).read())
if ROOM in ('hall', 'stage', 'door', 'shut', 'mid', 'ped'): hall(); fit_out(-4, 70)
if ROOM in ('hall', 'door', 'shut', 'mid', 'ped'):
    escalators(); stage(); rig(70)
    for a, b in (((-7.6, 2.2), (-7.6, 5.0)), ((-7.6, 5.0), (-7.6, 7.8)), ((-7.6, 7.8), (-7.6, 10.6)), ((4.4, 2.2), (4.4, 5.0)), ((4.4, 5.0), (4.4, 7.8))): rope(a, b)
    for x, y in ((-7.6, 2.2), (-7.6, 5), (-7.6, 7.8), (-7.6, 10.6), (4.4, 2.2), (4.4, 5), (4.4, 7.8)): stanchion(x, y)
    for x, y in ((13.5, 9), (16.5, 12.4), (13.2, 30), (17, 27), (-10.3, 14), (-10.2, 27)): table(x, y)
    blob('drop', -1.6, 21, 13.2, 3.0, (1.3, 1.0, .72), 5.1, 6, .17, 4.6)
    for x, y, z, r, s in ((3.9, 23, 14.9, .8, 5), (-6.3, 18, 11, .55, 7), (1.9, 17, 9.3, .34, 9), (-4.0, 24, 8.4, .5, 3), (5.9, 20, 12.2, .36, 6), (-1.5, 21, 5.5, .24, 8), (-1.45, 21, 4.5, .12, 8)):
        blob('b', x, y, z, r, (1, 1, 1.1), s, 5, .05)
    spot((-9, 6, 20), (-1, 21, 12), 4200, (.7, .88, 1), 30); area((7, 12, 19), (-1, 21, 12), 5, 900, (.1, .5, 1))
    cam_at, cam_to, lens = (-3.4, -5.5, 2.1), (1.2, 30, 7.9), 21
if ROOM == 'stage':
    stage(); rig(70)
    for k in range(-4, 5):
        x = 3 + k * 2.3; spread = k * 4.6
        beam((x, 68, 18.5), (3 + spread, 40 + abs(k) * 1.5, 0), .1, 1.25, (.25, .6, 1) if k % 2 else (.5, .5, 1), 1.5)
        spot((x, 68, 18.5), (3 + spread, 40 + abs(k) * 1.5, 0), 3800, (.35, .65, 1), 6)
    for s in (-1, 1):
        for k in range(4): beam((3 + s * 8.5, 66.5, 3), (3 + s * (16 + k * 4), 46 - k * 2, 22 - k * 3), .05, .55, (.1, .75, .95), .5)
    tube([(x, 67, 18.7) for x in (-9, 15)], .14, STEEL).name = 'flat'; tube([(x, 67, 19.5) for x in (-9, 15)], .14, STEEL).name = 'flat'
    for k in range(-9, 10): tube([(3 + k * 1.25, 67, 18.7), (3 + k * 1.25 + .62, 67, 19.5), (3 + k * 1.25 + 1.25, 67, 18.7)], .05, STEEL).name = 'flat'
    for s in (-1, 1):
        blob('side', 3 + s * 13.2, 60, 11.5, 1.5, (1, 1, 1.5), 3 + s, 6, .2, 4); blob('b', 3 + s * 11, 57, 6.6, .34, (1, 1, 1.2), 4, 5, .1)
    area((3, 58, 12), (3, 66, 1.5), 8, 900, (.4, .6, 1), 1).visible_glossy = False
    cam_at, cam_to, lens = (1.0, 37.5, 2.0), (2.8, 66, 8.3), 21
if ROOM == 'bar':
    box((0, 6, -.15), (40, 40, .3), FLOOR); box((0, 13.2, 4), (40, .3, 9), DARK); box((-12.5, 5, 4), (.3, 30, 9), DARK); box((12.5, 5, 4), (.3, 30, 9), DARK); box((0, 5, 9), (40, 40, .2), DARK)
    chrome_sheet(-12.4, 12.4, -5, 13, 6.3, .8, 2.2, 420, ((-3.4, 7.5, .42, 1.5), (2.9, 8.6, .55, 2.0), (6.8, 6.2, .34, 1.1), (-7.5, 9.2, .5, 1.6), (.2, 5.4, .22, .8)))
    blob('b', 2.9, 8.6, 3.35, .15, (1, 1, 1.25), 2, 5, .05); blob('b', -3.4, 7.5, 3.75, .11, (1, 1, 1.25), 3, 5, .05)
    for k in range(-4, 5):                                   # ribs that frame the back bar
        x = k * 2.75; rib([(x, 0), (x, 2.5), (x, 5)], 12.7, .7, (.34, .34), CONC)
    for k in range(-4, 4):
        cx = k * 2.75 + 1.375; add('glow', [(cx - 1.15, 13.02, 1.3), (cx + 1.15, 13.02, 1.3), (cx + 1.15, 13.02, 4.75), (cx - 1.15, 13.02, 4.75)], [(0, 1, 2, 3)], GLOW)
        for q in range(6):
            z = 1.3 + q * .58; box((cx, 12.74, z), (2.4, .42, .025), GLASS); box((cx, 12.525, z), (2.4, .012, .02), LED).name = 'flat'; shelf(cx - 1.08, cx + 1.08, 12.72, z + .013, q)
        area((cx, 12.1, 4.95), (cx, 12.8, 2.4), 2.2, 42, (.75, .87, 1), .25).visible_glossy = False
    box((0, 12.66, .62), (23, .66, 1.24), DARK); box((0, 12.62, 1.255), (23, .74, .03), STONE)   # the back counter
    C = (0, 22)                                              # a long, gently curved counter
    a0, a1 = math.radians(232), math.radians(308)
    sweep(C, 13.6, a0, a1, soft((-.5, 1.06), (.42, 1.15), .04), STONE); sweep(C, 13.6, a0, a1, soft((-.4, 0), (.16, 1.06), .03), DARK)
    for z, m, d in ((1.0, LED, .34), (.1, TEAL, .2)): arc(C, 13.6 + d, a0, a1, z, .018, m)
    for i in range(150): a = a0 + (a1 - a0) * i / 149; tube([(C[0] + math.cos(a) * 13.79, C[1] + math.sin(a) * 13.79, z) for z in (.14, .97)], .028, STEEL)
    for i in range(9):
        a = math.radians(240 + i * 7.5); x, y = C[0] + math.cos(a) * 14.75, C[1] + math.sin(a) * 14.75
        lathe([(0, 0), (.24, 0), (.24, .02), (.035, .05), (.03, .7), (.05, .72)], (x, y, 0), CHROME, 28); lathe([(0, .7), (.19, .71), (.215, .75), (.21, .81), (.17, .83), (0, .83)], (x, y, 0), VELVET, 32)
    dress(C)
    for x, y in ((-6.9, 3.3), (-3.4, .9), (.6, -.9), (-9.6, 1.4)):
        table(x, y); lamp((x + .05, y + .1, 1.085)); coupe((x - .14, y - .05, 1.085), LILAC); tumbler((x + .15, y - .1, 1.085), AZURE, 2)
    for d in ((-5.2, .2), (-1.2, -1.2), (-8.4, 2.6)): area((*d, 5.0), (*d, 0), .4, 90, (.5, .7, 1))
    area((0, 12.3, 4.9), (0, 7, 0), 20, 420, (.3, .6, 1), .5); area((-11, 2, 3), (0, 9, 4), 3, 300, (.1, .75, 1)); area((11, 0, 3), (0, 9, 5), 3, 300, (.45, .4, 1)); area((0, -4, 2), (0, 9, 6), 6, 160, (.5, .7, 1))
    cam_at, cam_to, lens = (-4.7, 3.3, 1.72), (1.5, 11.2, 2.15), 21
    area((-4, 3, 5), (0, 8, .6), 3, 160, (.5, .7, 1)); area((-5.5, 5.6, 4.2), (-1, 9, 1.2), 1.6, 130, (.85, .92, 1)).visible_glossy = False; area((2.5, 5.2, 4.2), (2.5, 9, 1.2), 2, 120, (.8, .86, 1)).visible_glossy = False
    for d in (252, 258, 264, 270, 276, 282, 288): area((C[0] + math.cos(math.radians(d)) * 13.9, C[1] + math.sin(math.radians(d)) * 13.9, 3.1), (C[0] + math.cos(math.radians(d)) * 13.45, C[1] + math.sin(math.radians(d)) * 13.45, 1.2), .5, 30, (.82, .9, 1)).visible_glossy = False
if ROOM == 'vip':
    hall(60, -4); fit_out(2, 48)
    FZ = 7.2; T = (0, 8)                                     # a terrace that looks out over the hall
    box((0, 4, FZ - .3), (34, 15, .6), FLOOR)
    box((0, 11.45, FZ + .55), (30, .04, 1.1), GLASS); box((0, 11.45, FZ + 1.12), (30, .07, .06), STEEL); box((0, 11.52, FZ + .02), (30, .05, .05), LED)
    for cx in (-5.6, 5.2):
        K = (cx, 7.6); b0, b1 = math.radians(18), math.radians(162)
        if cx < 0: b0, b1 = math.radians(40), math.radians(205)
        else: b0, b1 = math.radians(-25), math.radians(140)
        def up(pr): return [(p, q + FZ) for p, q in pr]
        sweep(K, 2.5, b0, b1, up(soft((-.42, .16), (.46, .46), .1)), VELVET)
        n = 22
        for i in range(n):                                   # channel-tufted back
            q0, q1 = b0 + (b1 - b0) * i / n, b0 + (b1 - b0) * (i + 1) / n; sweep(K, 2.5, q0 + .004, q1 - .004, up(soft((.2, .4), (.5, 1.16), .09)), VELVET, 6)
        sweep(K, 2.5, b0, b1, up(soft((-.3, 0), (.44, .16), .02)), DARK); arc(K, 2.18, b0, b1, FZ + .05, .018, LEDV); arc(K, 3.04, b0, b1, FZ + 1.12, .016, LED)
        blob('table', cx, 7.3, FZ + .2, .62, (1.15, 1.15, .42), cx, 6, .16); lathe([(0, .42), (.78, .42), (.8, .435), (.78, .45), (0, .45)], (cx, 7.3, FZ), STONE, 64)
        tz = FZ + .451; bucket((cx + .12, 7.42, tz)); lamp((cx - .36, 7.5, tz)); put(1, (cx - .12, 7.1, tz), 1.1, .3); put(4, (cx + .42, 7.12, tz), 1.1, -.2)
        for a in (.6, 1.3, 2.4, 3.3, 4.3, 5.2): coupe((cx + math.cos(a) * .56, 7.3 + math.sin(a) * .5, tz), random.choice((AZURE, LILAC, HONEY, None)))
        for a, t in ((b0 + .5, .2), ((b0 + b1) / 2, -.15), (b1 - .5, .25)):   # cushions
            o = box((K[0] + math.cos(a) * 2.58, K[1] + math.sin(a) * 2.58, FZ + .66), (.46, .17, .42), random.choice((PEARL, ROPE, VIOLET)), (.25, 0, a + math.pi / 2 + t), .08)
        area((cx, 6.2, FZ + 4.5), (cx, 7.6, FZ), 1.2, 130, (.6, .72, 1)) if 0 else area((cx, 6.0, FZ + 4.5), (cx, 7.8, FZ), 1.2, 420, (.6, .72, 1))
    for x in (-2.35, 1.95):                                  # a walkway between the booths, marked with light, out to the rail
        box((x, 4, FZ + .004), (.035, 14.6, .008), LED)
    for x in (-2.35, 1.95): stanchion(x, 1.2, FZ); stanchion(x, -1.4, FZ); rope((x, 1.2), (x, -1.4), FZ)
    for x, w, ex in ((20.5, 10, 15.5), (-17, 5, -14.5)):     # the balcony carries on round both sides of the hall
        box((x, 17.3, 7.2), (w, 11.6, .5), DARK); box((ex, 17.3, 8.05), (.04, 11.6, 1.1), GLASS); box((ex, 17.3, 8.62), (.07, 11.6, .06), STEEL); box((ex, 17.3, 6.9), (.08, 11.6, .05), LED)
        for k in range(6): tube([(ex, 12 + k * 2, 7.1), (ex, 12 + k * 2, 8.62)], .022, ALU)
    for x, y in ((-7, 19), (8, 21), (-5.5, 29), (9.5, 31), (-8.5, 36), (11, 38)): table(x, y); lamp((x + .1, y, 1.085)); [coupe((x + d, y - .12, 1.085), LILAC) for d in (-.12, -.02)]
    for k in range(5): area((-6 + k * 4.5, 24 + (k % 2) * 8, 19), (-6 + k * 4.5, 24 + (k % 2) * 8, 0), .6, 620, ((.3, .6, 1), (.5, .5, 1))[k % 2])   # pools of light on the dance floor below
    blob('drop', -.2, 17, 13.6, 2.1, (1.35, 1, .8), 5.1, 6, .17, 3.9)
    for x, y, z, r, s in ((3.4, 18, 14.4, .55, 5), (-3.9, 16, 12.2, .4, 7), (1.6, 14.5, 11.5, .24, 9), (-.1, 17, 8.9, .17, 8)): blob('b', x, y, z, r, (1, 1, 1.1), s, 5, .05)
    spot((-9, 2, 20), (0, 17, 12), 3800, (.7, .88, 1), 30); stage(48); rig(48)
    cam_at, cam_to, lens = (-.35, -2.3, FZ + 1.66), (.12, 12, FZ + 1.5), 19
    area((0, 1.5, FZ + 5), (0, 8, FZ), 6, 420, (.45, .6, 1))
PORTRAIT = {'hall': ((-3.0, -5.5, 2.1), (-.9, 30, 10.2), 21), 'bar': ((-4.3, 2.9, 1.72), (-.6, 11.2, 2.75), 21), 'vip': ((-.35, -2.3, 8.86), (.12, 12, 9.0), 19), 'stage': ((1.0, 33, 2.0), (2.9, 66, 9.6), 21)}
WHITE = mat('white', (.72, .76, .82), .22, rough_var=.05, scale=1.2)
EXTRA = {}
LINE = mat('line', emit=(.45, .68, 1), power=7); LINE2 = mat('line2', emit=(.34, .3, 1), power=7); RING = mat('ring', emit=(.8, .9, 1), power=3.2); POUR = mat('pour', emit=(.2, .13, 1), power=2.6)
if ROOM in ('door', 'shut', 'mid', 'ped'):
    # the entrance stands on the line that the camera walks down into the hall
    hat, hto, lens = ((-3.0, -5.5, 2.1), (-.9, 30, 10.2), 21) if H > W else ((-3.4, -5.5, 2.1), (1.2, 30, 7.9), 21)
    f = (Vector(hto) - Vector(hat)).normalized(); step = Vector((f.x, f.y, f.z * .25)); back = 5.8 if ROOM == 'mid' else 12.9
    cam_at = tuple(Vector(hat) - step * back); cam_to = tuple(Vector(cam_at) + f)
    DY = -12.0; DX = hat[0] + f.x / f.y * (DY - hat[1]); HW, HH = 2.3, 5.3
    if ROOM != 'mid':
        def arch(a, h, n=64, e=3.4):                         # a soft-shouldered doorway: (x, z) from foot to foot
            out = [(-a, 0)]
            for i in range(n + 1):
                t = math.pi - math.pi * i / n; c_, s_ = math.cos(t), math.sin(t)
                out.append((a * math.copysign(abs(c_) ** (2 / e), c_), h * .42 + h * .58 * abs(s_) ** (2 / e)))
            return out + [(a, 0)]
        def frame(a, h, wide, y0, deep, m):
            p, q = arch(a, h), arch(a + wide, h + wide); n = len(p); v = []
            for ring, y in ((p, y0), (q, y0), (q, y0 - deep), (p, y0 - deep)): v += [(DX + x, y, z - .05) for x, z in ring]
            fc = [(k * n + i, k * n + i + 1, ((k + 1) % 4) * n + i + 1, ((k + 1) % 4) * n + i) for k in range(4) for i in range(n - 1)]
            o = add('frame', v, fc, m, True); b = o.modifiers.new('b', 'BEVEL'); b.width = .07; b.segments = 4; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(50)
            e_ = o.modifiers.new('e', 'EDGE_SPLIT'); e_.split_angle = math.radians(45)
        for i in range(9):
            a, h = HW + .72 * i, HH + .5 * i; y = DY - .5 * i
            frame(a, h, 3.2 if i == 0 else 1.5 if i < 8 else 14, y, .5, WHITE)
            tube([(DX + x, y - .53, z) for x, z in arch(a + .70, h + .48)], .022, LINE if i % 3 else LINE2).name = 'flat'
            area((DX - a + .25, y - .25, .25), (DX - a * .6, y - .2, h), .25, 15, (.2, .6, 1)); area((DX + a - .25, y - .25, .25), (DX + a * .6, y - .2, h), .25, 15, (.3, .4, 1))
        if ROOM in ('shut', 'ped'):
            for s in (-1, 1):                                # two doors, pressed with one slow wave that runs across both
                nx, nz = 120, 200; v = []
                for j in range(nz + 1):
                    for i in range(nx + 1):
                        x = s * (.008 + (HW + .1) * i / nx); z = (HH + .1) * j / nz
                        w = math.sin(x * 2.1 + .9 * math.sin(z * 1.15) + z * .5); fade = min(1, max(0, (math.hypot(x, z - 2.75) - 1.0) / .7))
                        v.append((DX + x, DY + .1 - .13 * (w * .5 + .5) ** 2 * fade * min(1, i / 8), z))
                o = add('door', v, [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(nz) for i in range(nx)], WHITE, True)
            RC = (DX, DY + .02, 2.75); R_ = .8               # the ring of the Q, its liquid and its drip
            tube([(RC[0] + math.cos(t * math.tau / 96) * R_, RC[1], RC[2] + math.sin(t * math.tau / 96) * R_) for t in range(96)], .05, RING, True)
            top = [(-R_ * .74 + R_ * 1.48 * k / 30, .1 * math.sin(k / 30 * math.tau)) for k in range(31)]; low = [(math.cos(t) * R_ * .76, math.sin(t) * R_ * .76) for t in [-.13 - (math.pi - .26) * k / 30 for k in range(31)]]
            pts = top + low; add('pour', [(RC[0] + x, RC[1] + .01, RC[2] + z) for x, z in pts], [tuple(range(len(pts)))], POUR)
            tube([(RC[0] + .55, RC[1], RC[2] - .72), (RC[0] + .55, RC[1], RC[2] - 1.2)], .045, POUR); bpy.ops.mesh.primitive_uv_sphere_add(radius=.14, location=(RC[0] + .55, RC[1], RC[2] - 1.28)); bpy.context.object.data.materials.append(POUR)
            box((DX, DY + .2, HH / 2), (HW * 2 + 2, .1, HH + 1), DARK)
        # the scanner: a white blade with a dark glass disc that looks up at you
        for s_ in (-1, 1):
            pts = [(DX + s_ * 2.75, DY - 2.0), (DX + s_ * 2.95, DY - 3.5)]; stanchion(*pts[0]); stanchion(*pts[1]); rope(pts[0], pts[1])
        side = Vector((f.y, -f.x, 0)).normalized(); ahead = Vector((f.x, f.y, 0)).normalized(); dist, lat = (2.0, .36) if H > W else (2.8, .95)
        g = Vector((cam_at[0], cam_at[1], 0)) + ahead * dist + side * lat; PC = Vector((g.x, g.y, 1.24)); face = (Vector(cam_at) - PC).normalized(); face = (face + Vector((0, 0, .35))).normalized()
        quat = face.to_track_quat('Z', 'Y').to_euler()
        if ROOM == 'ped':                                    # on its own, on a clear ground, still lit by the doorway
            for ob in S.objects: ob.visible_camera = False
            S.render.film_transparent = True
            st = lathe([(0, 0), (.24, 0), (.24, .015), (.1, .05), (.07, .3), (.065, .9), (.1, 1.08), (.0, 1.16)], (g.x - face.x * .1, g.y - face.y * .1, 0), WHITE, 64)
            d_ = lathe([(0, -.07), (.16, -.06), (.225, -.02), (.232, .012), (.222, .03), (.2, .032)], PC, WHITE, 96); d_.rotation_euler = quat
            d_ = lathe([(.2, .03), (.19, .024), (0, .024)], PC, STONE, 96); d_.rotation_euler = quat
            rg = tube([(math.cos(t * math.tau / 96) * .197, math.sin(t * math.tau / 96) * .197, .032) for t in range(96)], .0055, LED, True); rg.location = PC; rg.rotation_euler = quat
        EXTRA = {'door': [DX, DY + .08, HW + .1, HH + .1], 'pad': list(PC), 'padr': .19}
        area((DX - 3, cam_at[1] + 1, 7.5), (DX, DY - 2, 1.5), 1.8, 175, (.78, .89, 1)).visible_glossy = False
        area((DX + 5, cam_at[1] - 1, 4), (DX, DY, 2.4), 1.2, 26, (.4, .4, 1)).visible_glossy = False
    if ROOM == 'mid': lens = 14.5                            # wider, so it still fills the view from back in the doorway
    PORTRAIT[ROOM] = (cam_at, cam_to, lens)
if len(sys.argv) > 6: cam_at = tuple(float(k) for k in sys.argv[6].split(',')); cam_to = tuple(float(k) for k in sys.argv[7].split(',')); lens = float(sys.argv[8])

for ob in S.objects:                                         # wires and thin rails are painted on what is behind them
    if ob.type == 'CURVE' and ob.data.bevel_depth < .04 and ROOM != 'bar' and ob.name.startswith('t'): ob.name = 'flat'
W_ = bpy.data.worlds.new('w'); S.world = W_; W_.use_nodes = True
W_.node_tree.nodes['Background'].inputs[0].default_value = (.01, .03, .09, 1); W_.node_tree.nodes['Background'].inputs[1].default_value = .35
c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); S.collection.objects.link(co); S.camera = co
if H > W: cam_at, cam_to, lens = PORTRAIT[ROOM]
import os
if os.environ.get('STEP'):                               # the same view from further in, at the end of the walk
    f = (Vector(cam_to) - Vector(cam_at)).normalized() * float(os.environ['STEP']); f.z *= .25   # metres along the walk, either way
    cam_to = tuple(Vector(cam_to) + f); cam_at = tuple(Vector(cam_at) + f)
co.location = cam_at; co.rotation_euler = (Vector(cam_to) - Vector(cam_at)).to_track_quat('-Z', 'Y').to_euler(); c.lens = lens; c.clip_end = 400
S.render.engine = 'CYCLES'; cy = S.cycles; cy.samples = SPP; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 7; cy.glossy_bounces = 5; cy.transmission_bounces = 6
if ROOM == 'bar': cy.max_bounces = 16; cy.transmission_bounces = 14
cy.use_adaptive_sampling = True; cy.adaptive_threshold = .03; cy.sample_clamp_indirect = 6; cy.caustics_reflective = cy.caustics_refractive = False
S.render.resolution_x, S.render.resolution_y = W, H; S.view_settings.view_transform = 'AgX'
try: S.view_settings.look = 'AgX - Medium High Contrast'
except Exception as e: print(e)
S.view_settings.exposure = .35
S.render.filepath = OUT; S.render.image_settings.file_format = 'PNG'
if not os.environ.get('DEPTH'): bpy.ops.render.render(write_still=True)

import json
bpy.context.view_layer.update(); M = co.matrix_world; tan = 18 / lens; big = max(W, H)
json.dump({'pos': list(M.translation), 'right': list(M.col[0][:3]), 'up': list(M.col[1][:3]), 'fwd': [-k for k in M.col[2][:3]], 'tx': tan * W / big, 'ty': tan * H / big, **EXTRA}, open(OUT.replace('.png', '.json'), 'w'))
d = bpy.data.materials.new('depth'); d.use_nodes = True; nt = d.node_tree; nt.nodes.clear(); N = nt.nodes.new
o, e, cd, k = N('ShaderNodeOutputMaterial'), N('ShaderNodeEmission'), N('ShaderNodeCameraData'), N('ShaderNodeMath'); k.operation = 'DIVIDE'; k.inputs[0].default_value = 1
nt.links.new(cd.outputs['View Z Depth'], k.inputs[1]); nt.links.new(k.outputs[0], e.inputs['Strength']); nt.links.new(e.outputs[0], o.inputs['Surface'])
for ob in S.objects:
    if ob.type in ('MESH', 'CURVE') and any(mm and (mm.name.startswith('beam') or mm.name == 'glass') for mm in ob.data.materials): ob.hide_render = True
    if ob.name.startswith('flat'): ob.hide_render = True
if ROOM != 'bar': box((5, 74.4 if ROOM != 'vip' else 52.4, 20), (90, .1, 60), DARK)   # a solid wall just behind the stage rings
bpy.context.view_layer.material_override = d; W_.node_tree.nodes['Background'].inputs[1].default_value = 0
cy.samples = 1; cy.use_denoising = False; cy.use_adaptive_sampling = False; cy.pixel_filter_type = 'BOX'; cy.filter_width = .01; cy.max_bounces = 0; S.view_settings.view_transform = 'Raw'; S.view_settings.look = 'None'; S.view_settings.exposure = 0
S.render.image_settings.color_mode = 'BW'; S.render.image_settings.color_depth = '16'; S.render.filepath = OUT.replace('.png', '_d.png'); bpy.ops.render.render(write_still=True)
