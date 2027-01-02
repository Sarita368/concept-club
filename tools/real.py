# What makes a building look used and real: joints, fixings, cables, fittings, signs, furniture. Run inside build-rooms.py.
def joints(m, gap, tone=.12):
    """Cast panels: fine recessed joints every `gap` metres, and each panel a slightly different shade with faint streaks."""
    nt = m.node_tree; N, lk = nt.nodes.new, nt.links.new; b = nt.nodes['Principled BSDF']; tc = N('ShaderNodeTexCoord'); sep = N('ShaderNodeSeparateXYZ'); lk(tc.outputs['Object'], sep.inputs[0])
    d = N('ShaderNodeMath'); d.operation = 'DIVIDE'; d.inputs[1].default_value = gap; lk(sep.outputs['Z'], d.inputs[0]); fr = N('ShaderNodeMath'); fr.operation = 'FRACT'; lk(d.outputs[0], fr.inputs[0]); fl = N('ShaderNodeMath'); fl.operation = 'FLOOR'; lk(d.outputs[0], fl.inputs[0])
    line = N('ShaderNodeMath'); line.operation = 'LESS_THAN'; line.inputs[1].default_value = .012; lk(fr.outputs[0], line.inputs[0])
    wn = N('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '2D'; cb = N('ShaderNodeCombineXYZ'); oi = N('ShaderNodeObjectInfo'); lk(fl.outputs[0], cb.inputs[0]); lk(oi.outputs['Random'], cb.inputs[1]); lk(cb.outputs[0], wn.inputs['Vector'])
    mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (5, 5, .35); st = N('ShaderNodeTexNoise'); st.inputs['Scale'].default_value = 1.4; st.inputs['Detail'].default_value = 9; lk(tc.outputs['Object'], mp.inputs[0]); lk(mp.outputs[0], st.inputs['Vector'])
    a = N('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = tone; a.inputs[2].default_value = .80 - tone / 2; lk(wn.outputs['Value'], a.inputs[0])
    s = N('ShaderNodeMath'); s.operation = 'MULTIPLY_ADD'; s.inputs[1].default_value = .42; lk(st.outputs['Fac'], s.inputs[0]); lk(a.outputs[0], s.inputs[2])
    dark = N('ShaderNodeMath'); dark.operation = 'MULTIPLY_ADD'; dark.inputs[1].default_value = -.72; lk(line.outputs[0], dark.inputs[0]); lk(s.outputs[0], dark.inputs[2]); mx = N('ShaderNodeMath'); mx.operation = 'MAXIMUM'; mx.inputs[1].default_value = .03; lk(dark.outputs[0], mx.inputs[0])
    col = b.inputs['Base Color'].default_value[:]; hs = N('ShaderNodeHueSaturation'); hs.inputs['Color'].default_value = col; lk(mx.outputs[0], hs.inputs['Value']); lk(hs.outputs[0], b.inputs['Base Color'])
if ROOM != "bar": joints(CONC, 2.35)
MATTE = mat('matte', (.018, .019, .022), .62, bump=.15, scale=30); GRILLE = mat('grille', (.03, .032, .036), .5, .5, bump=.6, scale=180); ALU = mat('alu', (.5, .52, .55), .38, 1, rough_var=.1, scale=12)
LENS = mat('lens', emit=(.82, .9, 1), power=40); DOWN = mat('down', emit=(1, .86, .7), power=16); SIGN = mat('sign', emit=(.03, .62, .24), power=2.2); WHITEL = mat('whitel', emit=(.9, 1, .94), power=3); ROPE = mat('rope', (.04, .06, .2), .8, bump=.3, scale=60)
DOT = [mat('dot%d' % i, emit=c, power=6) for i, c in enumerate([(.1, .5, 1), (.5, .4, 1), (.1, .9, .7), (1, .5, .15)])]
def can(p, aim, lit=True, s=1):
    """A theatre spotlight on a yoke."""
    d = (Vector(aim) - Vector(p)).normalized(); q = d.to_track_quat('Z', 'Y').to_euler()
    o = lathe([(0, -.2 * s), (.07 * s, -.19 * s), (.09 * s, -.05 * s), (.1 * s, .16 * s), (.108 * s, .17 * s), (.108 * s, .2 * s), (.092 * s, .2 * s), (.088 * s, .15 * s), (0, .14 * s)], p, MATTE, 24); o.rotation_euler = q
    if lit: l = lathe([(0, .151 * s), (.086 * s, .151 * s)], p, LENS, 24); l.rotation_euler = q; l.visible_diffuse = False
    tube([(p[0] - .12 * s, p[1], p[2]), (p[0] - .12 * s, p[1], p[2] + .2 * s), (p[0] + .12 * s, p[1], p[2] + .2 * s), (p[0] + .12 * s, p[1], p[2])], .012 * s, MATTE); tube([(p[0], p[1], p[2] + .2 * s), (p[0], p[1], p[2] + .45 * s)], .016 * s, MATTE)
def exit_sign(p, rot=0):
    box(p, (.72, .06, .26), SIGN, (0, 0, rot), .01); c_, s_ = math.cos(rot), math.sin(rot)
    def bit(x, z, w, h, r=0): box((p[0] + x * c_ + .035 * s_, p[1] + x * s_ - .035 * c_, p[2] + z), (w, .004, h), WHITEL, (0, r, rot))
    bit(.2, 0, .11, .17); bit(-.06, 0, .17, .028); bit(-.125, .022, .075, .026, .8); bit(-.125, -.022, .075, .026, -.8)
def stanchion(x, y, z0=0): lathe([(0, 0), (.16, 0), (.16, .018), (.05, .03), (.021, .05), (.021, .95), (.035, .96), (.035, 1.0), (0, 1.03)], (x, y, z0), CHROME, 28)
def rope(a, b, z0=0): tube([(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z0 + .93 - .28 * (1 - (2 * t - 1) ** 2)) for t in [i / 20 for i in range(21)]], .018, ROPE)
def table(x, y, z0=0, h=1.08):
    lathe([(0, 0), (.24, 0), (.24, .015), (.04, .035), (.03, h - .05), (.08, h - .03), (.33, h - .025), (.34, h - .01), (.33, h), (0, h)], (x, y, z0), STONE, 48)
def speaker(c, s, face=-1, cones=((0, .24, .3), (0, -.2, .36))):
    """A cabinet with a grille, drivers and corner fixings."""
    box(c, s, MATTE, bevel=.03); y = c[1] + face * s[1] / 2
    box((c[0], y + face * .012, c[2]), (s[0] * .93, .02, s[2] * .9), GRILLE, bevel=.008)
    for dx, dz, r in cones: o = lathe([(0, .0), (r * .28, .01), (r * .3, .0), (r * .85, .05), (r * .93, .052), (r, .03)], (c[0] + dx * s[0], y + face * .024, c[2] + dz * s[2]), ALU if r < .2 else MATTE, 36); o.rotation_euler = (math.radians(90) if face < 0 else math.radians(-90), 0, 0)

def fit_out(y0, y1, floor=0):
    """Services and fittings along the great hall."""
    for x, z, r in ((3.2, 23.3, .42), (8.6, 25.4, .3)):      # ducts with collars, and a cable tray
        tube([(x, y0, z), (x, y1, z)], r, ALU)
        for k in range(int((y1 - y0) / 3.1)): tube([(x, y0 + k * 3.1, z), (x, y0 + k * 3.1 + .09, z)], r + .025, ALU); tube([(x, y0 + k * 3.1, z), (x, y0 + k * 3.1, z + 4)], .012, MATTE)
    for x in (-.35, .35): tube([(x - 1.5, y0, 20.6), (x - 1.5, y1, 20.6)], .03, ALU)
    for k in range(7): tube([(-1.75 + k * .085, y0, 20.64), (-1.75 + k * .085, y1, 20.64)], .022, MATTE, res=2)
    n = int((y1 - y0) / 6.2)
    for i in range(n):
        y = y0 + 3.4 + i * 6.2
        for x, z, ax in ((-9.2, 12.6, -2), (-4.5, 15.6, 1), (9.5, 21.5, 6), (15.5, 18.4, 12)): can((x, y, z), (ax, y + (4 if i % 2 else -3), 0), True, 1.5)
        for x in (17.2, 20.4): lathe([(0, 0), (.1, 0), (.12, .02)], (x, y, 6.925), DOWN, 24); area((x, y, 6.9), (x, y, 0), .2, 26, (1, .84, .66))
        box((24.3, y + .6, 1.1), (.1, 1.9, 2.2), MATTE, bevel=.02); tube([(24.2, y + 1.3, .95), (24.2, y + 1.3, 1.35)], .016, ALU)   # back-of-house doors
        if i % 3 == 1: exit_sign((24.2, y + .6, 2.5), -math.pi / 2)
        if i % 3 == 0: exit_sign((15.62, y, 6.55), 0)
    for k in range(int((y1 - y0) / 2)):                      # posts and clamps along the glass
        for x in (15.5, -14.5):
            y = y0 + 16 + k * 2
            if MEZZ[0] <= y <= MEZZ[1] and not (x > 0 and LANDING[0] < y < LANDING[1]): tube([(x, y, 7.1), (x, y, 8.62)], .022, ALU)
def line_array(x, y, z, n=8, s=1):
    for k in range(n): t = k * .05; speaker((x, y - math.sin(t) * k * .09, z - k * .36), (1.25, .55, .33), -1, ((0, 0, .1), (-.33, 0, .13), (.33, 0, .13)))
    tube([(x - .5, y, z + .2), (x - .5, y, z + 9)], .014, ALU); tube([(x + .5, y, z + .2), (x + .5, y, z + 9)], .014, ALU); box((x, y, z + .2), (1.3, .6, .06), ALU)
def rig(y):
    """The stage as a crew would leave it."""
    for s in (-1, 1):
        for k in range(4): speaker((3 + s * 9.6, y - 1.05, 3.2 + k * 2.2), (2.5, .4, 2.0), -1, ((-.24, 0, .46), (.24, 0, .46)))
        line_array(3 + s * 11.9, y - 6, 14.5); line_array(3 + s * 11.9 + s * .01, y - 6, 14.5, 1)
        for k in range(3): o = box((3 + s * (4 + k * 2.3), y - 3.7, 2.26), (1.05, .7, .5), MATTE, (math.radians(-28), 0, 0), .04)
        for k in range(5): box((3 + s * 12.8, y - 3.6 + k * .34, .2 + k * .4), (1.6, .34, .4), MATTE, bevel=.01)
    for k in range(-6, 7):
        if k: can((3 + k * 1.75, y - 3, 18.35), (3 + k * 3, y - 18, 0), True, 1.9)
    top = 3.5                                                # decks and mixer on the booth
    box((3, y - 1, top + .02), (4.6, 1.2, .04), MATTE)
    for x in (-1.25, -.45, .45, 1.25):
        box((3 + x, y - 1.1, top + .1), (.62, .68, .12), MATTE, bevel=.015); lathe([(0, 0), (.19, 0), (.2, .012), (.19, .024), (0, .026)], (3 + x, y - 1.15, top + .16), ALU, 40); box((3 + x, y - .86, top + .22), (.42, .015, .17), DOT[0], (math.radians(-25), 0, 0))
        for q in range(4): box((3 + x - .2 + q * .05, y - 1.4, top + .165), (.03, .03, .01), DOT[q])
    box((3, y - 1.1, top + .1), (.42, .68, .13), MATTE, bevel=.015)
    for q in range(4):
        for w in range(4): lathe([(0, 0), (.014, 0), (.012, .03), (0, .03)], (2.86 + q * .09, y - 1.3 + w * .11, top + .165), ALU, 12)
    for s in (-1, 1): speaker((3 + s * 3.1, y - 1, 3.35), (.62, .55, 1.0), 1)
    for s in range(-8, 9): box((3 + s * 1.35, y - 7.4, .6), (1.28, .05, 1.16), ALU if s % 1 else MATTE, bevel=.01); tube([(3 + s * 1.35 - .62, y - 7.4, 1.2), (3 + s * 1.35 + .62, y - 7.4, 1.2)], .025, ALU)   # crowd barrier
