/** Plain 3D vectors in millimetres: X along the building, Y across it, Z up. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const ZERO = vec(0, 0, 0);
export const add = (a: Vec3, b: Vec3): Vec3 => vec(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => vec(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, k: number): Vec3 => vec(a.x * k, a.y * k, a.z * k);
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const length = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: Vec3, b: Vec3): number => length(sub(a, b));
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t));

/** Unit vector, or null when the length is (practically) zero. */
export function unit(a: Vec3): Vec3 | null {
  const l = length(a);
  return l > 1e-9 ? scale(a, 1 / l) : null;
}

export const RAD = Math.PI / 180;

/** `v` turned by `deg` about the unit axis `k` (Rodrigues), right-handed. */
export function rotateAbout(v: Vec3, k: Vec3, deg: number): Vec3 {
  if (deg === 0) return v;
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}
