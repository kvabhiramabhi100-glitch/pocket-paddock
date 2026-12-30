"""Sculpts, rigs and animates the sheep, then writes public/assets/models/sheep.glb.

A Suffolk ewe described as a signed distance field. Axes: x left, y up, z forward, metres.
Two skinned meshes share one skeleton:
  body    the shorn animal: short wool on the trunk, dark hair on face and legs
  fleece  one connected sheet, opening along the belly; each vertex also knows its root on the skin (_ROOT)
Needs numpy, scikit-image and fast-simplification.
"""
import json, struct, sys
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification

V = lambda *a: np.array(a, np.float64)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
rng = np.random.default_rng(5)

# ------------------------------------------------------------------ distance field pieces
def cone(p, a, b, ra, rb):
    """Capsule whose radius eases from ra to rb."""
    ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)
def ell(p, c, r, R=None):
    q = p - c
    if R is not None: q = q @ R
    r = np.asarray(r); k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def interp(z, zs, vs):
    """Smooth (Catmull-Rom) profile lookup."""
    zs, vs = np.asarray(zs, float), np.asarray(vs, float); m = np.gradient(vs, zs); i = np.clip(np.searchsorted(zs, z) - 1, 0, len(zs) - 2)
    h = zs[i + 1] - zs[i]; t = np.clip((z - zs[i]) / h, 0, 1)
    return (2*t**3-3*t**2+1)*vs[i] + (t**3-2*t**2+t)*h*m[i] + (-2*t**3+3*t**2)*vs[i+1] + (t**3-t**2)*h*m[i+1]

# ------------------------------------------------------------------ joints (left side has +x)
J = {
    'root': (None, V(0, 0, 0)), 'pelvis': ('root', V(0, .62, -.30)), 'spine1': ('pelvis', V(0, .63, -.12)), 'spine2': ('spine1', V(0, .63, .08)),
    'chest': ('spine2', V(0, .62, .25)), 'neck1': ('chest', V(0, .665, .36)), 'neck2': ('neck1', V(0, .785, .525)), 'head': ('neck2', V(0, .880, .665)),
    'jaw': ('head', V(0, .820, .735)), 'tail': ('pelvis', V(0, .67, -.525)),
}
for s, n in ((1, 'L'), (-1, 'R')):
    J['ear' + n] = ('head', V(s * .066, .907, .672))
    J['fore' + n] = ('chest', V(s * .095, .58, .30)); J['elbow' + n] = ('fore' + n, V(s * .10, .425, .245)); J['knee' + n] = ('elbow' + n, V(s * .095, .25, .272)); J['foot' + n] = ('knee' + n, V(s * .095, .085, .265))
    J['hind' + n] = ('pelvis', V(s * .085, .585, -.315)); J['stifle' + n] = ('hind' + n, V(s * .115, .435, -.215)); J['hock' + n] = ('stifle' + n, V(s * .10, .285, -.415)); J['heel' + n] = ('hock' + n, V(s * .10, .09, -.392))
NAMES = list(J); ID = {n: i for i, n in enumerate(NAMES)}; P = {n: J[n][1] for n in NAMES}

# ------------------------------------------------------------------ the shorn body
TZ  = [-.53, -.50, -.43, -.30, -.12, .08, .25, .36, .43, .475]
TOP = [.615, .685, .742, .757, .742, .738, .752, .735, .675, .60]
BOT = [.565, .490, .425, .405, .372, .352, .358, .392, .445, .53]
WID = [.012, .080, .130, .152, .172, .176, .150, .122, .082, .012]
# Round outline after Woolgathering's sheep (MIT, Charlsy Yang): merged spheres (y, z, radius) and a neck that narrows to the face.
PUFF = ((.625, -.36, .262), (.615, -.05, .285), (.622, .235, .262), (.70, -.15, .215), (.705, .145, .212)); WOOL = .052      # WOOL: depth of the fleece
def puff(p, inset=0):
    d = 9.
    for y, z, r in PUFF: d = smin(d, np.linalg.norm(p - V(0, y, z), axis=1) - r, .20)
    return smin(d, cone(p, V(0, .735, .43), V(0, .850, .610), .172, .122), .12) + inset
def torso(p):
    # The animal fills its fleece, so the wool is a solid layer and a cut never opens onto empty space.
    return smin(spine_torso(p), puff(p, WOOL) + .10 * sm(.36, .52, p[:, 2]), .05)
def spine_torso(p):
    z = np.clip(p[:, 2], TZ[0], TZ[-1]); t, b, w = interp(z, TZ, TOP), interp(z, TZ, BOT), np.maximum(interp(z, TZ, WID), .008)
    h = np.maximum((t - b) / 2, .008); y = (p[:, 1] - (t + b) / 2) / h; x = p[:, 0] / (w * (1 + .10 * np.clip(-y, -1, 1)))
    k = (np.abs(x) ** 2.25 + np.abs(y) ** 2.25) ** (1 / 2.25)
    return np.hypot((k - 1) * np.minimum(w, h) * .92, np.maximum(np.abs(p[:, 2] - z), 0)) * np.sign(k - 1 + 1e-9 + (np.abs(p[:, 2] - z) > 1e-6) * 9)
def neck(p):
    q = p * V(1.16, 1, 1)                                     # a sheep's neck is deeper than it is wide
    d = cone(q, V(0, .635, .30), V(0, .765, .485), .135, .105); return smin(d, cone(q, V(0, .765, .485), V(0, .880, .655), .105, .083), .05)

