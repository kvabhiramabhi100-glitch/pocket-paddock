import * as THREE from 'three';
import { pbr } from '../core/assets';
import { BARN, BARN_Y, FIELD, GATE, TROUGH, height, rng } from './layout';
import { Builder } from './geo';

const RED: [number, number, number] = [3.9, 0.92, 0.72], WHITE: [number, number, number] = [7.6, 9.4, 11];

export function buildFarmyard(scene: THREE.Scene) {
  const wood = pbr('wood'), planks = pbr('planks'), stone = pbr('stone'), straw = pbr('straw'), roof = pbr('roof', { side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.8, 1.8) });
  const steel = new THREE.MeshStandardMaterial({ color: '#8d9496', metalness: 0.85, roughness: 0.42, vertexColors: true });
  const glass = new THREE.MeshStandardMaterial({ color: '#1b2428', roughness: 0.08, metalness: 0, vertexColors: true });
  scene.add(fence(wood, steel), barn(planks, wood, stone, roof, straw, steel, glass), props(straw, steel, wood));
}

function fence(wood: THREE.Material, steel: THREE.Material) {
  const b = new Builder(31), r = rng(8), tint = (): [number, number, number] => { const k = 1.15 + r() * 0.5; return [k * 1.08, k, k * 0.9]; };
  const side = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.45)), a = Math.atan2(-(bz - az), bx - ax);
    const nx = Math.sin(a), nz = Math.cos(a), P = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; return { x, z, y: height(x, z) }; });
    P.forEach((p, i) => {
      const h = 1.3 + r() * 0.12;
      b.pole(wood, 0.088, 0.076, h + 0.4, p.x, p.y + h / 2 - 0.2, p.z, { rot: [(r() - 0.5) * 0.05, r() * 6, (r() - 0.5) * 0.05], tint: tint() });
      if (i === n) return;
      const q = P[i + 1];
      for (const y of [0.36, 0.73, 1.1]) {
        const y0 = p.y + y + (r() - 0.5) * 0.05, y1 = q.y + y + (r() - 0.5) * 0.05, len = L / n + 0.16;
        b.box(wood, len, 0.115 + r() * 0.03, 0.04, (p.x + q.x) / 2 + nx * 0.09, (y0 + y1) / 2, (p.z + q.z) / 2 + nz * 0.09, { rot: [0, 0, Math.atan2(y1 - y0, len)], tint: tint() });
        const last = b as unknown as { parts: Map<THREE.Material, THREE.BufferGeometry[]> }, g = last.parts.get(wood)!.at(-1)!;
        const cx = (p.x + q.x) / 2 + nx * 0.09, cz = (p.z + q.z) / 2 + nz * 0.09; g.translate(-cx, 0, -cz).rotateY(a).translate(cx, 0, cz);
      }
    });
  };
  const { x: X, z: Z } = FIELD, bl = BARN.x - BARN.w / 2 - 0.1, br = BARN.x + BARN.w / 2 + 0.1;
  side(-X, -Z, bl, -Z); side(br, -Z, X, -Z); side(X, -Z, X, GATE.z - GATE.w / 2); side(X, GATE.z + GATE.w / 2, X, Z); side(X, Z, -X, Z); side(-X, Z, -X, -Z);
  // Five-bar gate, closed.
  const gy = height(GATE.x, GATE.z) + 0.12, w = GATE.w - 0.24;
  for (const s of [-1, 1]) b.pole(wood, 0.12, 0.11, 2, GATE.x, gy + 0.72, GATE.z + (s * GATE.w) / 2, { tint: tint() });
  [0.1, 0.32, 0.55, 0.8, 1.1].forEach((y) => b.box(wood, 0.035, 0.09, w, GATE.x - 0.02, gy + y, GATE.z, { tint: tint() }));
  for (const s of [-1, 0, 1]) b.box(wood, 0.05, 1.12, 0.09, GATE.x + 0.02, gy + 0.6, GATE.z + s * (w / 2 - 0.05), { tint: tint() });
  b.box(wood, 0.03, 0.08, Math.hypot(w / 2, 0.95), GATE.x + 0.03, gy + 0.6, GATE.z - w / 4, { rot: [Math.atan2(0.95, w / 2), 0, 0], tint: tint() });
  b.box(wood, 0.03, 0.08, Math.hypot(w / 2, 0.95), GATE.x + 0.03, gy + 0.6, GATE.z + w / 4, { rot: [-Math.atan2(0.95, w / 2), 0, 0], tint: tint() });
  b.box(steel, 0.04, 0.04, 0.34, GATE.x, gy + 1.0, GATE.z + w / 2 + 0.05);
  return b.build();
}

