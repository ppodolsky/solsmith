import { boltPasses, boardNails, nailsFor, screwHolds, DCA6, type CodeId, type NailedPlace, type Ref } from '@buildkit/norms';
import type { Material } from '../materials';
import type { Member } from '../model';
import { feetInches, type LengthUnits } from '../units';
import { dot, sub, unit } from '../vec3';
import { blockOf, thickness, type Joint, type JointKind } from './touch';

/** `straps`: two steel plates at the sides of a post and its beam, with bolts through both. */
export const FIXERS = ['screws', 'nails', 'bolts', 'straps'] as const;
export type Fixer = (typeof FIXERS)[number];

/** What a joint is fastened with, mm. */
export interface Fixing {
  readonly by: Fixer;
  readonly d: number;
  readonly length: number;
  /** In each place; of straps, bolts in the beam and as many in the post. */
  readonly count: number;
  /** One every so much, for sticks that lie along each other. */
  readonly every?: number;
}
export type Fastener = 'screw' | 'nail' | 'bolt' | 'strap';
/** The size of a fastener as shops write it: "8×280", "M12×130"; in feet and inches "5/16\"×11\"", nails "0.13\"×3 1/2\"". */
export function fastenerSize(what: Fixer | Fastener, { d, length }: Pick<Fixing, 'd' | 'length'>, units: LengthUnits): string {
  if (units === 'mm') return `${what === 'bolt' || what === 'bolts' || what === 'straps' ? 'M' : ''}${d}×${length}`;
  const isNail = what === 'nail' || what === 'nails';
  return `${isNail ? `${(d / 25.4).toFixed(2)}"` : feetInches(d)}×${feetInches(length)}`;
}
/** What the user wants otherwise, by the kind of joint; the rest is as usual. */
export type JointSpec = Partial<Fixing>;
export type JointSpecs = Readonly<Partial<Record<JointKind, JointSpec>>>;

/** What pulls the worst joint of a kind apart, or along itself for a tie, kN. */
export type JointForces = Readonly<Partial<Record<JointKind, number>>>;

/**
 * `holds`: takes the force. `weak`: does not. `uncounted`: there is a force, and codes do not let
 * these fasteners be counted on against it. `usual`: nothing to compare with, it is as houses are built.
 */
export type JointState = 'holds' | 'weak' | 'uncounted' | 'usual';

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
export const BOLT = 12;
/** Steel of a strap, its width, and how far its bolts are from the end of the post: seven of their Ø. */
export const STRAP = { thick: 4, width: 50, end: 84 } as const;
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
  other: { d: 6, deep: 50, least: 2 },
  beam: { d: 8, deep: 80, least: 4 },
};
const COUNTER_EVERY = 300; // mm: usual, in no code
const NAILED: Partial<Record<JointKind, NailedPlace>> = {
  joist: 'joist', rim: 'rim', sole: 'sole', stud: 'stud', studs: 'studs', header: 'header', plates: 'plates', rafter: 'rafter', ridge: 'ridge' }; // prettier-ignore
/** What a kind of joint may be made with, the usual first. */
export const WAYS: Readonly<Record<JointKind, readonly Fixer[]>> = {
  pile: ['screws'],
  joist: ['nails', 'screws'],
  rim: ['nails', 'screws'],
  sole: ['nails', 'screws'],
  stud: ['nails', 'screws'],
  studs: ['nails', 'screws'],
  header: ['nails', 'screws'],
  plates: ['nails', 'screws'],
  cleat: ['bolts', 'screws'],
  other: ['screws', 'nails'],
  beam: ['straps', 'screws'],
  rafter: ['screws', 'nails'],
  ridge: ['nails', 'screws'],
  tie: ['bolts', 'nails', 'screws'],
  counter: ['screws', 'nails'],
  batten: ['screws', 'nails'],
  fascia: ['screws', 'nails'],
  steel: [],
};

type Find = (id: string) => Material | undefined;
interface Sizes {
  /** Of the first and the second stick along the fastener, mm. */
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
  return { through: j.kind === 'pile' ? PLATE : along(j.first), into: along(j.second) };
}

