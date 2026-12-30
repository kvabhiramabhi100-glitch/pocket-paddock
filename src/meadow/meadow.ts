// The living landscape: uniforms shared by every shader, hills, grass, daisies and sky.
// Shaders and light bake are from Woolgathering by Charlsy Yang (MIT, see LICENSE in this folder).
import * as THREE from 'three';
import common from './common.glsl?raw'; import grassV from './grass.vert.glsl?raw'; import grassF from './grass.frag.glsl?raw'; import flowerV from './flower.vert.glsl?raw'; import flowerF from './flower.frag.glsl?raw';
import terrainV from './terrain.vert.glsl?raw'; import terrainF from './terrain.frag.glsl?raw'; import bakeF from './terrainBake.frag.glsl?raw'; import skyF from './sky.frag.glsl?raw';
import { texture } from '../core/assets';
import { WATER_Y, height, rng } from '../world/layout';
import { groundMap, time } from '../world/shared';
import { fillTile } from './blades';
import { pass } from './fullscreen';
import { LIGHT } from './light';

const B = { min: -640, size: 1280 }, vec = (v: number[]) => ({ value: new THREE.Vector3(...v) });
export const U = {
  uTime: time, uSunDir: vec(LIGHT.dir), uSunColor: vec(LIGHT.sun), uSkyAmbient: vec(LIGHT.sky), uGroundBounce: vec(LIGHT.ground), uWindDir: { value: new THREE.Vector2(...LIGHT.wind) },
  uTerrainLight: { value: null as THREE.Texture | null }, uTerrainBounds: { value: new THREE.Vector4(B.min, B.min, B.size, B.size) }, uGround: groundMap,
  uSunMap: { value: null as THREE.Texture | null }, uSunMat: { value: new THREE.Matrix4() },
  uMeadowBright: { value: 0.84 }, uMeadowSat: { value: 1.01 }, uMeadowWarmth: { value: 0.4 }, uMeadowShadow: { value: 0.9 }, uMeadowColor: vec([0.147, 0.347, 0.039]), uMeadowColorMix: { value: 0 }, uMeadowColorGain: { value: 1 },
};
/** A shader lit by the meadow's own light model. */
export const meadowMaterial = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}, opt: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...uniforms }, vertexShader: common + vertexShader, fragmentShader: common + fragmentShader, ...opt });

/** Sun visibility and openness of the hills, worked out once. */
export function bakeHills(r: THREE.WebGLRenderer) {
  const n = 420, d = new Uint16Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = THREE.DataUtils.toHalfFloat(height(B.min + ((i + 0.5) / n) * B.size, B.min + ((j + 0.5) / n) * B.size));
  const h = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.HalfFloatType); h.minFilter = h.magFilter = THREE.LinearFilter; h.needsUpdate = true;
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false }), p = pass(bakeF, { uHeight: { value: h }, uBounds: U.uTerrainBounds, uSun: U.uSunDir });
  p.render(r, rt); r.setRenderTarget(null); p.material.dispose(); h.dispose(); U.uTerrainLight.value = rt.texture;
}

/** Rings of ground, fine in the paddock and coarse at the horizon. */
export function buildTerrain(fine: boolean) {
  const NA = fine ? 288 : 208, NR = fine ? 190 : 132, pos = new Float32Array((NA + 1) * (NR + 1) * 3), nor = new Float32Array(pos.length), idx = new Uint32Array(NA * NR * 6), n = new THREE.Vector3(); let k = 0;
  for (let j = 0; j <= NR; j++) {
    const t = j / NR, rad = t < 0.4 ? (t / 0.4) * 30 : 30 * (1100 / 30) ** ((t - 0.4) / 0.6);
    for (let i = 0; i <= NA; i++, k += 3) {
      const a = (i / NA) * Math.PI * 2, x = Math.cos(a) * rad, z = Math.sin(a) * rad, e = 0.2 + rad * 0.006; pos[k] = x; pos[k + 1] = height(x, z); pos[k + 2] = z;
      n.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize().toArray(nor, k);
    }
  }
  k = 0; for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, c = a + NA + 1; idx.set([a, a + 1, c, a + 1, c + 1, c], k); k += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = new THREE.Mesh(g, meadowMaterial(terrainV, terrainF, { uMud: { value: texture('mud_diff.webp', true) }, uWater: { value: WATER_Y } })); m.name = 'terrain'; m.frustumCulled = false; return m;
}

