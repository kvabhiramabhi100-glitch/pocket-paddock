// Grass placement from Woolgathering by Charlsy Yang (MIT, see LICENSE in this folder). Changed: fills one repeating tile instead of the fixed view.
export interface Blades { root: number[]; shape: number[]; motion: number[] }

// Deterministic random helpers so the meadow is the same on every load.
let state = 20261213;

function reseed(s: number) { state = s | 0; }

function rnd() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const rr = (a: number, b: number) => a + (b - a) * rnd();

function hash2(ix: number, iz: number) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function noise2(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fade = (t: number) => t * t * (3 - 2 * t), fx = fade(x - ix), fz = fade(z - iz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}


const MOUND_CELL = 1.55;
const TUFT_CELL = 0.56;

function moundAt(x: number, z: number) {
  const cx = Math.floor(x / MOUND_CELL), cz = Math.floor(z / MOUND_CELL);
  let best = 1e9, bx = 0, bz = 0, h1 = 0, h2 = 0, h3 = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gz = cz + j;
      const a = noise2(gx * 17.13 + 0.5, gz * 31.7 + 0.5);
      const b = noise2(gx * 9.71 + 3.5, gz * 13.3 + 7.5);
      const c = noise2(gx * 23.4 + 11.1, gz * 5.9 + 2.3);
      const px = (gx + 0.14 + 0.72 * a) * MOUND_CELL;
      const pz = (gz + 0.14 + 0.72 * b) * MOUND_CELL;
      const ang = c * Math.PI;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rx = (x - px) * ca - (z - pz) * sa;
      const rz = ((x - px) * sa + (z - pz) * ca) * (0.74 + 0.48 * b);
      const d = rx * rx + rz * rz;
      if (d < best) { best = d; bx = px; bz = pz; h1 = a; h2 = b; h3 = c; }
    }
  }
  const dx = x - bx, dz = z - bz;
  const dist = Math.sqrt(best);
  const angle = Math.atan2(dz, dx);
  const phase = h1 * 6.283;
  const brokenEdge = 1 + Math.sin(angle * 3 + phase) * 0.18 + Math.sin(angle * 5 - phase * 0.63) * 0.11;
  const radius = (0.64 + 0.40 * h2) * brokenEdge;
  const rootRatio = Math.min(1.2, dist / (MOUND_CELL * 0.58 * radius));
  return { dx, dz, angle, dist, rootRatio, phase, posture: h3, tone: h1 * 0.6 + h2 * 0.4, flow: (h2 - 0.5) * 3.2 };
}

function tuftAt(x: number, z: number) {
  const cx = Math.floor(x / TUFT_CELL), cz = Math.floor(z / TUFT_CELL);
  let best = 1e9, bx = 0, bz = 0, id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gz = cz + j;
      const h1 = noise2(gx * 13.7 + 4.2, gz * 29.1 + 1.7);
      const h2 = noise2(gx * 7.3 + 9.1, gz * 19.8 + 5.3);
      const px = (gx + 0.15 + 0.7 * h1) * TUFT_CELL;
      const pz = (gz + 0.15 + 0.7 * h2) * TUFT_CELL;
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; bx = px; bz = pz; id = h1 * 0.5 + h2 * 0.5; }
    }
  }
  return { dx: x - bx, dz: z - bz, dist: Math.sqrt(best), id };
}

