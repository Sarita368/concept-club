# The bottles: real glass walls with liquid inside, labels, foil and stoppers. Run inside build-rooms.py.
def solid(name, color, rough, ior):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Transmission Weight'].default_value = 1; b.inputs['IOR'].default_value = ior; return m
CLEAR = solid('bglass', (.97, .99, 1), 0, 1.47); FROST = solid('frost', (.86, .93, 1), .32, 1.47); SKY = solid('sky', (.42, .74, 1), 0, 1.47)
DEEP = solid('deep', (.1, .25, .85), 0, 1.47); SEA = solid('sea', (.25, .82, .86), 0, 1.47); DUSK = solid('dusk', (.5, .44, .95), 0, 1.47)
SMOKE = solid('smoke', (.22, .25, .32), 0, 1.47); BOTTLE = solid('green', (.03, .12, .1), 0, 1.5)
WATER = solid('water', (.96, .99, 1), 0, 1.34); AMBER = solid('amber', (.86, .42, .1), 0, 1.35); HONEY = solid('honey', (.95, .72, .36), 0, 1.35)
AZURE = solid('azure', (.2, .6, 1), 0, 1.34); LILAC = solid('lilac', (.62, .5, 1), 0, 1.34); ICE = solid('ice', (.95, .98, 1), .06, 1.31)
FOIL = mat('foil', (.62, .68, .78), .24, 1, bump=.25, scale=60); INK = mat('ink', (.01, .012, .02), .25); PEARL = mat('pearl', (.8, .83, .9), .3)
VIOLET = mat('violet', (.2, .13, .75), .22, .6); WOOD = mat('cork', (.45, .3, .18), .7); LAMP = mat('lamp', emit=(.75, .87, 1), power=14)
LABEL = []
for i in range(9):
    m = bpy.data.materials.new('label%d' % i); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(HERE, 'labels', 'l%d.png' % i))
    nt.links.new(t.outputs['Color'], b.inputs['Base Color']); nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
    b.inputs['Roughness'].default_value = .42; b.inputs['Emission Strength'].default_value = .035; LABEL.append(m)


def turn(prof, m, n=48):
    """Lathe a (radius, height, squareness) profile; squareness above 2 flattens the sides."""
    v = []
    for r, z, *k in prof:
        p = k[0] if k else 2
        for i in range(n):
            c_, s_ = math.cos((i + .5) * math.tau / n), math.sin((i + .5) * math.tau / n)
            v.append((r * math.copysign(abs(c_) ** (2 / p), c_), r * math.copysign(abs(s_) ** (2 / p), s_), z))
    f = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(prof) - 1) for k in range(n)]
    o = add('turn', v, f, m, True); e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(44); return o
def curve(pts, n=5):
    return [(max(p.x, .0005), p.y) for p in bez([(r, z, 0) for r, z in pts], n)]