export function buildSky() {
  const map = texture('clouds.webp', false, false); map.wrapS = THREE.RepeatWrapping; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter; map.premultiplyAlpha = false;
  const m = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), meadowMaterial(/* glsl */`out vec3 vDir;
    void main(){vDir=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`, skyF, { uClouds: { value: map }, uElev: { value: new THREE.Vector2(...LIGHT.panorama) } }, { side: THREE.BackSide, depthWrite: false }));
  m.renderOrder = 10; m.frustumCulled = false; return m;            // last, so covered sky costs nothing
}

interface Layer { size: number; reach: number; from: number; pool: THREE.Mesh[]; geo: THREE.InstancedBufferGeometry; count: number; mat: THREE.ShaderMaterial; k: number }

/** Blades and daisies live in repeating tiles around the camera; only tiles in view are drawn. */
export class Lawn {
  group = new THREE.Group(); private layers: Layer[] = []; private box = new THREE.Box3(); private frustum = new THREE.Frustum(); private m = new THREE.Matrix4();
  constructor(density: number) {
    const s = density < 1 ? 1 : 0; this.grass(3.5, 6100, 4 - s, [6.5, 9.5], 0, 11); this.grass(9, 8300, 3 - s, [28, 38], 0, 12); this.grass(20, 6400, 2, [66, 86], 24, 13); this.daisies(); this.density(density);
  }
  private add(g: THREE.InstancedBufferGeometry, count: number, size: number, fade: number[], from: number, v: string, f: string, k: number) {
    const uTile = { value: new THREE.Vector2() }, mat = meadowMaterial(v, f, { uTile, uReach: { value: new THREE.Vector4(fade[0], fade[1], 1, from) }, uWindScale: { value: 1 }, uBladeScale: { value: 1 }, uWildness: { value: 1 }, uDryMix: { value: 0.28 } }, { side: THREE.DoubleSide });
    g.instanceCount = count; this.layers.push({ size, reach: fade[1], from, pool: [], geo: g, count, mat, k });
  }
  private grass(size: number, count: number, segs: number, fade: number[], from: number, seed: number) {
    const pos: number[] = [], blade: number[] = [], idx: number[] = [];
    for (let s = 0; s <= segs; s++) { const t = s / segs; pos.push(-1, t, 0, 1, t, 0); blade.push(-1, t, 1, t); }
    for (let s = 0; s < segs; s++) { const q = s * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    const g = new THREE.InstancedBufferGeometry(), b = fillTile(size, count, seed, (i) => i % 5 < 3); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 2)); g.setIndex(idx);
    g.setAttribute('iRoot', new THREE.InstancedBufferAttribute(new Float32Array(b.root), 3)); g.setAttribute('iShape', new THREE.InstancedBufferAttribute(new Float32Array(b.shape), 4)); g.setAttribute('iMotion', new THREE.InstancedBufferAttribute(new Float32Array(b.motion), 4));
    this.add(g, b.root.length / 3, size, fade, from, grassV, grassF, size < 5 ? 0.6 : 1);
  }
  private daisies() {
    const pos: number[] = [], part: number[] = [], idx: number[] = [], S = 3, r = rng(31), size = 15, n = 2300, root: number[] = [], par: number[] = [];
    for (let s = 0; s <= S; s++) { pos.push(-1, s / S, 0, 1, s / S, 0); part.push(0, 0); } for (let s = 0; s < S; s++) { const q = s * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    const h = pos.length / 3; pos.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0); part.push(1, 1, 1, 1); idx.push(h, h + 1, h + 2, h, h + 2, h + 3);
    for (let i = 0; i < n; i++) { root.push(r() * size, 0, r() * size); par.push(0.36 + r() * 0.24, 0.015 + r() * 0.008, r(), r() < 0.14 ? 1 : 0); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx);
    g.setAttribute('iRoot', new THREE.InstancedBufferAttribute(new Float32Array(root), 3)); g.setAttribute('iParams', new THREE.InstancedBufferAttribute(new Float32Array(par), 4)); this.add(g, n, size, [36, 48], 0, flowerV, flowerF, 0);
  }
  /** Fewer blades, each a little wider, so the lawn stays closed. */
  density(k: number) { for (const l of this.layers) { l.geo.instanceCount = Math.round(l.count * (l.k ? k ** l.k : Math.max(0.5, k))); if (l.k) l.mat.uniforms.uReach.value.z = k ** (-0.6 * l.k); } }
  update(cam: THREE.PerspectiveCamera) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const { x, y, z } = cam.position, gy = height(x, z);
    for (const l of this.layers) {
      let n = 0; const S = l.size, R = l.reach;
      for (let i = Math.floor((x - R) / S); i * S < x + R; i++) for (let j = Math.floor((z - R) / S); j * S < z + R; j++) {
        const tx = i * S, tz = j * S, dx = Math.max(tx - x, 0, x - tx - S), dz = Math.max(tz - z, 0, z - tz - S); if (Math.hypot(dx, dz, y - gy) > R || Math.hypot(Math.max(Math.abs(tx - x), Math.abs(tx + S - x)), Math.max(Math.abs(tz - z), Math.abs(tz + S - z))) < l.from * 0.75) continue;
        const h = height(tx + S / 2, tz + S / 2), s = 1 + S * 0.22; this.box.min.set(tx - 0.6, h - s, tz - 0.6); this.box.max.set(tx + S + 0.6, h + s + 0.9, tz + S + 0.6); if (!this.frustum.intersectsBox(this.box)) continue;
        const m = l.pool[n] ?? this.mesh(l); n++; m.visible = true; m.userData.x = tx; m.userData.z = tz; m.renderOrder = 1 + Math.min(7, Math.hypot(dx, dz) / 12);
      }
      for (; n < l.pool.length; n++) l.pool[n].visible = false;
    }
  }
  private mesh(l: Layer) {
    const m = new THREE.Mesh(l.geo, l.mat); m.frustumCulled = false; m.layers.set(1); m.onBeforeRender = () => { l.mat.uniforms.uTile.value.set(m.userData.x, m.userData.z); l.mat.uniformsNeedUpdate = true; };
    l.pool.push(m); this.group.add(m); return m;
  }
}

