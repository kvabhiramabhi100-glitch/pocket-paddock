import * as THREE from 'three';
import { meadowMaterial } from '../meadow/meadow';
import { LIGHT } from '../meadow/light';
import { height } from '../world/layout';

const MAX = 220;
/** Bits of cut wool. Light tufts sail off on the wind; heavier locks drop into the grass and shrink away. */
export class Fluff {
  mesh: THREE.Mesh; alive = 0;
  private p = new Float32Array(MAX * 4); private v = new Float32Array(MAX * 3); private s = new Float32Array(MAX * 4);   // place + size, speed, age + life + seed + weight
  private at: THREE.InstancedBufferAttribute; private look: THREE.InstancedBufferAttribute; private next = 0; private due = 0; private t = 0;
  constructor(curl: THREE.Texture) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage); this.look = new THREE.InstancedBufferAttribute(this.s, 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAt', this.at); g.setAttribute('aLook', this.look); g.instanceCount = MAX;
    this.mesh = new THREE.Mesh(g, meadowMaterial(/* glsl */`in vec4 aAt;in vec4 aLook;out vec2 vQ;out vec3 vW;flat out vec2 vSeed;
      void main(){
        float a=aLook.z*40.+aLook.x*(aLook.z-.5)*5.*(1.-aLook.w),c=cos(a),s=sin(a);vQ=position.xy;vec2 q=mat2(c,s,-s,c)*(position.xy*vec2(1.,.62+.38*fract(aLook.z*7.)));
        vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        vW=aAt.xyz+(r*q.x+u*q.y)*aAt.w;vSeed=vec2(aLook.z,aLook.w);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
      }`, /* glsl */`uniform sampler2D uCurl;in vec2 vQ;in vec3 vW;flat in vec2 vSeed;layout(location=0) out vec4 outColor;
      void main(){
        float r=length(vQ);vec2 sw=vQ+.22*vec2(sin(vQ.y*4.+vSeed.x*30.),sin(vQ.x*4.3+vSeed.x*50.));vec4 c=texture(uCurl,sw*.040+vSeed.x*vec2(7.3,3.1)),d=texture(uCurl,sw*.085+vSeed.x*vec2(2.1,9.7));
        float body=mix(c.r,d.r,.5),soft=smoothstep(-.10,.42,body-.62*r+.06)*smoothstep(1.,.72,r),thread=smoothstep(.55,.9,c.a*.9+.36*.05)*smoothstep(1.,.5,r)*.45,al=clamp(max(soft,thread),0.,1.);if(al<.02)discard;                                       // dense in the middle, thinning to single fibres at the edge
        vec3 V=normalize(cameraPosition-vW),r3=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u3=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        vec3 N=normalize(r3*(vQ.x-(c.g-.5)*.9)+u3*(vQ.y-(c.b-.5)*.9)+V*.75),alb=vec3(.90,.84,.74)*(.72+.33*c.a);
        float wrap=clamp((dot(N,uSunDir)+.5)/1.5,0.,1.),through=pow(clamp(dot(-V,uSunDir),0.,1.),3.)*(.35+.65*r),sun=texture(uTerrainLight,terrainUV(vW.xz)).r*sunShadow(vW+uSunDir*.06,.0008);
        outColor=vec4(applyHaze(alb*(mix(uGroundBounce,uSkyAmbient,N.y*.5+.5)*1.1+uSunColor*sun*(wrap+through*.8)),vW,cameraPosition),al);
      }`, { uCurl: { value: curl } }, { side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  private one(p: THREE.Vector3, n: THREE.Vector3, lock: boolean) {
    const i = this.next; this.next = (i + 1) % MAX; const r = Math.random, k = 0.35 + r() * 0.75, j = () => (r() - 0.5);
    this.p.set([p.x + j() * 0.16, p.y + j() * 0.12, p.z + j() * 0.16, 0], i * 4); this.v.set([n.x * k + j() * 0.5, n.y * k * 0.6 + (lock ? 0.15 : 0.35) + r() * 0.4, n.z * k + j() * 0.5], i * 3);
    this.s.set([0, lock ? 5 + r() * 3 : 2.6 + r() * 3, r(), lock ? 1 : 0], i * 4); this.size[i] = lock ? 0.034 + r() * 0.034 : 0.009 + r() ** 2 * 0.021;
  }
  private size = new Float32Array(MAX);
  /** Throws off wool in proportion to how much was cut. */
  burst(p: THREE.Vector3, n: THREE.Vector3, cut: number) { this.due = Math.min(14, this.due + cut * 520); while (this.due >= 1) { this.due--; this.one(p, n, Math.random() < 0.22); } }
  update(dt: number) {
    this.t += dt; let live = 0; const { p, v, s } = this;
    for (let i = 0; i < MAX; i++) {
      const a = i * 4, b = i * 3; if (s[a + 1] <= 0) { p[a + 3] = 0; continue; }
      s[a] += dt; if (s[a] > s[a + 1]) { s[a + 1] = 0; p[a + 3] = 0; continue; } live++;
      const lock = s[a + 3] > 0, seed = s[a + 2] * 60, gust = 0.75 + 0.45 * Math.sin(this.t * 1.3 + p[a] * 0.4), W = lock ? 0.35 : 1.9 * gust, drag = 1 - Math.exp(-(lock ? 1.1 : 2.4) * dt);
      v[b] += (LIGHT.wind[0] * W + Math.sin(this.t * 2.3 + seed) * 0.35 - v[b]) * drag; v[b + 2] += (LIGHT.wind[1] * W + Math.cos(this.t * 1.9 + seed * 1.7) * 0.35 - v[b + 2]) * drag;
      v[b + 1] += ((lock ? -1.7 : 0.10 + 0.32 * Math.sin(this.t * 1.7 + seed)) - v[b + 1]) * drag;
      p[a] += v[b] * dt; p[a + 1] += v[b + 1] * dt; p[a + 2] += v[b + 2] * dt; const floor = height(p[a], p[a + 2]) + (lock ? 0.10 : 0.16);
      if (p[a + 1] < floor) { p[a + 1] = floor; if (lock) v[b] = v[b + 1] = v[b + 2] = 0; }
      p[a + 3] = this.size[i] * Math.min(1, s[a] * 9) * Math.min(1, (s[a + 1] - s[a]) * 1.2);
    }
    this.alive = live; this.mesh.visible = live > 0; if (live) this.at.needsUpdate = this.look.needsUpdate = true;
  }
}
