import { boltPasses, boardNails, nailsFor, screwHolds, DCA6, type NailedPlace, type Ref } from '@buildkit/norms';
import { INCH } from '@buildkit/geometry/units';
import { dot, sub, unit } from '@buildkit/geometry/vec3';
import type { Material, StickMaterial } from '../materials/materials';
import type { Member } from '../model/model';
import { feetInches, type LengthUnits } from '../materials/units';
import { connectorOf } from '../materials/connectors';
import { connected, partHolds, type On } from './connect';
import { cutIn, type Cut } from './cut';
import { besideFixing, besideHolds, blockSize, type BearingBlock } from './side';
import { blockOf, reach, thickness, type Block, type Joint, type JointKind } from './touch';

/**
 * `straps`: two steel plates at the sides of a post and its beam, with bolts through both; `block`: a piece
 * of wood bolted to the side of a post, on which a beam bears; `clips`: they
 * hold boards by the grooves in their edges; `connector`: a hanger, an angle and the like, with its own nails.
 */
export const FIXERS = ['screws', 'nails', 'bolts', 'straps', 'block', 'clips', 'connector'] as const;
export type Fixer = (typeof FIXERS)[number];

/** What a joint is fastened with, mm. */
export interface Fixing {
  readonly by: Fixer;
  readonly d: number;
  readonly length: number;
  /** In each place; of straps, bolts in the beam and as many in the post; of a block, bolts through it, and two more keep the beam; of connectors, how many of them. */
  readonly count: number;
  /** One every so much, for sticks that lie along each other. */
  readonly every?: number;
  /** The connector, whose nails `d` and `length` are then. */
  readonly part?: string;
}
export type Fastener = 'screw' | 'nail' | 'bolt' | 'strap' | 'block' | 'clip' | 'connector' | 'ringNail' | 'plateScrew';
const BOLTS: readonly (Fixer | Fastener)[] = ['bolt', 'bolts', 'straps'];
/** The size of a fastener as shops write it: "8×280", "M12×130"; in feet and inches "5/16\"×11\"", nails "0.13\"×3 1/2\"". */
export function fastenerSize(what: Fixer | Fastener, { d, length }: Pick<Fixing, 'd' | 'length'>, units: LengthUnits): string {
  if (units === 'mm') return `${BOLTS.includes(what) ? 'M' : ''}${d}×${length}`;
  const isNail = what === 'nail' || what === 'nails';
  return `${isNail ? `${(d / INCH).toFixed(2)}"` : feetInches(d)}×${feetInches(length)}`;
}
/** What the user wants otherwise, by the kind of joint; the rest is as usual. */
export interface JointSpec extends Partial<Fixing> {
  /** Whether a stick is sawn to sit on what bears it; when nothing is said, where the code lets it. */
  readonly cut?: boolean;
}
export type JointSpecs = Readonly<Partial<Record<JointKind, JointSpec>>>;

/** What pulls the worst joint of a kind apart, or along itself for a tie, kN. */
export type JointForces = Readonly<Partial<Record<JointKind, number>>>;

/**
 * `holds`: takes the force. `weak`: does not. `short`: the fastener does not reach through. `uncounted`:
 * there is a force, and codes do not let these fasteners be counted on against it. `usual`: no force is known.
 */
export type JointState = 'holds' | 'weak' | 'short' | 'uncounted' | 'usual';

export interface Fixed {
  readonly joint: Joint;
  readonly fixing: Fixing;
  /** What the place needs and what all its fasteners hold together, kN. */
  readonly force: number | null;
  readonly holds: number | null;
  readonly state: JointState;
  /** Where the number or the strength comes from; null for plain practice. */
  readonly ref: Ref | null;
  /** The user has changed it. */
  readonly own: boolean;
  /** What is sawn out of a stick for it to sit there; null where nothing is in the way. */
  readonly cut: Cut | null;
  /** The piece of wood that a beam bears on at the side of a post. */
  readonly block?: BearingBlock;
}

