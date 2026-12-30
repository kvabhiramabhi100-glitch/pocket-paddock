// Lens effects from Woolgathering by Charlsy Yang (MIT, see LICENSE in this folder). Changed: TypeScript, no live cloud layer, blur strength per view.
import * as THREE from 'three';
import { pass } from './fullscreen';

const cocFrag = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uSceneDepth;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uAperture;
uniform float uMaxCoc;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 col = texture(uScene, vUv).rgb;
  float zb = texture(uSceneDepth, vUv).r;
  float z = zb >= 0.99999 ? 1e5 : 2.0 * uNear * uFar / (uFar + uNear - (zb * 2.0 - 1.0) * (uFar - uNear));
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  outColor = vec4(clamp(col, vec3(0.0), vec3(48.0)), clamp(uAperture * (1.0 - uFocus / z), -uMaxCoc, uMaxCoc));
}`;

const bokehFrag = /* glsl */ `
uniform sampler2D uColor;
uniform vec2 uTexel;
uniform float uCocToPx;
uniform float uMaxRadius;
in vec2 vUv;
out vec4 outColor;
const float GOLDEN = 2.39996323;
const float RAD_SCALE = 0.78;

void main() {
  vec4 c0 = texture(uColor, vUv);
  float centerSize = abs(c0.a) * uCocToPx;
  vec3 color = c0.rgb;
  float tot = 1.0;
  float fg = 0.0;
  float radius = RAD_SCALE;
  for (float ang = 0.0; radius < uMaxRadius; ang += GOLDEN) {
    vec2 tc = vUv + vec2(cos(ang), sin(ang)) * uTexel * radius;
    vec4 s = texture(uColor, tc);
    float sampleSize = abs(s.a) * uCocToPx;
    if (s.a > c0.a) sampleSize = clamp(sampleSize, 0.0, centerSize * 2.0);
    float m = smoothstep(radius - 0.5, radius + 0.5, sampleSize);
    // a gentle highlight boost so bright petals bloom into discs
    vec3 srgb = clamp(s.rgb, vec3(0.0), vec3(48.0));
    float lum = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 sc = srgb * (1.0 + 0.35 * smoothstep(1.2, 4.0, lum));
    color += mix(color / tot, sc, m);
    tot += 1.0;
    if (s.a < c0.a - 0.75) fg += m;
    radius += RAD_SCALE / radius;
  }
  color /= tot;
  float blend = max(smoothstep(0.4, 1.4, centerSize), clamp(fg / tot * 5.0, 0.0, 1.0));
  outColor = vec4(color, blend);
}`;

const bloomDownFrag = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uThreshold;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c = max(c * 0.25, vec3(0.0));
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  if (uThreshold > 0.0) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= smoothstep(uThreshold, uThreshold * 2.5, l);
  }
  outColor = vec4(c, 1.0);
}`;

const bloomUpFrag = /* glsl */ `
uniform sampler2D uSrc;
uniform sampler2D uBase;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uSrc, vUv + uTexel * vec2(-1.0, 0.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(1.0, 0.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(0.0, -1.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(0.0, 1.0)).rgb;
  outColor = vec4(c * 0.25 + texture(uBase, vUv).rgb, 1.0);
}`;

const finalFrag = /* glsl */ `
uniform sampler2D uSharp;
uniform sampler2D uBlur;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uSoft;
uniform float uTime;
uniform vec2 uAspect;
in vec2 vUv;
out vec4 outColor;

// ACES fitted (Stephen Hill)
vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 aces(vec3 c) {
  const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  return clamp(outM * RRTAndODTFit(inM * c), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  vec3 sc = max(c, vec3(0.0));
  return mix(sc * 12.92, 1.055 * pow(max(sc, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, sc));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec4 s = texture(uSharp, vUv);
  vec4 b = texture(uBlur, vUv);
  vec3 col = mix(s.rgb, b.rgb, b.a * uSoft);
  col += texture(uBloom, vUv).rgb * 0.09;
  col *= uExposure;
  // Grade: lift the shadows toward lilac, warm the highlights.
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, col * vec3(0.92, 0.9, 1.12) + vec3(0.006, 0.004, 0.012), 1.0 - smoothstep(0.0, 0.35, l));
  col = aces(col);
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.08);
  vec2 q = (vUv - 0.5) * uAspect;
  col *= 1.0 - 0.28 * smoothstep(0.35, 1.05, length(q));
  col = toSRGB(clamp(col, 0.0, 1.0));
  col += (hash(vUv * 1000.0 + fract(uTime) * 61.0) - 0.5) / 255.0 * 1.5;
  outColor = vec4(col, 1.0);
}`;