function pushBlade(out: Blades, x: number, z: number, isBase: boolean) {
  const m = moundAt(x, z);
  const tf = tuftAt(x, z);
  const inTrough = m.rootRatio > 0.90;
  const upright = !inTrough && m.posture < 0.32 ? 1 : 0;
  const flattened = !isBase && (inTrough || m.posture > 0.76) ? 1 : 0;

  const bundleIdx = Math.floor(((m.angle + Math.PI) / (Math.PI * 2)) * 6);
  const bSeed = noise2(m.phase * 7.1 + bundleIdx * 3.7, m.tone * 19.3 + bundleIdx * 1.9);
  const bundleTurn = (bSeed - 0.5) * 1.3;
  const bundleLen = 0.86 + noise2(bSeed * 11.3, bundleIdx * 5.1) * 0.34;
  const bundleCollapse = (noise2(bundleIdx * 8.3, m.phase * 4.1) - 0.5) * 0.28;

  const broadFlow = flattened ? 0.44 : 0.90;
  const fineFlow = flattened ? 0.20 : 0.36;
  const patchAngle = m.flow
    + Math.sin(m.angle * 2 + m.phase) * broadFlow
    + Math.sin(m.angle * 5 - m.phase * 0.72) * fineFlow
    + bundleTurn;
  const outwardX = m.dist > 0.01 ? m.dx / m.dist : Math.cos(patchAngle);
  const outwardZ = m.dist > 0.01 ? m.dz / m.dist : Math.sin(patchAngle);
  const dirX = Math.cos(patchAngle) * 0.76 + outwardX * 0.24;
  const dirZ = Math.sin(patchAngle) * 0.76 + outwardZ * 0.24;
  const tangled = rnd() < (0.30 + flattened * 0.10) ? 1 : 0;
  const outward = Math.atan2(dirZ, dirX)
    + (rnd() - 0.5) * (flattened ? 0.55 : 0.78)
    + tangled * (rnd() - 0.5) * 2.0;

  const roll = rnd();
  const strayTall = !isBase && roll > 0.89;
  const underBlade = roll < 0.18;
  // Keep troughs fuller so ground never shows bald spots between cushions
  const postureLen = upright ? 1.22 : (flattened ? 0.82 : 0.98);
  const shoulder = Math.pow(Math.max(0, 1 - Math.min(1, m.rootRatio)), 1.15);
  const irreg = 0.90 + Math.sin(m.angle * 2 + m.phase) * 0.12 + Math.sin(m.angle * 5 - m.phase * 0.7) * 0.07;

  let H = rr(0.32, 0.58) * postureLen * bundleLen * irreg;
  if (strayTall) H *= rr(1.42, 1.95);
  else if (underBlade) H *= rr(0.66, 0.84);

  const postureLift = upright ? 1.18 : (flattened ? 0.50 : 0.88);
  const moundLift = shoulder * 0.16 * postureLift * (1 - flattened * 0.65)
    + (1 - Math.min(1, tf.dist / 0.36)) * 0.035;

  const W = rr(0.0055, 0.0102) * (strayTall ? 0.72 : (isBase ? 1.15 : 1.0));

  const lean = Math.min(0.95, Math.max(0.14,
    0.22 + (flattened ? 0.36 : upright ? -0.08 : 0.14)
    + Math.min(1, m.rootRatio) * 0.20
    + bundleCollapse
    + (tangled ? 0.1 : 0)
    + (strayTall ? 0.12 : 0)
    + (rnd() - 0.5) * 0.34,
  ));
  const facing = outward + Math.PI * 0.5 + (rnd() - 0.5) * 0.85;

  const family = rnd();
  const shade = Math.max(0.03, Math.min(0.97,
    m.tone * 0.50 + tf.id * 0.18 + rnd() * 0.28
    + (family > 0.72 ? 0.22 : 0)
    - (family < 0.14 ? 0.14 : 0),
  ));
  const shadePacked = strayTall ? (2.0 + shade) : (flattened ? (1.0 + shade) : shade);

  out.root.push(x, moundLift, z);
  out.shape.push(H, W, facing, lean);
  out.motion.push(outward, rnd(), shadePacked, m.phase);
}

/** Evenly jittered blades over one tile, in random order so any prefix is an even, thinner lawn. */
export function fillTile(size: number, count: number, seed: number, base: (i: number) => boolean) {
  reseed(seed);
  const n = Math.round(Math.sqrt(count)), cells = Array.from({ length: n * n }, (_, i) => i), out: Blades = { root: [], shape: [], motion: [] };
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  cells.forEach((c, i) => pushBlade(out, (((c % n) + 0.12 + rnd() * 0.76) / n) * size, ((Math.floor(c / n) + 0.12 + rnd() * 0.76) / n) * size, base(i)));
  return out;
}
