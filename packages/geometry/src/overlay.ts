import { signedArea, type Flat } from './ring';

/**
 * Areas laid over each other: what is left of one when others are taken away, or what they share. The
 * plane is cut into strips between all corners and crossings, so that in a strip an area is nothing
 * but a few spans with straight edges.
 */
export interface Strip {
  readonly from: number;
  readonly to: number;
  readonly spans: readonly Span[];
}
/** Between a lower and an upper edge, each given at both sides of its strip. */
export interface Span {
  readonly low: Flat;
  readonly high: Flat;
}

const EPS = 1e-6;
interface Edge {
  readonly a: Flat;
  readonly b: Flat;
  readonly ring: number;
}
const heightAt = ({ a, b }: Edge, x: number) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
const ascending = (values: readonly number[]) => [...values].sort((p, q) => p - q).filter((v, i, all) => i === 0 || v - all[i - 1]! > EPS);

/** The strips of what is `kept`, by whether a place is in any outline of `a` and in any of `b`. */
export function overlay(
  a: readonly (readonly Flat[])[],
  b: readonly (readonly Flat[])[],
  kept: (inA: boolean, inB: boolean) => boolean,
): Strip[] {
  const rings = [...a, ...b];
  const edges = rings.flatMap((ring, n) =>
    ring.flatMap((p, i): Edge[] => {
      const q = ring[(i + 1) % ring.length]!;
      if (Math.abs(p[0] - q[0]) <= EPS) return [];
      return [p[0] < q[0] ? { a: p, b: q, ring: n } : { a: q, b: p, ring: n }];
    }),
  );
  const crossings = edges.flatMap((e, i) =>
    edges.slice(i + 1).flatMap((f) => {
      const [from, to] = [Math.max(e.a[0], f.a[0]), Math.min(e.b[0], f.b[0])];
      if (to - from <= EPS) return [];
      const [d0, d1] = [heightAt(e, from) - heightAt(f, from), heightAt(e, to) - heightAt(f, to)];
      return d0 * d1 < 0 ? [from + ((to - from) * d0) / (d0 - d1)] : [];
    }),
  );
  const at = ascending([...rings.flatMap((r) => r.map((p) => p[0])), ...crossings]);
  return at.slice(1).map((to, i) => {
    const from = at[i]!;
    const mid = (from + to) / 2;
    const here = edges
      .filter((e) => e.a[0] <= from + EPS && e.b[0] >= to - EPS)
      .map((edge) => ({ edge, y: heightAt(edge, mid) }))
      .sort((p, q) => p.y - q.y);
    const inside = new Set<number>();
    const spans: Span[] = [];
    let low: Flat | null = null;
    here.forEach(({ edge, y }, k) => {
      if (!inside.delete(edge.ring)) inside.add(edge.ring);
      // edges that lie on each other count together
      if (here[k + 1] && here[k + 1]!.y - y <= EPS) return;
      const all = [...inside];
      const isIn = kept(all.some((n) => n < a.length), all.some((n) => n >= a.length)); // prettier-ignore
      if (isIn === (low !== null)) return;
      const line: Flat = [heightAt(edge, from), heightAt(edge, to)];
      if (low) spans.push({ low, high: line });
      low = isIn ? line : null;
    });
    return { from, to, spans };
  });
}

export const stripArea = (strips: readonly Strip[]): number =>
  strips.reduce((s, { from, to, spans }) => s + spans.reduce((t, { low, high }) => t + (high[0] - low[0] + high[1] - low[1]) / 2, 0) * (to - from), 0); // prettier-ignore

/** The same strips cut at more places. */
export function cutAt(strips: readonly Strip[], places: readonly number[]): Strip[] {
  return strips.flatMap(({ from, to, spans }) => {
    const at = [from, ...ascending(places.filter((x) => x > from + EPS && x < to - EPS)), to];
    const on = ([p, q]: Flat, x: number) => p + ((q - p) * (x - from)) / (to - from);
    const part = (line: Flat, x0: number, x1: number): Flat => [on(line, x0), on(line, x1)];
    return at.slice(1).map((x1, i) => {
      const x0 = at[i]!;
      return { from: x0, to: x1, spans: spans.map(({ low, high }) => ({ low: part(low, x0, x1), high: part(high, x0, x1) })) };
    });
  });
}

