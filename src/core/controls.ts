import * as THREE from 'three';
import { BARN_Y, FIELD, barnDist, clamp, height } from '../world/layout';

/** Drag to look, pinch or wheel to zoom, two fingers or right-drag to move, tap to pick. */
export class Controls {
  focus = new THREE.Vector3(-1.2, 0, -3.2);
  onTap?: (ndc: THREE.Vector2) => void;
  onFirst?: () => void;
  /** Return true to claim a one-finger drag, for example to clip wool; moves then go to onRub. */
  onGrab?: (ndc: THREE.Vector2, tool: THREE.Vector2) => boolean;
  onRub?: (ndc: THREE.Vector2) => void;
  onRelease?: () => void;
  /** Pinched well out while close to a sheep. */
  onOut?: () => void;
  private follow: THREE.Object3D | null = null; private lift = 0.9; private grabbed = false; private saved = { yaw: 0, pitch: 0, dist: 0 };
  private goal = this.focus.clone();
  private yaw = -0.5; private pitch = 0.1; private dist = 13;
  private yawT = this.yaw; private pitchT = this.pitch; private distT = this.dist;
  private near = 17; private spin = 0; private ptr = new Map<number, { x: number; y: number }>();
  private travel = 0; private downAt = 0; private pinch = 0; private mid = { x: 0, y: 0 }; private button = 0; private multi = false;
  constructor(private cam: THREE.PerspectiveCamera, private el: HTMLElement) {
    el.addEventListener('pointerdown', this.down); el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up); el.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -80, 80) * 0.0022)); }, { passive: false });
    // Without this a quick swipe leaves a scroll fling behind, and the browser spends the next tap on a button just stopping it.
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (document.querySelector('dialog[open]')) return; const k = e.key; if (k === 'ArrowLeft') this.yawT -= 0.15; else if (k === 'ArrowRight') this.yawT += 0.15; else if (k === 'ArrowUp') this.pitchT += 0.06; else if (k === 'ArrowDown') this.pitchT -= 0.06; else if (k === '+' || k === '=') this.zoom(0.88); else if (k === '-') this.zoom(1.14); else return;
      this.onFirst?.(); e.preventDefault(); this.limit();
    });
  }
  goTo(x: number, z: number) { this.goal.set(clamp(x, -FIELD.x + 1, FIELD.x - 1), 0, clamp(z, -FIELD.z + 1, FIELD.z - 1)); }
  /** Close in on a sheep, or pass null to return to the wider view. */
  track(o: THREE.Object3D | null) {
    if (o && !this.follow) this.saved = { yaw: this.yawT, pitch: this.pitchT, dist: this.distT };
    if (o) { this.pitchT = 0.2; this.distT = Math.min(this.distT, 3.6); } else if (this.follow) { this.pitchT = Math.max(this.saved.pitch, 0.12); this.distT = Math.max(this.saved.dist, 9); }
    this.follow = o;
  }
  /** Swing round to whichever side of an animal is nearer, since that is where the wool is. */
  flank(heading: number) {
    const turn = (a: number) => Math.atan2(Math.sin(a - this.yawT), Math.cos(a - this.yawT)), l = turn(heading + 1.25), r = turn(heading - 1.25); this.yawT += Math.abs(l) < Math.abs(r) ? l : r; this.spin = 0;
  }
  get tracking() { return this.follow; }
  private ndc(e: PointerEvent, up = 0) { return new THREE.Vector2((e.clientX / this.el.clientWidth) * 2 - 1, 1 - ((e.clientY - up) / this.el.clientHeight) * 2); }
  /** Work a little above a fingertip, so the finger does not hide the clipper head. */
  private tool(e: PointerEvent) { return this.ndc(e, e.pointerType === 'touch' ? 38 : 0); }
  view(yaw: number, pitch: number, dist: number) { this.yawT = yaw; this.pitchT = pitch; this.distT = dist; }
  private zoom(k: number) {
    if (this.follow && this.onOut && k > 1 && this.distT * k > 6.5) { this.onOut(); return; }
    this.distT = clamp(this.distT * k, this.follow ? 1.7 : 3.2, this.follow ? 9 : 30); }
  private limit() { this.pitchT = clamp(this.pitchT, 0.03, 1.25); }
  private pan(dx: number, dy: number) {
    if (this.follow) return;
    const s = (this.dist * 1.5) / this.el.clientHeight, c = Math.cos(this.yaw), n = Math.sin(this.yaw);
    this.goTo(this.goal.x - (dx * c + dy * n) * s, this.goal.z - (-dx * n + dy * c) * s);
  }
  private down = (e: PointerEvent) => {
    this.el.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.ptr.size === 1) { this.travel = 0; this.downAt = e.timeStamp; this.multi = false; this.button = e.button; this.grabbed = e.button === 0 && !!this.onGrab?.(this.ndc(e), this.tool(e)); } else { this.multi = true; this.pinch = 0; if (this.grabbed) { this.grabbed = false; this.onRelease?.(); } }
    this.spin = 0; this.onFirst?.();
  };
  private move = (e: PointerEvent) => {
    const p = this.ptr.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; this.travel += Math.hypot(dx, dy);
    if (this.ptr.size === 2) {
      const [a, b] = [...this.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.pinch) { this.zoom(this.pinch / d); this.pan(m.x - this.mid.x, m.y - this.mid.y); }
      this.pinch = d; this.mid = m;
    } else if (this.grabbed) this.onRub?.(this.tool(e));
    else if (this.ptr.size === 1 && !this.multi && this.travel > 6) {
      if (this.button === 2 || e.shiftKey) this.pan(dx, dy);
      else { const k = 3.4 / Math.min(this.el.clientWidth, this.el.clientHeight * 1.2); this.yawT -= dx * k; this.pitchT += dy * k * 0.7; this.spin = -dx * k * 60 * 0.35; this.limit(); }
    }
  };
  private up = (e: PointerEvent) => {
    if (!this.ptr.delete(e.pointerId)) return;
    this.pinch = 0;
    if (this.grabbed) { this.grabbed = false; this.onRelease?.(); return; }
    if (e.type === 'pointerup' && !this.multi && this.travel < 9 && e.timeStamp - this.downAt < 450 && this.button === 0)
      this.onTap?.(this.ndc(e));
  };
  /** Lets go of the wool, as if the finger had been lifted. */
  drop() { if (this.grabbed) { this.grabbed = false; this.multi = true; this.onRelease?.(); } }
  update(dt: number) {
    if (!this.ptr.size) { this.yawT += this.spin * dt; this.spin *= Math.exp(-5 * dt); }
    if (this.follow) this.goal.set(this.follow.position.x, 0, this.follow.position.z);
    const k = 1 - Math.exp(-(this.follow ? 6 : 11) * dt), g = 1 - Math.exp(-5 * dt);
    this.lift += ((this.follow ? 0.42 : 0.9) - this.lift) * g;
    this.yaw += (this.yawT - this.yaw) * k; this.pitch += (this.pitchT - this.pitch) * k; this.dist += (this.distT - this.dist) * k;
    this.focus.x += (this.goal.x - this.focus.x) * g; this.focus.z += (this.goal.z - this.focus.z) * g;
    this.focus.y = height(this.focus.x, this.focus.z);
    const portrait = this.cam.aspect < 1 ? (this.follow ? 1.4 : 1.12) : 1, c = Math.cos(this.pitch); let d = this.dist * portrait;
    // Pull the camera in rather than letting it pass through the barn.
    for (let t = 1.2; t < d; t += 0.35) {
      const h = this.focus.y + this.lift + Math.sin(this.pitch) * t, b = barnDist(this.focus.x + Math.sin(this.yaw) * c * t, this.focus.z + Math.cos(this.yaw) * c * t);
      if (b < 0.7 && h < BARN_Y + 7) { d = Math.max(1.2, t - 0.35); break; }
    }
    this.near += (d - this.near) * (d < this.near ? 1 : g); d = this.near;
    const x = this.focus.x + Math.sin(this.yaw) * c * d, z = this.focus.z + Math.cos(this.yaw) * c * d;
    const y = Math.max(this.focus.y + this.lift + Math.sin(this.pitch) * d, height(x, z) + (this.follow ? 0.38 : 0.6));
    this.cam.position.set(x, y, z);
    this.cam.lookAt(this.focus.x, this.focus.y + this.lift + this.dist * 0.045, this.focus.z);
  }
}
