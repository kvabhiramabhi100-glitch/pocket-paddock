import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { bodyMaterial, fleeceMaterial, fleeceShadow, type FleeceUniforms } from './materials';

export const NU = 48, NV = 64;                                 // fleece grid, matching tools/build-sheep.py
const CW = 128, CH = 176;                                        // clip map size: round the body by nose to tail
export const WALK_SPEED = 0.70 / 1.10;                         // metres a second at which the walk cycle's feet do not slide
export interface Contact { point: THREE.Vector3; normal: THREE.Vector3; rest: THREE.Vector3 }
export const SHINE = 3;                                        // seconds a picked sheep glows
type Clip = 'walk' | 'idle' | 'graze';

/** Turns loaded meshes into shared geometry once; every sheep then reuses it. */
export class SheepKit {
  roots: Float32Array; area: Float32Array;                      // skin position and share of the skin for every texel
  constructor(public gltf: GLTF, public wool: THREE.Data3DTexture, public curl: THREE.DataTexture) {
    gltf.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh || !m.name.startsWith('fleece')) return;
      const g = new THREE.InstancedBufferGeometry(); g.index = m.geometry.index; for (const k in m.geometry.attributes) g.setAttribute(k, m.geometry.attributes[k]); g.instanceCount = 1; m.geometry = g;
    });
    // Skin position under every texel of the clip map, so the clippers cut a true circle on the animal.
    const root = (gltf.scene.getObjectByName('fleece') as THREE.SkinnedMesh).geometry.getAttribute('_root'), v = new THREE.Vector3(), w = new THREE.Vector3(); this.roots = new Float32Array(CW * CH * 3);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const gx = ((x + 0.5) / CW) * NU, gy = ((y + 0.5) / CH) * NV, i = Math.min(NU - 1, gx | 0), j = Math.min(NV - 1, gy | 0), a = gx - i, b = gy - j; w.set(0, 0, 0);
      for (const [p, q, k] of [[0, 0, (1 - a) * (1 - b)], [1, 0, a * (1 - b)], [0, 1, (1 - a) * b], [1, 1, a * b]]) w.addScaledVector(v.fromBufferAttribute(root, (j + q) * (NU + 1) + i + p), k);
      this.roots.set([w.x, w.y, w.z], (y * CW + x) * 3);
    }
    const at = (x: number, y: number, o: THREE.Vector3) => o.fromArray(this.roots, (Math.min(CH - 1, y) * CW + (x % CW)) * 3), a = new THREE.Vector3(), b = new THREE.Vector3(); let sum = 0; this.area = new Float32Array(CW * CH);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { at(x, y, v); at(x + 1, y, a).sub(v); at(x, y + 1, b).sub(v); sum += this.area[y * CW + x] = a.cross(b).length(); }
    for (let i = 0; i < this.area.length; i++) this.area[i] /= sum;
  }
}

export class Sheep {
  root: THREE.Group; mixer: THREE.AnimationMixer; clip: Clip = 'graze';
  heading: number; look = new THREE.Vector2(); lookGoal = new THREE.Vector2(); shells = 5; cut = 0;
  private acts: Record<Clip, THREE.AnimationAction>; private mesh: Record<'body' | 'fleece' | 'body_far' | 'fleece_far', THREE.SkinnedMesh>;
  private u: FleeceUniforms; private map = new Uint8Array(CW * CH).fill(255); private bones: THREE.Object3D[]; private base = [0, 1, 2, 3].map(() => new THREE.Quaternion());
  /** Seconds left of a head shake, and of a bleat. */
  joy = 0; voice = 0;
  /** Seconds left of the glow that marks a freshly picked sheep: quick in, two soft pulses, slow out. */
  shine = 0;
  private regrow = 0; private near = true;

