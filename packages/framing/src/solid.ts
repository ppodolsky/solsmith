import earcut from 'earcut';
import { rect, signedArea, type Flat } from '@buildkit/geometry';
import { cross, dot, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';

/** Triangles of a closed solid; indices run anticlockwise seen from outside. */
export interface Solid {
  readonly positions: readonly Vec3[];
  readonly triangles: readonly number[];
}

const wound = (ring: readonly Flat[], up: boolean): readonly Flat[] => (signedArea(ring) > 0 === up ? ring : [...ring].reverse());

/**
 * A closed prism with a flat outline and holes. `place` puts a point of the outline on the start
 * (0) or the end (1) face; seen from the end, the outline's own axes run anticlockwise.
 */
export function prism(outline: readonly Flat[], holes: readonly (readonly Flat[])[], place: (p: Flat, end: 0 | 1) => Vec3): Solid {
  const rings = [wound(outline, true), ...holes.map((h) => wound(h, false))];
  const flat = rings.flat();
  const starts: number[] = [];
  let from = rings[0]!.length;
  for (const h of rings.slice(1)) {
    starts.push(from);
    from += h.length;
  }
  const n = flat.length;
  const faces = earcut(
    flat.flatMap((p) => [p[0], p[1]]),
    starts,
  );
  const triangles: number[] = [];
  for (let i = 0; i < faces.length; i += 3) {
    const tri = [faces[i]!, faces[i + 1]!, faces[i + 2]!];
    if (signedArea(tri.map((k) => flat[k]!)) < 0) tri.reverse();
    const [a, b, c] = tri as [number, number, number];
    triangles.push(a + n, b + n, c + n, a, c, b);
  }
  from = 0;
  for (const ring of rings) {
    ring.forEach((_, i) => {
      const [a, b] = [from + i, from + ((i + 1) % ring.length)];
      triangles.push(a, b, b + n, a, b + n, a + n);
    });
    from += ring.length;
  }
  return { positions: [...flat.map((p) => place(p, 0)), ...flat.map((p) => place(p, 1))], triangles };
}

/** Several solids as one item. */
export function merge(parts: readonly Solid[]): Solid {
  const positions: Vec3[] = [];
  const triangles: number[] = [];
  for (const p of parts) {
    const at = positions.length;
    for (const v of p.positions) positions.push(v);
    for (const t of p.triangles) triangles.push(t + at);
  }
  return { positions, triangles };
}

/** The solid with every point passed through a turn or a move (not a mirror: faces would turn inside out). */
export const placed = (s: Solid, f: (p: Vec3) => Vec3): Solid => ({ positions: s.positions.map(f), triangles: s.triangles });

/** An upright box between two corners. */
export const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  prism(rect(x0, x1, y0, y1), [], ([x, y], end) => vec(x, y, end ? z1 : z0));

/** A hole with two straight and two round sides: `w` across (the first axis), `h` along the second. */
export function slot(w: number, h: number, [cx, cy]: Flat, steps = 8): Flat[] {
  const r = w / 2;
  const up = Math.max(0, h / 2 - r);
  const arc = (from: number, y: number) =>
    Array.from({ length: steps + 1 }, (_, i): Flat => {
      const a = from + (i * Math.PI) / steps;
      return [cx + r * Math.cos(a), cy + y + r * Math.sin(a)];
    });
  return [...arc(0, up), ...arc(Math.PI, -up)];
}

/** A cone or a pyramid from a flat base to a tip; the base's axes run anticlockwise seen from the tip. */
export function spike(base: readonly Flat[], place: (p: Flat) => Vec3, tip: Vec3): Solid {
  const ring = wound(base, true);
  const n = ring.length;
  const triangles: number[] = [];
  for (let i = 0; i < n; i++) triangles.push(i, (i + 1) % n, n);
  for (let i = 2; i < n; i++) triangles.push(0, i, i - 1);
  return { positions: [...ring.map(place), tip], triangles };
}

/**
 * One turn of a screw blade about the third axis: from `r` to `R`, `thickness` thick, rising by
 * `pitch`, its lower edge at 0.
 */
export function blade(r: number, R: number, thickness: number, pitch: number, steps = 32): Solid {
  const positions: Vec3[] = [];
  const triangles: number[] = [];
  for (let i = 0; i <= steps; i++) {
    // a hair short of a full turn, so that a flat blade does not meet itself
    const a = (i / steps) * 2 * Math.PI * 0.995;
    const z = (i / steps) * pitch;
    const at = (d: number, up: number) => vec(d * Math.cos(a), d * Math.sin(a), z + up);
    positions.push(at(r, 0), at(R, 0), at(R, thickness), at(r, thickness));
  }
  const quad = (a: number, b: number, c: number, d: number) => triangles.push(a, b, c, a, c, d);
  quad(0, 1, 2, 3);
  for (let i = 0; i < steps; i++) {
    const [p, q] = [i * 4, i * 4 + 4];
    for (let k = 0; k < 4; k++) {
      const l = (k + 1) % 4;
      quad(p + k, q + k, q + l, p + l);
    }
  }
  const e = steps * 4;
  quad(e + 3, e + 2, e + 1, e);
  return { positions, triangles };
}

/** Signed volume of a closed solid, mm³ (positive when its faces look outwards). */
export function solidVolume(s: Solid): number {
  let v = 0;
  for (let i = 0; i < s.triangles.length; i += 3) {
    const [a, b, c] = [s.positions[s.triangles[i]!]!, s.positions[s.triangles[i + 1]!]!, s.positions[s.triangles[i + 2]!]!];
    v += dot(a, cross(b, c)) / 6;
  }
  return v;
}

/** Edges that do not have exactly one face on each side; 0 for a closed solid. */
export function openEdges(s: Solid): number {
  const seen = new Map<string, number>();
  for (let i = 0; i < s.triangles.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [s.triangles[i + k]!, s.triangles[i + ((k + 1) % 3)]!];
      const [key, dir] = a < b ? [`${a} ${b}`, 1] : [`${b} ${a}`, -1];
      seen.set(key, (seen.get(key) ?? 0) + dir);
    }
  return [...seen.values()].filter((v) => v !== 0).length;
}

/** Lowest and highest point along an axis. */
export const reach = (points: readonly Vec3[], axis: Vec3, from: Vec3): [number, number] => {
  const d = points.map((p) => dot(sub(p, from), axis));
  return [Math.min(...d), Math.max(...d)];
};