HA = np.radians(40); AX, UP = V(0, -np.sin(HA), np.cos(HA)), V(0, np.cos(HA), np.sin(HA)); H0 = V(0, .897, .680); HS = 1.28     # head scale
hp = lambda x, s, n: V(x, 0, 0) + H0 + AX * s + UP * n        # head space: sideways, along the face, above it
HR = np.stack([V(1, 0, 0), UP, AX], 1)
EYE = lambda s: hp(s * .0425, .098, -.003)
def head(p): return HS * head1(H0 + (p - H0) / HS)
def head1(p):
    q = p.copy(); q[:, 0] = np.abs(q[:, 0])
    d = ell(q, hp(0, .050, -.020), (.058, .056, .078), HR)                                     # cranium
    d = smin(d, ell(q, hp(0, -.010, .030), (.042, .034, .030), HR), .030)                      # woolly topknot
    d = smin(d, cone(q, hp(0, .070, -.014), hp(0, .165, -.017), .048, .0365), .03)             # bridge, slightly Roman
    d = smin(d, cone(q, hp(0, .165, -.017), hp(0, .238, -.032), .0365, .0285), .02)
    d = smin(d, ell(q, hp(.030, .085, -.062), (.026, .044, .056), HR), .03)                    # cheek
    d = smin(d, cone(q, hp(0, .090, -.078), hp(0, .222, -.063), .030, .0205), .025)            # lower jaw
    d = smin(d, ell(q, hp(.013, .246, -.036), (.0205, .0235, .024), HR), .014)                 # muzzle and lips
    d = smin(d, ell(q, hp(0, .238, -.066), (.020, .014, .021), HR), .010)                      # chin
    d = smin(d, ell(q, hp(.040, .092, .006), (.0150, .015, .024), HR), .018)                   # brow over the eye
    d = smax(d, -ell(q, hp(.054, .147, -.030), (.012, .017, .042), HR), .02)                   # hollow in front of the cheek
    d = smax(d, -ell(q, hp(.062, .098, -.004), (.0200, .0112, .0140), HR), .003)               # opening between the lids
    d = smax(d, -cone(q, hp(.0125, .262, -.0225), hp(.0205, .250, -.0145), .0042, .0028), .004)   # nostril
    d = smax(d, -cone(q, hp(.036, .196, -.0545), hp(.026, .252, -.0525), .0022, .0026), .004)  # mouth line
    d = smax(d, -cone(q, hp(0, .272, -.030), hp(0, .272, -.052), .0022, .0022), .004)          # split lip
    return d

def claws(p, f, fwd):
    """Cloven hoof below the fetlock f."""
    x = np.abs(p[:, 0] - f[0]); q = np.stack([x, p[:, 1], p[:, 2]], 1); c = V(.0125, .030, f[2] + fwd)
    a = np.radians(24); R = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    d = ell(q, c, (.0125, .044, .027), R); return smax(smax(d, -p[:, 1], .004), -(x - .0016), .003)
def fore(p, s):
    a, e, k, f = (P[n + ('L' if s > 0 else 'R')] for n in ('fore', 'elbow', 'knee', 'foot'))
    up = smin(cone(p, a + V(0, .05, .005), e + V(0, .01, .01), .078, .050), ell(p, a + V(s * .012, -.05, .05), (.045, .06, .05)), .05)
    lo = smin(cone(p, e, k, .044, .0225), ell(p, k + V(0, .004, .004), (.0225, .034, .0245)), .02)
    lo = smin(lo, cone(p, k, f, .0185, .0160), .014); lo = smin(lo, ell(p, f + V(0, .002, -.003), (.0205, .024, .0225)), .014)
    lo = smin(lo, cone(p, f, f + V(0, -.045, .018), .0165, .0170), .010); return up, smin(lo, claws(p, f, .028), .007)
def hind(p, s):
    a, e, k, f = (P[n + ('L' if s > 0 else 'R')] for n in ('hind', 'stifle', 'hock', 'heel'))
    up = smin(cone(p, a + V(0, .02, -.02), e + V(-s * .012, .015, -.01), .108, .064), ell(p, a + V(s * .01, -.07, -.075), (.055, .10, .07)), .06)
    lo = smin(cone(p, e + V(0, 0, -.01), k + V(0, .012, .008), .054, .0225), cone(p, k + V(0, .045, -.018), k + V(0, .0, -.016), .0100, .0135), .022)
    lo = smin(lo, ell(p, k + V(0, 0, -.002), (.021, .030, .025)), .016)
    lo = smin(lo, cone(p, k, f, .0195, .0165), .014); lo = smin(lo, ell(p, f + V(0, .002, -.003), (.0205, .024, .0225)), .014)
    lo = smin(lo, cone(p, f, f + V(0, -.045, .018), .0165, .0170), .010); return up, smin(lo, claws(p, f, .028), .007)

def parts(p):
    o = {'torso': torso(p), 'neck': neck(p), 'tail': cone(p, V(0, .70, -.545), V(0, .55, -.610), .024, .014), 'head': head(p)}
    for s, n in ((1, 'L'), (-1, 'R')): o['fu' + n], o['fl' + n] = fore(p, s); o['hu' + n], o['hl' + n] = hind(p, s)
    return o
def trunk(o, k=.07):
    d = smin(o['torso'], o['neck'], .11)
    for n in 'LR': d = smin(smin(d, o['fu' + n], k), o['hu' + n], k)
    return d
def body(p):
    o = parts(p); d = smin(trunk(o), o['tail'], .03)
    for n in 'LR': d = smin(smin(d, o['fl' + n], .03), o['hl' + n], .03)
    return smin(d, o['head'], .035)

def batch(f, p, n=400000): return np.concatenate([f(p[i:i + n]) for i in range(0, len(p), n)])
def grad(f, p, e=.0015):
    g = np.stack([batch(f, p + d) - batch(f, p - d) for d in np.eye(3) * e], 1); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