  constructor(private kit: SheepKit, index: number, mainCam: THREE.Camera, r: () => number) {
    this.root = clone(kit.gltf.scene) as THREE.Group; this.heading = r() * 6.28; this.root.rotation.y = this.heading; this.root.scale.setScalar(0.94 + r() * 0.12); this.root.name = `sheep${index}`;
    const tex = new THREE.DataTexture(this.map, CW, CH, THREE.RedFormat, THREE.UnsignedByteType); tex.wrapS = THREE.RepeatWrapping; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const k = 0.93 + r() * 0.12; this.u = { uShells: { value: 5 }, uClip: { value: tex }, uTone: { value: new THREE.Color(k, k * (0.975 + r() * 0.03), k * (0.92 + r() * 0.08)) }, uPale: { value: index % 5 < 2 ? 1 : 0 }, uWool: { value: kit.wool }, uCurl: { value: kit.curl }, uRoot: { value: this.root.position }, uGlow: { value: 0 } };
    const skin = bodyMaterial(this.u), wool = fleeceMaterial(this.u), shade = fleeceShadow(this.u), found: Record<string, THREE.SkinnedMesh> = {};
    this.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) found[m.name] = m; }); this.mesh = found as typeof this.mesh;
    for (const [n, m] of Object.entries(found)) {
      m.material = n.startsWith('fleece') ? wool : skin; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.55, 0.1), 1.1);
      if (!n.startsWith('fleece')) continue;
      const g = m.geometry as THREE.InstancedBufferGeometry;    // shared, so the layer count is set just before each draw
      m.onBeforeRender = (_r, _s, cam) => { const c = cam === mainCam ? this.shells : 3; g.instanceCount = c; this.u.uShells.value = c; (m.material as THREE.ShaderMaterial).uniformsNeedUpdate = true; };
      m.customDepthMaterial = shade; m.onBeforeShadow = () => { g.instanceCount = 1; };
    }
    this.bones = ['neck1', 'neck2', 'head', 'jaw'].map((n) => this.root.getObjectByName(n)!); this.bones.forEach((b, i) => this.base[i].copy(b.quaternion));
    this.mixer = new THREE.AnimationMixer(this.root); this.acts = Object.fromEntries(kit.gltf.animations.map((c) => [c.name, this.mixer.clipAction(c)])) as typeof this.acts;
    for (const a of Object.values(this.acts)) { a.play(); a.setEffectiveWeight(0); a.time = r() * a.getClip().duration; } this.acts.graze.setEffectiveWeight(1); this.weight.graze = 1;
    this.detail(false, 5);
  }
  private weight: Record<Clip, number> = { walk: 0, idle: 0, graze: 0 };
  play(c: Clip, speed = 1) { this.clip = c; if (c === 'walk') this.acts.walk.timeScale = speed; }

  /** How far the walk has blended in, so the body starts and stops with the feet. */
  get stride() { return this.weight.walk; }
  setPace(v: number) { this.acts.walk.timeScale = v; }

  detail(near: boolean, shells: number) {
    this.shells = shells; this.near = near; const bare = this.cut > 0.985;
    this.mesh.body.visible = near; this.mesh.body_far.visible = !near; this.mesh.fleece.visible = near && !bare; this.mesh.fleece_far.visible = !near && !bare;
  }
  update(dt: number) {
    if (this.shine > 0) { this.shine = Math.max(0, this.shine - dt); const t = SHINE - this.shine; this.u.uGlow.value = THREE.MathUtils.smoothstep(t, 0, 0.25) * THREE.MathUtils.smoothstep(this.shine, 0, 1.2) * (0.82 + 0.18 * Math.cos((t - 0.25) * 4.2)); }
    // Move the clip weights towards the current one at a natural pace: heads take longer than feet.
    const rate = dt / (this.clip === 'graze' || this.weight.graze > 0.02 ? 0.95 : 0.4); let sum = 0;
    for (const c of ['walk', 'idle', 'graze'] as const) { const t = this.clip === c ? 1 : 0; this.weight[c] += THREE.MathUtils.clamp(t - this.weight[c], -rate, rate); sum += this.weight[c]; }
    for (const c of ['walk', 'idle', 'graze'] as const) { const w = this.weight[c] / (sum || 1); this.acts[c].setEffectiveWeight(w * w * (3 - 2 * w)); }
    this.bones.forEach((b, i) => b.quaternion.copy(this.base[i])); this.mixer.update(dt); this.bones.forEach((b, i) => this.base[i].copy(b.quaternion));
    this.look.lerp(this.lookGoal, 1 - Math.exp(-3.5 * dt));
    if (this.joy > 0) { this.joy = Math.max(0, this.joy - dt); const k = Math.sin(this.joy * 34) * Math.sin(Math.PI * Math.min(1, this.joy / 0.9)) ** 0.7 * 0.17; for (let i = 0; i < 3; i++) this.bones[i].quaternion.multiply(q.setFromEuler(e.set(0, k * 0.5, k * (0.6 + i * 0.5)))); }
    if (this.voice > 0) { this.voice -= dt; this.bones[3].quaternion.multiply(q.setFromEuler(e.set(0.30 * Math.min(1, this.voice * 7, (0.9 - this.voice) * 9), 0, 0))); }
    if (this.look.lengthSq() > 1e-5) this.bones.forEach((b, i) => { if (i > 2) return; q.setFromEuler(e.set(-this.look.y * [0.3, 0.3, 0.4][i], this.look.x * [0.36, 0.36, 0.28][i], 0, 'YXZ')); b.quaternion.multiply(q); });
    if (this.regrow > 0) { this.regrow -= dt; let done = true; for (let i = 0; i < this.map.length; i++) if (this.map[i] < 255) { this.map[i] = Math.min(255, this.map[i] + dt * 230 * (0.6 + ((i * 7919) % 97) / 120)); done = false; } this.u.uClip.value.needsUpdate = true; if (done) this.regrow = 0; this.measure(); }
  }

  /** Where a ray meets the animal: map coordinates if it hits wool or trunk. */
  hit(ray: THREE.Raycaster) {
    s.set(this.root.position, 1.15).center.y += 0.55; if (!ray.ray.intersectsSphere(s)) return null;
    const a = ray.intersectObject(this.mesh.fleece_far, false)[0], b = ray.intersectObject(this.mesh.body_far, false)[0];
    if (!a && !b) return null; return { distance: Math.min(a?.distance ?? 1e9, b?.distance ?? 1e9), point: (a ?? b).point, uv: a?.uv ?? null };
  }
  /** Finds the spot a clipper would touch: the skin under the pointer, or the wool where only wool is there. `rest` is in the unposed animal's space. */
  probe(ray: THREE.Raycaster): Contact | null {
    s.set(this.root.position, 1.15).center.y += 0.55; if (!ray.ray.intersectsSphere(s)) return null;
    const body = this.mesh.body_far, h = ray.intersectObject(body, false)[0] ?? ray.intersectObject(this.mesh.fleece_far, false)[0]; if (!h?.face || !h.barycoord) return null;
    const p = (h.object as THREE.Mesh).geometry.getAttribute(h.object === body ? 'position' : '_root'), rest = new THREE.Vector3(), { a, b, c } = h.face;
    rest.addScaledVector(t.fromBufferAttribute(p, a), h.barycoord.x).addScaledVector(t.fromBufferAttribute(p, b), h.barycoord.y).addScaledVector(t.fromBufferAttribute(p, c), h.barycoord.z);
    return { point: h.point, normal: h.face.normal.clone().transformDirection(h.object.matrixWorld), rest };
  }
  /** Removes wool around a point on the skin. Returns the share of the whole fleece that came off. */
  shear(p: THREE.Vector3, radius: number) {
    const R = this.kit.roots, A = this.kit.area, r2 = radius * radius * 1.21; let cut = 0;
    for (let i = 0, k = 0; i < this.map.length; i++, k += 3) {
      const x = R[k] - p.x, y = R[k + 1] - p.y, z = R[k + 2] - p.z, d = x * x + y * y + z * z; if (d > r2 || !this.map[i]) continue;
      const v = 255 * THREE.MathUtils.smoothstep(Math.sqrt(d), radius * 0.74, radius * 1.1); if (v < this.map[i]) { cut += ((this.map[i] - v) / 255) * A[i]; this.map[i] = v; }
    }
    if (cut) { this.regrow = 0; this.u.uClip.value.needsUpdate = true; this.measure(); } return cut;
  }
  /** Drops scraps no clipper stroke should have to chase, and everything once the job is nearly done. Returns where they fell from. */
  tidy() {
    const n = this.map.length, seen = new Uint8Array(n), A = this.kit.area, R = this.kit.roots, fell: THREE.Vector3[] = [], all = this.cut > 0.86; let gone = false;
    // Slivers between two strokes: wool with bare skin close by on both sides, across or along.
    const old = this.map.slice(), bare = (x: number, y: number) => y >= 0 && y < CH && old[y * CW + ((x + CW) % CW)] < 64, near = (x: number, y: number, dx: number, dy: number) => { for (let k = 1; k < 5; k++) if (bare(x + dx * k, y + dy * k)) return k; return 99; };
    for (let y = 0, i = 0; y < CH; y++) for (let x = 0; x < CW; x++, i++) if (old[i] >= 64 && (near(x, y, 1, 0) + near(x, y, -1, 0) < 6 || near(x, y, 0, 1) + near(x, y, 0, -1) < 6)) { this.map[i] = 0; gone = true; }
    for (let i = 0; i < n; i++) {
      if (seen[i] || this.map[i] < 64) continue; const part = [i]; let size = 0; seen[i] = 1;
      for (let k = 0; k < part.length; k++) {
        const c = part[k], x = c % CW, y = (c - x) / CW; size += A[c];
        for (const m of [y * CW + ((x + 1) % CW), y * CW + ((x + CW - 1) % CW), y ? c - CW : c, y < CH - 1 ? c + CW : c]) if (!seen[m] && this.map[m] >= 64) { seen[m] = 1; part.push(m); }
      }
      if (size > 0.05 && !all) continue; gone = true; for (const c of part) this.map[c] = 0;
      for (let k = 0; k < Math.min(14, 2 + size * 400); k++) fell.push(this.root.localToWorld(new THREE.Vector3().fromArray(R, part[(k * 7919) % part.length] * 3)));
    }
    if (gone) { if (all) this.map.fill(0); this.u.uClip.value.needsUpdate = true; this.measure(); } return fell;
  }
  get bare() { return this.cut > 0.985; }
  regrowWool() { this.regrow = 4; this.cut = Math.min(this.cut, 0.98); this.detail(this.near, this.shells); }
  private measure() { let n = 0; const A = this.kit.area; for (let i = 0; i < this.map.length; i++) if (this.map[i] < 128) n += A[i]; const was = this.cut > 0.985; this.cut = n; if (was !== this.cut > 0.985) this.detail(this.near, this.shells); }
}
const q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Sphere(), t = new THREE.Vector3();
