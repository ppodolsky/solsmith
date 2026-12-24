import { dot, scale, sub, unit, type Vec3 } from '@buildkit/geometry/vec3';
import { areaVector, memberFrame } from '../model/geometry';
import { panelThickness, type Material } from '../materials/materials';
import { courseOf, isRound } from '../generate/walls';
import type { Item, Member, Panel, Role } from '../model/model';

/**
 * The layers of a surface as they are in the model, whoever drew them: a plane is looked at from
 * the room at many places, and what is behind each of them is put together, slice by slice.
 */
export interface Slice {
  /** What fills most of it; null for air. */
  readonly material: string | null;
  readonly role: Role | null;
  /** mm. */
  readonly thickness: number;
  /** What crosses it: studs in wool, concrete in masonry; their share of the surface. */
  readonly crossed?: { readonly material: string; readonly role: Role; readonly share: number };
  readonly ids: readonly string[];
}

/** A flat place to look at: `out` points away from the room, `u` and `v` lie in it. */
export interface View {
  readonly at: Vec3;
  readonly out: Vec3;
  readonly u: Vec3;
  readonly v: Vec3;
  /** Part of it that is looked at, mm along `u` and `v`. */
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  /** Between these depths, mm along `out`. */
  readonly deep: readonly [number, number];
  /** Of the points of the rectangle, those that count. */
  readonly fits?: (p: Vec3) => boolean;
}

export interface Looked {
  readonly slices: readonly Slice[];
  /** Share of the points that counted, of those that had nothing at all behind them, and by window or door. */
  readonly counted: number;
  readonly open: number;
  /** Depth where the first slice begins, mm. */
  readonly start: number;
}

interface Piece {
  readonly id: string;
  readonly material: string;
  readonly role: Role;
  readonly isStick: boolean;
  readonly from: number;
  readonly to: number;
  readonly box: readonly [number, number, number, number];
  covers: (u: number, v: number) => boolean;
}

type Find = (id: string) => Material | undefined;
type Flat = readonly [number, number];
/** They hold no heat worth counting. */
const SKIPPED: readonly Role[] = ['rebar', 'pipe', 'probe', 'duct', 'fascia', 'tie'];
const LOOKS = 1500;
/** Sides of the square that this many points of a golden sequence spread over evenly. */
const [P, Q] = [0.7548776662466927, 0.5698402909980532];
const NOISE = 0.005; // share that points may miss or see too much
const SAME = 0.05; // mm