/** Lengths that wood screws are commonly sold in, mm, by their Ø, with the width of the head. */
export const SCREWS_SOLD: Readonly<Record<number, { readonly head: number; readonly lengths: readonly number[] }>> = {
  5: { head: 10, lengths: [40, 50, 60, 70, 80, 90, 100, 120] },
  6: { head: 14, lengths: [60, 80, 100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300] },
  8: { head: 22, lengths: [80, 100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340, 360, 400] },
  10: { head: 25, lengths: [100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340, 360, 400] },
};
export const SCREW_SIZES = Object.keys(SCREWS_SOLD).map(Number);
/** Of straight nails, Ø by length, mm. */
export const NAILS_SOLD: readonly (readonly [length: number, d: number])[] = [[50, 2.5], [60, 2.5], [70, 3], [80, 3], [90, 3.5], [100, 4], [120, 4], [150, 5], [200, 6]]; // prettier-ignore
const THICKEST_NAIL = Math.max(...NAILS_SOLD.map(([, d]) => d));
export const BOLT = 12;
/** Ø of bolts whose strength is known. */
const BOLT_SIZES: readonly number[] = [10, BOLT];
/** Steel of a strap, its width, how far its bolts are from the end of the post: seven of their Ø, and the flat bar it is cut from. */
export const STRAP = { thick: 4, width: 50, end: 84, rows: 3, sold: { mm: '50×4', ftin: '2"×3/16"' } } as const;
/** Of a fastener from the sides of a stick, and of bolts from each other: four of their Ø. */
export const EDGE = 25; // mm
export const APART = 4 * BOLT;
const PLATE = 8; // mm: the plate on the head of a pile
const NUT = 20; // mm of a bolt past the wood: washers and the nut
const MOST = 40;

/** How deep a screw has to go into the second stick, mm, and how many there are at least. */
const SCREWED: Partial<Record<JointKind, { d: number; deep: number; least: number }>> = {
  pile: { d: 8, deep: 70, least: 4 },
  rafter: { d: 8, deep: 80, least: 2 },
  batten: { d: 5, deep: 40, least: 1 },
  counter: { d: 5, deep: 40, least: 1 },
  fascia: { d: 5, deep: 40, least: 2 },
  deck: { d: 5, deep: 40, least: 2 },
  rail: { d: 5, deep: 40, least: 2 },
  step: { d: 6, deep: 60, least: 3 },
  guard: { d: 8, deep: 80, least: 4 },
  other: { d: 6, deep: 50, least: 2 },
  beam: { d: 8, deep: 80, least: 4 },
};
const COUNTER_EVERY = 300; // mm: usual, in no code
const CLOSEST = 50; // mm between screws of a row
const roomIn = (s: Strapped | null) => (s ? s.columns * s.rows : 1);
const NAILED: Partial<Record<JointKind, NailedPlace>> = {
  joist: 'joist', rim: 'rim', plies: 'plies', sole: 'sole', stud: 'stud', studs: 'studs', header: 'header', plates: 'plates', rafter: 'rafter', ridge: 'ridge' }; // prettier-ignore
/** What a kind of joint may be made with, the usual first. */
export const WAYS: Readonly<Record<JointKind, readonly Fixer[]>> = {
  pile: ['screws', 'connector'],
  joist: ['nails', 'screws', 'connector'],
  hung: ['nails', 'screws', 'connector'],
  rim: ['nails', 'screws'],
  sole: ['nails', 'screws'],
  stud: ['nails', 'screws'],
  studs: ['nails', 'screws'],
  header: ['nails', 'screws'],
  plates: ['nails', 'screws'],
  cleat: ['bolts', 'screws'],
  other: ['screws', 'bolts', 'nails'],
  plies: ['nails', 'screws', 'bolts'],
  side: ['bolts', 'block'],
  beam: ['straps', 'screws', 'connector'],
  rafter: ['screws', 'nails', 'connector'],
  ridge: ['nails', 'screws'],
  tie: ['bolts', 'nails', 'screws'],
  splice: ['bolts', 'nails', 'screws'],
  counter: ['screws', 'nails'],
  batten: ['screws', 'nails'],
  fascia: ['screws', 'nails'],
  deck: ['screws', 'clips'],
  guard: ['bolts', 'screws'],
  rail: ['screws', 'nails'],
  step: ['screws', 'bolts'],
  steel: [],
};

