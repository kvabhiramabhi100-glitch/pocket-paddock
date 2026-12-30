import * as THREE from 'three';
import { clamp, height, smooth } from '../world/layout';

const CLOSE = 3.8, CRANE = 5.2, OUT = 0.9;                       // seconds: the close-up, the rising shot, a skipped ending
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

/** The film at the start: a slow close-up of one sheep, then a shot that rises out of the grass and settles into the playing view. */
export class Opening {
  on = false; /** Focus distance and blur for the lens while the film runs. */ focus = 3; blur = 6; /** Share of the normal field of view. */ zoom = 1;
  private t = 0; private leaving = 0; private from = new THREE.Vector3(); private turn = new THREE.Quaternion(); private wide = 1; private calm = false;
  constructor(private el: HTMLElement, private star: THREE.Object3D, private flock: THREE.Object3D[], private done: () => void) {
    el.addEventListener('pointerdown', () => this.skip()); addEventListener('keydown', (e) => { if (this.on && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); this.skip(); } }, true);
  }
  start(calm: boolean) { this.on = true; this.calm = calm; this.t = 0; this.leaving = 0; this.spot = null; this.el.hidden = false; document.body.classList.add('film'); }
  skip() { if (this.on && !this.leaving) { this.leaving = 1e-4; this.close(); } }
  private close() { document.body.classList.remove('film'); }
  private end() { this.on = false; this.zoom = 1; this.close(); setTimeout(() => { this.el.hidden = true; }, 900); this.done(); }
  /** Call after the controls have placed the camera: that view is where the film ends. */
  update(dt: number, cam: THREE.PerspectiveCamera) {
    if (!this.on) return; this.t += dt; END.copy(cam.position); TURN.copy(cam.quaternion);
    if (this.calm) { this.focus = 13; this.blur = 1.7; if (this.t > 3 || this.leaving) this.end(); return; }   // reduced motion: titles over a still view
    if (this.leaving) {
      if (this.leaving < 1e-3) { this.from.copy(this.last); this.turn.copy(this.lastTurn); this.wide = this.zoom; } this.leaving += dt; const k = ease(clamp(this.leaving / OUT)); this.blend(cam, k, 0); if (k >= 1) this.end();
    } else {
      const s = this.star, p = s.position, a = s.rotation.y, tall = Math.max(1, 0.95 / cam.aspect) ** 0.75; this.zoom = 0.72;
      if (this.t < CLOSE) {
        // Drift past the sheep's face, low, with the evening light behind the wool.
        const k = this.t / CLOSE, b = a + 0.92 - 0.42 * k, d = (3.3 - 0.35 * k) * tall; cam.position.set(p.x + Math.sin(b) * d, 0, p.z + Math.cos(b) * d); cam.position.y = Math.max(height(cam.position.x, cam.position.z) + 0.34, p.y + 0.62 + 0.05 * k);
        AT.set(p.x + Math.sin(a) * 0.36, p.y + 0.70, p.z + Math.cos(a) * 0.36); cam.lookAt(AT); this.focus = cam.position.distanceTo(AT) - 0.12; this.blur = 7;
      } else {
        const k = (this.t - CLOSE) / CRANE, w = E3.set(0, 0, -1).applyQuaternion(TURN).setY(0).normalize();   // start further in, down among the daisies
        const [f, r] = (this.spot ??= this.clear(w)); this.from.set(END.x + w.x * f - w.z * r, 0, END.z + w.z * f + w.x * r); this.from.y = height(this.from.x, this.from.z) + 0.42;
        AT.copy(this.from).addScaledVector(w, 10); { const s = -Math.sign(r || 1) * 2; AT.x -= w.z * s; AT.z += w.x * s; } AT.y = this.from.y + 0.75; this.turn.setFromRotationMatrix(M.lookAt(this.from, AT, UP)); this.wide = 0.82;
        this.blend(cam, ease(clamp(k)), 1); if (k > 0.72) this.close(); if (k >= 1) this.end();
      }
    }
    this.last.copy(cam.position); this.lastTurn.copy(cam.quaternion);
  }
  private spot: [number, number] | null = null;
  /** A starting place, as steps ahead of and beside the playing view, with no sheep close in front of the lens. */
  private clear(w: THREE.Vector3): [number, number] {
    let best: [number, number] = [4, 3], top = -1e9;
    for (let f = 2; f <= 6; f += 1) for (let r = -5; r <= 5; r += 1) {
      let gap = 9; for (const o of this.flock) { const x = o.position.x - END.x - w.x * f + w.z * r, z = o.position.z - END.z - w.z * f - w.x * r, t = clamp(x * w.x + z * w.z, -1, 6); gap = Math.min(gap, Math.hypot(x - w.x * t, z - w.z * t)); }
      const score = Math.min(gap, 2.2) * 3 - Math.abs(f - 4) * 0.2 - Math.abs(Math.abs(r) - 3) * 0.3; if (score > top) { top = score; best = [f, r]; }
    }
    return best;
  }
  private last = new THREE.Vector3(); private lastTurn = new THREE.Quaternion();
  private blend(cam: THREE.PerspectiveCamera, k: number, arc: number) {
    cam.position.lerpVectors(this.from, END, k); cam.position.y = Math.max(cam.position.y + arc * Math.sin(k * Math.PI) * 0.5, height(cam.position.x, cam.position.z) + 0.34); cam.quaternion.slerpQuaternions(this.turn, TURN, smooth(0, 1, k)); this.zoom = this.wide + (1 - this.wide) * k; this.focus = 7 + 6 * k; this.blur = 4 - 2.3 * k;
  }
}
const END = new THREE.Vector3(), TURN = new THREE.Quaternion(), AT = new THREE.Vector3(), E3 = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
