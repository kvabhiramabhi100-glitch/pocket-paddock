"""Packs the CC0 originals in raw/ into the web-sized textures the game loads. Needs Pillow and numpy."""
import numpy as np
from pathlib import Path
from PIL import Image

OUT = Path('public/assets/textures'); OUT.mkdir(parents=True, exist_ok=True)

# name -> (source, colour size, normal size, arm size)
SETS = {'mud': ('brown_mud', 512, 512, 256), 'planks': ('weathered_planks', 1024, 1024, 512),
        'roof': ('corrugated_iron_02', 512, 512, 512), 'wood': ('rough_wood', 512, 512, 256), 'stone': ('stacked_stone_wall', 512, 512, 256),
        'straw': ('withered_grass', 512, 512, 256)}
for name, (src, c, n, a) in SETS.items():
    for kind, size, q in (('diff', c, 80), ('nor_gl', n, 84), ('arm', a, 74)):
        im = Image.open(f'raw/{src}/1k/{src}_{kind}_1k.jpg').convert('RGB').resize((size, size), Image.LANCZOS)
        im.save(OUT / f'{name}_{kind.split("_")[0]}.webp', quality=q, method=6)

# Bark atlas: trunk on the left half, branches on the right (tools/build-tree.mjs writes matching UVs).
for kind, q in (('diff', 80), ('nor_gl', 82)):
    at = Image.new('RGB', (1024, 512))
    for i, part in enumerate(('', '_branch')):
        at.paste(Image.open(f'raw/tree_small_02/1k/textures/tree_small_02{part}_{kind}_1k.jpg').convert('RGB').resize((512, 512), Image.LANCZOS), (i * 512, 0))
    at.save(OUT / f'bark_{kind.split("_")[0]}.webp', quality=q, method=6)

def card(src, dst, k, q):
    """Alpha-weighted downsample, then bleed colour outwards so mip levels never pick up black fringes."""
    a = np.asarray(Image.open(src).convert('RGBA')).astype(np.float32) / 255
    h, w = a.shape[0] // k, a.shape[1] // k
    a[..., :3] *= a[..., 3:]
    a = a[:h * k, :w * k].reshape(h, k, w, k, 4).mean((1, 3))
    pyr = [a]
    while min(pyr[-1].shape[:2]) > 1:
        p = pyr[-1]; pyr.append(p.reshape(p.shape[0] // 2, 2, p.shape[1] // 2, 2, 4).mean((1, 3)))
    fill = pyr[-1][..., :3] / np.maximum(pyr[-1][..., 3:], 1e-4)
    for p in reversed(pyr[:-1]):
        fill = fill.repeat(2, 0).repeat(2, 1); al = np.clip(p[..., 3:] * 1.0, 0, 1)
        fill = np.where(al > 1e-3, p[..., :3] / np.maximum(p[..., 3:], 1e-4) * al + fill * (1 - al), fill)
    out = np.dstack([fill, a[..., 3]])
    Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / dst, quality=q, method=6, exact=True)
card('raw/bake/leaves.png', 'leaves.webp', 4, 82)
