/** Everything you hear is made on the spot: wind in the grass, birds, and the flock. Nothing plays until the first touch. */
export class Sound {
  ctx: AudioContext | null = null; out!: GainNode; muted = false;
  private wind!: GainNode; private windTone!: BiquadFilterNode; private bird = 3; private call = 7; private t = 0; private hum: AudioBuffer | null = null;
  constructor() { document.addEventListener('visibilitychange', () => { if (this.ctx) void (document.hidden ? this.ctx.suspend() : this.muted || this.ctx.resume()); }); }
  /** Browsers only allow sound after a touch or key press, so call this from one. */
  wake() {
    if (this.muted) return; if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext()), press = c.createDynamicsCompressor(); this.out = c.createGain(); this.out.gain.value = 0; this.out.gain.setTargetAtTime(1, c.currentTime, 0.6); this.out.connect(press).connect(c.destination);
    this.wind = c.createGain(); this.wind.gain.value = 0.03; this.windTone = c.createBiquadFilter(); this.windTone.type = 'lowpass'; this.windTone.frequency.value = 380; this.windTone.Q.value = 0.4; this.noise().connect(this.windTone).connect(this.wind).connect(this.out);
  }
  mute(v: boolean) { this.muted = v; if (v) void this.ctx?.suspend(); else this.wake(); }
  noise() {
    const c = this.ctx!; if (!this.hum) { const n = c.sampleRate * 3, d = (this.hum = c.createBuffer(1, n, c.sampleRate)).getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
    const s = c.createBufferSource(); s.buffer = this.hum; s.loop = true; s.start(0, Math.random() * 2); return s;
  }
  private place(pan: number, level: number) { const c = this.ctx!, g = c.createGain(), p = c.createStereoPanner(); g.gain.value = level; p.pan.value = Math.max(-0.9, Math.min(0.9, pan)); g.connect(p).connect(this.out); return g; }
  /** `someone` is asked for a sheep that feels like calling, and says where it is and how deep its voice is. */
  update(dt: number, someone: () => { pan: number; far: number; deep: number } | null) {
    const c = this.ctx; if (!c || c.state !== 'running') return; this.t += dt; const g = 0.5 + 0.3 * Math.sin(this.t * 0.43) + 0.2 * Math.sin(this.t * 1.13 + 1);
    this.wind.gain.setTargetAtTime(0.018 + 0.034 * g, c.currentTime, 0.3); this.windTone.frequency.setTargetAtTime(280 + 340 * g, c.currentTime, 0.3);
    if ((this.bird -= dt) < 0) { this.bird = 3 + Math.random() * 9; this.sing(); }
    if ((this.call -= dt) < 0) { this.call = 9 + Math.random() * 15; const s = someone(); if (s) this.bleat(s.pan, s.far, s.deep); }
  }
  private sing() {
    const c = this.ctx!, to = this.place(Math.random() * 1.6 - 0.8, 0.016 + Math.random() * 0.024), n = 2 + Math.floor(Math.random() * 5), base = 2300 + Math.random() * 1700, up = Math.random() < 0.5; let t = c.currentTime + 0.05;
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), a = c.createGain(), d = 0.06 + Math.random() * 0.07, f = base * (1 + (i % 2) * 0.16); o.frequency.setValueAtTime(f * (up ? 0.84 : 1.18), t); o.frequency.exponentialRampToValueAtTime(f, t + d); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(1, t + 0.012); a.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(a).connect(to); o.start(t); o.stop(t + d + 0.02); t += d + 0.03 + Math.random() * 0.05; if (i === n - 1) o.onended = () => to.disconnect(); }
  }
  /** A reedy voice with the shake that makes a bleat, shaped by three resonances of a sheep's mouth. */
  bleat(pan: number, far: number, deep: number) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime + 0.02, d = 0.62 + Math.random() * 0.3, f = 265 / deep, to = this.place(pan, 1.6 / (1 + far * 0.22)), o = c.createOscillator(), env = c.createGain(), shake = c.createOscillator(), am = c.createGain(), fm = c.createGain(), trem = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.86, t); o.frequency.linearRampToValueAtTime(f * 1.08, t + 0.12); o.frequency.linearRampToValueAtTime(f * 0.9, t + d);
    shake.frequency.value = 8.5 + Math.random() * 2; fm.gain.value = f * 0.045; am.gain.value = 0.32; trem.gain.value = 0.68; shake.connect(fm).connect(o.frequency); shake.connect(am).connect(trem.gain);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(1, t + 0.07); env.gain.setValueAtTime(0.9, t + d * 0.6); env.gain.linearRampToValueAtTime(0, t + d);
    for (const [hz, q, g] of [[620, 4, 0.9], [1350, 6, 0.6], [2700, 7, 0.22]]) { const b = c.createBiquadFilter(), a = c.createGain(); b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(hz * 0.62, t); b.frequency.linearRampToValueAtTime(hz, t + 0.13); a.gain.value = g; o.connect(b).connect(a).connect(trem); }
    trem.connect(env).connect(to); o.start(t); shake.start(t); o.stop(t + d + 0.05); shake.stop(t + d + 0.05); o.onended = () => to.disconnect();
  }
}
