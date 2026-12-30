import * as THREE from 'three';
import type { Sound } from '../core/sound';
import type { Contact } from './sheep';

const Z = new THREE.Vector3(0, 0, 1), TURNS = 26, SIDES = 6;
/** The electric handpiece. Local +z is the cutting edge, +y points away from the animal; the origin sits between the comb teeth. */
export class Clipper {
  group = new THREE.Group(); on = false;
  private tool = new THREE.Group(); private cutter = new THREE.Group(); private cable: THREE.Mesh; private spot: Contact | null = null; private heading = new THREE.Vector3(0, 1, 0); private last = new THREE.Vector3();
  private goal = new THREE.Vector3(); private turn = new THREE.Quaternion(); private t = 0; private load = 0; private shown = 0;
  constructor() {
    const steel = new THREE.MeshStandardMaterial({ color: 0x8d9499, metalness: 0.55, roughness: 0.34, envMapIntensity: 3 }), dark = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.62 }), red = new THREE.MeshStandardMaterial({ color: 0xa3160f, roughness: 0.36 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; to.add(o); return o; };
    const lathe = (pts: number[][]) => new THREE.LatheGeometry(pts.map(([r, l]) => new THREE.Vector2(r, l)), 20).rotateX(-Math.PI / 2);   // profile runs back from the head
    const tooth = (w: number, l: number, h: number) => { const g = new THREE.BoxGeometry(w, h, l, 1, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) { p.setX(i, p.getX(i) * 0.3); p.setY(i, p.getY(i) * 0.35 - h * 0.3); } g.computeVertexNormals(); return g; };
    // Comb, cutter and the steel head that carries them.
    add(new THREE.BoxGeometry(0.150, 0.007, 0.040), steel, this.tool, 0, 0.004, -0.030); for (let i = 0; i < 13; i++) add(tooth(0.0072, 0.040, 0.007), steel, this.tool, (i - 6) * 0.0119, 0.004, 0.008);
    add(new THREE.BoxGeometry(0.112, 0.006, 0.026), steel, this.cutter, 0, 0.0115, -0.026); for (let i = 0; i < 4; i++) add(tooth(0.017, 0.026, 0.006), steel, this.cutter, (i - 1.5) * 0.030, 0.0115, -0.002); this.tool.add(this.cutter);
    const handle = new THREE.Group(); handle.position.set(0, 0.016, -0.038); handle.rotation.x = 0.36; this.tool.add(handle);
    const wedge = new THREE.CylinderGeometry(0.030, 0.056, 0.100, 24).rotateX(-Math.PI / 2).scale(1, 0.62, 1); add(wedge, steel, handle, 0, 0.006, -0.036);
    add(lathe([[0.020, 0.072], [0.032, 0.076], [0.033, 0.10], [0.030, 0.135], [0.031, 0.19], [0.035, 0.235], [0.034, 0.262]]), red, handle, 0, 0.010);
    add(lathe([[0.034, 0.262], [0.036, 0.266], [0.036, 0.300], [0.028, 0.316], [0.012, 0.322], [0.010, 0.36], [0, 0.362]]), dark, handle, 0, 0.010);
    for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(0.0315, 0.0022, 6, 24), dark, handle, 0, 0.010, -0.135 - i * 0.014);
    add(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 16), dark, handle, 0, 0.034, -0.052); add(new THREE.BoxGeometry(0.012, 0.007, 0.024), dark, handle, 0, 0.043, -0.215);
    this.tail.position.set(0, 0.010, -0.355); handle.add(this.tail);
    const g = new THREE.BufferGeometry(), idx: number[] = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((TURNS + 1) * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((TURNS + 1) * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < TURNS; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES); idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); } g.setIndex(idx);
    this.cable = new THREE.Mesh(g, dark); this.cable.frustumCulled = false; this.tool.scale.setScalar(1.25); this.group.add(this.tool, this.cable); this.group.visible = false;
  }
  private tail = new THREE.Object3D();
  /** Bring the clipper out for a picked sheep, or put it away. */
  show(v: boolean, cam: THREE.PerspectiveCamera) { if (v && !this.group.visible) { this.rest(cam); this.tool.position.copy(this.goal).addScaledVector(U3.set(0, -1, 0), 0.5); this.tool.quaternion.copy(this.turn); this.shown = 0; } this.group.visible = v; this.on = false; this.spot = null; }
  /** Press on at a contact point. `cut` is how much wool just came off, which loads the motor. */
  touch(c: Contact, cut: number) {
    A.copy(c.point).sub(this.last); if (this.spot && A.lengthSq() > 4e-5 && A.lengthSq() < 0.2) this.heading.lerp(A.normalize(), 0.3).normalize(); this.last.copy(c.point);
    this.spot = c; this.load = Math.min(1, this.load + cut * 40);
  }
  lift() { this.on = false; this.spot = null; }
  get strain() { return this.load; }
  private rest(cam: THREE.PerspectiveCamera) {
    // Parked low in the right-hand corner, comb up, clear of the animal.
    const d = 1.9, h = Math.tan((cam.fov * Math.PI) / 360) * d; this.goal.set(Math.min(h * cam.aspect * 0.74, 0.62), -h * (cam.aspect < 1 ? 0.40 : 0.42), -d).applyMatrix4(cam.matrixWorld);
    A.set(-0.42, 0.88, -0.2).normalize(); N3.set(0.1, 0.25, 1); N3.addScaledVector(A, -N3.dot(A)).normalize(); this.turn.setFromRotationMatrix(M.makeBasis(B.crossVectors(N3, A), N3, A)).premultiply(cam.quaternion);
  }
  update(dt: number, cam: THREE.PerspectiveCamera) {
    if (!this.group.visible) return; this.t += dt; this.load *= Math.exp(-5 * dt); this.shown = Math.min(1, this.shown + dt * 2);
    const c = this.spot; let k = 7;
    if (c) {
      // Lie flat to the skin, comb leading along the stroke, handle tipped towards whoever is holding it.
      B.copy(cam.position).sub(c.point).normalize(); const up = N3.copy(c.normal).lerp(B, 0.35).normalize(); A.copy(this.heading).addScaledVector(up, -this.heading.dot(up)); if (A.lengthSq() < 0.02) A.set(0, 1, 0).addScaledVector(up, -up.y); A.normalize();
      M.makeBasis(B.crossVectors(up, A), up, A); this.turn.setFromRotationMatrix(M); this.goal.copy(c.point).addScaledVector(c.normal, 0.012); k = 30;
    } else this.rest(cam);
    this.tool.position.lerp(this.goal, 1 - Math.exp(-k * dt)); this.tool.quaternion.slerp(this.turn, 1 - Math.exp(-Math.min(k, 14) * dt));
    this.cutter.position.x = this.on ? Math.sin(this.t * 190) * 0.011 : 0;
    if (this.on) { const s = 0.0011 + this.load * 0.0016; this.tool.position.x += Math.sin(this.t * 157) * s; this.tool.position.y += Math.sin(this.t * 211) * s; }
    this.group.updateMatrixWorld(true); this.drape(cam);
  }
  /** Cable from the handle to a socket just out of view, sagging in between. */
  private drape(cam: THREE.PerspectiveCamera) {
    const h = Math.tan((cam.fov * Math.PI) / 360), d = 1.35; const p0 = this.tail.getWorldPosition(P0), back = A.copy(Z).negate().transformDirection(this.tail.matrixWorld);
    const p3 = P3.set(h * cam.aspect * d * 1.25, -h * d * 0.75, -d).applyMatrix4(cam.matrixWorld), len = p0.distanceTo(p3), p1 = P1.copy(p0).addScaledVector(back, Math.min(0.45, len * 0.4)), p2 = P2.copy(p3).lerp(p0, 0.35); p2.y -= 0.12 + len * 0.12; p1.y += Math.sin(this.t * 2.1) * 0.006;
    const pos = this.cable.geometry.attributes.position as THREE.BufferAttribute, nor = this.cable.geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i <= TURNS; i++) {
      const t = i / TURNS, s = 1 - t; C.set(0, 0, 0).addScaledVector(p0, s * s * s).addScaledVector(p1, 3 * s * s * t).addScaledVector(p2, 3 * s * t * t).addScaledVector(p3, t * t * t);
      D.set(0, 0, 0).addScaledVector(p0, -s * s).addScaledVector(p1, s * s - 2 * s * t).addScaledVector(p2, 2 * s * t - t * t).addScaledVector(p3, t * t).normalize(); B.set(0.31, 0.9, 0.3).cross(D).normalize(); U3.crossVectors(D, B);
      for (let j = 0; j < SIDES; j++) { const a = (j / SIDES) * 6.2832; N3.set(0, 0, 0).addScaledVector(B, Math.cos(a)).addScaledVector(U3, Math.sin(a)); nor.setXYZ(i * SIDES + j, N3.x, N3.y, N3.z); pos.setXYZ(i * SIDES + j, C.x + N3.x * 0.0062, C.y + N3.y * 0.0062, C.z + N3.z * 0.0062); }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
}
const v = () => new THREE.Vector3(), A = v(), B = v(), C = v(), D = v(), N3 = v(), U3 = v(), P0 = v(), P1 = v(), P2 = v(), P3 = v(), M = new THREE.Matrix4();