const keyOf = ([x, y]: Flat) => `${Math.round(x * 1e5)} ${Math.round(y * 1e5)}`;
const SMALL = 1e-4; // mm²

/** The outlines round strips: anticlockwise, and holes clockwise. */
export function ringsOf(strips: readonly Strip[]): Flat[][] {
  const next = new Map<string, { readonly from: Flat; readonly to: Flat }[]>();
  const add = (from: Flat, to: Flat) => {
    if (keyOf(from) !== keyOf(to)) next.set(keyOf(from), [...(next.get(keyOf(from)) ?? []), { from, to }]);
  };
  const sides = (spans: readonly Span[], side: 0 | 1) => spans.map(({ low, high }) => [low[side], high[side]] as const);
  strips.forEach(({ from, to, spans }) => {
    for (const { low, high } of spans) {
      add([from, low[0]], [to, low[1]]);
      add([to, high[1]], [from, high[0]]);
    }
  });
  // upright edges are where there is something on one side only
  [...strips, null].forEach((right, i) => {
    const left = strips[i - 1];
    const x = right?.from ?? left?.to ?? 0;
    const [before, after] = [sides(left?.spans ?? [], 1), sides(right?.spans ?? [], 0)];
    const at = ascending([...before, ...after].flat());
    at.slice(1).forEach((y1, k) => {
      const y0 = at[k]!;
      const isIn = (list: typeof before) => list.some(([low, high]) => low <= y0 + EPS && high >= y1 - EPS);
      if (isIn(before) === isIn(after)) return;
      if (isIn(before)) add([x, y0], [x, y1]);
      else add([x, y1], [x, y0]);
    });
  });
  const rings: Flat[][] = [];
  for (const starts of next.values())
    while (starts.length) {
      let edge = starts.pop()!;
      const ring: Flat[] = [];
      for (;;) {
        ring.push(edge.from);
        const on: { readonly from: Flat; readonly to: Flat }[] = next.get(keyOf(edge.to)) ?? [];
        if (!on.length) break;
        const back = Math.atan2(edge.from[1] - edge.to[1], edge.from[0] - edge.to[0]);
        // where outlines meet in a point each keeps to itself: the first way clockwise from where it came
        const turn = (e: { readonly from: Flat; readonly to: Flat }) => {
          const a = back - Math.atan2(e.to[1] - e.from[1], e.to[0] - e.from[0]);
          return a <= EPS ? a + 2 * Math.PI : a;
        };
        const best = on.reduce((p, q) => (turn(q) < turn(p) ? q : p));
        on.splice(on.indexOf(best), 1);
        edge = best;
      }
      const clean = withoutFlat(ring);
      if (clean.length > 2 && Math.abs(signedArea(clean)) > SMALL) rings.push(clean);
    }
  return rings;
}

/** An outline without the points that lie on a straight edge. */
function withoutFlat(ring: readonly Flat[]): Flat[] {
  return ring.filter((p, i) => {
    const [o, q] = [ring[(i + ring.length - 1) % ring.length]!, ring[(i + 1) % ring.length]!];
    const [dx, dy] = [q[0] - o[0], q[1] - o[1]];
    const off = (p[0] - o[0]) * dy - (p[1] - o[1]) * dx;
    return Math.abs(off) > 1e-5 * Math.max(1, Math.hypot(dx, dy));
  });
}

/** What is left of an area when others are taken out of it. */
export const without = (ring: readonly Flat[], cut: readonly (readonly Flat[])[]): Flat[][] =>
  ringsOf(overlay([ring], cut, (inA, inB) => inA && !inB));
/** What two areas share. */
export const common = (a: readonly Flat[], b: readonly Flat[]): Flat[][] => ringsOf(overlay([a], [b], (inA, inB) => inA && inB));
/** How much they share, in the square of their unit. */
export const commonArea = (a: readonly (readonly Flat[])[], b: readonly (readonly Flat[])[]): number =>
  stripArea(overlay(a, b, (inA, inB) => inA && inB));
