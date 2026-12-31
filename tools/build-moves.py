"""
Builds src/moves.bin: short looping dances taken from recordings of real people.

Source: the Carnegie Mellon motion capture database (mocap.cs.cmu.edu), free for any use.
  git clone --depth 1 https://github.com/sfd158/cmu-mocap.git
  pip install numpy scipy
  python tools/build-moves.py path/to/cmu-mocap

Each clip is searched for a stretch that stays on the spot and ends where it began, then
stretched to fit exactly eight beats. You only need this to change which moves are used.
"""
import re, struct, sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp
from scipy.ndimage import gaussian_filter1d

FPS, FRAMES, BEATS = 30, 96, 8
SONG = 8 * 60 / 109  # seconds that eight beats last on the site

def load(path):
    text = Path(path).read_text()
    head, motion = text.split('MOTION')
    names, parents, offsets, channels, stack = [], [], [], [], []
    for line in head.splitlines():
        p = line.split()
        if not p: continue
        if p[0] in ('ROOT', 'JOINT'): names.append(p[1]); parents.append(stack[-1] if stack else -1); stack.append(len(names) - 1); offsets.append(None); channels.append([])
        elif p[0] == 'End': names.append('end'); parents.append(stack[-1]); stack.append(len(names) - 1); offsets.append(None); channels.append([])
        elif p[0] == 'OFFSET': offsets[stack[-1]] = [float(x) for x in p[1:]]
        elif p[0] == 'CHANNELS': channels[stack[-1]] = p[2:]
        elif p[0] == '}': stack.pop()
    rows = np.array([[float(x) for x in l.split()] for l in motion.strip().splitlines()[2:]])
    rows = rows[1:][::120 // FPS]  # the first row is a calibration pose
    n = len(rows); pos = np.zeros((n, len(names), 3)); rot = [None] * len(names); at = 0
    for j, ch in enumerate(channels):
        local = np.tile(offsets[j], (n, 1)).astype(float); order, angles = '', []
        for c in ch:
            if c.endswith('position'): local[:, 'XYZ'.index(c[0])] = rows[:, at]
            else: order += c[0]; angles.append(rows[:, at])
            at += 1
        r = R.from_euler(order, np.stack(angles, 1), degrees=True) if order else R.identity(n)
        if parents[j] < 0: pos[:, j], rot[j] = local, r
        else: pos[:, j] = pos[:, parents[j]] + rot[parents[j]].apply(local); rot[j] = rot[parents[j]] * r
    ix = {k: i for i, k in enumerate(names) if k != 'end'}
    return pos, rot, ix

def facing(rot, ix):
    f = rot[ix['Hips']].apply([0, 0, 1]); return np.unwrap(np.arctan2(f[:, 0], f[:, 2]))

KEY = ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftLeg', 'LeftFoot', 'RightLeg', 'RightFoot', 'Head', 'Spine1']

def windows(path, low=0.78, high=1.3, most_travel=1.7, most_spin=1.7):
    """Every good loop in a clip: (score, start, length)."""
    pos, rot, ix = load(path); n = len(pos)
    leg = np.linalg.norm(pos[0, ix['LeftUpLeg']] - pos[0, ix['LeftLeg']]) + np.linalg.norm(pos[0, ix['LeftLeg']] - pos[0, ix['LeftFoot']])
    hips = pos[:, ix['Hips']] / leg; yaw = facing(rot, ix)
    p = (pos[:, [ix[k] for k in KEY]] / leg) - hips[:, None]
    turn = R.from_euler('y', -yaw[:, None])
    local = np.stack([turn.apply(p[:, k]) for k in range(len(KEY))], 1)
    speed = gaussian_filter1d(np.gradient(local, axis=0) * FPS, 1.5, axis=0)
    out = []
    for L in range(int(SONG * low * FPS), int(SONG * high * FPS) + 1, 2):
        for s in range(0, n - L - 1, 4):
            e = s + L
            join = np.linalg.norm(local[s] - local[e], axis=1).mean() + 0.12 * np.linalg.norm(speed[s] - speed[e], axis=1).mean()
            w = hips[s:e]; travel = np.ptp(w[:, 0]) + np.ptp(w[:, 2]); drift = np.linalg.norm((w[-1] - w[0])[[0, 2]])
            spin = np.ptp(yaw[s:e]); dip = np.ptp(w[:, 1])
            energy = np.linalg.norm(speed[s:e], axis=2).mean()
            if travel > most_travel or spin > most_spin or dip > 0.4 or energy < 0.45: continue
            stretch = abs(np.log(L / FPS / SONG))
            out.append((join + 0.35 * drift + 0.12 * travel + 0.12 * spin + 0.35 * stretch - 0.10 * min(energy, 2), s, L, energy, travel, spin))
    return sorted(out)


SOLO = ['15_04', '15_05', '60_07', '60_15', '60_05', '61_11', '61_03']  # relaxed grooves and side steps
PAIRS = [('60_%02d' % k, '61_%02d' % k) for k in range(1, 16)]  # the two halves of a salsa couple

def legs(pos, ix):
    return sum(np.linalg.norm(pos[0, ix[a]] - pos[0, ix[b]]) for a, b in (('LeftUpLeg', 'LeftLeg'), ('LeftLeg', 'LeftFoot')))

def busy(path, s, L):
    """Someone has to be moving in every quarter of the loop."""
    pos, rot, ix = load(path); p = pos[:, [ix[k] for k in KEY]] / legs(pos, ix)
    v = np.linalg.norm(gaussian_filter1d(np.gradient(p, axis=0) * FPS, 1.5, axis=0), axis=2).mean(1)[s:s + L]
    return min(q.mean() for q in np.array_split(v, 4)) > 0.42

def loop(path, s, L, yaw0=None, centre=None):
    """One loop as FRAMES rows of 47 numbers, measured in leg lengths and facing forwards."""
    pos, rot, ix = load(path); leg = legs(pos, ix); pos = pos / leg
    floor = np.percentile(pos[:, [ix['LeftFoot'], ix['RightFoot']], 1], 3)
    yaw = facing(rot, ix)
    yaw0 = yaw[s:s + L].mean() if yaw0 is None else yaw0
    centre = pos[s:s + L, ix['Hips']].mean(0) if centre is None else centre
    turn = R.from_euler('y', -yaw0)
    stand = pos[0, ix['Hips'], 1]
    def sample(t):
        t = np.clip(t, 0, len(pos) - 1.001); a = t.astype(int); f = (t - a)[:, None]
        P = lambda k: turn.apply(pos[a, ix[k]] * (1 - f) + pos[a + 1, ix[k]] * f - [centre[0], 0, centre[2]])
        G = lambda k: turn * rot[ix[k]][a]
        hips, chest, head = G('Hips'), G('Spine1'), G('Head')
        h = P('Hips'); h[:, 1] -= stand
        unit = lambda v: v / np.linalg.norm(v, axis=1, keepdims=True)
        cols = [h, hips.as_quat(), (hips.inv() * chest).as_quat(), (chest.inv() * head).as_quat()]
        for S in ('Left', 'Right'):
            flip = np.array([1 if S == 'Left' else -1, 1, 1])
            cols += [unit(chest.inv().apply(P(S + 'ForeArm') - P(S + 'Arm'))) * flip, unit(chest.inv().apply(P(S + 'Hand') - P(S + 'ForeArm'))) * flip]
        for S in ('Left', 'Right'):
            foot = P(S + 'Foot'); foot[:, 1] -= floor
            mid = (P(S + 'UpLeg') + P(S + 'Foot')) / 2
            cols += [foot, unit(P(S + 'Leg') - mid + turn.apply(np.tile([0, 0, 0.0], (len(t), 1))) + hips.apply(np.tile([0, 0, 0.05], (len(t), 1)))), G(S + 'Foot').as_quat()]
        return cols
    t = s + np.arange(FRAMES) / FRAMES * L
    now, before = sample(t), sample(t - L)
    w = np.clip((np.arange(FRAMES) / FRAMES - 0.84) / 0.16, 0, 1); w = (w * w * (3 - 2 * w))[:, None]
    out = []
    for a, b in zip(now, before):
        if a.shape[1] == 4: b = b * np.sign((a * b).sum(1, keepdims=True) + 1e-9)
        c = a * (1 - w) + b * w
        if a.shape[1] == 4:
            c /= np.linalg.norm(c, axis=1, keepdims=True)
            for k in range(1, len(c)): c[k] *= 1 if c[k] @ c[k - 1] >= 0 else -1
        out.append(c)
    return np.concatenate(out, 1)

def on_beat(*people):
    """Slide the loop so that feet land on the beat."""
    feet = sum(np.linalg.norm(np.diff(np.concatenate([p[:, 27:30], p[:, 37:40]], 1), axis=0, append=0), axis=1) * 0 +
               np.linalg.norm(np.roll(p[:, 27:30], -1, 0) - p[:, 27:30], axis=1) + np.linalg.norm(np.roll(p[:, 37:40], -1, 0) - p[:, 37:40], axis=1) for p in people)
    step = FRAMES // BEATS
    best = min(range(step), key=lambda k: feet[k::step].sum())
    return [np.roll(p, -best, 0) for p in people]

if __name__ == '__main__':
    root = Path(sys.argv[1]); clip = lambda n: next(root.glob(f'data/*/{n}.bvh'))
    moves = []
    for n in SOLO:
        pick = next(((s, L, sc) for sc, s, L, *_ in windows(clip(n)) if s > 45 and busy(clip(n), s, L)), None)
        if not pick: print(n, 'skipped'); continue
        moves += on_beat(loop(clip(n), pick[0], pick[1])); print(n, 'start %d length %d score %.2f' % pick)
    best = None
    for a, b in PAIRS:
        wa = {(s, L): sc for sc, s, L, *_ in windows(clip(a), 0.75, 1.35, 2.4, 2.6)}; wb = {(s, L): sc for sc, s, L, *_ in windows(clip(b), 0.75, 1.35, 2.4, 2.6)}
        for k in wa.keys() & wb.keys():
            sc = wa[k] + wb[k]
            if k[0] > 45 and (best is None or sc < best[0]) and busy(clip(a), *k) and busy(clip(b), *k): best = (sc, a, b, *k)
    print('pair', best)
    _, a, b, s, L = best
    pa, _, ia = load(clip(a)); pb, _, ib = load(clip(b))
    ha, hb = pa[s:s + L, ia['Hips']].mean(0), pb[s:s + L, ib['Hips']].mean(0)
    print('apart', np.linalg.norm((ha - hb)[[0, 2]]) / legs(pa, ia))
    mid = (ha + hb) / 2; ang = np.arctan2(hb[0] - ha[0], hb[2] - ha[2])
    moves += on_beat(loop(clip(a), s, L, ang, mid / legs(pa, ia)), loop(clip(b), s, L, ang, mid / legs(pb, ib)))
    data = np.stack(moves); assert data.shape[1:] == (FRAMES, 47), data.shape
    out = Path(__file__).resolve().parent.parent / 'src' / 'moves.bin'
    out.write_bytes(struct.pack('<4sI', b'MOVE', len(moves)) + np.round(np.clip(data / 4, -1, 1) * 32767).astype('<i2').tobytes())
    print(out.name, len(moves), 'moves', out.stat().st_size // 1024, 'KB')
