export interface Quality { name: 'high' | 'medium' | 'low'; maxDpr: number; shadow: number; grass: number; reflection: number; shells: [number, number, number]; shadowEvery: number; samples: number }
const TIERS: Quality[] = [
  { name: 'high', maxDpr: 1.5, shadow: 2048, grass: 1, reflection: 768, shells: [14, 7, 4], shadowEvery: 1, samples: 4 },
  { name: 'medium', maxDpr: 1.35, shadow: 2048, grass: 0.45, reflection: 384, shells: [10, 5, 3], shadowEvery: 1, samples: 2 },
  { name: 'low', maxDpr: 1, shadow: 1024, grass: 0.38, reflection: 256, shells: [8, 4, 3], shadowEvery: 2, samples: 0 },
];
export function pickQuality(): Quality {
  const phone = matchMedia('(pointer: coarse)').matches, mem = (navigator as { deviceMemory?: number }).deviceMemory, cores = navigator.hardwareConcurrency ?? 4;
  if (!phone) return TIERS[cores >= 6 ? 0 : 1];
  if (mem === undefined) return TIERS[1];                     // Safari reports no memory figure; the governor settles it
  return TIERS[mem <= 3 || cores <= 4 ? 2 : 1];
}

/** One rung of the ladder: share of the resolution, share of the grass, most fleece layers, frames between shadow updates, background blur. */
const RUNGS: [number, number, number, number, boolean][] = [
  [1, 1, 99, 1, true], [0.88, 0.9, 99, 1, true], [0.78, 0.78, 7, 2, true], [0.72, 0.62, 5, 2, true], [0.68, 0.5, 4, 3, false], [0.6, 0.38, 3, 3, false], [0.5, 0.28, 3, 4, false],
];
export interface Settings { dpr: number; grass: number; shells: [number, number, number]; shadowEvery: number; blur: boolean }
const KEY = 'paddock-rung', recall = () => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } }, keep = (n: number) => { try { localStorage.setItem(KEY, String(n)); } catch { /* storage may be blocked */ } };

/** Holds the frame rate by walking down a ladder of small savings, and back up when there is room. Remembers where it ended for the next visit. */
export class Governor {
  rung = Math.min(recall(), RUNGS.length - 1); now!: Settings; fps = 0;                    // 0 until the first measurement
  private acc = 0; private n = 0; private good = 0; private floor = 48; private best = 0; private since = 0; private before: { fps: number; rung: number }[] = []; private skip = 2; private stalls = 0;
  constructor(public q: Quality, private apply: (s: Settings) => void) { this.set(this.rung); }
  tick(dt: number) {
    if (dt <= 0.4) this.stalls = 0; else if (++this.stalls < 3 || dt > 3) { this.acc = this.n = 0; this.skip = 1; return; }           // one long gap is a tab switch; several in a row is a slow device
    this.acc += dt; this.n++;
    if (this.acc < 0.8) return;
    this.fps = this.n / this.acc; this.acc = this.n = 0; if (this.skip-- > 0) return; this.skip = 0; this.since++;
    if (this.fps < this.floor) {
      this.good = 0;
      // Phones saving power run at exactly 30. If two steps down change nothing, that is the screen and not the work, so give the quality back.
      const b = this.before; b.push({ fps: this.fps, rung: this.rung }); const l = b.slice(-3);
      if (l.length === 3 && l.every((x) => Math.abs(x.fps - 30) < 1.6)) { this.floor = 26; this.set(l[0].rung); b.length = 0; return; }
      if (this.since < 7) this.best = Math.max(this.best, this.rung + 1);       // just climbed here and it did not hold: do not try again
      if (this.rung < RUNGS.length - 1) this.set(this.rung + (this.fps < this.floor * 0.6 ? 2 : 1));
    } else if (this.fps > (this.floor < 30 ? 28.5 : 57) && ++this.good > 8) { this.good = 0; this.before.length = 0; if (this.floor > 30 && this.rung > this.best) this.set(this.rung - 1); }
  }
  private set(n: number) {
    this.rung = Math.min(RUNGS.length - 1, n); this.since = 0; this.skip = 1; keep(this.rung); const [d, g, s, e, blur] = RUNGS[this.rung], q = this.q;
    this.now = { dpr: Math.max(0.6, Math.min(devicePixelRatio, q.maxDpr) * d), grass: q.grass * g, shells: q.shells.map((v) => Math.min(v, s)) as Settings['shells'], shadowEvery: Math.max(q.shadowEvery, e), blur }; this.apply(this.now);
  }
}
