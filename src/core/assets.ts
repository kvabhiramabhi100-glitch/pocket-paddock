import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager), gltf = new GLTFLoader(manager);
const url = (p: string) => `${import.meta.env.BASE_URL}assets/${p}`;
let aniso = 4;
export const setAnisotropy = (n: number) => { aniso = n; };

export function texture(name: string, srgb = false, repeat = true) {
  const t = loader.load(url(`textures/${name}`));
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
export const model = (name: string) => gltf.loadAsync(url(`models/${name}`));
export const image = (name: string) => new Promise<HTMLImageElement>((ok, no) => new THREE.ImageLoader(manager).load(url(`textures/${name}`), ok, undefined, no));

/** Colour, normal and packed AO/roughness/metalness maps from one scanned surface. */
export function pbr(name: string, opt: THREE.MeshStandardMaterialParameters = {}) {
  const arm = texture(`${name}_arm.webp`);
  return new THREE.MeshStandardMaterial({ map: texture(`${name}_diff.webp`, true), normalMap: texture(`${name}_nor.webp`), roughnessMap: arm, metalnessMap: arm, metalness: 0, vertexColors: true, ...opt });
}
