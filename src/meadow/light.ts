/** Golden-hour light shared by every shader and by the offline sky bake. Values follow Woolgathering (MIT, see LICENSE here). */
const el = (14 * Math.PI) / 180, az = (70 * Math.PI) / 180;       // azimuth runs from -z towards +x
const k = (v: number[], s: number) => v.map((x) => x * s) as [number, number, number];
export const LIGHT = {
  dir: [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)] as [number, number, number],
  sun: k([1.0, 0.72, 0.46], 3.4), sky: k([0.36, 0.44, 0.72], 0.62), ground: k([0.36, 0.42, 0.16], 0.35),
  wind: [-0.882, 0.471] as [number, number],
  /** Lowest and highest elevation, in radians, held by the baked cloud panorama. */
  panorama: [-0.03, 0.5] as [number, number],
};