/** Extruded wall with real openings, textured in metres. */
function wall(b: Builder, mat: THREE.Material, outline: number[][], holes: number[][], depth: number, at: [number, number, number], rotY: number, tint: [number, number, number]) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const [x, y, w, h] of holes) s.holes.push(new THREE.Path([[x, y], [x, y + h], [x + w, y + h], [x + w, y]].map(([a, c]) => new THREE.Vector2(a, c))));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  b.add(mat, g, at, { rot: [0, rotY, 0], tint, jitter: 0 });
}

function barn(planks: THREE.Material, wood: THREE.Material, stone: THREE.Material, roof: THREE.Material, straw: THREE.Material, steel: THREE.Material, glass: THREE.Material) {
  const b = new Builder(12), { w, d, eaves: E, ridge: R } = BARN, W = w / 2, D = d / 2, base = 0.42, T = 0.12, dw = 3.4, dh = 3.05;
  const gable = [[-W, base], [W, base], [W, E], [0, R], [-W, E]];
  // Walls: front gable with the main door and hayloft hatch, back gable, two long sides with windows.
  wall(b, planks, [[-W, base], [-dw / 2, base], [-dw / 2, dh], [dw / 2, dh], [dw / 2, base], [W, base], [W, E], [0, R], [-W, E]], [[-0.6, 3.95, 1.2, 1.15]], T, [0, 0, D - T], 0, RED);
  wall(b, planks, gable, [], T, [0, 0, -D], 0, RED);
  const sideWin = [[-3.6, 1.45, 1.05, 0.95], [-0.52, 1.45, 1.05, 0.95], [2.55, 1.45, 1.05, 0.95]];
  for (const s of [-1, 1]) wall(b, planks, [[-D, base], [D, base], [D, E], [-D, E]], sideWin, T, [s * W - (s > 0 ? T : 0), 0, 0], Math.PI / 2, RED);
  // Stone plinth, open at the door.
  for (const s of [-1, 1]) {
    b.box(stone, 0.34, base + 0.5, d + 0.14, s * (W - 0.1), base / 2 - 0.25, 0, { uv: 0.8, upright: true, tint: [1.35, 1.6, 1.8] });
    b.box(stone, W - dw / 2 - 0.06, base + 0.5, 0.34, s * ((W + dw / 2) / 2 + 0.03), base / 2 - 0.25, D - 0.1, { uv: 0.8, upright: true, tint: [1.35, 1.6, 1.8] });
  }
  b.box(stone, w, base + 0.5, 0.34, 0, base / 2 - 0.25, -D + 0.1, { uv: 0.8, upright: true, tint: [1.35, 1.6, 1.8] });
  // White-painted trim.
  const trim = (ww: number, hh: number, dd: number, x: number, y: number, z: number, rot?: [number, number, number]) => b.box(planks, ww, hh, dd, x, y, z, { rot, tint: WHITE, uv: 0.7, jitter: 0.12 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { trim(0.17, E - base, 0.05, sx * (W - 0.07), (E + base) / 2, sz * (D + 0.02)); trim(0.05, E - base, 0.17, sx * (W + 0.02), (E + base) / 2, sz * (D - 0.07)); }
  for (const s of [-1, 1]) trim(0.17, dh - 0.02, 0.06, s * (dw / 2 + 0.09), dh / 2, D + 0.03);
  trim(dw + 0.5, 0.19, 0.07, 0, dh + 0.09, D + 0.035);
  trim(1.5, 0.12, 0.05, 0, 5.16, D + 0.03); trim(1.5, 0.12, 0.05, 0, 3.89, D + 0.03); for (const s of [-1, 1]) trim(0.12, 1.3, 0.05, s * 0.67, 4.52, D + 0.03);
  for (const s of [-1, 1]) for (const [z, y, ww, hh] of sideWin) {
    const cz = -(z + ww / 2), cy = y + hh / 2, x = s * (W + 0.02);
    for (const e of [-1, 1]) { trim(0.05, hh + 0.2, 0.1, x, cy, cz + e * (ww / 2 + 0.05)); trim(0.05, 0.1, ww + 0.3, x, cy + e * (hh / 2 + 0.05), cz); }
    trim(0.04, hh, 0.04, x - s * 0.05, cy, cz); trim(0.04, 0.04, ww, x - s * 0.05, cy, cz); b.box(glass, 0.02, hh, ww, x - s * 0.08, cy, cz);
  }
  // Doors: ledged and braced, folded back against the front wall.
  const leaf = (cx: number, cy: number, lw: number, lh: number, z: number, dir: number) => {
    const n = Math.round(lw / 0.2); for (let i = 0; i < n; i++) b.box(planks, lw / n - 0.008, lh, 0.035, cx - lw / 2 + ((i + 0.5) * lw) / n, cy, z, { tint: RED, uv: 0.5, jitter: 0.3 });
    const f = z + 0.035; for (const e of [-1, 1]) { trim(lw, 0.15, 0.035, cx, cy + e * (lh / 2 - 0.09), f); trim(0.14, lh, 0.036, cx + e * (lw / 2 - 0.07), cy, f); }
    trim(lw - 0.2, 0.14, 0.035, cx, cy, f);
    for (const e of [-1, 1]) { const hh = lh / 2 - 0.2, a = Math.atan2(hh, lw - 0.24) * dir * e; trim(Math.hypot(hh, lw - 0.24), 0.12, 0.03, cx, cy + (e * lh) / 4, f - 0.003, [0, 0, a]); }
    for (const e of [-1, 1]) b.box(steel, 0.42, 0.045, 0.02, cx - dir * (lw / 2 - 0.24), cy + e * (lh / 2 - 0.09), f + 0.028);
  };
  leaf(-dw / 2 - dw / 4 - 0.12, dh / 2 + 0.07, dw / 2 - 0.05, dh - 0.18, D + 0.075, -1); leaf(dw / 2 + dw / 4 + 0.12, dh / 2 + 0.07, dw / 2 - 0.05, dh - 0.18, D + 0.075, 1);
  // Roof: two iron slopes over purlins, with bargeboards, ridge cap and gutters.
  const over = 0.45, rise = R - E, slope = Math.atan2(rise, W), len = Math.hypot(rise, W) + over, long = d + 0.9;
  for (const s of [-1, 1]) {
    const cx = (s * (len / 2) * Math.cos(slope)), cy = R + 0.1 - (len / 2) * Math.sin(slope), g = new THREE.BoxGeometry(len, 0.035, long), uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getZ(i) * 0.42, p.getX(i) * 0.42);
    b.add(roof, g, [cx, cy, 0], { rot: [0, 0, -s * slope], tint: [2.3, 2.35, 2.4], jitter: 0 });
    for (const z of [-1, 1]) trim(len, 0.2, 0.05, cx, cy - 0.07, z * (long / 2 - 0.02), [0, 0, -s * slope]);
    for (let i = 0; i < 9; i++) b.box(wood, 0.07, 0.13, long - 0.7, s * (0.35 + i * 0.52) * Math.cos(slope), R - 0.02 - (0.35 + i * 0.52) * Math.sin(slope), 0, { rot: [0, 0, -s * slope], tint: 0.8 });
    const gx = s * (len * Math.cos(slope) + 0.03), gyy = R + 0.02 - len * Math.sin(slope), gut = new THREE.CylinderGeometry(0.075, 0.075, long, 8, 1, true, 0, Math.PI); b.add(steel, gut, [gx, gyy, 0], { rot: [Math.PI / 2, 0, 0], tint: 0.7 });
    b.pole(steel, 0.045, 0.045, gyy + 0.2, s * (W + 0.12), gyy / 2, D - 0.32, { tint: 0.7 });
  }
  b.box(roof, 0.42, 0.05, long + 0.02, 0, R + 0.125, 0, { tint: 1.7 });
  // Inside: floor, frame, loft and straw, seen through the open doors.
  b.box(straw, w - 0.3, 0.1, d - 0.3, 0, 0.0, 0, { uv: 0.6, tint: [0.75, 0.6, 0.36] });
  b.box(planks, w - 0.3, 0.1, d * 0.55, 0, 3.35, -d * 0.2, { uv: 0.5, tint: 1.6 });
  for (const sx of [-1, 1]) for (const z of [-3.2, 0, 3.2]) { b.box(wood, 0.2, 3.35, 0.2, sx * 1.95, 1.7, z, { tint: 1.1 }); b.box(wood, 0.13, 1.1, 0.13, sx * 2.35, 3.0, z, { rot: [0, 0, -sx * 0.78], tint: 1.1 }); }
  for (const z of [-3.2, 0, 3.2]) b.box(wood, w - 0.3, 0.24, 0.18, 0, 3.42, z, { tint: 1.1 });
  const r = rng(4); for (let i = 0; i < 9; i++) bale(b, straw, -3.1 + (i % 3) * 1.02, 0.28 + Math.floor(i / 3) * 0.44, -3.6 + r() * 0.1, 0);
  for (let i = 0; i < 4; i++) bale(b, straw, 2.9, 0.28 + (i >> 1) * 0.44, -3.2 + (i % 2) * 1.05, Math.PI / 2);
  // Lamp over the door.
  b.pole(steel, 0.018, 0.018, 0.5, 0, 3.58, D + 0.26, { rot: [Math.PI / 2, 0, 0], tint: 0.4 }); b.add(steel, new THREE.ConeGeometry(0.2, 0.17, 18, 1, true), [0, 3.5, D + 0.5], { tint: 0.4 });
  const g = b.build(new THREE.Vector3(BARN.x, BARN_Y, BARN.z)); g.name = 'barn'; return g;
}

function bale(b: Builder, straw: THREE.Material, x: number, y: number, z: number, a: number) {
  b.box(straw, 0.98, 0.42, 0.48, x, y, z, { rot: [0, a, 0], uv: 1.1, tint: [1.02, 0.84, 0.46] });
  for (const s of [-0.22, 0.22]) b.box(straw, 0.014, 0.432, 0.492, x + Math.cos(a) * s, y, z - Math.sin(a) * s, { rot: [0, a, 0], tint: [0.12, 0.2, 0.3] });
}

function props(straw: THREE.Material, steel: THREE.Material, wood: THREE.Material) {
  const b = new Builder(21), at = (x: number, z: number) => height(x, z);
  const bx = BARN.x + 4.1, bz = BARN.z + BARN.d / 2 + 1.0, y = BARN_Y + 0.2;
  bale(b, straw, bx, y, bz, 0.08); bale(b, straw, bx + 1.06, y, bz - 0.03, -0.05); bale(b, straw, bx + 0.45, y + 0.43, bz - 0.02, 0.16); bale(b, straw, bx + 1.5, at(bx + 1.5, bz + 1.1) + 0.2, bz + 1.0, 0.9);
  // Galvanised trough on timber bearers.
  const { x, z } = TROUGH, ty = at(x, z), L = 1.9;
  for (const s of [-1, 1]) { b.box(steel, L, 0.42, 0.025, x, ty + 0.36, z + s * 0.3, { rot: [s * 0.12, 0, 0] }); b.box(steel, 0.025, 0.42, 0.62, x + (s * L) / 2, ty + 0.36, z); b.box(wood, 0.14, 0.16, 0.8, x + s * 0.65, ty + 0.07, z, { tint: 1.2 }); b.box(steel, L + 0.05, 0.03, 0.05, x, ty + 0.57, z + s * 0.33); }
  b.box(steel, L, 0.02, 0.55, x, ty + 0.17, z);
  const g = b.build(), water = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.03, 0.6), new THREE.MeshStandardMaterial({ color: '#10181a', roughness: 0.04 }));
  water.rotation.x = -Math.PI / 2; water.position.set(x, ty + 0.5, z); g.add(water); return g;
}
