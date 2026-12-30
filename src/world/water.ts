import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { POND, SUN, WATER_Y, pondRadius } from './layout';
import { SPAN, WIND, groundMap, time } from './shared';
import { LIGHT } from '../meadow/light';

/** Tileable ripple normals, built once from a handful of whole-number waves. */
function ripples() {
  const n = 128, d = new Uint8Array(n * n * 4), W = [[1, 2, .9], [3, -1, .7], [-2, 4, .5], [5, 3, .34], [-6, 2, .3], [4, -7, .24], [9, 5, .15], [-8, 9, .12], [12, -3, .1]];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let x = 0, y = 0; W.forEach(([a, b, k], q) => { const c = Math.cos(((a * i + b * j) / n) * 6.28318 + q * 1.9) * k; x += c * a * 0.16; y += c * b * 0.16; });
    d.set([128 + 60 * Math.max(-2, Math.min(2, x)), 128 + 60 * Math.max(-2, Math.min(2, y)), 255, 255], (j * n + i) * 4);
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export function buildPond(scene: THREE.Scene, size: number) {
  const s = new THREE.Shape(); for (let i = 0; i < 64; i++) { const a = (i / 64) * 6.28318, r = pondRadius(a) + 0.35; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, -Math.sin(a) * r); }
  const pond = new Reflector(new THREE.ShapeGeometry(s, 1), {
    textureWidth: size, textureHeight: size, multisample: 0, clipBias: 0.002,
    shader: {
      name: 'Pond', uniforms: { tDiffuse: { value: null }, textureMatrix: { value: null }, color: { value: null } },
      vertexShader: /* glsl */`uniform mat4 textureMatrix;varying vec4 vR;varying vec3 vW;
        #include <common>
        void main(){vR=textureMatrix*vec4(position,1.);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: /* glsl */`uniform sampler2D tDiffuse,uRip,uGround;varying vec4 vR;varying vec3 vW;${WIND}
        #include <common>
        void main(){
          vec3 toE=cameraPosition-vW;float dist=length(toE);vec3 V=toE/dist;float g=gust(vW.xz);
          vec2 r=texture2D(uRip,vW.xz*.42+vec2(.031,.017)*uTime).xy+texture2D(uRip,vW.zx*.93-vec2(.043,.026)*uTime).yx-1.0039;
          vec3 N=normalize(vec3(r.x,0.,r.y)*(.05+.12*g)+vec3(0.,1.,0.));
          vec4 q=vR;q.xy+=N.xz*q.w*vec2(.42,.8)*smoothstep(0.,6.,dist);
          vec3 sky=texture2DProj(tDiffuse,q).rgb;
          float F=.02+.98*pow(1.-max(dot(N,V),0.),5.);
          float depth=${WATER_Y.toFixed(4)}-texture2D(uGround,vW.xz/${SPAN.toFixed(1)}+.5).r;
          vec3 body=mix(vec3(.30,.255,.15),vec3(.030,.050,.034),smoothstep(0.,.55,depth))*.9;
          vec3 H=normalize(V+vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)}));
          vec3 glint=pow(max(dot(N,H),0.),500.)*9.*vec3(${LIGHT.sun.map((v) => v.toFixed(3)).join()});
          float a=smoothstep(0.,.05,depth)*mix(.35,.97,smoothstep(0.,.32,depth));
          a=max(a,F*smoothstep(0.,.03,depth));
          gl_FragColor=vec4(mix(body,sky,F)+glint,a);
        }`,
    },
  });
  const m = pond.material as THREE.ShaderMaterial; Object.assign(m.uniforms, { uRip: { value: ripples() }, uGround: groundMap, uTime: time }); m.transparent = true; m.depthWrite = false;
  // Grass (layer 1) stays out of the reflection: it would double the cost and barely show.
  const mirror = pond as unknown as { getReflectionCamera(c: THREE.Camera): THREE.Camera }, make = mirror.getReflectionCamera.bind(pond); mirror.getReflectionCamera = (c) => { const r = make(c); r.layers.set(0); return r; };
  pond.rotation.x = -Math.PI / 2; pond.position.set(POND.x, WATER_Y, POND.z); pond.name = 'pond'; scene.add(pond); return pond;
}