/** Motor noise made on the spot: a buzzing tone plus blade hiss. Pitch sags and the hiss rises while wool is being cut. */
export class Motor {
  private out: GainNode | null = null; private tone: OscillatorNode[] = []; private hiss!: GainNode; private buzzed = 0;
  constructor(private sound: Sound) {}
  set(on: boolean, load: number) {
    const c = this.sound.ctx; if (!c) return; if (on && !this.out) this.build(c); if (!this.out) return;
    const t = c.currentTime; this.out.gain.setTargetAtTime(on ? 0.16 : 0, t, on ? 0.03 : 0.07); this.tone.forEach((o, i) => o.frequency.setTargetAtTime((on ? 118 - load * 20 : 55) * [1, 2.01, 3.98][i], t, 0.06)); this.hiss.gain.setTargetAtTime(0.10 + load * 0.5, t, 0.04);
  }
  /** Phones that allow it shake lightly while the blades bite. */
  shake(cut: number) { const now = performance.now(); if (cut > 0.0004 && now - this.buzzed > 70) { this.buzzed = now; navigator.vibrate?.(14); } }
  private build(c: AudioContext) {
    const low = c.createBiquadFilter(), out = (this.out = c.createGain()); out.gain.value = 0; low.type = 'lowpass'; low.frequency.value = 1500; low.connect(out); out.connect(this.sound.out);
    [0.5, 0.28, 0.12].forEach((g, i) => { const o = c.createOscillator(), a = c.createGain(); o.type = i ? 'square' : 'sawtooth'; o.frequency.value = 60; a.gain.value = g; o.connect(a).connect(low); o.start(); this.tone.push(o); });
    const n = this.sound.noise(), f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3400; f.Q.value = 0.8; this.hiss = c.createGain(); this.hiss.gain.value = 0; n.connect(f).connect(this.hiss).connect(out);
  }
}
