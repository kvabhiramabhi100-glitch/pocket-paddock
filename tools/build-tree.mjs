// Turns the ~2M triangle Poly Haven tree scan into two phone-sized trees:
// a simplified trunk and branch mesh, plus foliage cards placed where the scan has leaves.
// Also writes four chunks of real foliage for tools/bake.mjs to photograph onto the cards.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Document, NodeIO } from '@gltf-transform/core';

const dir = 'raw/tree_small_02/1k/';
const gltf = JSON.parse(readFileSync(dir + 'tree_small_02_1k.gltf'));
const bin = readFileSync(dir + 'tree_small_02.bin');
const buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
const read = (i) => {
  const a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView];
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type] * a.count;
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
  return new T(buf, (v.byteOffset ?? 0) + (a.byteOffset ?? 0), n);
};
const prims = Object.fromEntries(gltf.meshes[0].primitives.map((p) => [
  gltf.materials[p.material].name.replace('tree_small_02_', ''),
  { pos: read(p.attributes.POSITION), nor: read(p.attributes.NORMAL), uv: read(p.attributes.TEXCOORD_0), idx: Uint32Array.from(read(p.indices)) },
]));

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ---- foliage clusters
const L = prims.leaves;
const tri = L.idx.length / 3;
const cen = new Float32Array(tri * 3);
for (let t = 0; t < tri; t++) for (let k = 0; k < 3; k++)
  cen[t * 3 + k] = (L.pos[L.idx[t * 3] * 3 + k] + L.pos[L.idx[t * 3 + 1] * 3 + k] + L.pos[L.idx[t * 3 + 2] * 3 + k]) / 3;

function clusters(K) {
  const S = 30000, pts = Array.from({ length: S }, () => { const t = Math.floor(rnd() * tri) * 3; return [cen[t], cen[t + 1], cen[t + 2]]; });
  let c = pts.slice(0, K).map((p) => [...p]);
  let n;
  for (let it = 0; it < 12; it++) {
    const sum = c.map(() => [0, 0, 0]); n = new Array(K).fill(0);
    for (const p of pts) {
      let b = 0, bd = 1e9;
      for (let i = 0; i < K; i++) { const d = (p[0] - c[i][0]) ** 2 + (p[1] - c[i][1]) ** 2 + (p[2] - c[i][2]) ** 2; if (d < bd) { bd = d; b = i; } }
      n[b]++; for (let k = 0; k < 3; k++) sum[b][k] += p[k];
    }
    c = c.map((o, i) => (n[i] ? sum[i].map((v) => v / n[i]) : o));
  }
  return c.map((p, i) => ({ p, n: n[i] }));
}
const near = clusters(370), far = clusters(54);

// ---- foliage chunks for the bake
mkdirSync('raw/bake', { recursive: true });
const picks = [...near].sort((a, b) => b.n - a.n).filter((_, i) => i % 9 === 4).slice(0, 4);
const chunkMeta = [];
const parts = [];
let off = 0;
for (const { p } of picks) {
  const out = [];
  for (const [name, mat, R] of [['leaves', 0, 0.36], ['branches', 1, 0.36]]) {
    const M = prims[name];
    for (let t = 0; t < M.idx.length; t += 3) {
      const [a, b, c] = [M.idx[t], M.idx[t + 1], M.idx[t + 2]];
      const x = M.pos[a * 3] - p[0], y = M.pos[a * 3 + 1] - p[1], z = M.pos[a * 3 + 2] - p[2];
      if (x * x + y * y + z * z > R * R) continue;
      for (const v of [a, b, c]) out.push(M.pos[v * 3] - p[0], M.pos[v * 3 + 1] - p[1], M.pos[v * 3 + 2] - p[2], M.uv[v * 2], M.uv[v * 2 + 1], mat);
    }
  }
  const f = Float32Array.from(out); chunkMeta.push({ offset: off, floats: f.length }); off += f.length; parts.push(Buffer.from(f.buffer));
}
writeFileSync('raw/bake/leaf-chunks.bin', Buffer.concat(parts));
writeFileSync('raw/bake/leaf-chunks.json', JSON.stringify(chunkMeta));