type Find = (id: string) => Material | undefined;
interface Sizes {
  /** Of the first stick, with what lies between, and of the second along the fastener, mm. */
  readonly through: number;
  readonly into: number;
}
/** Whether what a joint ends in is met at its end, where screws and nails hold no pull. */
const isEndGrain = ({ second, dir }: Joint): boolean => {
  const along = second && unit(sub(second.end, second.start));
  return !!along && Math.abs(dot(along, dir)) > 0.9;
};
/** How thick both sticks of a joint are along its fasteners. */
export function sizesOf(j: Joint, find: Find): Sizes {
  const along = (m: Member | null) => {
    const mat = m && find(m.material);
    if (!m || mat?.kind !== 'stick') return Infinity;
    const b = blockOf(m, mat);
    const isEnd = Math.abs(b.axes[0].x * j.dir.x + b.axes[0].y * j.dir.y + b.axes[0].z * j.dir.z) > 0.9;
    return isEnd ? 2 * b.half[0] : thickness(b, j.dir);
  };
  return { through: j.kind === 'pile' ? PLATE : along(j.first) * (j.kind === 'side' ? (j.plies ?? 1) : 1) + j.gap, into: along(j.second) };
}

/** A beam and its post as the straps at their sides see them. */
export interface Strapped {
  readonly beam: Block;
  readonly post: Block;
  /** The thinner and the thicker of them between the straps, mm. */
  readonly thin: number;
  readonly thick: number;
  /** Bolts that have room side by side, and above each other in the beam. */
  readonly columns: number;
  readonly rows: number;
}
export function strappedOf({ first, second, plies = 1 }: Joint, find: Find): Strapped | null {
  const [a, b] = [first, second].map((m) => {
    const mat = m && find(m.material);
    return m && mat?.kind === 'stick' ? blockOf(m, mat) : null;
  });
  if (!a || !b) return null;
  const [beam, post] = Math.abs(a.axes[0].z) < 0.5 ? [a, b] : [b, a];
  const [, up, side] = beam.axes;
  const out = Math.abs(up.z) > Math.abs(side.z) ? side : up;
  const sides = [plies * thickness(beam, out), thickness(post, out)];
  const room = (mm: number) => Math.max(1, Math.floor((mm - 2 * EDGE) / APART) + 1);
  return {
    beam,
    post,
    thin: Math.min(...sides),
    thick: Math.max(...sides),
    columns: room(2 * reach(post, beam.axes[0])),
    rows: Math.min(STRAP.rows, room(2 * reach(beam, UP))),
  };
}
const UP = { x: 0, y: 0, z: 1 };

const sold = (d: number, least: number): number | undefined => SCREWS_SOLD[d]?.lengths.find((l) => l >= least - 0.5);
const nailFor = (least: number) => NAILS_SOLD.find(([l]) => l >= least) ?? NAILS_SOLD.at(-1)!;

const BOLTED: readonly JointKind[] = ['tie', 'splice', 'cleat', 'other'];
/** What one fastener holds in this joint, kN; null when it cannot be counted on. */
function holdsOne(j: Joint, { through, into }: Sizes, f: Fixing, { code, grade, find }: On): { value: number; ref: Ref } | null {
  if (f.by === 'clips') return null;
  const part = connectorOf(f.part);
  if (part) return partHolds(part, j.kind, grade);
  if (f.by === 'bolts') return BOLTED.includes(j.kind) ? boltPasses(through, into, f.d === 10 ? { d: 10 } : {}) : null;
  if (f.by === 'straps') {
    const wood = strappedOf(j, find)?.thin ?? 0;
    const one = boltPasses(wood, wood);
    return { ...one, value: 2 * one.value };
  }
  if (f.by === 'nails' || j.slanted || isEndGrain(j) || !(j.kind in SCREWED)) return null;
  const deep = Math.min(into, f.length - through);
  if (deep < 4 * f.d) return { value: 0, ref: { doc: 'sp64', clause: '8.31' } };
  // the plate of a pile is steel: no head goes through it
  return screwHolds(code, grade, { d: f.d, deep, head: j.kind === 'pile' ? 1000 : (SCREWS_SOLD[f.d]?.head ?? 2 * f.d) });
}

/** Nails of the tables are for planks: what is too thick for them takes screws. */
function usualWay(j: Joint, { through }: Sizes, find: Find): Fixer {
  if (j.kind === 'deck') return (find(j.first.material) as StickMaterial).deck?.by ?? 'screws';
  if (j.kind === 'beam' && j.slanted) return 'screws';
  const [first] = WAYS[j.kind];
  return first === 'nails' && !j.slanted && j.kind !== 'joist' && through > NAILED_THROUGH ? 'screws' : first!;
}
const NAILED_THROUGH = 60; // mm