def label(r, z0, z1, half, m, e=2):
    n, v = 24, []
    for z in (z0, z1):
        for i in range(n + 1):
            a = -math.pi / 2 - half + 2 * half * i / n; c_, s_ = math.cos(a), math.sin(a)
            k = 1 if e == 2 else (abs(c_) ** e + abs(s_) ** e) ** (-1 / e); v.append(((r + .0012) * k * c_, (r + .0012) * k * s_, z))
    o = add('label', v, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], m, True); uv = o.data.uv_layers.new()
    for p in o.data.polygons:
        for li in p.loop_indices: j = o.data.loops[li].vertex_index; uv.data[li].uv = ((j % (n + 1)) / n, j // (n + 1))
    return o

SHAPES = {  # outside profile; label (radius, from, to, half angle); squareness; cap (radius, from, to)
    'tall': ([(.034, 0), (.0385, .006), (.0385, .23), (.034, .252), (.0165, .285), (.0145, .30), (.0145, .345)], (.0385, .05, .17, 1.15), 2, (.0165, .318, .352)),
    'round': ([(.042, 0), (.049, .008), (.049, .135), (.045, .163), (.02, .195), (.0155, .21), (.0155, .245)], (.049, .025, .12, 1.0), 2, (.022, .238, .275)),
    'square': ([(.039, 0), (.043, .006), (.043, .17), (.039, .185), (.018, .2), (.0155, .212), (.0155, .25)], (.043, .03, .14, .62), 6, (.021, .243, .285)),
    'bell': ([(.045, 0), (.052, .01), (.047, .09), (.034, .17), (.018, .235), (.015, .26), (.015, .31)], None, 2, (.018, .298, .328)),
    'decanter': ([(.052, 0), (.062, .01), (.064, .045), (.05, .1), (.021, .14), (.017, .155), (.017, .2)], None, 2, None),
    'wide': ([(.046, 0), (.053, .008), (.055, .1), (.05, .14), (.021, .172), (.0165, .185), (.0165, .235)], (.0548, .03, .105, 1.0), 3.2, (.0235, .226, .262)),
    'fizz': ([(.04, 0), (.0445, .008), (.0445, .15), (.041, .18), (.021, .245), (.0155, .28), (.0155, .315)], (.0445, .055, .125, 1.25), 2, None)}
WIDTH = {'tall': .0385, 'round': .049, 'square': .047, 'bell': .052, 'decanter': .064, 'wide': .055, 'fizz': .0445}
def bottle(shape, glass, drink, lab, cap, fill=.8):
    """Build one bottle and keep its parts as shared meshes, so hundreds of them cost little."""
    prof, lb, e, cp = SHAPES[shape]; out = curve(prof); neck = prof[-2][1]; t, base = .0032, .013
    sq = lambda z: e if z < neck * .88 else 2 + (e - 2) * max(0, (neck - z) / (neck * .12))
    inner = [(max(r - t, .0006), max(z, base)) for r, z in out if z > base * .6]
    parts = [turn([(r, z, sq(z)) for r, z in [(.0005, .004)] + out + inner[::-1] + [(.0005, base)]], glass)]
    if drink:
        lv = base + (neck - base) * fill; liq = [(max(r - t - .0006, .0006), max(z, base + .0006)) for r, z in out if base * .6 < z < lv]
        parts.append(turn([(r, z, sq(z)) for r, z in [(.0005, base + .0006)] + liq + [(liq[-1][0], lv), (.0005, lv)]], drink))
    if lb and lab is not None: parts.append(label(*lb, LABEL[lab], e))
    if cp: r, z0, z1 = cp; parts.append(turn([(r - .001, z0), (r, z0 + .002), (r, z1 - .003), (r - .003, z1), (.0005, z1)], cap))
    if shape == 'decanter': parts.append(turn([(.0005, .19), (.014, .19), (.014, .205), (.012, .212)] + [(math.cos(a) * .027 + .0005, .238 + math.sin(a) * .027) for a in [-1.1 + 2.67 * i / 14 for i in range(15)]], glass))
    if shape == 'fizz': parts.append(turn([(r + .0011, z) for r, z in out if z > .215] + [(.019, .318), (.0205, .33), (.019, .347), (.012, .353), (.0005, .354)], cap))
    data = [(p.data, bool(len(p.modifiers))) for p in parts]
    for p in parts: bpy.data.objects.remove(p)
    return data, WIDTH[shape]
def put(kind, at, scale=1, spin=0, tilt=(0, 0), flat=False):
    for d, split in RANGE[kind][0]:
        o = bpy.data.objects.new('flat' if flat else 'item', d); S.collection.objects.link(o); o.location = at; o.scale = (scale,) * 3; o.rotation_euler = (*tilt, spin)
        if split: e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(44)
RANGE = [bottle('round', CLEAR, WATER, 0, CHROME), bottle('round', SKY, WATER, 0, PEARL, .7), bottle('tall', FROST, WATER, 1, CHROME), bottle('tall', CLEAR, WATER, 1, INK, .6),
         bottle('tall', DEEP, WATER, 2, CHROME), bottle('wide', CLEAR, WATER, 3, WOOD), bottle('wide', CLEAR, HONEY, 6, WOOD, .72), bottle('square', CLEAR, AMBER, 4, INK, .74),
         bottle('square', SMOKE, WATER, 4, CHROME), bottle('square', CLEAR, HONEY, 7, VIOLET, .6), bottle('bell', DUSK, WATER, None, CHROME), bottle('bell', SEA, WATER, None, PEARL),
         bottle('bell', CLEAR, AZURE, None, CHROME, .66), bottle('decanter', CLEAR, AMBER, None, CHROME, .5), bottle('decanter', CLEAR, LILAC, None, CHROME, .6),
         bottle('tall', CLEAR, AZURE, 5, CHROME, .8), bottle('fizz', BOTTLE, None, 8, FOIL), bottle('tall', DUSK, WATER, 5, FOIL)]
def shelf(x0, x1, y, z, row):
    """Stock a shelf the way a bar does: a few of the same bottle side by side, then the next kind."""
    x, big = x0, 1.36
    while True:
        k = random.choice(range(18)); n = random.choice((2, 3, 3, 4)) if k not in (13, 14) else 1; w = RANGE[k][1] * big
        for _ in range(n):
            if x + 2 * w > x1: return
            put(k, (x + w, y + random.uniform(-.012, .012), z), big, random.uniform(-.12, .12), flat=True); x += 2 * w + .016
        x += .04

def at_(o, p): o.location = p; return o
def tumbler(at, drink=None, cubes=0, level=.6, r=.041, h=.095):
    at_(turn([(.0005, 0), (r * .9, 0), (r * .94, .003), (r, h), (r - .0016, h), (r * .92 - .0016, .012), (.0005, .012)], CLEAR), at)
    if drink: at_(turn([(.0005, .0125), (r * .92 - .002, .0125), (r * .96 - .002, h * level), (.0005, h * level)], drink), at)
    for c in range(cubes): box((at[0] + random.uniform(-.01, .01), at[1] + random.uniform(-.01, .01), at[2] + .03 + c * .03), (.027,) * 3, ICE, tuple(random.uniform(-.6, .6) for _ in range(3)), .004)
def coupe(at, drink=None, s=1.12):
    bowl = curve([(.004, .088), (.02, .094), (.041, .108), (.049, .128), (.05, .142)])
    at_(turn([(r * s, z * s) for r, z in [(.0005, 0), (.034, 0), (.034, .002), (.006, .008), (.0036, .02), (.0036, .08)] + bowl + [(max(r - .0012, .0006), z + .001) for r, z in bowl[::-1]] + [(.0005, .0895)]], CLEAR), at)
    if drink: at_(turn([(r * s, z * s) for r, z in [(.0005, .0915), (.018, .0965), (.0385, .1095), (.0463, .1265), (.0005, .1265)]], drink), at)
def lamp(at):
    """A little table lamp: a chrome mushroom with light under its cap."""
    at_(turn([(.0005, 0), (.055, 0), (.055, .008), (.012, .016), (.009, .03), (.009, .25)], CHROME), at)
    at_(turn([(.0005, .33), (.03, .327), (.07, .305), (.098, .268), (.102, .255), (.096, .255), (.0005, .285)], CHROME), at); at_(turn([(.0005, .262), (.082, .258), (.0005, .25)], LAMP), at)
    area((at[0], at[1], at[2] + .245), at, .15, 7, (.8, .88, 1))
def bucket(at, r=.125, h=.2):
    at_(turn([(.0005, 0), (r * .74, 0), (r * .78, .006), (r * .97, h - .012), (r * 1.03, h - .006), (r * 1.03, h), (r * .98, h), (r * .94, h - .012), (r * .76, .02), (.0005, .02)], STEEL, 64), at)
    for s in (-1, 1): tube([(at[0] + s * r * (1 + .17 * math.sin(a)), at[1] + .035 * math.cos(a), at[2] + h * .8) for a in [math.pi * i / 12 for i in range(13)]], .005, CHROME)
    for _ in range(70):
        a, q = random.uniform(0, math.tau), r * .86 * math.sqrt(random.random())
        box((at[0] + math.cos(a) * q, at[1] + math.sin(a) * q, at[2] + h - .03 + random.uniform(-.012, .03) * (1 - q / r)), (.034,) * 3, ICE, tuple(random.uniform(-1, 1) for _ in range(3)), .005)
    put(16, (at[0] - .02, at[1] - .01, at[2] + .035), 1.12, .5, (.1, .3)); put(16, (at[0] + .03, at[1] + .03, at[2] + .03), 1.12, -.4, (-.16, -.26))
def shaker(at):
    at_(turn(curve([(.036, 0), (.041, .006), (.046, .1), (.046, .145)]) + [(.047, .146), (.047, .15)] + curve([(.045, .152), (.036, .19), (.024, .205)]) + [(.024, .208), (.0235, .235), (.02, .24), (.0005, .24)], CHROME), at)
def dress(C):
    """Set the counter. Each place is an angle round the curve and a distance from its centre."""
    P = lambda deg, r: (C[0] + math.cos(math.radians(deg)) * r, C[1] + math.sin(math.radians(deg)) * r, 1.1505)
    def group(d, ks, r=13.5, s=1.25):
        for j, k in enumerate(ks): put(k, P(d + j * .56, r + (.05 if j % 2 else -.03)), s, math.radians(d + j * .56 + 90 - 18) + random.uniform(-.1, .1))
    for d in (250.2, 259.2, 268.4, 277.6, 287): lamp(P(d, 13.5))
    group(252.2, (0, 2, 5)); tumbler(P(254.6, 13.66), AZURE, 2); tumbler(P(255.05, 13.72), AZURE, 2); coupe(P(253.3, 13.78), LILAC)
    bucket(P(257, 13.5)); coupe(P(258.1, 13.7), HONEY); coupe(P(258.5, 13.62), HONEY)
    shaker(P(260.6, 13.52)); coupe(P(261.3, 13.72), AZURE); group(262.4, (10, 1, 15, 7)); tumbler(P(263.2, 13.74), AMBER, 1, .45)
    for j in range(6): coupe(P(265.6 + j * .36, 13.5 + .07 * (j % 2)))
    bucket(P(270.4, 13.5)); coupe(P(271.5, 13.72), LILAC); group(273, (4, 8, 12, 9)); tumbler(P(275.4, 13.7), LILAC, 2)
    shaker(P(279.4, 13.5)); group(281, (3, 11, 6)); tumbler(P(282.8, 13.72), AZURE, 2); bucket(P(284.5, 13.5)); group(290, (0, 16, 2))
    for j in range(44):                                      # glasses and shakers ready on the back counter
        x, k = -10.2 + j * .46, j % 11
        if k < 5: [tumbler((x + d, 12.45 + .07 * (q % 2), 1.271)) for q, d in enumerate((0, .1, .2))]
        elif k < 9: [coupe((x + d, 12.46 + .06 * (q % 2), 1.271)) for q, d in enumerate((0, .13, .26))]
        elif k == 9: shaker((x, 12.46, 1.271)); shaker((x + .14, 12.5, 1.271))
