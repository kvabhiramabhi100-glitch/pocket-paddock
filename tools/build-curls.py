"""Paints the tiling wool texture: a few hundred locks, each a bundle of crimped fibres that curls in on itself.
Writes public/assets/textures/curls.webp (R height, G shade between locks, B fibre tone). Needs numpy, scipy and Pillow."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
N, R = 1024, np.random.default_rng(7)
height, tone = np.zeros(N * N, np.float32), np.full(N * N, .5, np.float32)
# Evenly spread lock centres on a torus: best of several random candidates.
P = [R.random(2)]
while len(P) < 860:
    c = R.random((14, 2)); d = np.abs(c[:, None] - np.array(P)[None]); d = np.minimum(d, 1 - d); P.append(c[np.argmax((d ** 2).sum(2).min(1))])
off = np.array([(x, y) for x in range(-3, 4) for y in range(-3, 4)], np.float32)
for px, py in P:
    size, hand, a0, top = N * R.uniform(.018, .044), R.choice([-1, 1]), R.random() * 6.28, R.uniform(.62, 1.); turns = R.uniform(.5, 1.5)
    for k in range(17):
        s = np.linspace(0, 1, 110); lane = (k - 8) / 8 + R.normal() * .05                      # place of this fibre across the bundle
        rad = size * (1.15 - 1.02 * s) + lane * size * .30 * (1 - .55 * s); ang = a0 + hand * s * turns * 6.28 + R.normal() * .05
        rad += np.sin(s * 46 + a0 + lane) * size * .022                                         # crimp
        x, y = px * N + rad * np.cos(ang), py * N + rad * np.sin(ang)
        h = top * (.34 + .66 * s ** .8) * (1 - .34 * lane ** 2) + R.normal() * .035; w = R.uniform(1.5, 2.4); t = np.clip(.5 + R.normal() * .2, 0, 1)
        qx, qy = np.floor(x)[:, None] + off[:, 0], np.floor(y)[:, None] + off[:, 1]; d2 = ((qx - x[:, None]) ** 2 + (qy - y[:, None]) ** 2) / w ** 2; ok = d2 < 1
        idx = ((qy.astype(int) % N) * N + qx.astype(int) % N)[ok]; v = (h[:, None] - .12 * d2)[ok].astype(np.float32)
        np.maximum.at(height, idx, v); hit = height[idx] <= v + 1e-6; tone[idx[hit]] = t
# Loose fibres wander over the top and break up the pattern.
for _ in range(1900):
    n = 130; a = R.random() * 6.28 + np.cumsum(R.normal(0, .06, n)) + np.sin(np.arange(n) * R.uniform(.1, .3)) * .6; x, y = R.random() * N + np.cumsum(np.cos(a)) * .9, R.random() * N + np.cumsum(np.sin(a)) * .9; w = R.uniform(1., 1.6); t = R.uniform(.5, 1)
    qx, qy = np.floor(x)[:, None] + off[:, 0], np.floor(y)[:, None] + off[:, 1]; ok = ((qx - x[:, None]) ** 2 + (qy - y[:, None]) ** 2) < w * w; idx = ((qy.astype(int) % N) * N + qx.astype(int) % N)[ok]
    height[idx] = np.minimum(height[idx] + .13, 1); tone[idx] = t
H, T = height.reshape(N, N), tone.reshape(N, N); H = gaussian_filter(np.clip(H, .06, 1), .6, mode='wrap')
shade = np.clip(.62 + (H - gaussian_filter(H, 14, mode='wrap')) * 1.5, 0, 1)
out = Path(__file__).resolve().parents[1] / 'public/assets/textures/curls.webp'
Image.fromarray((np.dstack([H, shade, gaussian_filter(T, .5, mode='wrap')]) * 255 + .5).astype(np.uint8)).save(out, quality=88, method=6); print(out.stat().st_size // 1024, 'KB')
