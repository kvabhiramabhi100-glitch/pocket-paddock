import * as THREE from 'three';
import { model } from '../core/assets';
import { FIELD, TROUGH, clamp, height, pondDist, rng } from '../world/layout';
import { loadCurls, loadWoolVolume } from './materials';
import { Sheep, SheepKit, WALK_SPEED } from './sheep';

interface Mind { sheep: Sheep; state: 'graze' | 'idle' | 'walk'; left: number; to: THREE.Vector2; speed: number; stuck: number; pitch: number }
const BLOCKS = [[TROUGH.x, TROUGH.z, 1.5], [-2.3, -12.8, 1.7]];   // trough and bales
/** Distance to the nearest thing a sheep must walk around; negative when inside it. */
const room = (x: number, z: number) => Math.min(FIELD.x - 1 - Math.abs(x), FIELD.z - 1 - Math.abs(z), pondDist(x, z) - 0.95, ...BLOCKS.map(([a, b, r]) => Math.hypot(x - a, z - b) - r));

export class Flock {
  minds: Mind[] = []; picked: Sheep | null = null;
  private r = rng(4242); private tick = 0;
  kit!: SheepKit;
  static async load(scene: THREE.Scene, cam: THREE.Camera, count: number) {
    const [g, wool, curl] = await Promise.all([model('sheep.glb'), loadWoolVolume(), loadCurls()]), f = new Flock(), kit = new SheepKit(g, wool, curl);
    f.kit = kit;
    const spots = [[-3.4, -2.6], [-1.2, -6.4], [2.2, -3.4], [-6.6, -5.4], [-6.2, 1.2], [-9.8, -2.2], [0.4, 0.6], [6.4, -4.4], [-10.6, 5.2]];
    for (let i = 0; i < count; i++) {
      const s = new Sheep(kit, i, cam, f.r), [x, z] = spots[i % spots.length]; s.root.position.set(x, height(x, z), z); scene.add(s.root);
      const state = i % 4 === 1 ? 'idle' : 'graze'; f.minds.push({ sheep: s, state, left: 2 + f.r() * 12, to: new THREE.Vector2(x, z), speed: 1, stuck: 0, pitch: 0 }); s.play(state);
    }
    return f;
  }
  pick(ray: THREE.Raycaster) { let best: { s: Sheep; d: number } | null = null; for (const { sheep } of this.minds) { const h = sheep.hit(ray); if (h && (!best || h.distance < best.d)) best = { s: sheep, d: h.distance }; } return best; }
  select(s: Sheep | null) {
    if (this.picked && this.picked !== s) { this.picked.lookGoal.set(0, 0); this.set(this.minds.find((m) => m.sheep === this.picked)!, 'idle', 2 + this.r() * 3); }
    this.picked = s; if (s) this.set(this.minds.find((m) => m.sheep === s)!, 'idle', 1e9);
  }
  private set(m: Mind, state: Mind['state'], left: number) { m.state = state; m.left = left; m.stuck = 0; m.sheep.play(state, m.speed); }
  private wander(m: Mind) {
    const p = m.sheep.root.position; let cx = 0, cz = 0; for (const o of this.minds) { cx += o.sheep.root.position.x; cz += o.sheep.root.position.z; } cx /= this.minds.length; cz /= this.minds.length;
    for (let i = 0; i < 24; i++) {                              // mostly short grazing steps ahead, drifting back to the flock when far off
      const far = Math.hypot(p.x - cx, p.z - cz) > 6.5, a = far && this.r() < 0.7 ? Math.atan2(cx - p.x, cz - p.z) + (this.r() - 0.5) : m.sheep.heading + (this.r() - 0.5) * (1 + i * 0.25), d = 1.2 + this.r() ** 2 * 6;
      const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; let ok = room(x, z) > 0.2; for (let t = 0.25; t < 1; t += 0.25) ok &&= room(p.x + (x - p.x) * t, p.z + (z - p.z) * t) > -0.1;
      for (const o of this.minds) if (o !== m && Math.hypot(o.sheep.root.position.x - x, o.sheep.root.position.z - z) < 1.5) ok = false;
      if (ok) { m.to.set(x, z); m.speed = 0.72 + this.r() * 0.36; this.set(m, 'walk', d / 0.35 + 3); return; }
    }
    this.set(m, 'graze', 6 + this.r() * 8);
  }
  update(dt: number, cam: THREE.Camera, shells: [number, number, number]) {
    this.tick++;
    this.minds.forEach((m, i) => {
      const s = m.sheep, p = s.root.position; m.left -= dt;
      if (m.state === 'walk') {
        const dx = m.to.x - p.x, dz = m.to.y - p.z, d = Math.hypot(dx, dz); let vx = dx / (d || 1), vz = dz / (d || 1);
        for (const o of this.minds) { if (o === m) continue; const ox = p.x - o.sheep.root.position.x, oz = p.z - o.sheep.root.position.z, l = Math.hypot(ox, oz); if (l < 1.85) { const k = ((1.85 - l) / 1.85) * 2.2; vx += (ox / (l || 1)) * k; vz += (oz / (l || 1)) * k; } }
        const e = 0.4, rm = room(p.x, p.z); if (rm < 0.7) { const gx = room(p.x + e, p.z) - room(p.x - e, p.z), gz = room(p.x, p.z + e) - room(p.x, p.z - e), l = Math.hypot(gx, gz) || 1; vx += (gx / l) * (0.7 - rm) * 2.5; vz += (gz / l) * (0.7 - rm) * 2.5; }
        const turn = Math.atan2(Math.sin(Math.atan2(vx, vz) - s.heading), Math.cos(Math.atan2(vx, vz) - s.heading)); s.heading += clamp(turn, -1.1 * dt, 1.1 * dt);
        const v = WALK_SPEED * m.speed * s.root.scale.x * (0.55 + 0.45 * Math.max(0, Math.cos(turn))) * clamp(s.stride); s.setPace(m.speed * (0.55 + 0.45 * Math.max(0, Math.cos(turn))));
        const nx = p.x + Math.sin(s.heading) * v * dt, nz = p.z + Math.cos(s.heading) * v * dt, bump = this.minds.some((o) => o !== m && Math.hypot(o.sheep.root.position.x - nx, o.sheep.root.position.z - nz) < 1.05 && Math.hypot(o.sheep.root.position.x - nx, o.sheep.root.position.z - nz) < Math.hypot(o.sheep.root.position.x - p.x, o.sheep.root.position.z - p.z));
        if (room(nx, nz) > Math.min(-0.05, rm) && !bump) { p.x = nx; p.z = nz; m.stuck = Math.max(0, m.stuck - dt); } else { m.stuck += dt; s.setPace(0); }   // blocked: hold the step rather than march on the spot
        if (d < 0.35 || m.left < 0 || m.stuck > 0.25) this.r() < 0.78 ? this.set(m, 'graze', 8 + this.r() * 16) : this.set(m, 'idle', 3 + this.r() * 6);
      } else if (m.left < 0) this.r() < 0.72 ? this.wander(m) : this.set(m, m.state === 'graze' ? 'idle' : 'graze', 4 + this.r() * 8);
      const g = 0.3, sh = Math.sin(s.heading), ch = Math.cos(s.heading), slope = Math.atan2(height(p.x + sh * g, p.z + ch * g) - height(p.x - sh * g, p.z - ch * g), 2 * g); m.pitch += (slope - m.pitch) * (1 - Math.exp(-6 * dt));
      p.y = height(p.x, p.z) - 0.006; s.root.rotation.set(-m.pitch, s.heading, 0, 'YXZ');
      const away = cam.position.distanceTo(p);
      if (s === this.picked) { const a = Math.atan2(cam.position.x - p.x, cam.position.z - p.z) - s.heading, y = Math.atan2(Math.sin(a), Math.cos(a)); s.lookGoal.set(Math.abs(y) < 2.3 ? clamp(y, -0.8, 0.8) : 0, 0.05); }
      s.detail(away < 5, shells[away < 5 ? 0 : away < 12 ? 1 : 2]);
      if (away < 16 || (this.tick + i) % 2 === 0) s.update(away < 16 ? dt : dt * 2);
    });
  }
}