/** Whether a size can be had for a way of fastening: a nail is no screw, and strength is known of some bolts only. */
export function isSold(by: Fixer, { d, length }: Pick<JointSpec, 'd' | 'length'>): boolean {
  if (by === 'bolts' || by === 'block') return d === undefined || BOLT_SIZES.includes(d);
  if (by === 'straps') return d === undefined || d === BOLT;
  if (by === 'nails') return d === undefined || d <= THICKEST_NAIL;
  if (by === 'clips' || by === 'connector') return d === undefined && length === undefined;
  const known = d === undefined ? SCREW_SIZES : SCREW_SIZES.filter((x) => x === d);
  return known.some((x) => length === undefined || SCREWS_SOLD[x]!.lengths.includes(length));
}
/** What of the wishes for a kind of joint is about this one: a size alone is for those already made with such a fastener. */
function wishes(spec: JointSpec, usual: Fixer): JointSpec {
  const { d, length, ...rest } = spec;
  if (spec.by || (d === undefined && length === undefined)) return spec;
  const isNail = NAILS_SOLD.some(([l, x]) => (length === undefined || l === length) && (d === undefined || x === d));
  return isSold(usual, spec) && (usual !== 'nails' || isNail) ? spec : rest;
}

/** How a joint is made when nobody says otherwise, or says it only in part. */
function fixingOf(j: Joint, size: Sizes, wish: JointSpec, known: number | null, on: On): { fixing: Fixing; ref: Ref | null } {
  if (j.kind === 'side') return besideFixing(j, wish, known, on);
  if (wish.by === 'connector') {
    const found = connected(j, wish, known, on);
    // one that fits nothing here leaves the joint as it usually is
    if (!found) return fixingOf(j, size, {}, known, on);
    const { part, count } = found;
    return { fixing: { by: 'connector', part: part.id, d: part.nails.d, length: part.nails.length, count }, ref: null };
  }
  const force = known ?? 0;
  const by = wish.by ?? usualWay(j, size, on.find);
  const spec = wishes(wish, by);
  const done = (f: Omit<Fixing, 'by' | 'count'>, least: number, ref: Ref | null) => {
    const { every: _, ...one }: Partial<Fixing> = { by, ...f, ...spec };
    const every = j.run > 0 ? (spec.every ?? f.every) : undefined;
    const fixing = { ...one, count: 1, ...(every ? { every } : {}) } as Fixing;
    const each = holdsOne(j, size, fixing, on);
    const needed = each && each.value > 0 ? Math.ceil(force / each.value - 1e-9) : 0;
    if (every) {
      const inRow = (step: number) => Math.max(2, Math.floor(j.run / step) + 1);
      // closer than usual where the wind asks for more of them
      const closer = Math.max(CLOSEST, Math.floor(j.run / Math.max(1, needed - 1) / 10) * 10);
      const step = spec.every || inRow(every) >= needed ? every : Math.min(every, closer);
      return { fixing: { ...fixing, every: step, count: inRow(step) }, ref };
    }
    const room = by === 'straps' ? roomIn(strappedOf(j, on.find)) : MOST;
    return { fixing: { ...fixing, count: Math.min(room, spec.count ?? Math.max(least, needed)) }, ref };
  };
  if (by === 'clips') return { fixing: { by, d: 0, length: 0, count: 1 }, ref: null };
  if (by === 'bolts') {
    const plates = size.through + size.into + NUT;
    return done({ d: BOLT, length: Math.ceil(plates / 10) * 10 }, 2, null);
  }
  if (by === 'straps') {
    const length = Math.ceil(((strappedOf(j, on.find)?.thick ?? 0) + 2 * STRAP.thick + NUT) / 10) * 10;
    return done({ d: BOLT, length }, DCA6.beamToPost.value.count, { doc: 'dca6', clause: DCA6.beamToPost.clause });
  }
  const place = j.kind === 'hung' ? (j.slanted ? 'joist' : 'rim') : NAILED[j.kind];
  const nailed = place && nailsFor(on.code, j.slanted && place === 'stud' ? 'studSlanted' : place);
  const screw = SCREWED[j.kind];
  const board = j.kind === 'batten' ? boardNails(on.code, boardWidth(j, on.find)) : null;
  const together = 2 * (j.plies ?? 1); // at least two in every board of a beam
  const least = (nailed?.count ?? 0) * (j.kind === 'hung' ? (j.plies ?? 1) : 1) || board?.count || Math.max(screw?.least ?? 2, together);
  const every = nailed?.every ?? (j.kind === 'counter' ? COUNTER_EVERY : undefined);
  const row = every && j.run > 0 ? { every } : {};
  if (by === 'nails') {
    const [length, d] = nailed ? [nailed.length, nailed.d] : nailFor(size.through + (screw?.deep ?? 40));
    return done({ d, length, ...row }, least, nailed?.ref ?? board?.ref ?? null);
  }
  const d = spec.d ?? screw?.d ?? (size.through > NAILED_THROUGH ? 8 : 6);
  // a slanted one starts a third of its length up the side
  const straight = j.slanted ? sold(d, 1.6 * (screw?.deep ?? 50)) : sold(d, size.through + (screw?.deep ?? 50));
  // battens narrower than a board take one screw
  const few = j.kind === 'batten' && boardWidth(j, on.find) < 75 ? 1 : screw ? Math.max(screw.least, board?.count ?? 0, together) : least;
  return done(
    { d, length: straight ?? SCREWS_SOLD[d]!.lengths.at(-1)!, ...row },
    few,
    screw ? (board?.ref ?? null) : (nailed?.ref ?? null),
  );
}
/** The face of a batten that lies on what is under it. */
function boardWidth(j: Joint, find: Find): number {
  const mat = find(j.first.material);
  return mat?.kind === 'stick' ? Math.max(mat.width, mat.height) : 0;
}