/** Gives ordinary three.js materials (barn, fence, trees) the same warm haze as the meadow. */
export function installHaze() {
  const f = (name: string) => { const i = common.search(new RegExp(`vec3 ${name}\\(`)); return common.slice(i, common.indexOf('\n}', i) + 2); }, v = (a: number[]) => `vec3(${a.map((n) => n.toFixed(5)).join()})`;
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nout vec3 vHazeW;\n#endif'; THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvHazeW=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz+cameraPosition;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\nin vec3 vHazeW;\n#define uSunDir ${v(LIGHT.dir)}\n${f('skyColor')}\n${f('applyHaze')}\n#undef uSunDir\n#endif`;
  THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb=applyHaze(gl_FragColor.rgb,vHazeW,cameraPosition);\n#endif';
}

/** The sun as an ordinary light, for shadows and for the scanned materials. */
export function buildSun(scene: THREE.Scene, r: THREE.WebGLRenderer, size: number) {
  const c = (v: number[]) => new THREE.Color().setRGB(v[0], v[1], v[2]), sun = new THREE.DirectionalLight(c(LIGHT.sun), Math.PI), d = LIGHT.dir, s = sun.shadow, k = s.camera;
  sun.castShadow = true; k.left = -27; k.right = 27; k.bottom = -11; k.top = 15; k.near = 5; k.far = 130; s.mapSize.set(size, size); s.bias = -0.0006; s.normalBias = 0.05; s.radius = 2.2;
  sun.position.set(d[0] * 60, d[1] * 60, d[2] * 60); scene.add(sun, sun.target, new THREE.HemisphereLight(c(LIGHT.sky), c(LIGHT.ground), Math.PI * 1.7));
  const sky = new THREE.Scene(); sky.add(buildSky()); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(sky, 0, 1, 2000).texture; scene.environmentIntensity = 0.22; pm.dispose();
  return sun;
}