def isosurface(f, lo, hi, h, target, passes=3):
    ax = [np.arange(a, b, h) for a, b in zip(lo, hi)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    d = batch(f, G.reshape(-1, 3)).reshape(G.shape[:3]).astype(np.float32); v, t, _, _ = marching_cubes(d, 0, spacing=(h,) * 3); v += lo
    v, t = fast_simplification.simplify(v.astype(np.float32), t[:, ::-1].astype(np.int32), target_count=target, agg=3); v = v.astype(np.float64)
    for _ in range(passes): v -= grad(f, v) * batch(f, v)[:, None] * .8
    return v, t

def ear(s):
    """Long, soft Suffolk ear: a cupped leaf, closed front and back."""
    L, base, out = .128, H0 + (hp(s * .046, .016, .012) - H0) * HS, V(s * .90, -.27, .04); out = out / np.linalg.norm(out)
    side = np.cross(out, V(0, .35, .94)); side /= np.linalg.norm(side); face = np.cross(side, out) * s; face /= np.linalg.norm(face)
    if face[2] < 0: face = -face
    nu, nv = 11, 7; vs, ts, inner = [], [], []
    for k in (0, 1):
        for i in range(nu):
            t = i / (nu - 1); w = .034 * np.sin(np.pi * min(1, .20 + .80 * t ** .85)) ** .75 + .0008
            for j in range(nv):
                a = j / (nv - 1) * 2 - 1; cup = .016 * (a * a) * (1 - .55 * t); th = (.0032 if k else -.0032) * (1 - a * a) ** .5
                c = base + out * (L * t - .012) + V(0, -.030 * t * t, .012 * t * t); vs.append(c + side * a * w + face * (cup + th)); inner.append(k * (1 - a * a))
    for k in (0, 1):
        o = k * nu * nv
        for i in range(nu - 1):
            for j in range(nv - 1):
                a, b, c, d = o + i * nv + j, o + i * nv + j + 1, o + (i + 1) * nv + j, o + (i + 1) * nv + j + 1; ts += [(a, b, c), (b, d, c)]
    vs, ts = np.array(vs), np.array(ts); n = np.zeros_like(vs); fn = np.cross(vs[ts[:, 1]] - vs[ts[:, 0]], vs[ts[:, 2]] - vs[ts[:, 0]])
    want = np.where(ts[:, :1] >= nu * nv, face, -face); flip = (fn * want).sum(1) < 0; ts[flip] = ts[flip][:, ::-1]; fn[flip] *= -1
    for k in range(3): np.add.at(n, ts[:, k], fn)
    return vs, ts, n / np.linalg.norm(n, axis=1, keepdims=True), np.array(inner), np.tile(np.repeat(np.linspace(0, 1, nu), nv), 2)

def ball(c, r, nu=14, nv=10):
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, nu + 1), np.linspace(0, np.pi, nv + 1)); n = np.stack([np.sin(b) * np.cos(a), np.cos(b), np.sin(b) * np.sin(a)], -1).reshape(-1, 3)
    t = []
    for i in range(nv):
        for j in range(nu): k = i * (nu + 1) + j; t += [(k, k + 1, k + nu + 1), (k + 1, k + nu + 2, k + nu + 1)]
    return c + n * r, np.array(t), n

