"""
Builds src/people.bin: twelve low-detail dancers for the crowd.

Source: the MakeHuman base mesh, body shapes and skeleton, which are CC0 (public domain).
  git clone --depth 1 https://github.com/makehumancommunity/makehuman.git
  pip install numpy scipy fast-simplification trimesh embreex
  python tools/build-people.py path/to/makehuman/makehuman/data

You only need this to change the people themselves. Their dancing lives in src/dance.ts.
"""
import json, struct, sys
from pathlib import Path
import numpy as np
import fast_simplification
import trimesh
from scipy.spatial import cKDTree

DATA = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'src' / 'people.bin'
TRIS = int(sys.argv[2]) if len(sys.argv) > 2 else 4400

BONES = ['hips', 'spine', 'chest', 'neck', 'head',
         'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR',
         'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR']
SOURCE = {'root': 'hips', 'spine05': 'hips', 'spine04': 'spine', 'spine03': 'spine', 'spine02': 'chest',
          'spine01': 'chest', 'neck01': 'neck', 'neck02': 'neck', 'neck03': 'neck', 'head': 'head'}
for s in 'LR':
    SOURCE |= {f'pelvis.{s}': 'hips', f'clavicle.{s}': 'clav' + s, f'shoulder01.{s}': 'clav' + s,
               f'upperarm01.{s}': 'arm' + s, f'lowerarm01.{s}': 'fore' + s, f'wrist.{s}': 'hand' + s,
               f'upperleg01.{s}': 'thigh' + s, f'lowerleg01.{s}': 'shin' + s, f'foot.{s}': 'foot' + s}
JOINT = {'hips': 'spine05', 'spine': 'spine04', 'chest': 'spine02', 'neck': 'neck01', 'head': 'head'}
for s in 'LR':
    JOINT |= {'clav' + s: f'clavicle.{s}', 'arm' + s: f'upperarm01.{s}', 'fore' + s: f'lowerarm01.{s}',
              'hand' + s: f'wrist.{s}', 'thigh' + s: f'upperleg01.{s}', 'shin' + s: f'lowerleg01.{s}',
              'foot' + s: f'foot.{s}'}
HAIR, SKIN, TOP, BOTTOM, SHOES, ACCENT = range(6)

