"""Turn finished renders into what the page loads: a JPEG, a packed depth map and the cameras.

python pack-rooms.py COLOUR_FOLDER DEPTH_FOLDER [SHARPER_COLOUR_FOLDER]
"""
import glob, json, os, sys, numpy as np
from PIL import Image

colour, depth, sharper = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'rooms')
cams = json.load(open(here + '/cams.json')) if os.path.exists(here + '/cams.json') else {}

def source(name):
    for folder in (sharper, colour):
        if folder and os.path.exists(f'{folder}/{name}_d.png'): return f'{folder}/{name}'
    return None

for f in sorted(glob.glob(colour + '/*_[wt]*.json')):
    n = os.path.basename(f)[:-5]; src = source(n); cams[n] = json.load(open(f))
    if n.startswith('ped'):  # the scanner: cropped, on a clear ground
        im = Image.open(src + '.png').convert('RGBA'); b = im.getchannel('A').getbbox(); W, H = im.size
        cams[n]['box'] = [b[0] / W, b[1] / H, b[2] / W, b[3] / H]; im.crop(b).save(f'{here}/{n}.webp', quality=92); continue
    Image.open(src + '.png').convert('RGB').save(f'{here}/{n}.jpg', quality=86, optimize=True, progressive=True)
    if not os.path.exists(f'{depth}/{n}_d.png'): continue
    d = np.array(Image.open(f'{depth}/{n}_d.png')).astype(float) / 65535
    z = np.where(d > 1 / 150, 1 / np.maximum(d, 1e-6), 150.)
    k = (np.clip(np.log(z / .4) / 6, 0, 1) * 65535).round().astype(int)
    o = np.zeros((*k.shape, 3), 'uint8'); o[..., 0] = k >> 8; o[..., 1] = k & 255
    Image.fromarray(o).save(f'{here}/{n}_d.png', optimize=True)
json.dump(cams, open(here + '/cams.json', 'w'))