const hdr = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
const target = () => new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: false });
const MAX_COC = 15;

export class Pipeline {
  /** Focus distance in metres and blur strength in pixels at 1080p. */
  lens = { focus: 12, aperture: 1.6, exposure: 1 };
  /** Off on slow phones: the background stays sharp and the glow comes from a plain shrunk copy. */
  soft = true;
  private scene: THREE.WebGLRenderTarget; private sharp = target(); private blur = target();
  private down = [0, 1, 2, 3, 4].map(target); private up = [0, 1, 2, 3].map(target); private dw = 4; private dh = 4;
  private coc; private bokeh; private dn; private upp; private final;
  constructor(private r: THREE.WebGLRenderer, samples: number) {
    this.scene = new THREE.WebGLRenderTarget(4, 4, { ...hdr, samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) });
    const v2 = () => ({ value: new THREE.Vector2() }), t = (value: THREE.Texture | null) => ({ value });
    this.coc = pass(cocFrag, { uScene: t(this.scene.texture), uSceneDepth: t(this.scene.depthTexture), uNear: { value: 0.1 }, uFar: { value: 1 }, uFocus: { value: 1 }, uAperture: { value: 1 }, uMaxCoc: { value: MAX_COC } });
    this.bokeh = pass(bokehFrag, { uColor: t(this.sharp.texture), uTexel: v2(), uCocToPx: { value: 0.5 }, uMaxRadius: { value: 8 } });
    this.dn = pass(bloomDownFrag, { uSrc: t(null), uTexel: v2(), uThreshold: { value: 0 } }); this.upp = pass(bloomUpFrag, { uSrc: t(null), uBase: t(null), uTexel: v2() });
    this.final = pass(finalFrag, { uSharp: t(this.sharp.texture), uBlur: t(this.blur.texture), uBloom: t(null), uExposure: { value: 1 }, uSoft: { value: 1 }, uTime: { value: 0 }, uAspect: v2() });
  }
  setSize(w: number, h: number) {
    this.scene.setSize(w, h); this.sharp.setSize(w, h);
    const s = Math.min(0.5, 720 / h), dw = (this.dw = Math.max(1, Math.round(w * s))), dh = (this.dh = Math.max(1, Math.round(h * s))); this.blur.setSize(dw, dh);
    const b = this.bokeh.material.uniforms; b.uTexel.value.set(1 / dw, 1 / dh); b.uCocToPx.value = dh / 1080; b.uMaxRadius.value = (MAX_COC * dh) / 1080;
    let bw = dw, bh = dh; this.down.forEach((t, i) => { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); t.setSize(bw, bh); this.up[i]?.setSize(bw, bh); });
    this.final.material.uniforms.uAspect.value.set(w / h, 1);
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number) {
    const r = this.r; r.setRenderTarget(this.scene); r.clear(); r.render(scene, cam);
    const c = this.coc.material.uniforms; c.uNear.value = cam.near; c.uFar.value = cam.far; c.uFocus.value = this.lens.focus; c.uAperture.value = this.lens.aperture;
    this.coc.render(r, this.sharp); if (this.soft) this.bokeh.render(r, this.blur);
    const d = this.dn.material.uniforms, u = this.upp.material.uniforms, f = this.final.material.uniforms; let src: THREE.Texture = this.blur.texture, w = this.dw, h = this.dh; f.uSoft.value = this.soft ? 1 : 0;
    if (!this.soft) { d.uSrc.value = this.sharp.texture; d.uTexel.value.set(0.5 / w, 0.5 / h); d.uThreshold.value = 0; this.dn.render(r, this.blur); }
    this.down.forEach((t, i) => { d.uSrc.value = src; d.uTexel.value.set(1 / w, 1 / h); d.uThreshold.value = i ? 0 : 0.9; this.dn.render(r, t); src = t.texture; w = t.width; h = t.height; });
    for (let i = 3; i >= 0; i--) { u.uSrc.value = src; u.uBase.value = this.down[i].texture; u.uTexel.value.set(1 / this.down[i + 1].width, 1 / this.down[i + 1].height); this.upp.render(r, this.up[i]); src = this.up[i].texture; }
    f.uBloom.value = src; f.uTime.value = time % 60; f.uExposure.value = this.lens.exposure; this.final.render(r, null);
  }
}