# ------------------------------------------------------------------ skinning
LINE = ['pelvis', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head']
KN = np.array([P[n] for n in LINE]); CENT = np.array([-.02, .19, .39, .555, .70, .89, 1.045])           # where along the line each bone holds fully
SEG = np.linalg.norm(np.diff(KN, axis=0), axis=1); CUM = np.r_[0, np.cumsum(SEG)]
def along(p):
    """Distance travelled along the spine, blended across nearby segments so it never jumps."""
    num = den = 0
    for i in range(len(SEG)):
        ab = KN[i + 1] - KN[i]; t = np.clip((p - KN[i]) @ ab / (ab @ ab), 0 if i else -.6, 1 if i < len(SEG) - 1 else 1.6)
        w = 1 / np.maximum(np.linalg.norm(p - KN[i] - t[:, None] * ab, axis=1), .01) ** 6; num = num + w * (CUM[i] + t * SEG[i]); den = den + w
    return num / den
def weights(p, fleece=False):
    W = np.zeros((len(p), len(NAMES))); a = along(p); o = parts(p)
    for i, n in enumerate(LINE):
        up = sm(CENT[i - 1], CENT[i], a) if i else 1; dn = 1 - sm(CENT[i], CENT[i + 1], a) if i < len(LINE) - 1 else 1; W[:, ID[n]] = up * dn
    core = np.minimum(o['torso'], o['neck'])
    for s, n in ((1, 'L'), (-1, 'R')):
        for u, l, ch in (('fu', 'fl', ('fore', 'elbow', 'knee', 'foot')), ('hu', 'hl', ('hind', 'stifle', 'hock', 'heel'))):
            on = sm(.0, .06, p[:, 0] * s) if fleece else p[:, 0] * s > -.001; d = np.minimum(o[u + n], o[l + n]); lim = sm(-.035, .055, core - d) * on * (.8 if fleece else 1)
            pts = [P[c + n] for c in ch]; pts.append(V(pts[-1][0], 0, pts[-1][2] + .03)); S = []
            for i in range(4): S.append(np.exp(-np.maximum(cone(p, pts[i], pts[i + 1], .07 if i == 0 else .02, .045 if i == 0 else .018) + .03, 0) / (.012 if i else .02)))
            S = np.stack(S, 1) + 1e-9
            if fleece: S[:, 2:] = 0; S[:, 1] *= .35
            S /= S.sum(1, keepdims=True); W *= (1 - lim)[:, None]
            for i, c in enumerate(ch): W[:, ID[c + n]] += lim * S[:, i]
    tl = sm(.0, .03, core - o['tail']) * (p[:, 2] < -.53); W *= (1 - tl)[:, None]; W[:, ID['tail']] += tl
    if not fleece:
        q = p - H0; s, n = q @ AX / HS, q @ UP / HS; j = sm(-.050, -.060, n + .0 * s) * sm(.075, .15, s) * sm(-.02, .02, s); W[:, ID['jaw']] += W[:, ID['head']] * j; W[:, ID['head']] *= 1 - j
    return W
def top4(W):
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w /= w.sum(1, keepdims=True); i[w < 1e-4] = 0; return i.astype(np.uint8), w.astype(np.float32)

# ------------------------------------------------------------------ body mesh
def noise3(p, f, seed=0):
    q = p * f + seed * 17.3; i = np.floor(q).astype(np.int64); u = q - i; u = u * u * (3 - 2 * u); r = 0
    for c in np.ndindex(2, 2, 2):
        k = i + c; h = (k[:, 0] * 374761393 + k[:, 1] * 668265263 + k[:, 2] * 2147483647 + seed * 1013) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; h = ((h ^ (h >> 16)) & 0xffff) / 65535
        r = r + h * np.prod(np.where(np.array(c), u, 1 - u), 1)
    return r

CUT = lambda p: (p - V(0, .845, .625)) @ V(0, .5, .866)      # height above a plane across the top of the neck
def wool_mask(p):
    """1 where wool grows, 0 on the dark hair of face and lower legs."""
    j = (noise3(p, 45, 3) - .5) * .018
    face = sm(-.022, -.002, CUT(p) + j); leg = 1 - sm(.315, .355, p[:, 1] + j * 1.3 - .05 * (p[:, 2] < 0))
    under = np.minimum(torso(p), neck(p)) < .012
    q = H0 + (p - H0) / HS; knot = 1 - sm(.0, .010, ell(q, hp(0, -.022, .034), (.046, .040, .032), HR) + j)
    return np.clip(np.maximum(1 - np.maximum(face * (p[:, 2] > .53), leg * ~under), knot * (p[:, 2] > .53)), 0, 1)

def build_body(tri_head, tri_rest):
    cut = CUT
    headF = lambda p: smax(body(p), -cut(p) - .022, .001); restF = lambda p: smax(body(p), cut(p) - .010, .001)
    hv, ht = isosurface(headF, V(-.115, .60, .54), V(.115, 1.05, 1.00), .0044, tri_head); bv, bt = isosurface(restF, V(-.29, -.012, -.67), V(.29, 1.06, .74), .0075, tri_rest)
    # drop the flat caps where the two halves were cut; they overlap by a centimetre and a half under the neck wool
    ht = ht[~np.all(cut(hv)[ht] < -.0205, 1)]; bt = bt[~np.all(cut(bv)[bt] > .0085, 1)]
    vs, ts, ns, eye, ears, ew = [], [], [], [], [], []; off = 0
    def push(v, t, n, uv=None, inner=None, wt=None):
        nonlocal off
        vs.append(v); ts.append(t + off); ns.append(n); eye.append(np.full((len(v), 2), -9.) if uv is None else uv); ears.append(np.zeros(len(v)) - 1 if inner is None else inner); ew.append(weights(v) if wt is None else wt); off += len(v)
    push(hv, ht, grad(body, hv)); push(bv, bt, grad(body, bv, .003))
    for s, n in ((1, 'L'), (-1, 'R')):
        v, t, nn, inner, along_ear = ear(s); w = np.zeros((len(v), len(NAMES))); k = sm(.02, .22, along_ear); w[:, ID['ear' + n]] = k; w[:, ID['head']] = 1 - k; push(v, t, nn, None, inner, w)
        v, t, nn = ball(H0 + (EYE(s) - H0) * HS, .0150 * HS); w = np.zeros((len(v), len(NAMES))); w[:, ID['head']] = 1
        fwd = V(s * .90, .10, .42); fwd /= np.linalg.norm(fwd); r = np.cross(UP, fwd); r /= np.linalg.norm(r); u = np.cross(fwd, r)
        push(v, t, nn, np.stack([nn @ r, np.where(nn @ fwd > 0, nn @ u, 9)], 1), None, w)
    p, t, n, uv, inner, W = map(np.concatenate, (vs, ts, ns, eye, ears, ew)); used = np.unique(t); m = np.full(len(p), -1); m[used] = np.arange(len(used)); t = m[t]; p, n, uv, inner, W = p[used], n[used], uv[used], inner[used], W[used]
    f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); back = (f * n[t].mean(1)).sum(1) < 0; t[back] = t[back][:, ::-1]      # every face looks outwards
    isEar, isEye = inner >= 0, uv[:, 0] > -5; q = p - H0; s, nn = q @ AX / HS, q @ UP / HS
    wool = np.where(isEar | isEye, 0, wool_mask(p)); ao = np.ones(len(p))
    for d in (.012, .03, .07): ao -= np.clip(1 - batch(body, p + n * d) / d, 0, 1) * .30
    ao = np.where(isEar | isEye, 1, np.clip(ao, .15, 1))
    hoof = (1 - sm(.052, .060, p[:, 1])) * ~isEar; nose = sm(.248, .262, s) * sm(-.060, -.045, nn) * ~isEar * (p[:, 2] > .6); bare = np.maximum(hoof, nose)
    mot = noise3(p, 26, 1) * .6 + noise3(p, 70, 2) * .4
    hair = np.array([.020, .0165, .0145]) * (.75 + .7 * mot[:, None]) * np.where(isEar, 1.25, 1)[:, None] + np.maximum(inner, 0)[:, None] * np.array([.020, .012, .010])
    fleece = np.array([.70, .635, .53]) * (.92 + .14 * mot[:, None]); col = hair + (fleece - hair) * wool[:, None]
    col = col + (np.array([.055, .046, .038]) - col) * hoof[:, None]; col = col + (np.array([.013, .011, .011]) - col) * nose[:, None]; col[isEye] = (.30, .15, .035)
    print('body', len(p), 'verts', len(t), 'tris'); return dict(pos=p, nor=n, uv=uv, col=np.c_[col * (.45 + .55 * ao[:, None]), np.ones(len(p))], mask=np.stack([wool, ao, np.where(isEye, 2, bare)], 1), idx=t, W=W)

