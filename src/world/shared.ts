import * as THREE from 'three';
import { clamp, grassLength, groundAO, height, mud } from './layout';

export const SPAN = 192;                                        // metres covered by the ground map
export const time = { value: 0 };
export const groundMap = { value: null as THREE.DataTexture | null };

/** Ground map: R height, G grass length, B bare earth, A contact shade. Vegetation and water read it on the GPU. */
export function buildGroundMap() {
  const n = 512, data = new Uint16Array(n * n * 4), h = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * SPAN, z = ((j + 0.5) / n - 0.5) * SPAN, k = (j * n + i) * 4;
    data[k] = h(height(x, z)); data[k + 1] = h(grassLength(x, z)); data[k + 2] = h(mud(x, z)); data[k + 3] = h(clamp(groundAO(x, z)));
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; groundMap.value = t;
}

export const WIND = /* glsl */`
uniform float uTime;
float gust(vec2 p){ return .5+.5*sin(dot(p,vec2(.21,.13))-uTime*1.15+1.7*sin(p.y*.11+uTime*.21))*sin(dot(p,vec2(-.06,.17))-uTime*.43+.8); }
vec2 sway(vec2 p,float r){ float g=gust(p); return vec2(-.82,.44)*(.18+.95*g*g)+vec2(.16,-.2)*sin(uTime*(3.1+r*2.)+r*40.+p.x*1.7)*(.35+g); }`;

/** Light glowing through leaves when looking towards the sun. Runs after three has applied the sun's shadow. */
export const TRANSLUCENT = (k: number) => /* glsl */`#include <lights_fragment_end>
  reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(1.15,1.2,.55)*${k.toFixed(2)}*(.25+pow(saturate(dot(-geometryViewDir,directLight.direction)),2.));`;
/** Keeps card normals facing the sky on both sides, so foliage never flips to black. */
export const SOFT_NORMAL = 'float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;';
/** Thin blades fade out in distant mip levels; this keeps their coverage. */
export const COVERAGE = /* glsl */`#include <map_fragment>
  { vec2 tx=vMapUv*vec2(2048.,1024.);float l=.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx))));diffuseColor.a*=1.+max(0.,l)*.22; }`;