// ---- trunk and branches, simplified; both UV sets land in one 2:1 bark atlas
await MeshoptSimplifier.ready;
function simplify(M, tris, uOff) {
  const attr = new Float32Array((M.pos.length / 3) * 2); attr.set(M.uv);
  const [idx, err] = MeshoptSimplifier.simplifyWithAttributes(M.idx, M.pos, 3, attr, 2, [0.4, 0.4], null, tris * 3, 1, []);
  let out = idx;
  if (idx.length > tris * 3 * 1.3) [out] = MeshoptSimplifier.simplifySloppy(M.idx, M.pos, 3, null, tris * 3, 1);
  const map = new Map(), pos = [], nor = [], uv = [], ind = [];
  for (const v of out) {
    if (!map.has(v)) {
      map.set(v, map.size); pos.push(...M.pos.subarray(v * 3, v * 3 + 3)); nor.push(...M.nor.subarray(v * 3, v * 3 + 3));
      const u = M.uv[v * 2], w = M.uv[v * 2 + 1];
      uv.push(uOff + Math.min(Math.max(u, 0.004), 0.996) * 0.5, w);
    }
    ind.push(map.get(v));
  }
  console.log('simplified', M.idx.length / 3, '->', ind.length / 3, 'err', err.toFixed(3));
  return { pos, nor, uv, ind };
}
const merge = (...m) => m.reduce((a, b) => { const o = a.pos.length / 3; a.pos.push(...b.pos); a.nor.push(...b.nor); a.uv.push(...b.uv); for (const i of b.ind) a.ind.push(i + o); return a; });
const uvr = (M) => { let a = 1e9, b = -1e9; for (const v of M.uv) { a = Math.min(a, v); b = Math.max(b, v); } return [a, b]; };
console.log('uv ranges', uvr(prims.trunk), uvr(prims.branches));

// ---- cards: quads with normals pushed outwards from the crown so the tree shades as one volume
const crown = [0.15, 2.95, 0.75];
function cards(list, size) {
  const pos = [], nor = [], uv = [], ind = [], col = [];
  list.forEach(({ p }, i) => {
    const s = size * (0.85 + rnd() * 0.35), yaw = rnd() * Math.PI * 2, tilt = (rnd() - 0.5) * 1.3, roll = (rnd() - 0.5) * 1.2;
    let r = [Math.cos(yaw), 0, Math.sin(yaw)], f = [-Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)];
    let u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    if (u[1] < 0) u = u.map((v) => -v);
    const c = Math.cos(roll), q = Math.sin(roll), r2 = r.map((v, k) => v * c + u[k] * q), u2 = u.map((v, k) => v * c - r[k] * q);
    const d = p.map((v, k) => (v - crown[k]) / [1.45, 1.55, 2.1][k]), len = Math.hypot(...d);
    const shade = Math.min(1, 0.38 + 0.5 * len + 0.18 * d[1]);   // darker inside and underneath
    const cu = (i % 2) * 0.5, cv = (Math.floor(i / 2) % 2) * 0.5, o = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const v = p.map((w, k) => w + (r2[k] * a + u2[k] * b) * s * 0.5); pos.push(...v);
      const n = v.map((w, k) => (w - crown[k]) + (k === 1 ? 0.55 : 0)), l = Math.hypot(...n) || 1; nor.push(...n.map((w) => w / l));
      uv.push(cu + (a + 1) * 0.25, cv + (1 - b) * 0.25); col.push(shade, shade, shade, 1);
    }
    ind.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return { pos, nor, uv, ind, col };
}

const doc = new Document(), b = doc.createBuffer(), scene = doc.createScene();
const add = (name, m) => {
  const P = doc.createPrimitive(), A = (arr, t) => doc.createAccessor().setArray(arr).setType(t).setBuffer(b);
  P.setAttribute('POSITION', A(Float32Array.from(m.pos), 'VEC3')).setAttribute('NORMAL', A(Float32Array.from(m.nor), 'VEC3')).setAttribute('TEXCOORD_0', A(Float32Array.from(m.uv), 'VEC2'));
  if (m.col) P.setAttribute('COLOR_0', A(Float32Array.from(m.col), 'VEC4'));
  P.setIndices(A(Uint16Array.from(m.ind), 'SCALAR'));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(P)));
};
add('wood_near', merge(simplify(prims.trunk, 1500, 0), simplify(prims.branches, 1300, 0.5)));
add('leaves_near', cards(near, 0.78));
add('wood_far', simplify(prims.trunk, 120, 0));
add('leaves_far', cards(far, 1.6));
mkdirSync('public/assets/models', { recursive: true });
await new NodeIO().write('public/assets/models/tree.glb', doc);
console.log('tree.glb written', near.length, far.length);