# ------------------------------------------------------------------ fleece: rays cast from a curved axis, so it is one regular sheet
AXIS = np.array([[0, .585, -.36], [0, .575, -.20], [0, .565, .0], [0, .575, .16], [0, .625, .30], [0, .705, .42], [0, .785, .53], [0, .867, .645]])
def axis(t):
    k = np.r_[0, np.cumsum(np.linalg.norm(np.diff(AXIS, axis=0), axis=1))]; f = lambda u: np.stack([interp(u * k[-1], k, AXIS[:, i]) for i in range(3)], -1)
    d = f(np.clip(t + .01, 0, 1)) - f(np.clip(t - .01, 0, 1)); return f(t), d / np.linalg.norm(d, axis=1, keepdims=True)
def staple(p, v):
    """Wool length: long on the back and sides, shorter on belly and throat, nothing at the face."""
    y = sm(.36, .55, p[:, 1]); return (.036 + .026 * y + .014 * np.exp(-((p[:, 2] - .10) / .14) ** 2) * sm(.6, .75, p[:, 1])) * (1 - .22 * sm(.62, .90, v)) * (1 - sm(.93, .995, v)) - .004 * sm(.95, 1, v)
def build_fleece(NV=64, NU=48, CAP=12):
    ring = np.arange(NV + 1); vv = ring / NV; t = np.clip((ring - CAP) / (NV - CAP), 0, 1) ** .97; o, tan = axis(t); phi = np.clip(ring / CAP, 0, 1) * np.pi / 2
    O, D, VV = [], [], []
    for i in range(NV + 1):
        b = np.cross(tan[i], V(1, 0, 0)); b /= np.linalg.norm(b); b = b if b[1] > 0 else -b
        for j in range(NU + 1):
            a = j / NU * 2 * np.pi; r = -b * np.cos(a) + V(1, 0, 0) * np.sin(a); D.append(r * np.sin(phi[i]) - tan[i] * np.cos(phi[i])); O.append(o[i]); VV.append(vv[i])
    O, D, VV = np.array(O), np.array(D), np.array(VV)
    def base(p): return trunk(parts(p), .12)
    def tipF(p):
        d = puff(p); lump = (noise3(p, 8, 4) - .5) * .040 + (noise3(p, 19, 5) - .5) * .020; e = sm(.90, 1, VV)
        return smin(d - lump, base(p) - .03, .03) * (1 - e) + (base(p) - .002) * e
    def march(f, lo=.015):
        r = np.full(len(O), lo); done = np.zeros(len(O), bool)
        for _ in range(110):
            d = f(O + D * r[:, None]); done |= d > 0; r = np.where(done, r, r + np.maximum(-d * .7, .0015))
        for _ in range(4): r -= np.clip(f(O + D * r[:, None]), -.01, .01) * .8
        return r
    R, S = march(tipF), march(lambda p: base(p) + .003)
    G = R.reshape(NV + 1, NU + 1); H = S.reshape(NV + 1, NU + 1)
    for A, k in ((G, 16), (H, 4)):
        for _ in range(k):
            w = np.c_[A[:, -2], A[:, :-1], A[:, 1] * 0 + A[:, 0], A[:, 1]][:, :NU + 3]; B = A.copy()
            L_, R_ = np.c_[A[:, -2:-1], A[:, :-1]], np.c_[A[:, 1:], A[:, 1:2]]; B[1:-1] = (A[1:-1] * 2 + L_[1:-1] + R_[1:-1] + A[:-2] + A[2:]) / 6; A[:] = B
        A[0] = A[0].mean()
    tip, root = O + D * G.reshape(-1, 1), O + D * np.minimum(H, G + .004).reshape(-1, 1)
    idx = np.array([q for i in range(NV) for j in range(NU) for a in [i * (NU + 1) + j] for q in ((a, a + 1, a + NU + 1), (a + 1, a + NU + 2, a + NU + 1))])
    fn = np.cross(tip[idx[:, 1]] - tip[idx[:, 0]], tip[idx[:, 2]] - tip[idx[:, 0]]); n = np.zeros_like(tip)
    if (fn * D[idx[:, 0]]).sum() < 0: idx = idx[:, ::-1]; fn = -fn
    for k in range(3): np.add.at(n, idx[:, k], fn)
    n = n.reshape(NV + 1, NU + 1, 3); e = n[:, 0] + n[:, -1]; n[:, 0] = n[:, -1] = e; n[0] = n[0].sum(0); n = n.reshape(-1, 3); n /= np.linalg.norm(n, axis=1, keepdims=True)
    uv = np.stack([np.tile(np.arange(NU + 1) / NU, NV + 1), VV], 1); keep = np.linalg.norm(fn, axis=1) > 1e-9
    # coarse version for distance: every second ring and column of the same vertices
    q = []; step = lambda i, j: i * (NU + 1) + j
    for i in range(0, NV, 2):
        for j in range(0, NU, 2): a, b, c, d = step(i, j), step(i, j + 2), step(i + 2, j), step(i + 2, j + 2); q += [(a, b, c), (b, d, c)]
    q = np.array(q); f2 = np.cross(tip[q[:, 1]] - tip[q[:, 0]], tip[q[:, 2]] - tip[q[:, 0]]); q = q if (f2 * D[q[:, 0]]).sum() > 0 else q[:, ::-1]
    ao = np.ones(len(tip))
    for d in (.05, .12): ao -= np.clip(1 - batch(body, tip + n * d) / (d + .05), 0, 1) * .25
    ao *= .62 + .38 * sm(.32, .52, tip[:, 1]); print('fleece', len(tip), 'verts', keep.sum(), 'tris, coarse', len(q))
    col = np.array([.66, .585, .46]) * ao[:, None]
    return dict(pos=tip, nor=n, uv=uv, root=root, col=np.c_[col, np.ones(len(tip))], ao=ao, idx=idx[keep], idx2=q, W=weights(root * .6 + tip * .4, True))

