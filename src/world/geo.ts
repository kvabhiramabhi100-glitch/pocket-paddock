import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './layout';

type V3 = [number, number, number];
export interface PartOptions { rot?: V3; tint?: number | V3; jitter?: number; uv?: number; upright?: boolean }

/** Collects simple parts, with texture coordinates in metres and grain along the length, then merges them per material. */
export class Builder {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private r: () => number;
  constructor(seed = 3) { this.r = rng(seed); }

  add(mat: THREE.Material, g: THREE.BufferGeometry, at: V3, o: PartOptions = {}) {
    if (o.rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...o.rot)));
    g.translate(...at);
    const n = g.attributes.position.count, t = typeof o.tint === 'number' ? [o.tint, o.tint, o.tint] : o.tint ?? [1, 1, 1], j = 1 + (this.r() - 0.5) * (o.jitter ?? 0.25), c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set([t[0] * j, t[1] * j, t[2] * j], i * 3);
    if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const flat = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) flat.deleteAttribute(k);
    (this.parts.get(mat) ?? this.parts.set(mat, []).get(mat)!).push(flat);
  }
  /** Timber or sheet: v runs along the longest side. */
  box(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, o: PartOptions = {}) {
    const g = new THREE.BoxGeometry(w, h, d), s = o.uv ?? 1, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, off = [this.r() * 5, this.r() * 5];
    const long = o.upright ? 1 : w >= h && w >= d ? 0 : h >= d ? 1 : 2, P = (i: number, a: number) => (a === 0 ? p.getX(i) : a === 1 ? p.getY(i) : p.getZ(i));
    for (let i = 0; i < p.count; i++) {
      const f = Math.abs(n.getX(i)) > 0.5 ? 0 : Math.abs(n.getY(i)) > 0.5 ? 1 : 2, ax = [0, 1, 2].filter((a) => a !== f), v = ax.includes(long) ? long : ax[1], u = ax.find((a) => a !== v)!;
      uv.setXY(i, P(i, u) * s + off[0], P(i, v) * s + off[1]);
    }
    this.add(mat, g, [x, y, z], o);
  }
  /** Round timber with a slightly uneven outline. */
  pole(mat: THREE.Material, r0: number, r1: number, len: number, x: number, y: number, z: number, o: PartOptions = {}) {
    const g = new THREE.CylinderGeometry(r1, r0, len, 9, 3), p = g.attributes.position, uv = g.attributes.uv, a = this.r() * 6, u0 = this.r() * 3;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), pz = p.getZ(i), t = Math.atan2(pz, px), k = 1 + 0.07 * Math.sin(t * 2 + a) + 0.05 * Math.sin(t * 3 + p.getY(i) * 2 + a * 2); p.setX(i, px * k); p.setZ(i, pz * k);
      uv.setXY(i, uv.getX(i) * r0 * 6.3 * (o.uv ?? 1) + u0, uv.getY(i) * len * (o.uv ?? 1) + u0);
    }
    g.computeVertexNormals(); this.add(mat, g, [x, y, z], o);
  }
  build(at = new THREE.Vector3()) {
    const out = new THREE.Group(); out.position.copy(at);
    for (const [m, list] of this.parts) { const o = new THREE.Mesh(mergeGeometries(list), m); o.castShadow = o.receiveShadow = true; out.add(o); }
    return out;
  }
}
