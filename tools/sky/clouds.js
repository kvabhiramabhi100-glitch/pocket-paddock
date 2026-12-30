// Cloud shapes from Woolgathering by Charlsy Yang (MIT, see LICENSE here), repeated three times around the horizon.
// Deterministic random helpers so the meadow is the same on every load.
let state = 20261213;

function reseed(s) { state = s | 0; }

function rnd() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const rr = (a, b) => a + (b - a) * rnd();

const LIST = [
  [-52, 35, -162, 0.86, { shape: 'tower', looseness: 0.0, density: 1.15, noiseFreq: 0.42, drift: 1.15 }],
  [84, 34, -172, 0.58, { shape: 'puff', looseness: 0.12, density: 0.92, noiseFreq: 0.46, drift: 1.1 }],
  [32, 54, -252, 1.12, { shape: 'bank', looseness: 0.04, density: 1.08, noiseFreq: 0.32, drift: 0.9 }],
  [-142, 56, -268, 1.18, { shape: 'drift', looseness: 0.14, density: 0.9, noiseFreq: 0.30, drift: 0.85 }],
  [164, 44, -238, 0.84, { shape: 'puff', looseness: 0.18, density: 0.86, noiseFreq: 0.33, drift: 0.95 }],
  [-12, 46, -216, 1.08, { shape: 'veil', looseness: 0.94, density: 0.10, noiseFreq: 0.24, flatBase: 0, stretchX: 0.32, drift: 1.05, pickable: false }],
  [68, 52, -242, 1.22, { shape: 'veil', looseness: 0.96, density: 0.085, noiseFreq: 0.22, flatBase: 0, stretchX: 0.30, drift: 0.92, pickable: false }],
  [-98, 54, -250, 1.15, { shape: 'veil', looseness: 0.92, density: 0.095, noiseFreq: 0.24, flatBase: 0, stretchX: 0.34, drift: 0.95, pickable: false }],
  [-24, 122, -510, 2.0, { shape: 'bank', looseness: 0.28, density: 0.72, noiseFreq: 0.21, drift: 0.55 }],
  [160, 108, -560, 2.2, { shape: 'drift', looseness: 0.38, density: 0.62, noiseFreq: 0.19, drift: 0.5 }],
  [-195, 118, -540, 2.1, { shape: 'veil', looseness: 0.95, density: 0.09, noiseFreq: 0.17, flatBase: 0, stretchX: 0.34, drift: 0.48, pickable: false }],
];
function shape(shape, unit) {
    const nodes = [];
    const add = (nx, ny, nz, r) => nodes.push([nx * unit, ny * unit, nz * unit, r * unit]);

    if (shape === 'tower') {
      // Sculptural cumulus congestus: broad deck with an asymmetrical billowing turret
      add(-3.1, 0.02, rr(-0.3, 0.3), rr(0.88, 1.05));
      add(-1.65, -0.05, rr(-0.3, 0.3), rr(1.25, 1.42));
      add(-0.05, -0.06, rr(-0.3, 0.3), rr(1.36, 1.52));
      add(1.55, 0.0, rr(-0.3, 0.3), rr(1.18, 1.34));
      add(3.05, 0.08, rr(-0.3, 0.3), rr(0.82, 0.98));
      add(-1.2, rr(1.0, 1.22), rr(-0.25, 0.25), rr(1.18, 1.36));
      add(0.45, rr(0.88, 1.1), rr(-0.25, 0.25), rr(1.06, 1.22));
      add(2.0, rr(0.55, 0.72), rr(-0.25, 0.25), rr(0.78, 0.94));
      add(-0.65, rr(1.82, 2.08), rr(-0.2, 0.2), rr(0.95, 1.12));
      add(-1.65, rr(1.42, 1.65), rr(-0.2, 0.2), rr(0.72, 0.88));
      add(-0.4, 0.48, 1.15, 1.05);
      add(0.85, 0.45, -1.1, 1.02);
    } else if (shape === 'bank') {
      // Wide, sweeping multi-lobe cumulus bank
      add(-3.8, 0.08, rr(-0.3, 0.3), rr(0.75, 0.92));
      add(-2.3, 0.0, rr(-0.3, 0.3), rr(1.12, 1.28));
      add(-0.7, -0.05, rr(-0.3, 0.3), rr(1.3, 1.46));
      add(0.95, -0.05, rr(-0.3, 0.3), rr(1.36, 1.52));
      add(2.55, 0.0, rr(-0.3, 0.3), rr(1.15, 1.3));
      add(3.95, 0.08, rr(-0.3, 0.3), rr(0.78, 0.94));
      add(-1.4, rr(0.68, 0.86), rr(-0.25, 0.25), rr(0.96, 1.14));
      add(0.35, rr(0.98, 1.2), rr(-0.25, 0.25), rr(1.18, 1.34));
      add(1.85, rr(0.86, 1.06), rr(-0.25, 0.25), rr(1.04, 1.18));
      add(1.0, rr(1.62, 1.85), rr(-0.2, 0.2), rr(0.86, 1.02));
      add(0.6, 0.42, 1.15, 1.06);
      add(-0.9, 0.38, -1.1, 1.02);
    } else if (shape === 'puff') {
      // Compact, buoyant fair-weather cumulus tuft
      add(-1.7, 0.05, rr(-0.25, 0.25), rr(0.88, 1.04));
      add(-0.3, -0.04, rr(-0.25, 0.25), rr(1.18, 1.34));
      add(1.15, 0.02, rr(-0.25, 0.25), rr(1.08, 1.22));
      add(2.35, 0.1, rr(-0.25, 0.25), rr(0.72, 0.88));
      add(-0.55, rr(0.75, 0.95), rr(-0.2, 0.2), rr(0.95, 1.1));
      add(0.8, rr(0.65, 0.85), rr(-0.2, 0.2), rr(0.85, 1.0));
      add(0.1, 0.32, 0.95, 0.92);
      add(-0.2, 0.3, -0.95, 0.9);
    } else if (shape === 'veil') {
      // Long, loose smoky/misty connecting veil bridging denser clouds
      add(-4.4, rr(-0.25, 0.25), rr(-0.4, 0.4), rr(1.05, 1.25));
      add(-2.4, rr(-0.15, 0.35), rr(-0.4, 0.4), rr(1.3, 1.5));
      add(-0.3, rr(-0.1, 0.4), rr(-0.4, 0.4), rr(1.38, 1.58));
      add(1.85, rr(-0.2, 0.3), rr(-0.4, 0.4), rr(1.28, 1.48));
      add(3.9, rr(-0.25, 0.25), rr(-0.4, 0.4), rr(1.0, 1.22));
      add(-1.1, rr(0.45, 0.75), rr(-0.3, 0.3), rr(0.95, 1.15));
      add(1.3, rr(0.35, 0.65), rr(-0.3, 0.3), rr(0.92, 1.12));
    } else {
      // Elongated fair-weather drift cloud
      add(-3.5, 0.05, rr(-0.3, 0.3), rr(0.78, 0.94));
      add(-1.95, 0.0, rr(-0.3, 0.3), rr(1.1, 1.26));
      add(-0.3, -0.04, rr(-0.3, 0.3), rr(1.24, 1.38));
      add(1.35, 0.0, rr(-0.3, 0.3), rr(1.14, 1.28));
      add(2.95, 0.06, rr(-0.3, 0.3), rr(0.8, 0.96));
      add(-0.95, rr(0.7, 0.88), rr(-0.25, 0.25), rr(0.94, 1.1));
      add(0.68, rr(0.76, 0.96), rr(-0.25, 0.25), rr(0.98, 1.14));
      add(2.05, rr(0.48, 0.66), rr(-0.25, 0.25), rr(0.76, 0.9));
      add(-0.1, rr(1.26, 1.45), rr(-0.2, 0.2), rr(0.8, 0.94));
      add(0.3, 0.35, 1.05, 0.95);
      add(-0.6, 0.35, -1.05, 0.95);
    }

    return nodes;
}
/** Uniform arrays for the panorama: A..N per cloud and one flat list of blobs. */
export function clouds() {
  const out = { A: [], B: [], C: [], D: [], E: [], N: [], blobs: [] };
  for (let turn = 0; turn < 3; turn++) for (const [x, y, z, k, o] of LIST) {
    const far = z < -380, a = turn * 2.0944 + (turn ? rr(-0.22, 0.22) : 0), c = Math.cos(a), s = Math.sin(a), scale = k * (turn ? rr(0.8, 1.15) : 1), unit = 6.6 * scale;
    const spin = (px, pz) => [px * c - pz * s, px * s + pz * c], [cx, cz] = spin(x, z), cy = y + (turn ? rr(-5, 9) : 0) + (far ? 20 : 0), loose = o.looseness ?? 0, start = out.blobs.length; let reach = 0;
    for (const [nx, ny, nz, r] of shape(o.shape, unit)) { const [ox, oz] = spin(nx, nz); out.blobs.push([cx + ox, cy + ny, cz + oz, r]); reach = Math.max(reach, Math.hypot(ox, ny, oz) + r); }
    out.A.push([cx, cy, cz, reach + unit * (0.9 + loose * 0.9)]); out.B.push([start, out.blobs.length - start, 1, 0]); out.C.push([unit, unit * (0.95 + loose * 0.45), o.noiseFreq, rnd() * 10]);
    out.D.push([cy - unit * 0.52, o.flatBase ?? 1, 1, 0]); out.E.push([loose, o.density, o.stretchX ?? 1, 1]); out.N.push([cx, cy, cz, unit]);
  }
  return out;
}