# ------------------------------------------------------------------ animation
def qx(a): return np.array([np.sin(a / 2), 0, 0, np.cos(a / 2)])
def qe(x=0, y=0, z=0):
    def m(a, b): ax, ay, az, aw = a; bx, by, bz, bw = b; return np.array([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz])
    return m(m(np.array([0, np.sin(y/2), 0, np.cos(y/2)]), qx(x)), np.array([0, 0, np.sin(z/2), np.cos(z/2)]))
def qmat(q):
    x, y, z, w = q; return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
ang = lambda v: np.arctan2(v[2], -v[1])                       # angle of a leg segment in the side view, 0 = straight down, positive = forward

def solve_leg(q, chain, M, foot, cannon, toe):
    """Planar IK: fetlock at `foot`, cannon bone leaning by `cannon` radians from rest, hoof pitched by `toe`."""
    par = J[chain[0]][0]; R, T = M[par]; loc = R.T @ (foot - T) + P[par]; pitch = np.arctan2(R[2, 1], R[1, 1])
    a, b, c, d = (P[n] for n in chain); rc = ang(d - c); ca = rc - (cannon - 0) - pitch * -1 * 0; ca = rc - cannon + pitch * 0
    Lc = np.hypot(*(d - c)[1:]); k = V(loc[0], loc[1] + np.cos(rc + cannon) * Lc, loc[2] - np.sin(rc + cannon) * Lc)
    L1, L2 = np.hypot(*(b - a)[1:]), np.hypot(*(c - b)[1:]); v = k - a; D = np.clip(np.hypot(v[1], v[2]), abs(L1 - L2) + .004, L1 + L2 - .0005)
    base = ang(v); bend = np.arccos(np.clip((L1*L1 + D*D - L2*L2) / (2*L1*D), -1, 1)); sgn = -1 if chain[0].startswith('fore') else 1; t1 = base + sgn * bend
    e = V(0, a[1] - np.cos(t1) * L1, a[2] + np.sin(t1) * L1); kk = a + v * (D / np.hypot(v[1], v[2])); t2 = np.arctan2(kk[2] - e[2], e[1] - kk[1])
    w1, w2, w3 = -(t1 - ang(b - a)), -(t2 - ang(c - b)), -cannon; q[chain[0]] = qx(w1); q[chain[1]] = qx(w2 - w1); q[chain[2]] = qx(w3 - w2); q[chain[3]] = qx(toe - w3)

def fk(q, off):
    M = {}
    for n in NAMES:
        p = J[n][0]; R = qmat(q.get(n, (0, 0, 0, 1)))
        if p is None: M[n] = (R, P[n] + off.get(n, 0)); continue
        Rp, Tp = M[p]; M[n] = (Rp @ R, Tp + Rp @ (P[n] - P[p] + off.get(n, 0)))
    return M
LEGS = {'hindL': 0, 'foreL': .25, 'hindR': .5, 'foreR': .75}
CH = {k + s: tuple(n + s for n in c) for s in 'LR' for k, c in (('fore', ('fore', 'elbow', 'knee', 'foot')), ('hind', ('hind', 'stifle', 'hock', 'heel')))}
CYCLE, STRIDE, DUTY = 1.10, .70, .64

def frame_walk(t):
    c = t / CYCLE; tau = 2 * np.pi; q, off = {}, {}
    off['pelvis'] = V(.010 * np.sin(tau * c + .3), .007 * np.cos(2 * tau * c + .6) - .008, 0); q['pelvis'] = qe(.012 * np.cos(2 * tau * c), .040 * np.sin(tau * c), .035 * np.sin(tau * c + .5))
    q['spine1'] = qe(0, -.028 * np.sin(tau * c), -.018 * np.sin(tau * c)); q['spine2'] = qe(0, -.030 * np.sin(tau * c), -.018 * np.sin(tau * c)); q['chest'] = qe(.014 * np.cos(2 * tau * c + 1.6), .010 * np.sin(tau * c), -.020 * np.sin(tau * c - .8))
    nod = np.cos(2 * tau * c + 2.2); q['neck1'] = qe(.26 + .035 * nod, .012 * np.sin(tau * c)); q['neck2'] = qe(.07 + .025 * nod, .014 * np.sin(tau * c)); q['head'] = qe(-.24 - .045 * nod, .010 * np.sin(tau * c + 1))
    for i, s in enumerate('LR'): q['ear' + s] = qe(.05 * np.sin(2 * tau * c + 1), 0, (1 if s == 'L' else -1) * -.09 * np.sin(2 * tau * c + .8))
    q['tail'] = qe(.05 * np.sin(2 * tau * c), 0, .10 * np.sin(tau * c)); M = fk(q, off)
    for leg, ph in LEGS.items():
        f = (c + ph) % 1; rest = P[CH[leg][3]]; half = STRIDE * DUTY / 2; hind = leg.startswith('hind')
        if f < DUTY: s = f / DUTY; z, y, can, toe = half - 2 * half * s, .016 * sm(.80, 1, s), 0, .42 * sm(.80, 1, s); can = (.20 - .46 * s) if not hind else (.16 - .50 * s)
        else:
            s = (f - DUTY) / (1 - DUTY); e = s - np.sin(2 * np.pi * s) / (2 * np.pi); z = -half + 2 * half * e; y = .016 * (1 - s) ** 2 + (.070 if hind else .078) * np.sin(np.pi * s ** .85) ** 1.3
            can = ((-.34 if hind else -.26) * (1 - e) + (.16 if hind else .20) * e) + (-.55 if hind else -.95) * np.sin(np.pi * s) ** 1.4 * (1 - .35 * s); toe = .42 * (1 - sm(0, .3, s)) + .55 * np.sin(np.pi * s) ** 2 * (1 - s) - .05 * np.sin(np.pi * s)
        solve_leg(q, CH[leg], M, V(rest[0] * .92, rest[1] + y, rest[2] + z), -can * -1, toe)
    return q, off

