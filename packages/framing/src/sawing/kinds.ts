import { common, rect, signedArea, without, type Flat } from '@buildkit/geometry';
import { add, RAD, scale } from '@buildkit/geometry/vec3';
import { ownCutouts, type Cutout, type CutoutKind, type Cutouts } from '../joints/cutout';
import type { StickMaterial } from '../materials/materials';
import type { LengthUnits } from '../materials/units';
import { cutLength, memberFrame, wideOutline } from '../model/geometry';
import type { Member, Role } from '../model/model';
import { angleOf, blankOf, blankOutline, endsAt, markOf, type Blank } from './blank';
import type { Flip } from './flips';

/** Which way a side of a cutout goes where the piece is put up. */
export type SawnWay = 'level' | 'plumb';

/** A piece sawn out, as it is drawn: along from the first tip of the piece, and up from the middle of the face. */
export interface SawnOut {
  readonly kind: CutoutKind;
  readonly face: Cutout['face'];
  /** Anticlockwise, on marks, and no further than the piece goes. */
  readonly outline: readonly Flat[];
  /** Of the side that begins at each corner. */
  readonly ways: readonly (SawnWay | null)[];
}

/** Pieces of one shape: it does not matter which of them goes where. */
export interface PieceKind {
  /** Short and written on the piece: a letter for the section, a number for the shape. */
  readonly mark: string;
  /** The shape in words: the same for the same shape, whatever it is called. */
  readonly key: string;
  readonly material: StickMaterial;
  readonly blank: Blank;
  /** Of its ends, degrees from square; above nothing where the far edge reaches further to the right. */
  readonly angles: readonly [start: number, end: number];
  readonly cutouts: readonly SawnOut[];
  /** The larger face of what is left. */
  readonly outline: readonly (readonly Flat[])[];
  /** The smaller face, when something is sawn out of that. */
  readonly narrow: readonly (readonly Flat[])[] | null;
  /** Which edge of the drawing is up where it is put; null where that is not the same for all or means nothing. */
  readonly up: 'near' | 'far' | null;
  readonly roles: readonly Role[];
  readonly ids: readonly string[];
  /** From each stick of the model to the drawing. */
  readonly flips: ReadonlyMap<string, Flip>;
}

interface Shape extends Pick<PieceKind, 'key' | 'blank' | 'cutouts'> {
  readonly flip: Flip;
}

/** Letters that nobody takes for a number. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
/** A, B … Z, AA, AB … */
export const letterOf = (n: number): string => (n < LETTERS.length ? '' : letterOf(Math.floor(n / LETTERS.length) - 1)) + LETTERS[n % LETTERS.length]!; // prettier-ignore

/** Sorts the sticks of one material by their shape, long ones first; `letter` is that of the material. */
export function kindsOf(list: readonly Member[], mat: StickMaterial, letter: string, asked: Cutouts, units: LengthUnits): PieceKind[] {
  const by = new Map<string, { readonly shape: Shape; readonly members: Member[]; readonly flips: Map<string, Flip> }>();
  for (const m of list) {
    const shape = shapeOf(m, mat, asked.get(m.id) ?? [], units);
    const same = by.get(shape.key) ?? { shape, members: [], flips: new Map<string, Flip>() };
    same.members.push(m);
    same.flips.set(m.id, shape.flip);
    by.set(shape.key, same);
  }
  return [...by.values()]
    .sort(
      ({ shape: a }, { shape: b }) => b.blank.length - a.blank.length || a.cutouts.length - b.cutouts.length || (a.key < b.key ? -1 : 1),
    ) // prettier-ignore
    .map(({ shape: { key, blank, cutouts }, members, flips }, i): PieceKind => {
      const on = (face: Cutout['face']) => cutouts.filter((c) => c.face === face).map((c) => c.outline);
      const [wide, narrow] = [on('wide'), on('narrow')];
      const ups = new Set(members.map((m) => upOf(m, flips.get(m.id)!)));
      return {
        mark: `${letter}${i + 1}`,
        key,
        material: mat,
        blank,
        angles: [angleOf(blank.slants[0]), angleOf(blank.slants[1])],
        cutouts,
        outline: without(blankOutline(blank, mat.height), wide),
        narrow: narrow.length ? without(rect(0, blank.length, -mat.width / 2, mat.width / 2), narrow) : null,
        up: ups.size === 1 ? [...ups][0]! : null,
        roles: [...new Set(members.map((m) => m.role))],
        ids: members.map((m) => m.id),
        flips,
      };
    });
}

/** The edge that is up: of a stick that stands or lies flat neither is. */
function upOf(m: Member, flip: Flip): PieceKind['up'] {
  const { z } = memberFrame(flip.isRolled ? { ...m, roll: m.roll - 90 } : m).up;
  return Math.abs(z) < 0.3 ? null : z > 0 === flip.up ? 'near' : 'far';
}

