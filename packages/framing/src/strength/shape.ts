import { substanceOf, type StickMaterial } from '../materials';
import { section, type Flat } from '../solid';

/** What a cross-section is worth to a beam or a column, as it lies. Millimetres. */
export interface Shape {
  readonly area: number;
  /** Bending over the level axis: strength and stiffness. */
  readonly W: number;
  readonly I: number;
  /** What takes the shear. */
  readonly web: number;
  /** Radii of gyration: over the level axis, and over whichever axis is the weakest, level or not. */
  readonly r: number;
  readonly rMin: number;
}

/** Area, first and second moments of a ring over the level axis. */
function moments(ring: readonly Flat[], of: 0 | 1): [number, number, number] {
  let [a, s, i] = [0, 0, 0];
  ring.forEach((p, k) => {
    const q = ring[(k + 1) % ring.length]!;
    const cross = p[0] * q[1] - q[0] * p[1];
    a += cross / 2;
    s += ((p[of] + q[of]) * cross) / 6;
    i += ((p[of] ** 2 + p[of] * q[of] + q[of] ** 2) * cross) / 12;
  });
  const sign = Math.sign(a) || 1;
  return [a * sign, s * sign, i * sign];
}

/** The product of inertia of a ring: an angle bends easiest over an axis across its corner. */
function product(ring: readonly Flat[]): number {
  let [sum, a] = [0, 0];
  ring.forEach((p, k) => {
    const q = ring[(k + 1) % ring.length]!;
    const cross = p[0] * q[1] - q[0] * p[1];
    a += cross;
    sum += ((p[0] * q[1] + 2 * p[0] * p[1] + 2 * q[0] * q[1] + q[0] * p[1]) * cross) / 24;
  });
  return sum * (Math.sign(a) || 1);
}

/** `turned`: lies on its side. */
export function shapeOf(m: StickMaterial, turned = false): Shape {
  const { outline, holes } = section(m);
  const axis = (of: 0 | 1) => {
    const [a, s, i] = holes.map((h) => moments(h, of)).reduce((t, h) => [t[0] - h[0], t[1] - h[1], t[2] - h[2]], moments(outline, of));
    const middle = s / a;
    const far = Math.max(...outline.map((p) => Math.abs(p[of] - middle)));
    const I = i - a * middle ** 2;
    return { a, middle, I, W: I / far, r: Math.sqrt(I / a) };
  };
  const [level, upright] = turned ? [axis(0), axis(1)] : [axis(1), axis(0)];
  const height = turned ? m.width : m.height;
  const p = m.profile;
  const web =
    p?.shape === 'tube'
      ? 2 * p.wall * height
      : p?.shape === 'angle'
        ? p.wall * height
        : p?.shape === 'pipe'
          ? level.a / 2
          : (p?.shape === 'channel' || p?.shape === 'beam') && !turned
            ? p.web * height
            : (2 * level.a) / 3;
  const mixed = holes.reduce((t, h) => t - product(h), product(outline)) - level.a * level.middle * upright.middle;
  const least = (level.I + upright.I) / 2 - Math.hypot((level.I - upright.I) / 2, mixed);
  return { area: level.a, W: level.W, I: level.I, web, r: level.r, rMin: Math.sqrt(least / level.a) };
}

/** A shaft that has lost a millimetre to rust. */
export const rusted = (m: StickMaterial): StickMaterial =>
  substanceOf(m) === 'steel' && m.profile?.shape === 'pipe' && m.profile.wall > 1.5
    ? { ...m, width: m.width - 2, height: m.height - 2, profile: { shape: 'pipe', wall: m.profile.wall - 1 } }
    : m;
