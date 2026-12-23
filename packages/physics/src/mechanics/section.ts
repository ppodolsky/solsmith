import { circle, rect, type Flat } from '@buildkit/geometry';

/**
 * A section that is not a solid rectangle. It sits centred in `width` × `height`;
 * corner radii are left out. `web` and `flange` are the thicknesses of channels and beams.
 */
export type Profile =
  | { readonly shape: 'tube' | 'pipe' | 'angle'; readonly wall: number }
  | { readonly shape: 'round' }
  | { readonly shape: 'channel' | 'beam'; readonly web: number; readonly flange: number };
export type ProfileShape = Profile['shape'];
export const PROFILE_SHAPES: readonly ProfileShape[] = ['tube', 'pipe', 'round', 'angle', 'channel', 'beam'];

/** What a stick looks like where it is cut across, mm. */
export interface Section {
  readonly width: number;
  /** The side that stands up. */
  readonly height: number;
  /** A solid rectangle when left out. */
  readonly profile?: Profile;
}

/** Outline and holes of a section, centred in its width (first axis) and height (second). */
export function outlineOf(m: Section): { outline: Flat[]; holes: Flat[][] } {
  const [w, h] = [m.width / 2, m.height / 2];
  const p = m.profile;
  switch (p?.shape) {
    case 'tube':
      return { outline: rect(-w, w, -h, h), holes: [rect(-w + p.wall, w - p.wall, -h + p.wall, h - p.wall)] };
    case 'pipe':
      return { outline: circle(w), holes: [circle(w - p.wall)] };
    case 'round':
      return { outline: circle(w), holes: [] };
    case 'angle':
      return {
        outline: [
          [-w, -h],
          [w, -h],
          [w, -h + p.wall],
          [-w + p.wall, -h + p.wall],
          [-w + p.wall, h],
          [-w, h],
        ],
        holes: [],
      };
    case 'channel':
      return {
        outline: [
          [-w, -h],
          [w, -h],
          [w, -h + p.flange],
          [-w + p.web, -h + p.flange],
          [-w + p.web, h - p.flange],
          [w, h - p.flange],
          [w, h],
          [-w, h],
        ],
        holes: [],
      };
    case 'beam': {
      const [t, f] = [p.web / 2, h - p.flange];
      return {
        outline: [
          [-w, -h],
          [w, -h],
          [w, -f],
          [t, -f],
          [t, f],
          [w, f],
          [w, h],
          [-w, h],
          [-w, f],
          [-t, f],
          [-t, -f],
          [-w, -f],
        ],
        holes: [],
      };
    }
    default:
      return { outline: rect(-w, w, -h, h), holes: [] };
  }
}

/** Its area, mm²; hollow and shaped sections without their corner radii. */
export function sectionArea(m: Section): number {
  const { width: w, height: h, profile: p } = m;
  switch (p?.shape) {
    case 'tube':
      return w * h - (w - 2 * p.wall) * (h - 2 * p.wall);
    case 'pipe':
      return Math.PI * p.wall * (w - p.wall);
    case 'round':
      return (Math.PI * w * w) / 4;
    case 'angle':
      return p.wall * (w + h - p.wall);
    case 'channel':
      return p.web * h + 2 * p.flange * (w - p.web);
    case 'beam':
      return p.web * (h - 2 * p.flange) + 2 * p.flange * w;
    default:
      return w * h;
  }
}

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
export function shapeOf(m: Section, turned = false): Shape {
  const { outline, holes } = outlineOf(m);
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

/** A pipe that has lost `by` mm all round to rust; what is not a pipe, or too thin, is as it was. */
export const rusted = <S extends Section>(s: S, by = 1): S =>
  s.profile?.shape === 'pipe' && s.profile.wall > 1.5 * by
    ? { ...s, width: s.width - 2 * by, height: s.height - 2 * by, profile: { shape: 'pipe', wall: s.profile.wall - by } }
    : s;
