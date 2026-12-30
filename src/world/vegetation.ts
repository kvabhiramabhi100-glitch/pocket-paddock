import * as THREE from 'three';
import { model, texture } from '../core/assets';
import { height, noise, rng } from './layout';
import { COVERAGE, SOFT_NORMAL, TRANSLUCENT, WIND, time } from './shared';

export async function buildTrees(scene: THREE.Scene) {
  const g = (await model('tree.glb')).scene, geo = (n: string) => (g.getObjectByName(n) as THREE.Mesh).geometry;
  const bark = new THREE.MeshStandardMaterial({ map: texture('bark_diff.webp', true), normalMap: texture('bark_nor.webp'), roughness: 0.95 });
  bark.map!.flipY = bark.normalMap!.flipY = false;
  const lt = texture('leaves.webp', true, false); lt.flipY = false;
  const leaf = new THREE.MeshStandardMaterial({ map: lt, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.72, envMapIntensity: 0.8, vertexColors: true });
  leaf.alphaToCoverage = true;
  leaf.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WIND}`)
      .replace('#include <project_vertex>', /* glsl */`
        vec4 wp=instanceMatrix*vec4(transformed,1.);vec2 sw=sway(wp.xz,fract(uv.x*2.+position.y));
        wp.xz+=sw*(.05+.035*position.y);wp.y+=.03*sin(uTime*2.3+wp.x*3.+position.y*4.);
        vec4 mvPosition=viewMatrix*wp;gl_Position=projectionMatrix*mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', COVERAGE).replace('#include <normal_fragment_begin>', SOFT_NORMAL)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=vec3(.82,.92,.5);').replace('#include <lights_fragment_end>', TRANSLUCENT(0.22));
  };
  const r = rng(2024), near: THREE.Matrix4[] = [], o = new THREE.Object3D();
  const put = (list: THREE.Matrix4[], x: number, z: number, s: number) => {
    o.position.set(x, height(x, z) - 0.05, z); o.rotation.y = r() * 6.28; o.scale.set(s * (0.9 + r() * 0.25), s * (0.92 + r() * 0.25), s * (0.9 + r() * 0.25)); o.updateMatrix(); list.push(o.matrix.clone());
  };
  for (const [x, z, s] of [[-15.6, -20.5, 2.0], [-20.8, -9, 1.7], [-22, 5, 1.9], [-11.5, 20, 1.8]]) put(near, x, z, s);
  const inst = (name: string, mat: THREE.Material, list: THREE.Matrix4[], cast: boolean) => {
    const m = new THREE.InstancedMesh(geo(name), mat, list.length); list.forEach((t, i) => m.setMatrixAt(i, t));
    const c = new THREE.Color(); if (mat === leaf) list.forEach((_, i) => m.setColorAt(i, c.setRGB(0.88 + noise(i * 3.1, 1) * 0.35, 0.92 + noise(i * 1.7, 5) * 0.16, 0.8 + noise(i * 2.3, 9) * 0.3)));
    m.castShadow = cast; m.receiveShadow = cast; if (!cast) m.layers.set(1); m.computeBoundingSphere(); scene.add(m);
  };
  inst('wood_near', bark, near, true); inst('leaves_near', leaf, near, true);
}