const inside = (u: number, v: number, ring: readonly Flat[]): boolean => {
  let odd = false;
  for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
    const [a, b] = [ring[i]!, ring[k]!];
    if (a[1] > v !== b[1] > v && u < ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
};
const boxOf = (ring: readonly Flat[]): Piece['box'] => {
  const [us, vs] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  return [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
};

function panelPiece(p: Panel, w: View, flat: (q: Vec3) => Flat, find: Find): Piece | null {
  const m = find(p.material);
  const n = unit(areaVector(p.points));
  if (!m || m.kind === 'stick' || !n) return null;
  const way = dot(n, w.out);
  if (Math.abs(way) < 0.999) return null;
  const d = dot(sub(p.points[0]!, w.at), w.out);
  const t = panelThickness(p, m);
  const [ring, holes] = [p.points.map(flat), p.holes.map((h) => h.map(flat))];
  return {
    id: p.id,
    material: m.id,
    role: p.role,
    isStick: false,
    from: way > 0 ? d : d - t,
    to: way > 0 ? d + t : d,
    box: boxOf(ring),
    covers: (u, v) => inside(u, v, ring) && !holes.some((h) => inside(u, v, h)),
  };
}

function stickPiece(s: Member, w: View, flat: (q: Vec3) => Flat, find: Find): Piece | null {
  const m = find(s.material);
  if (m?.kind !== 'stick' || m.pile) return null;
  const f = memberFrame(s);
  if (Math.abs(dot(f.dir, w.out)) > 0.05) return null;
  const round = isRound(m);
  // logs in a wall touch along a groove; what is left of each is as thick as this on average
  const deep =
    round && s.role === 'course' ? LOG_MEAN * m.width : Math.abs(dot(f.up, w.out)) * m.height + Math.abs(dot(f.side, w.out)) * m.width;
  const across = round ? courseOf(m) : Math.abs(dot(f.up, w.out)) * m.width + Math.abs(dot(f.side, w.out)) * m.height;
  const d = dot(sub(s.start, w.at), w.out);
  const [a, b] = [flat(s.start), flat(s.end)];
  const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (run < 1) return null;
  const [du, dv] = [(b[0] - a[0]) / run, (b[1] - a[1]) / run];
  const half = across / 2;
  const ring: Flat[] = [
    [a[0] - dv * half, a[1] + du * half],
    [a[0] + dv * half, a[1] - du * half],
    [b[0] + dv * half, b[1] - du * half],
    [b[0] - dv * half, b[1] + du * half],
  ];
  return {
    id: s.id,
    material: m.id,
    role: s.role,
    isStick: true,
    from: d - deep / 2,
    to: d + deep / 2,
    box: boxOf(ring),
    covers: (u, v) => inside(u, v, ring),
  };
}
/** Area of a log between its grooves over the height of a course and its diameter, see `LOG_COURSE`. */
const LOG_MEAN = (Math.PI / 4 - (Math.PI / 3 - Math.sqrt(3) / 2) / 4) / (Math.sqrt(3) / 2);

/** Fields a surface is parted in, along `u` and `v`, so that at a place only what is near is looked at. */
const FIELDS = [32, 16] as const;
/** What there is at a place of a view, in the order it was given. */
function piecesAt(pieces: readonly Piece[], { from, to }: View): (u: number, v: number) => Piece[] {
  const fields = Array.from({ length: FIELDS[0] * FIELDS[1] }, (): Piece[] => []);
  const field = (at: number, k: 0 | 1) => {
    const n = Math.floor(((at - from[k]) / (to[k] - from[k])) * FIELDS[k]);
    return Math.min(FIELDS[k] - 1, Math.max(0, n));
  };
  for (const p of pieces) {
    const [u0, u1, v0, v1] = p.box;
    for (let i = field(u0, 0); i <= field(u1, 0); i++)
      for (let k = field(v0, 1); k <= field(v1, 1); k++) fields[i * FIELDS[1] + k]!.push(p);
  }
  return (u, v) =>
    fields[field(u, 0) * FIELDS[1] + field(v, 1)]!.filter(
      ({ box, covers }) => u > box[0] && u < box[1] && v > box[2] && v < box[3] && covers(u, v),
    );
}

/** Looks at a surface; null when there is nothing in it. */
export function lookAt(items: readonly Item[], w: View, find: Find): Looked | null {
  const flat = (q: Vec3): Flat => {
    const d = sub(q, w.at);
    return [dot(d, w.u), dot(d, w.v)];
  };
  const pieces = items.flatMap((i): Piece[] => {
    if ((i.kind !== 'panel' && i.kind !== 'member') || SKIPPED.includes(i.role)) return [];
    const p = i.kind === 'panel' ? panelPiece(i, w, flat, find) : stickPiece(i, w, flat, find);
    return p && p.to > w.deep[0] && p.from < w.deep[1] ? [p] : [];
  });
  const there = piecesAt(pieces, w);
  const columns: Piece[][] = [];
  let [counted, open] = [0, 0];
  for (let i = 1; i <= LOOKS; i++) {
    const [u, v] = [w.from[0] + (w.to[0] - w.from[0]) * ((i * P) % 1), w.from[1] + (w.to[1] - w.from[1]) * ((i * Q) % 1)];
    if (w.fits) {
      const [a, b] = [scale(w.u, u), scale(w.v, v)];
      if (!w.fits({ x: w.at.x + a.x + b.x, y: w.at.y + a.y + b.y, z: w.at.z + a.z + b.z })) continue;
    }
    counted++;
    const here = there(u, v);
    if (!here.length) open++;
    else if (!here.some((p) => p.role === 'window' || p.role === 'door')) columns.push(here);
  }
  if (!counted || !columns.length) return null;

  // borders between slices: where something begins or ends that is there in more than a few places
  const often = new Map<Piece, number>();
  for (const c of columns) for (const p of c) often.set(p, (often.get(p) ?? 0) + 1);
  const layers = new Map<string, number>();
  const key = (p: Piece) => `${p.material}@${Math.round(p.from * 2)}@${Math.round(p.to * 2)}`;
  for (const [p, n] of often) layers.set(key(p), (layers.get(key(p)) ?? 0) + n);
  const cuts = [...often.keys()]
    .filter((p) => layers.get(key(p))! > 0.03 * columns.length)
    .flatMap((p) => [p.from, p.to])
    .sort((a, b) => a - b)
    .filter((d, i, all) => i === 0 || d - all[i - 1]! > SAME);
  const slices: Slice[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const [a, b] = [cuts[i - 1]!, cuts[i]!];
    const mid = (a + b) / 2;
    const shares = new Map<string, { n: number; piece: Piece | null; ids: Set<string> }>();
    for (const c of columns) {
      const here = c.filter((p) => p.from <= mid && p.to >= mid);
      const p = here.find((q) => q.isStick) ?? here[0] ?? null;
      const k = p ? `${p.material} ${p.role}` : '';
      const row = shares.get(k) ?? { n: 0, piece: p, ids: new Set<string>() };
      row.n++;
      if (p) row.ids.add(p.id);
      shares.set(k, row);
    }
    const [main, ...others] = [...shares.values()].sort((p, q) => q.n - p.n);
    const solid = others.filter((o) => o.piece);
    const share = solid.reduce((s, o) => s + o.n, 0) / columns.length;
    const [first] = solid;
    const next: Slice = {
      material: main!.piece?.material ?? null,
      role: main!.piece?.role ?? null,
      thickness: b - a,
      ...(first && share > NOISE && { crossed: { material: first.piece!.material, role: first.piece!.role, share } }),
      ids: [...shares.values()].flatMap((s) => [...s.ids]),
    };
    const last = slices.at(-1);
    if (last && isAlike(last, next))
      slices[slices.length - 1] = { ...last, thickness: last.thickness + next.thickness, ids: [...new Set([...last.ids, ...next.ids])] };
    else slices.push(next);
  }
  return { slices, counted: counted / LOOKS, open: open / counted, start: cuts[0]! };
}

/** One slice cut in two by something small, not two layers of the same: those are joined too, and lose nothing by it. */
const isAlike = (a: Slice, b: Slice): boolean =>
  a.material === b.material &&
  a.role === b.role &&
  a.crossed?.material === b.crossed?.material &&
  Math.abs((a.crossed?.share ?? 0) - (b.crossed?.share ?? 0)) < 0.05;