# ---- Source mesh, grouped
verts, groups, group = [], {}, None
for line in open(DATA / '3dobjs/base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': verts.append([float(x) for x in p[1:4]])
    elif p[0] == 'g': group = p[1]
    elif p[0] == 'f':
        f = [int(x.split('/')[0]) - 1 for x in p[1:]]
        for k in range(1, len(f) - 1): groups.setdefault(group, []).append([f[0], f[k], f[k + 1]])
BASE = np.array(verts)
groups = {k: np.array(v) for k, v in groups.items()}

rig = json.load(open(DATA / 'rigs/default.mhskel'))
def owner(b):
    while b not in SOURCE: b = rig['bones'][b]['parent']
    return BONES.index(SOURCE[b])
WEIGHT = np.zeros((len(BASE), len(BONES)))
for b, pairs in json.load(open(DATA / 'rigs/default_weights.mhw'))['weights'].items():
    for i, w in pairs: WEIGHT[i, owner(b)] += w

def target(name, amount):
    d = np.zeros_like(BASE)
    for line in open(DATA / 'targets/macrodetails' / f'{name}.target'):
        if line[0] == '#' or not line.strip(): continue
        i, *xyz = line.split()
        d[int(i)] = [float(x) for x in xyz]
    return d * amount

def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

def tube(points, radii, sides=8):
    """A tapered tube, for ponytails and buns."""
    v, f = [], []
    for (x, y, z), r in zip(points, radii):
        for k in range(sides):
            a = 2 * np.pi * k / sides
            v.append([x + np.cos(a) * r, y + 0.0, z + np.sin(a) * r])
    for i in range(len(points) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            f += [[a, a + sides, b], [b, a + sides, b + sides]]
    return np.array(v), np.array(f)

def occlusion(v, n, f):
    """How open each point is to its surroundings: creases and undersides come out darker."""
    mesh = trimesh.Trimesh(v, f, process=False)
    rng = np.random.default_rng(3); d = rng.normal(size=(72, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True)
    open_, seen = np.zeros(len(v)), np.zeros(len(v))
    for ray in d:
        c = n @ ray; use = np.nonzero(c > 0.08)[0]
        start = v[use] + n[use] * 0.006
        hit = mesh.ray.intersects_first(start, np.tile(ray, (len(use), 1))) >= 0
        open_[use] += np.where(hit, 0, c[use]); seen[use] += c[use]
    return np.clip(open_ / np.maximum(seen, 1e-6), 0, 1)

def person(sex, muscle, weight, tall, face, look):
    shape = f'{sex}-young-{muscle}muscle-{weight}weight'
    v = BASE + target(f'{face}-{sex}-young', 1) + target(f'universal-{shape}', 1)
    v += target(f'height/{shape}-{"max" if tall > 0 else "min"}height', abs(tall))
    v += target(f'proportions/{shape}-idealproportions', 0.6)
    v = v * 0.1  # decimetres to metres
    joints = np.array([v[rig['joints'][rig['bones'][JOINT[b]]['head']]].mean(0) for b in BONES])
    J = dict(zip(BONES, joints))
    body = groups['body']
    low = v[np.unique(body)][:, 1].min()
    v[:, 1] -= low; joints[:, 1] -= low
    main = WEIGHT.argmax(1)
    name = np.array(BONES)[main]
    n = normals(v, body)
    parts = []  # vertices, faces, weights, material

    # Clothes: the model's own bodysuit layer, eased outwards.
    suit = groups['helper-tights']
    sn = normals(v, suit)
    cloth = v.copy()
    arm = np.isin(name, ['armL', 'armR', 'foreL', 'foreR', 'handL', 'handR'])
    leg = np.isin(name, ['thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'])
    waist = joints[1][1] + 0.02
    sleeve = look['sleeve']
    along = np.zeros(len(v))  # 0 at the shoulder, 1 at the elbow, 2 at the wrist
    for s in 'LR':
        a, b, c = J['arm' + s], J['fore' + s], J['hand' + s]
        on = np.isin(name, ['arm' + s]); along[on] = np.clip(((v[on] - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        on = np.isin(name, ['fore' + s, 'hand' + s]); along[on] = 1 + np.clip(((v[on] - b) @ (c - b)) / ((c - b) @ (c - b)), 0, 1.2)
    top = (~leg) & (~arm | (along < sleeve))
    if look.get('straps'):
        behind = np.clip((J['chest'][2] + 0.03 - v[:, 2]) / 0.08, 0, 1)
        neckline = J['chest'][1] + 0.18 - behind * look.get('back', 0)
        top &= ~(arm | np.isin(name, ['neck'])) & (v[:, 1] < neckline - 0.01)
    ease = np.where(leg, look['trouser'], np.where(top, look['shirt'], 0.002))
    if sleeve and not look.get('straps'): ease = np.where(arm & top, look['shirt'] * (1 + 0.6 * along), ease)
    if look['trouser'] > 0.012:  # looser towards the ankle
        ease = np.where(leg, ease * (1 + 0.9 * np.clip((0.55 - v[:, 1]) / 0.5, 0, 1)), ease)
    # An untucked hem that hangs over the hips.
    hem = (~arm) & (v[:, 1] < waist + 0.1) & (v[:, 1] > waist - look['hem'])
    ease = np.where(hem, np.maximum(ease, look['shirt'] * 1.7), ease)
    # Fabric bridges the small creases of a body, so smooth it over the hips and chest.
    a = np.concatenate([suit[:, [0, 1]], suit[:, [1, 2]], suit[:, [2, 0]]]); a = np.concatenate([a, a[:, ::-1]])
    near = np.maximum(np.bincount(a[:, 0], minlength=len(v)), 1)[:, None]
    soft = (~arm & (v[:, 1] > J['shinL'][1] + 0.25))[:, None]
    for _ in range(14):
        mean = np.zeros_like(cloth); np.add.at(mean, a[:, 0], cloth[a[:, 1]])
        cloth = np.where(soft, 0.5 * cloth + 0.5 * mean / near, cloth)
    cloth += sn * (ease + 0.006 * soft[:, 0])[:, None]
    mat = np.where(top | hem, TOP, np.where(leg | (~arm & (v[:, 1] <= waist)), BOTTOM, SKIN))
    if look.get('bare'): mat = np.where(leg & ~hem, SKIN, mat)
    # The top is its own piece with a straight hem; the rest sits just inside it.
    shirt = top | hem
    is_top = shirt[suit].all(1) | (shirt[suit].any(1) & (~arm[suit]).all(1) & (v[suit][:, :, 1].mean(1) < waist))
    edge = waist - look['hem']
    upper = cloth.copy()
    upper[:, 1] = np.where(~arm, np.maximum(upper[:, 1], edge), upper[:, 1])
    if look.get('straps'):
        is_top |= shirt[suit].any(1) & (~arm[suit]).all(1)
        upper[:, 1] = np.where(~arm, np.minimum(upper[:, 1], neckline), upper[:, 1])
    parts.append((upper, suit[is_top], WEIGHT, np.full(len(v), TOP), sn))
    under = np.where(leg | (~arm & (v[:, 1] <= waist + 0.12)), SKIN if look.get('bare') else BOTTOM, SKIN)
    under = np.where(leg & (v[:, 1] < 0.075), SHOES, under)
    # Trousers carry on up under the shirt, slightly slimmer, so no gap shows when it moves.
    tucked = (~arm[suit]).all(1) & (v[suit][:, :, 1].mean(1) < max(waist, edge) + 0.07)
    inner = cloth - sn * np.where(shirt & ~arm, 0.009, 0)[:, None]
    parts.append((inner, suit[~is_top | tucked], WEIGHT, under, sn))

    # Head, hands and feet from the body itself.
    keep = np.isin(name, ['head', 'neck', 'handL', 'handR', 'footL', 'footR'])
    ends = body[keep[body].any(1)]
    skin = v.copy()
    foot = np.isin(name, ['footL', 'footR'])
    skin += n * np.where(foot, 0.012, 0)[:, None]
    head = J['head']; crown = v[np.unique(body)][:, 1].max()
    # Hair grows from the scalp: everything on the head above a sloping hairline.
    h = v - head
    line = 0.115 - 0.75 * np.clip(-h[:, 2] + 0.03, -0.04, 0.17) if look['hair'] not in ('short', 'fade') else 0.115 - 0.52 * np.clip(-h[:, 2] + 0.03, -0.04, 0.17)
    ear = (np.abs(h[:, 0]) > 0.071) & (h[:, 2] > -0.03)
    scalp = (name == 'head') & (h[:, 1] > line) & ~(ear & (h[:, 1] < 0.09))
    thick = {'fade': 0.006, 'short': 0.016, 'long': 0.022, 'pony': 0.012, 'bun': 0.014, 'curly': 0.04, 'afro': 0.03, 'braids': 0.012, 'locs': 0.02}[look['hair']]
    wob = 1 + (0.22 if look['hair'] == 'curly' else 0.1) * np.sin(h[:, 0] * 95) * np.sin(h[:, 1] * 80 + h[:, 2] * 70)
    skin += n * np.where(scalp, thick * wob, 0)[:, None]
    parts.append((skin, ends, WEIGHT, np.where(scalp, HAIR, np.where(foot, SHOES, SKIN))))

    def extra(ev, ef, bones, material):
        w = np.zeros((len(ev), len(BONES)))
        for b, amount in bones.items(): w[:, BONES.index(b)] = amount
        parts.append((ev, ef, w, np.full(len(ev), material)))

    back = v[scalp][:, 2].min()
    if look['hair'] == 'long':
        # A sheet of hair that wraps the back of the head and falls past the shoulders.
        rows, cols, ev, ef = 12, 13, [], []
        for r in range(rows):
            t = r / (rows - 1)
            y = head[1] + 0.13 - t * look['length']
            for c in range(cols):
                a = np.pi * (-0.08 + 1.16 * c / (cols - 1))
                wide = 0.094 + 0.028 * np.sin(min(t * 1.4, 1) * np.pi / 2) - 0.03 * max(0, t - 0.7)
                deep = 0.098 + 0.03 * t
                wave = 0.007 * np.sin(c * 2.1 + r * 0.8)
                ev.append([head[0] + np.cos(a) * (wide + wave), y + 0.012 * np.sin(c * 1.7) * t,
                           head[2] + 0.012 - np.sin(a) * (deep + wave) - 0.03 * t])
        for r in range(rows - 1):
            for c in range(cols - 1):
                a = r * cols + c
                ef += [[a, a + cols, a + 1], [a + 1, a + cols, a + cols + 1]]
        ev, ef = np.array(ev), np.array(ef)
        w = np.zeros((len(ev), len(BONES)))
        t = np.repeat(np.linspace(0, 1, rows), cols)
        w[:, BONES.index('head')] = 1 - 0.55 * np.clip(t * 1.5 - 0.5, 0, 1)
        w[:, BONES.index('chest')] = 1 - w[:, BONES.index('head')]
        parts.append((ev, ef, w, np.full(len(ev), HAIR)))
    if look['hair'] == 'afro':
        ev, ef, rows, cols = [], [], 11, 18
        for r in range(rows):
            for c in range(cols):
                p, a = np.pi * r / (rows - 1), 2 * np.pi * c / cols
                q = look['size'] * (1 + 0.035 * np.sin(5 * a + 3 * r) + 0.03 * np.sin(9 * a - 4 * r))
                ev.append([head[0] + q * np.sin(p) * np.cos(a), head[1] + 0.15 + q * 0.95 * np.cos(p),
                           head[2] - 0.028 + q * 0.92 * np.sin(p) * np.sin(a)])
        for r in range(rows - 1):
            for c in range(cols):
                a, b = r * cols + c, r * cols + (c + 1) % cols
                ef += [[a, b, a + cols], [b, b + cols, a + cols]]
        extra(np.array(ev), np.array(ef), {'head': 1}, HAIR)
    if look['hair'] in ('braids', 'locs'):
        count, fat = (20, 0.0105) if look['hair'] == 'braids' else (17, 0.0135)
        for k in range(count):
            a = np.pi * (-0.06 + 1.12 * (k + 0.5) / count)
            layer = k % 2
            t = np.linspace(0, 1, 7)
            reach = look['length'] * (1 - 0.1 * layer + 0.05 * np.sin(k * 2.3))
            out = 0.088 + 0.012 * layer + 0.03 * np.sqrt(t)
            pts = np.stack([head[0] + np.cos(a) * out * (1 - 0.1 * t), head[1] + 0.12 - reach * t,
                            head[2] + 0.005 - np.sin(a) * (out + 0.03 * t) - 0.035 * t], 1)
            ev, ef = tube(pts, np.full(7, fat) * (1 - 0.45 * t ** 4), 5)
            w = np.zeros((len(ev), len(BONES)))
            hold = np.repeat(1 - 0.6 * np.clip(t * 1.5 - 0.5, 0, 1), 5)
            w[:, BONES.index('head')] = hold; w[:, BONES.index('chest')] = 1 - hold
            parts.append((ev, ef, w, np.full(len(ev), HAIR)))
    if look.get('collar'):
        # A band around the neck: a shirt collar, or a halter.
        neck = v[(name == 'neck')]
        y0 = J['neck'][1] + look['collar']
        ring = neck[np.abs(neck[:, 1] - y0) < 0.02]
        cx, cz = ring[:, 0].mean(), (ring[:, 2].min() + ring[:, 2].max()) / 2
        rx, rz = np.ptp(ring[:, 0]) / 2 + 0.012, np.ptp(ring[:, 2]) / 2 + 0.012
        ev, ef = tube([(0, 0, 0), (0, look['stand'], 0)], [1.1, 1.0], 14)
        ev = np.stack([cx + ev[:, 0] * rx, y0 + ev[:, 1] + 0.012 * -ev[:, 2], cz + ev[:, 2] * rz], 1)
        extra(ev, np.concatenate([ef, ef[:, ::-1]]), {'neck': 0.6, 'chest': 0.4}, ACCENT if look.get('white') else TOP)
    if look.get('heels'):
        for s in 'LR':
            f = v[name == 'foot' + s]; f = f[f[:, 1] < 0.05]
            z = f[:, 2].min() + 0.025; x = f[f[:, 2] < z + 0.02][:, 0].mean()
            t = np.linspace(0, 1, 3)
            pts = np.stack([np.full(3, x), 0.02 - 0.085 * t, z + 0.031 * t], 1)
            extra(*tube(pts, np.array([0.02, 0.009, 0.007]), 5), {'foot' + s: 1}, SHOES)
    if look['hair'] == 'pony':
        t = np.linspace(0, 1, 9)
        pts = np.stack([np.zeros(9) + head[0], head[1] + 0.13 - 0.3 * t ** 1.3, back - 0.012 - 0.075 * np.sin(t * 2.4)], 1)
        extra(*tube(pts, 0.012 + 0.026 * np.sin(np.pi * np.clip(t * 0.85 + 0.12, 0, 1))), {'head': 1}, HAIR)
    if look['hair'] == 'bun':
        t = np.linspace(0, 1, 8)
        pts = np.stack([np.zeros(8) + head[0], crown - 0.02 + 0.085 * t, np.zeros(8) + back + 0.065], 1)
        extra(*tube(pts, 0.05 * np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0.01, 1)), 10), {'head': 1}, HAIR)
    if look.get('skirt'):
        sk = groups['helper-skirt']
        cut = J['shinL'][1] + look['skirt']
        sk = sk[v[sk][:, :, 1].max(1) > cut]
        sv = v + normals(v, sk) * (0.007 + 0.006 * np.clip((waist - v[:, 1]) / 0.1, 0, 1))[:, None]
        sv[:, 1] = np.maximum(sv[:, 1], cut)  # a straight hem
        flare = 1 + look.get('flare', 0.22) * np.clip((waist - v[:, 1]) / 0.45, 0, 1)
        sv[:, 0] *= flare; sv[:, 2] = (sv[:, 2] - joints[0][2]) * flare + joints[0][2]
        w = np.zeros((len(v), len(BONES)))
        drop = np.clip((waist - v[:, 1]) / 0.45, 0, 1) * 0.55
        side = np.clip(0.5 + v[:, 0] / 0.16, 0, 1)
        w[:, BONES.index('hips')] = 1 - drop
        w[:, BONES.index('thighL')] = drop * side
        w[:, BONES.index('thighR')] = drop * (1 - side)
        parts.append((sv, sk, w, np.full(len(v), TOP if look.get('dress') else BOTTOM), normals(v, sk)))

    # Simplify each part on its own, then join.
    total = sum(len(p[1]) for p in parts)
    share = [len(p[1]) for p in parts]
    out_v, out_f, out_w, out_m, out_n, at = [], [], [], [], [], 0
    for (pv, pf, pw, pm, *given), count in zip(parts, share):
        used, inv = np.unique(pf, return_inverse=True)
        pv, pw, pm, pf = pv[used], pw[used], pm[used], inv.reshape(-1, 3)
        # Straightened hems have folded-over triangles, so clothes bring their own normals.
        pn = given[0][used] if given else normals(pv, pf)  # from the full-detail surface, so the simple one shades like it
        want = max(220, int(TRIS * 1.0 * len(pf) / total)) if len(pf) > 1500 else len(pf)
        if len(pf) > want:
            sv, sf = fast_simplification.simplify(pv.astype(np.float32), pf.astype(np.int32), 1 - want / len(pf), agg=4)
            near = cKDTree(pv).query(sv)[1]
            pv, pf, pw, pm, pn = sv.astype(float), sf, pw[near], pm[near], pn[near]
        out_v.append(pv); out_f.append(pf + at); out_w.append(pw); out_m.append(pm); out_n.append(pn); at += len(pv)
    V, F, W, M = np.concatenate(out_v), np.concatenate(out_f), np.concatenate(out_w), np.concatenate(out_m)
    N = np.concatenate(out_n)
    shade = occlusion(V, N, F)
    size = look['height'] / crown
    V = V * size; joints = joints * size
    order = np.argsort(-W, axis=1)[:, :3]
    w3 = np.take_along_axis(W, order, 1); w3 /= np.maximum(w3.sum(1, keepdims=True), 1e-9)
    print(f'{sex} {look["hair"]}: {len(V)} vertices, {len(F)} triangles, {V[:,1].max():.2f} m')
    return V, N, F, order, w3, M, joints, shade

DRESS = dict(sleeve=0, straps=1, shirt=0.004, trouser=0.002, hem=0.1, bare=1, dress=1, heels=1)
PEOPLE = [
    # Women
    ('female', 'average', 'average', 0.1, 'african', DRESS | dict(height=1.7, hair='braids', length=0.62, skirt=0.16, flare=-0.02, back=0.05)),
    ('female', 'average', 'average', 0.1, 'african', DRESS | dict(height=1.73, hair='afro', size=0.165, skirt=0.13, flare=0.3, back=0.2, collar=-0.005, stand=0.018)),
    ('female', 'average', 'max', -0.1, 'african', DRESS | dict(height=1.65, hair='bun', skirt=0.1, flare=0.0, back=0.0)),
    ('female', 'average', 'min', 0.1, 'caucasian', DRESS | dict(height=1.69, hair='long', length=0.44, skirt=0.17, flare=0.34, back=0.12)),
    ('female', 'average', 'min', 0.1, 'asian', DRESS | dict(height=1.66, hair='pony', skirt=-0.16, flare=-0.04, back=0.24)),
    ('female', 'average', 'average', 0.1, 'caucasian', dict(height=1.68, hair='long', length=0.56, sleeve=0, straps=1, back=0.04, shirt=0.005, trouser=0.024, hem=-0.02, heels=1)),
    # Men
    ('male', 'average', 'average', 0.1, 'african', dict(height=1.82, hair='fade', sleeve=1.35, shirt=0.011, trouser=0.013, hem=-0.005, collar=-0.01, stand=0.035)),
    ('male', 'average', 'average', 0.1, 'african', dict(height=1.85, hair='locs', length=0.36, sleeve=1.93, shirt=0.022, trouser=0.013, hem=0.25, collar=0.0, stand=0.035, white=1)),
    ('male', 'max', 'average', 0.1, 'african', dict(height=1.8, hair='afro', size=0.145, sleeve=0.7, shirt=0.009, trouser=0.014, hem=0.06, collar=-0.012, stand=0.026)),
    ('male', 'average', 'average', 0.1, 'caucasian', dict(height=1.81, hair='short', sleeve=1.93, shirt=0.021, trouser=0.013, hem=0.25, collar=0.0, stand=0.035, white=1)),
    ('male', 'average', 'min', 0.1, 'asian', dict(height=1.75, hair='curly', sleeve=1.93, shirt=0.012, trouser=0.015, hem=0.0, collar=-0.01, stand=0.035)),
    ('male', 'average', 'average', 0.0, 'caucasian', dict(height=1.78, hair='curly', sleeve=0.75, shirt=0.017, trouser=0.014, hem=0.14, collar=-0.012, stand=0.026)),
]

blob = struct.pack('<4sII', b'CLUB', len(PEOPLE), len(BONES))
for p in PEOPLE:
    V, N, F, B, W, M, J, A = person(*p)
    blob += struct.pack('<II', len(V), len(F) * 3)
    blob += J.astype('<f4').tobytes()
    blob += np.round(V / 2.5 * 32767).astype('<i2').tobytes()  # metres / 2.5
    if len(V) % 2: blob += b'\0\0'
    blob += np.concatenate([np.round(N * 127).astype('i1').view('u1'), M.astype('u1')[:, None]], 1).tobytes()
    blob += np.concatenate([B.astype('u1'), np.zeros((len(B), 1), 'u1')], 1).tobytes()
    blob += np.concatenate([np.round(W * 255).astype('u1'), np.round(A * 255).astype('u1')[:, None]], 1).tobytes()
    blob += F.astype('<u2').tobytes()
    if F.size % 2: blob += b'\0\0'
OUT.write_bytes(blob)
print(f'{OUT.name}: {len(blob) / 1024:.0f} KB')