const sold = (d: number, least: number): number | undefined => SCREWS_SOLD[d]?.lengths.find((l) => l >= least - 0.5);
const nailFor = (least: number) => NAILS_SOLD.find(([l]) => l >= least) ?? NAILS_SOLD.at(-1)!;

interface On {
  readonly code: CodeId;
  readonly grade: string;
  readonly find: Find;
}

/** What one fastener holds in this joint, kN; null when it cannot be counted on. */
function holdsOne(j: Joint, { through, into }: Sizes, f: Fixing, { code, grade }: On): { value: number; ref: Ref } | null {
  if (f.by === 'bolts') return j.kind === 'tie' || j.kind === 'cleat' ? boltPasses(through, into) : null;
  if (f.by === 'straps') {
    const wood = Math.min(100, j.second ? through : 0);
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
function usualWay(j: Joint, { through }: Sizes): Fixer {
  if (j.kind === 'beam' && j.slanted) return 'screws';
  const [first] = WAYS[j.kind];
  return first === 'nails' && !j.slanted && j.kind !== 'joist' && through > NAILED_THROUGH ? 'screws' : first!;
}
const NAILED_THROUGH = 60; // mm

/** How a joint is made when nobody says otherwise, or says it only in part. */
function fixingOf(j: Joint, size: Sizes, spec: JointSpec, force: number, on: On): { fixing: Fixing; ref: Ref | null } {
  const by = spec.by ?? usualWay(j, size);
  const done = (f: Omit<Fixing, 'by' | 'count'>, least: number, ref: Ref | null) => {
    const { every: _, ...one }: Partial<Fixing> = { by, ...f, ...spec };
    const every = j.run > 0 ? (spec.every ?? f.every) : undefined;
    const fixing = { ...one, count: 1, ...(every ? { every } : {}) } as Fixing;
    const each = holdsOne(j, size, fixing, on);
    const enough = every
      ? Math.floor(j.run / every) + 1
      : Math.max(least, each && each.value > 0 ? Math.ceil(force / each.value - 1e-9) : 0);
    return { fixing: { ...fixing, count: every ? Math.max(2, enough) : (spec.count ?? Math.min(MOST, enough)) }, ref };
  };
  if (by === 'bolts') {
    const plates = size.through + size.into + NUT;
    return done({ d: BOLT, length: Math.ceil(plates / 10) * 10 }, 2, null);
  }
  if (by === 'straps') {
    const length = Math.ceil((size.through + 2 * STRAP.thick + NUT) / 10) * 10;
    return done({ d: BOLT, length }, DCA6.beamToPost.value.count, { doc: 'dca6', clause: DCA6.beamToPost.clause });
  }
  const place = NAILED[j.kind];
  const nailed = place && nailsFor(on.code, j.slanted && place === 'stud' ? 'studSlanted' : place);
  const screw = SCREWED[j.kind];
  const board = j.kind === 'batten' ? boardNails(on.code, boardWidth(j, on.find)) : null;
  const least = nailed?.count ?? board?.count ?? screw?.least ?? 2;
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
  const few = j.kind === 'batten' && boardWidth(j, on.find) < 75 ? 1 : screw ? Math.max(screw.least, board?.count ?? 0) : least;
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

/** One joint with what fastens it, and whether that is enough. */
export function fixed(j: Joint, specs: JointSpecs, forces: JointForces, on: On): Fixed | null {
  if (j.kind === 'steel') return null;
  const size = sizesOf(j, on.find);
  const spec = specs[j.kind] ?? {};
  const force = forces[j.kind] ?? null;
  const made = fixingOf(j, size, spec, force ?? 0, on);
  const each = holdsOne(j, size, made.fixing, on);
  const holds = each && each.value * made.fixing.count;
  const state = force === null || force <= 0 ? 'usual' : holds === null ? 'uncounted' : holds >= force * 0.999 ? 'holds' : 'weak';
  return {
    joint: j,
    fixing: made.fixing,
    force,
    holds,
    state,
    ref: force && each ? each.ref : made.ref,
    own: Object.keys(spec).length > 0,
  };
}