wav = lambda t, T, k, ph=0: np.sin(2 * np.pi * k * t / T + ph)
pulse = lambda t, a, w: np.exp(-((t - a) / w) ** 2)
def stand(q, off, dz={}):
    M = fk(q, off)
    for leg in LEGS: r = P[CH[leg][3]]; solve_leg(q, CH[leg], M, V(r[0], r[1], r[2] + dz.get(leg, 0)), dz.get(leg, 0) * 1.1, 0)
    return q, off
def frame_idle(t, T=8.):
    br = wav(t, T, 4); look = .30 * (sm(1.6, 2.3, t) - sm(4.0, 4.9, t)) - .20 * (sm(5.4, 6.1, t) - sm(7.0, 7.8, t)); q = {}; off = {'pelvis': V(.007 * wav(t, T, 1), .002 * br - .003, 0)}
    q['pelvis'] = qe(0, 0, .014 * wav(t, T, 1)); q['spine2'] = qe(-.005 * br, 0, -.007 * wav(t, T, 1)); q['chest'] = qe(.004 * br, 0, -.007 * wav(t, T, 1))
    q['neck1'] = qe(.17 + .012 * br, look * .35); q['neck2'] = qe(.07 + .01 * br, look * .4); q['head'] = qe(-.15 + .02 * wav(t, T, 2, 1) - .03 * abs(look), look * .6, look * .12)
    ch = np.clip(np.sin(2 * np.pi * 11 * t / T), -.2, 1) * sm(.2, .8, t) * (1 - sm(T - .8, T - .2, t)); q['jaw'] = qe(.035 + .055 * ch, .05 * wav(t, T, 11, 1.2) * (ch > 0))
    fl, fr = pulse(t, 1.4, .07) + pulse(t, 1.62, .07) + pulse(t, 6.4, .09), pulse(t, 3.3, .08) + pulse(t, 6.5, .09); q['earL'] = qe(-.35 * fl, .25 * fl, .30 * fl + .04 * wav(t, T, 2)); q['earR'] = qe(-.35 * fr, -.25 * fr, -.30 * fr - .04 * wav(t, T, 2))
    w = pulse(t, 4.6, .45) * np.sin(2 * np.pi * 3.2 * t); q['tail'] = qe(.05, 0, .35 * w); return stand(q, off, {'hindR': .045, 'foreL': -.02})
def frame_graze(t, T=8.):
    sw = .22 * wav(t, T, 1) + .07 * wav(t, T, 3, .8); tug = sum(pulse(t, a, .10) for a in (.7, 1.5, 2.3, 3.4, 4.2, 5.3, 6.1, 6.9)); br = wav(t, T, 4); q = {}
    off = {'pelvis': V(.004 * wav(t, T, 1), -.004 + .001 * br, 0)}; q['pelvis'] = qe(.045); q['spine1'] = qe(.015); q['spine2'] = qe(.035 - .004 * br); q['chest'] = qe(.13 + .004 * br, sw * .05)
    q['neck1'] = qe(.55 - .02 * tug, sw * .35); q['neck2'] = qe(.44 - .03 * tug, sw * .35); q['head'] = qe(-.52 + .10 * tug, sw * .25, sw * .2)
    off['neck2'] = (P['neck2'] - P['neck1']) * .10; off['head'] = (P['head'] - P['neck2']) * .10      # the neck reaches out a little
    ch = np.clip(np.sin(2 * np.pi * 14 * t / T), -.3, 1); q['jaw'] = qe(.05 + .08 * ch)
    fl, fr = pulse(t, 2.9, .08) + pulse(t, 5.7, .08), pulse(t, 1.1, .08) + pulse(t, 5.85, .08); q['earL'] = qe(-.3 * fl, .2 * fl, .35 * fl + .05 * wav(t, T, 2)); q['earR'] = qe(-.3 * fr, -.2 * fr, -.35 * fr - .05 * wav(t, T, 2))
    q['tail'] = qe(.05, 0, .40 * (pulse(t, 2.2, .4) + pulse(t, 6.4, .3)) * np.sin(2 * np.pi * 3 * t)); return stand(q, off, {'foreL': .10, 'foreR': -.055, 'hindL': -.05, 'hindR': .05})
CLIPS = [('walk', frame_walk, CYCLE, 26), ('idle', frame_idle, 8., 96), ('graze', frame_graze, 8., 96)]