/** Some kinds were told apart only later: what was said of joists, or of the board across their ends, holds for hung ones, and of any two sticks for a beam beside a post. */
function specOf(j: Joint, specs: JointSpecs): JointSpec {
  if (j.kind === 'side') return specs.side ?? (specs.other?.by === 'bolts' ? specs.other : {});
  if (j.kind !== 'hung' || specs.hung) return specs[j.kind] ?? {};
  const was = specs[j.slanted ? 'joist' : 'rim'] ?? {};
  return was.by === 'connector' ? {} : was;
}

/** One joint with what fastens it, and whether that is enough. */
export function fixed(j: Joint, specs: JointSpecs, force: number | null, on: On): Fixed | null {
  if (j.kind === 'steel') return null;
  const size = sizesOf(j, on.find);
  const { cut: isCut, ...spec } = specOf(j, specs);
  const made = fixingOf(j, size, spec, force, on);
  const isBeside = j.kind === 'side';
  const each = isBeside ? besideHolds(j, made.fixing, on) : holdsOne(j, size, made.fixing, on);
  const holds = each && (isBeside ? each.value : each.value * made.fixing.count);
  const cut = cutIn(j, isCut, on);
  const block = blockSize(j, made.fixing, on.find);
  const isTooDeep = !!cut?.isMade && cut.isOver;
  const state = isShort(j, size, made.fixing, on.find)
    ? 'short'
    : isTooDeep
      ? 'weak'
      : force === null || force <= 0
        ? (j.kind === 'hung' || isBeside) && holds === null
          ? 'uncounted' // nothing else bears it, whatever comes to it
          : 'usual'
        : holds === null
          ? 'uncounted'
          : holds >= force * 0.999
            ? 'holds'
            : 'weak';
  return {
    joint: j,
    fixing: made.fixing,
    force,
    holds,
    state,
    ref: force && each ? each.ref : made.ref,
    own: Object.keys(spec).length > 0 || isCut !== undefined,
    cut,
    ...(block && { block }),
  };
}

/** Whether a fastener ends before it holds: bolts have to come out at the back, the rest to go four of their Ø into the second stick. */
function isShort(j: Joint, { through, into }: Sizes, f: Fixing, find: Find): boolean {
  if (f.by === 'straps') return f.length < (strappedOf(j, find)?.thick ?? 0) + 2 * STRAP.thick;
  if (f.by === 'clips' || f.by === 'connector') return false;
  if (f.by === 'bolts' || f.by === 'block') return f.length < through + into;
  return !isToed({ joint: j, fixing: f }) && f.length < through + 4 * f.d;
}
/** Whether a joint is fastened at a slant, through the sides of its first stick. */
export const isToed = ({ joint: j, fixing: f }: Pick<Fixed, 'joint' | 'fixing'>): boolean =>
  j.kind !== 'pile' &&
  (f.by === 'screws' || f.by === 'nails') &&
  (j.slanted || (f.by === 'nails' && (j.kind === 'rafter' || j.kind === 'joist')));
