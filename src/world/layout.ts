// One source of truth for where things are and how the ground rises, shared by every builder.
export const FIELD = { x: 17, z: 14 };                       // half extents of the fenced paddock, metres
export const BARN = { x: -7, z: -19.6, w: 9, d: 11, eaves: 3.5, ridge: 6.6 };   // front wall sits on the north fence
export const GATE = { x: FIELD.x, z: -5, w: 3.8 };
export const POND = { x: 6.2, z: 4.6 };
export const TROUGH = { x: 1.6, z: -11.6 };

import { LIGHT } from '../meadow/light';
export const SUN = { x: LIGHT.dir[0], y: LIGHT.dir[1], z: LIGHT.dir[2] };

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export function rng(seed: number) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

const hash = (x: number, y: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}
export const fbm = (x: number, y: number, n = 4) => { let s = 0, a = 0.5; for (let i = 0; i < n; i++, a /= 2, x = x * 2.03 + 11.3, y = y * 2.03 + 7.1) s += a * noise(x, y); return s; };

/** Signed distance to the pond's shoreline, negative in the water. */
export function pondDist(x: number, z: number) {
  const dx = x - POND.x, dz = z - POND.z, a = Math.atan2(dz, dx);
  return Math.hypot(dx, dz) - pondRadius(a);
}
export const pondRadius = (a: number) => 3.7 + 0.55 * Math.sin(2 * a + 0.8) + 0.35 * Math.sin(3 * a + 2.1) + 0.12 * Math.sin(7 * a);

const rect = (x: number, z: number, cx: number, cz: number, hx: number, hz: number) => { const a = Math.abs(x - cx) - hx, b = Math.abs(z - cz) - hz; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0); };
export const barnDist = (x: number, z: number) => rect(x, z, BARN.x, BARN.z, BARN.w / 2, BARN.d / 2);

/** Hills around the farm: x, z, radii, turn, height. Kept low towards the sun so the evening light reaches the grass. */
const HILLS = [[-110, -148, 86, 44, 0.36, 27], [96, -190, 98, 50, -0.4, 21], [-14, -248, 155, 58, 0.06, 29], [230, -250, 128, 70, -0.5, 24], [-220, -250, 122, 64, 0.3, 36], [-190, -30, 60, 110, 0.15, 30], [-160, 150, 92, 62, -0.6, 28], [20, 190, 140, 56, 0.1, 25], [190, 140, 80, 90, 0.4, 22], [-40, 300, 160, 70, -0.1, 38]];
function rolling(x: number, z: number) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x), near = 1 - smooth(44, 84, r), out = smooth(70, 190, r);
  let h = near * ((fbm(x * 0.075 + 4.2, z * 0.075 - 2.1, 3) - 0.44) * 1.9 + (fbm(x * 0.18 - 3.7, z * 0.18 + 6.4, 2) - 0.37) * 0.42 + 2.6 * smooth(-12, -56, z) + 2.4 * smooth(-10, -46, x)) - 8.5 * smooth(50, 104, r);
  for (const [cx, cz, rx, rz, t, k] of HILLS) { const c = Math.cos(t), s = Math.sin(t), dx = x - cx, dz = z - cz; h += k * Math.exp(-(((dx * c - dz * s) / rx) ** 2 + ((dx * s + dz * c) / rz) ** 2)); }
  const sunward = Math.max(0, (x * SUN.x + z * SUN.z) / (r + 1)) ** 2;
  if (r > 330) h += smooth(330, 580, r) * (66 + 18 * Math.sin(a * 5 + 1.1) + 9 * Math.sin(a * 13 + 0.3) + 4 * Math.sin(a * 29 + 2)) * (1 - 0.5 * sunward);
  if (out > 0) { const g = 1 - Math.abs(fbm(x * 0.018 + 5, z * 0.03 - 3, 4) * 2.13 - 1); h += out * (g * g * 4.5 + (fbm(x * 0.045, z * 0.045, 3) - 0.44) * 3.4); }
  return h;
}
const padY = rolling(BARN.x, BARN.z + BARN.d / 2), pondY = rolling(POND.x, POND.z);
export const WATER_Y = pondY - 0.17;
export const BARN_Y = padY;

export function height(x: number, z: number) {
  let h = rolling(x, z);
  h = mix(padY, h, smooth(0.8, 7, barnDist(x, z)));
  const d = pondDist(x, z);
  h = mix(pondY, h, smooth(0.4, 5, d));
  return h - smooth(0.75, -2.4, d) * 1.0;
}

const segDist = (x: number, z: number, a: number[], b: number[]) => { const vx = b[0] - a[0], vz = b[1] - a[1], t = clamp(((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz)); return Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t); };
const door = BARN.z + BARN.d / 2;
const TRACK = [[BARN.x, door - 1], [BARN.x + 1.5, door + 3.2], [2, -9.2], [10, -6.4], [GATE.x, GATE.z], [27, -4], [44, -11], [80, -14]];
export function trackDist(x: number, z: number) { let d = 1e9; for (let i = 1; i < TRACK.length; i++) d = Math.min(d, segDist(x, z, TRACK[i - 1], TRACK[i])); return d; }

/** 0 = turf, 1 = bare trodden earth. */
export function mud(x: number, z: number) {
  const n = (fbm(x * 0.6, z * 0.6, 3) - 0.44) * 1.7;
  const yard = 1 - smooth(1.2, 4.6, Math.hypot((x - BARN.x) * 0.62, z - door - 0.6) + n * 1.4);
  const track = (1 - smooth(0.5, 1.9, trackDist(x, z) + n * 1.2)) * 0.92;
  const trough = 1 - smooth(0.7, 2.2, Math.hypot((x - TROUGH.x) * 0.7, z - TROUGH.z) + n);
  const shore = 1 - smooth(0.05, 0.75, pondDist(x, z) + n * 0.7);
  return clamp(Math.max(yard, track, trough, shore));
}
/** Paddock turf is grazed short; it grows long along the fence, round the pond and outside. */
export function grassLength(x: number, z: number) {
  const edge = Math.max(Math.abs(x) - FIELD.x, Math.abs(z) - FIELD.z);
  const wild = smooth(-1.1, 0.6, edge), patch = smooth(0.38, 0.66, fbm(x * 0.22 + 20, z * 0.22, 3)), pond = (1 - smooth(0.4, 2.4, pondDist(x, z))) * 0.3;
  return clamp(Math.max(0.46 + 0.22 * patch, wild, 0.5 + pond)) * (1 - smooth(0.25, 0.7, mud(x, z))) * smooth(0.05, 0.5, barnDist(x, z));
}
/** Soft contact shading painted into the ground beside the barn. */
export const groundAO = (x: number, z: number) => 0.42 + 0.58 * smooth(-0.3, 1.5, barnDist(x, z));
