// From Woolgathering by Charlsy Yang (MIT, see LICENSE in this folder).
import * as THREE from 'three';

const triangle = new THREE.BufferGeometry();
triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

/** One oversized triangle that covers the target. */
export class FullscreenPass {
  private scene = new THREE.Scene(); private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  constructor(public material: THREE.ShaderMaterial) { const m = new THREE.Mesh(triangle, material); m.frustumCulled = false; this.scene.add(m); }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) { r.setRenderTarget(target); r.render(this.scene, this.camera); }
}
export const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new FullscreenPass(new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, fragmentShader,
  vertexShader: 'out vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',
}));
