import { cutAt, overlay, type Flat, type Strip } from '@buildkit/geometry';
import type { Vec3 } from '@buildkit/geometry/vec3';
import type { Solid } from './solid';

/** Outlines on one face of a stick: what it is with its ends cut, and what is sawn out of that. */
export interface Face {
  readonly outline: readonly Flat[];
  readonly cutouts: readonly (readonly Flat[])[];
}

/**
 * The body that is left of a stick when pieces are sawn out through its larger side and through its
 * smaller one: whatever is in both outlines. Along the stick it falls into blocks with flat sides;
 * where two of them meet, only what one of them does not cover is a face, so the body is closed.
 * `place` takes mm along the stick, up its larger side and up its smaller one. Null when nothing is left.
 */
export function sawnSolid(wide: Face, narrow: Face, place: (along: number, up: number, side: number) => Vec3): Solid | null {
  const left = (f: Face) => overlay([f.outline], f.cutouts, (inA, inB) => inA && !inB);
  const [rough, thin] = [left(wide), left(narrow)];
  const places = [...rough, ...thin].flatMap((s) => [s.from, s.to]);
  const [first, last] = [rough[0]?.from ?? 0, rough.at(-1)?.to ?? 0];
  const inReach = (s: Strip) => s.from >= first - EPS && s.to <= last + EPS;
  const [ups, sides] = [cutAt(rough, places), cutAt(thin, places).filter(inReach)];
  const slices = ups.map(({ from, to, spans }, i) => ({ from, to, up: spans, side: sides[i]?.spans ?? [] }));
  if (!slices.some((s) => s.up.length && s.side.length)) return null;

  const skin = newSkin(place);
  for (const s of slices)
    for (const u of s.up)
      for (const v of s.side) {
        // corners go on at the same heights as the faces between the blocks
        const at = (k: 0 | 1) => (k ? s.to : s.from);
        const between = (list: readonly number[], a: number, b: number) => list.filter((x) => x >= a - EPS && x <= b + EPS);
        const near = (k: 0 | 1) => gridAt(slices, at(k));
        for (const [line, isTop] of [
          [u.low, false],
          [u.high, true],
        ] as const) {
          const row = (k: 0 | 1) => between(near(k).side, v.low[k], v.high[k]).map((w) => [at(k), line[k], w] as const);
          skin.strip(row(0), row(1), isTop);
        }
        for (const [line, isTop] of [
          [v.low, false],
          [v.high, true],
        ] as const) {
          const row = (k: 0 | 1) => between(near(k).up, u.low[k], u.high[k]).map((w) => [at(k), w, line[k]] as const);
          skin.strip(row(0), row(1), !isTop);
        }
      }
  for (const x of [...new Set(slices.flatMap((s) => [s.from, s.to]))]) {
    const { up, side } = gridAt(slices, x);
    const [before, after] = [slices.find((s) => s.to === x), slices.find((s) => s.from === x)];
    const isIn = (s: Slice | undefined, k: 0 | 1, u: number, v: number) => !!s && covers(s.up, k, u) && covers(s.side, k, v);
    for (const [i, u1] of up.slice(1).entries())
      for (const [j, v1] of side.slice(1).entries()) {
        const [u0, v0] = [up[i]!, side[j]!];
        const [was, is] = [isIn(before, 1, (u0 + u1) / 2, (v0 + v1) / 2), isIn(after, 0, (u0 + u1) / 2, (v0 + v1) / 2)];
        if (was !== is) skin.strip([[x, u0, v0], [x, u0, v1]], [[x, u1, v0], [x, u1, v1]], is); // prettier-ignore
      }
  }
  return skin.solid();
}

const EPS = 1e-6;
interface Slice {
  readonly from: number;
  readonly to: number;
  readonly up: Strip['spans'];
  readonly side: Strip['spans'];
}
const covers = (spans: Strip['spans'], k: 0 | 1, x: number) => spans.some((s) => s.low[k] < x && s.high[k] > x);

/** Every height at which something ends at one place along the stick, on both of its faces. */
function gridAt(slices: readonly Slice[], x: number): { up: number[]; side: number[] } {
  const ends = (of: 'up' | 'side') => {
    const all = slices.flatMap((s) => [
      ...(s.from === x ? s[of].flatMap((p) => [p.low[0], p.high[0]]) : []),
      ...(s.to === x ? s[of].flatMap((p) => [p.low[1], p.high[1]]) : []),
    ]);
    return all.sort((a, b) => a - b).filter((v, i) => i === 0 || v - all[i - 1]! > EPS);
  };
  return { up: ends('up'), side: ends('side') };
}

type Corner = readonly [along: number, up: number, side: number];
function newSkin(place: (along: number, up: number, side: number) => Vec3) {
  const positions: Vec3[] = [];
  const known = new Map<string, number>();
  const triangles: number[] = [];
  const point = (c: Corner) => {
    const key = c.map((v) => Math.round(v * 1e5)).join();
    const old = known.get(key);
    if (old !== undefined) return old;
    known.set(key, positions.length);
    positions.push(place(...c));
    return positions.length - 1;
  };
  return {
    /** A flat face between two rows of points. */
    strip: (a: readonly Corner[], b: readonly Corner[], turned: boolean) => {
      const [p, q] = [a.map(point), b.map(point)];
      let [i, k] = [0, 0];
      while (i < p.length - 1 || k < q.length - 1) {
        const isFirst = k >= q.length - 1 || (i < p.length - 1 && i / (p.length - 1) <= k / (q.length - 1));
        const t: [number, number, number] = isFirst ? [p[i]!, p[i + 1]!, q[k]!] : [p[i]!, q[k + 1]!, q[k]!];
        if (isFirst) i++;
        else k++;
        if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue;
        triangles.push(...(turned ? [t[1], t[0], t[2]] : t));
      }
    },
    solid: (): Solid => ({ positions, triangles }),
  };
}