# ------------------------------------------------------------------ glTF
class Glb:
    def __init__(s): s.b = bytearray(); s.views, s.acc = [], []
    def add(s, a, typ, target=None, norm=False):
        a = np.ascontiguousarray(a); s.b += b'\0' * (-len(s.b) % 4); v = {'buffer': 0, 'byteOffset': len(s.b), 'byteLength': a.nbytes}
        if target: v['target'] = target
        s.views.append(v); s.b += a.tobytes(); ct = {'f': 5126, 'B': 5121, 'H': 5123, 'b': 5120, 'h': 5122}[a.dtype.char]; c = {'bufferView': len(s.views) - 1, 'componentType': ct, 'count': len(a), 'type': typ}
        if norm: c['normalized'] = True
        if typ in ('VEC3', 'SCALAR') and ct == 5126: c['min'], c['max'] = np.atleast_1d(a.min(0)).tolist(), np.atleast_1d(a.max(0)).tolist()
        s.acc.append(c); return len(s.acc) - 1
f32 = lambda a: np.asarray(a, np.float32)
def u8(a): return (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
def prim(g, m):
    j, w = top4(m['W']); n8 = np.c_[np.round(m['nor'] * 127), np.zeros(len(m['pos']))].astype(np.int8)
    a = {'POSITION': g.add(f32(m['pos']), 'VEC3', 34962), 'NORMAL': g.add(f32(m['nor']), 'VEC3', 34962), 'TEXCOORD_0': g.add(f32(m['uv']), 'VEC2', 34962), 'COLOR_0': g.add((np.clip(m['col'], 0, 1) * 65535).astype(np.uint16), 'VEC4', 34962, True), 'JOINTS_0': g.add(j, 'VEC4', 34962), 'WEIGHTS_0': g.add(w, 'VEC4', 34962)}; del n8
    if 'root' in m: a['_ROOT'] = g.add(f32(m['root']), 'VEC3', 34962); a['_AO'] = g.add(f32(m['ao']), 'SCALAR', 34962)
    if 'mask' in m: a['_MASK'] = g.add(f32(m['mask']), 'VEC3', 34962)
    return {'attributes': a, 'indices': g.add(m['idx'].astype(np.uint16).ravel(), 'SCALAR', 34963), 'material': 0}
def write(meshes, path):
    g = Glb(); base = len(meshes); nodes, ms = [], []
    for i, (name, m) in enumerate(meshes): ms.append({'name': name, 'primitives': [prim(g, m)]}); nodes.append({'name': name, 'mesh': i, 'skin': 0})
    for n in NAMES:
        p = J[n][0]; e = {'name': n, 'translation': (P[n] - (P[p] if p else 0)).tolist()}; ch = [base + ID[c] for c in NAMES if J[c][0] == n]
        if ch: e['children'] = ch
        nodes.append(e)
    ib = np.tile(np.eye(4, dtype=np.float32), (len(NAMES), 1, 1))
    for i, n in enumerate(NAMES): ib[i, 3, :3] = -P[n]
    skin = {'joints': [base + i for i in range(len(NAMES))], 'skeleton': base, 'inverseBindMatrices': g.add(ib.reshape(-1, 16), 'MAT4')}; anims = []
    for name, fn, T, n in CLIPS:
        ts = np.linspace(0, T, n + 1); fr = [fn(t if i < n else 0.) for i, t in enumerate(ts)]; ti = g.add(f32(ts), 'SCALAR'); S, C = [], []
        for b in NAMES:
            Q = np.array([f[0].get(b, (0, 0, 0, 1)) for f in fr]); 
            if np.abs(Q - Q[0]).max() < 1e-6 and abs(Q[0][3] - 1) < 1e-6 and b != 'root': continue
            for i in range(1, len(Q)):
                if Q[i] @ Q[i - 1] < 0: Q[i] *= -1
            C.append({'sampler': len(S), 'target': {'node': base + ID[b], 'path': 'rotation'}}); S.append({'input': ti, 'output': g.add(f32(Q), 'VEC4')})
        for b in ('pelvis', 'neck2', 'head'):
            O = np.array([P[b] - P[J[b][0]] + f[1].get(b, 0) for f in fr]); C.append({'sampler': len(S), 'target': {'node': base + ID[b], 'path': 'translation'}}); S.append({'input': ti, 'output': g.add(f32(O), 'VEC3')})
        anims.append({'name': name, 'samplers': S, 'channels': C})
    d = {'asset': {'version': '2.0', 'generator': 'Pocket Paddock tools/build-sheep.py', 'copyright': 'Original model for Pocket Paddock'}, 'scene': 0, 'scenes': [{'nodes': list(range(base)) + [base]}], 'nodes': nodes, 'meshes': ms, 'skins': [skin], 'animations': anims,
         'materials': [{'name': 'sheep', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .9}}], 'accessors': g.acc, 'bufferViews': g.views, 'buffers': [{'byteLength': len(g.b)}]}
    js = json.dumps(d, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); g.b += b'\0' * (-len(g.b) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(g.b)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(g.b), b'BIN\0') + g.b); print(path, (28 + len(js) + len(g.b)) // 1024, 'KB')

if __name__ == '__main__':
    fl = build_fleece(); near = build_body(4200, 3800); far = build_body(900, 1100)
    low = dict(fl, idx=fl['idx2']); used = np.unique(low['idx']); m = np.full(len(fl['pos']), -1); m[used] = np.arange(len(used))
    low = {k: (m[v] if k == 'idx' else v[used]) for k, v in low.items() if k != 'idx2'}
    write([('body', near), ('fleece', fl), ('body_far', far), ('fleece_far', low)], 'public/assets/models/sheep.glb')