/** A stick as it is drawn: of all the ways to flip it the one where pieces are sawn out of the near edge. */
function shapeOf(m: Member, mat: StickMaterial, asked: readonly Cutout[], units: LengthUnits): Shape {
  const own = mat.profile ? [] : [...ownCutouts(m, mat), ...asked];
  const sides = [{ m, own, isRolled: false }];
  // both faces of a square post are as good: it is drawn on the one that is sawn into
  if (own.some((c) => c.face === 'narrow') && Math.abs(mat.width - mat.height) < 0.01 && !m.cutStart && !m.cutEnd)
    sides.push({ m: { ...m, roll: m.roll - 90 }, own: own.map(rolled), isRolled: true });
  const ways = sides.flatMap(({ m: stick, own: all, isRolled }) => {
    const { blank, flips } = blankOf(stick, mat, units);
    return flips.map((flip) => {
      const cutouts = all
        .flatMap((c) => drawnCutout(stick, mat, c, blank, flip, units))
        .sort((a, b) => a.outline[0]![0] - b.outline[0]![0] || (nameOf(a) < nameOf(b) ? -1 : 1));
      const wide = cutouts.filter((c) => c.face === 'wide');
      const rank = [wide.length - cutouts.length, -Math.round(wide.reduce((s, c) => s + middleOf(c.outline), 0))];
      const name = cutouts.map(nameOf).join(' ');
      return { blank, flip: isRolled ? { ...flip, isRolled } : flip, cutouts, rank, name, isUp: upOf(stick, flip) === 'far' };
    });
  });
  const best = ways.reduce((p, q) => {
    const by = q.rank[0]! - p.rank[0]! || q.rank[1]! - p.rank[1]!;
    if (by) return by > 0 ? q : p;
    return (q.name === p.name ? q.isUp && !p.isUp : q.name < p.name) ? q : p;
  });
  const { blank, cutouts, flip } = best;
  return { key: [mat.id, blank.length, ...blank.slants.map(angleOf), best.name].join(' ').trim(), blank, cutouts, flip };
}
/** A cutout of a square stick that lies on its other side. */
const rolled = (c: Cutout): Cutout =>
  c.face === 'narrow' ? { ...c, face: 'wide' } : { ...c, face: 'narrow', outline: c.outline.map(([x, y]): Flat => [x, -y]) };
const middleOf = (ring: readonly Flat[]) => ring.reduce((s, p) => s + p[1], 0) / ring.length;
/** A shape as text; the corner it begins with is always the same one. */
const nameOf = ({ face, outline }: Pick<SawnOut, 'face' | 'outline'>): string =>
  `${face}:${outline.map((p) => p.map((v) => Math.round(v * 100) / 100 + 0).join()).join(';')}`;

/** What of a cutout is really in the stick, flipped, and with its corners on marks. */
function drawnCutout(m: Member, mat: StickMaterial, c: Cutout, blank: Blank, flip: Flip, units: LengthUnits): SawnOut[] {
  const isWide = c.face === 'wide';
  const high = isWide ? mat.height : mat.width;
  const exact = cutLength(m, mat);
  const lean = (mat.height / 2) * Math.abs(Math.tan(m.cutStart * RAD));
  const f = memberFrame(m);
  const stick = isWide ? wideOutline(m, mat) : rect(-lean, exact - lean, -high / 2, high / 2);
  const mark = markOf(units);
  const nearest = (v: number) => Math.round(Math.round((v / mark) * 1e4) / 1e4) * mark;
  const isFlipped = isWide ? flip.up : flip.side;
  /** On an edge or an end a corner stays there; else it goes to the nearest mark. */
  const placed = ([x, y]: Flat): Flat => {
    const [along, up] = [flip.along ? exact - (x + lean) : x + lean, isFlipped ? -y : y];
    const edge = [-high / 2, high / 2].find((e) => Math.abs(up - e) < mark * 0.6);
    const at = edge ?? nearest(up + high / 2) - high / 2;
    const ends = (long: number, y1: number) => (isWide ? endsAt({ ...blank, length: long }, high, y1) : ([0, long] as const));
    const [was, is] = [ends(exact, up), ends(blank.length, at)];
    if (Math.abs(along - was[0]) < mark * 0.6) return [is[0], at];
    if (Math.abs(along - was[1]) < mark * 0.6) return [is[1], at];
    return [nearest(along), at];
  };
  return common(stick, c.outline).flatMap((ring): SawnOut[] => {
    const corners = ring.map((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      const way = add(scale(f.dir, q[0] - p[0]), scale(isWide ? f.up : f.side, q[1] - p[1]));
      const long = Math.hypot(way.x, way.y, way.z);
      const isWay = (v: number) => Math.abs(v) < 0.01 * long;
      return { at: placed(p), way: isWay(way.z) ? ('level' as const) : isWay(Math.hypot(way.x, way.y)) ? ('plumb' as const) : null };
    });
    // a side belongs to the corner before it, so flipped round it is the one after
    const isReversed = flip.along !== isFlipped;
    const around = isReversed
      ? corners.map((_, i, { length: n }) => ({ at: corners[n - 1 - i]!.at, way: corners[(2 * n - 2 - i) % n]!.way }))
      : corners;
    const real = around.filter(({ at }, i) => {
      const next = around[(i + 1) % around.length]!.at;
      return Math.hypot(at[0] - next[0], at[1] - next[1]) > 1e-6;
    });
    if (real.length < 3 || signedArea(real.map((r) => r.at)) < mark * mark) return [];
    const first = real.reduce((p, q) => (q.at[0] < p.at[0] - 1e-6 || (Math.abs(q.at[0] - p.at[0]) <= 1e-6 && q.at[1] < p.at[1]) ? q : p));
    const k = real.indexOf(first);
    const inOrder = [...real.slice(k), ...real.slice(0, k)];
    return [{ kind: c.kind, face: c.face, outline: inOrder.map((r) => r.at), ways: inOrder.map((r) => r.way) }];
  });
}
