import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { SDPWS } from '@buildkit/norms';
import { isFree, type Material, type StickMaterial } from '../materials/materials';
import { generateBase, slabEdge, type BaseSpec } from './base';
import { Builder, limit, SpecError, type Generated, type Note } from './builder';
import {
  besideStrip,
  coatRole,
  coatsThickness,
  grown,
  knownCoat,
  levelCoats,
  levelLayer,
  wallBattens,
  wallLayer,
  type Coat,
  type Hole,
  type Rect,
  type WallPlane,
} from './coats';
import { baysOf, onModule, pliesOf, splitRun, type Run } from './layout';
import { poseAt, putAt, type PlacedAs } from './place';

/** Walls by where they stand in the axes of the house: front is y = 0, then right, back, left. */
export const WALLS = ['front', 'right', 'back', 'left'] as const;
export type WallSide = (typeof WALLS)[number];

/** What carries the walls: studs, timbers or logs lying on each other, or bricks and blocks. */
export const WALL_KINDS = ['frame', 'timber', 'masonry'] as const;
export type WallKind = (typeof WALL_KINDS)[number];

export interface Opening {
  readonly id: string;
  readonly wall: WallSide;
  readonly kind: 'door' | 'window';
  /** From the left end of the wall seen from outside, mm; sizes are the rough opening. */
  readonly offset: number;
  readonly width: number;
  readonly height: number;
  /** Height of the opening's bottom above the floor; 0 for doors. */
  readonly sill: number;
}

/** Joists over the rooms, and what is between, above and below them. */
export interface CeilingSpec {
  readonly joist: string;
  readonly spacing: number;
  readonly fill: string | null;
  /** From the joists down, and from them up. */
  readonly below: readonly Coat[];
  readonly above: readonly Coat[];
}

/** A house without partitions: its walls layer by layer, its floor or foundation, and its ceiling. */
export interface HouseSpec {
  /** Corner of its front and its left, in its own axes. */
  readonly origin: Vec3;
  readonly place?: PlacedAs;
  readonly length: number;
  readonly width: number;
  /** Height of the walls, from the floor to what the roof lies on. */
  readonly height: number;
  /** A frame when left out. */
  readonly wall?: WallKind;
  readonly stud: string;
  readonly studSpacing: number;
  /** Sole and top plates; as wide as the studs are deep. */
  readonly plate: string;
  readonly topPlates: 1 | 2;
  readonly header: string;
  /** Of walls of timber: what lies on each other. */
  readonly log?: string;
  /** Of masonry: the block, how thick the wall is, what is over openings, and mm of concrete round the top. */
  readonly block?: string;
  readonly thick?: number;
  readonly lintel?: string;
  readonly ring?: number;
  readonly concrete?: string;
  readonly openings: readonly Opening[];
  readonly window?: string | null;
  readonly door?: string | null;
  /** Boards right on the studs, and what is between them. */
  readonly sheathing: string | null;
  /** mm between nails at the edges of those, when it is less than usual: what keeps wind from pushing the walls over. */
  readonly nailing?: number;
  readonly insulation: string | null;
  /** Further layers: from the wall outwards, and from it into the room. */
  readonly outside?: readonly Coat[];
  readonly inside?: readonly Coat[];
  readonly joist: string | null;
  readonly joistSpacing: number;
  readonly subfloor: string | null;
  /** Between the joists, under them, and on the subfloor. */
  readonly floorFill?: string | null;
  readonly under?: readonly Coat[];
  readonly over?: readonly Coat[];
  /** A slab in place of joists. */
  readonly base?: BaseSpec | null;
  readonly ceiling?: CeilingSpec | null;
  /**
   * Where boards do not reach from wall to wall: a beam on posts along the middle above, over a girder
   * on its own piles, or a rib of the slab. It comes and goes with the width.
   */
  readonly middle?: boolean;
  /** Of that line: boards of the beam and how many side by side, its posts, and boards of the girder, which are joists. */
  readonly beam?: string;
  readonly beams?: number;
  readonly post?: string;
  readonly girders?: number;
  /** mm between piles along the house at most, and between posts over them: boards are pieced together there. */
  readonly bay?: number;
  /** Boards side by side round the floor. One when left out. */
  readonly rims?: number;
  /** Insulation goes as thick as the code of the place asks for, every time it is made. */
  readonly fit?: boolean;
}

interface Wall extends Omit<WallPlane, 'holes'> {
  readonly side: WallSide;
  readonly length: number;
}
interface Hollow extends Opening {
  /** Along the wall itself: short walls start one wall thickness in. */
  readonly from: number;
  readonly to: number;
}

/** A course of round logs is lower than they are thick: each lies in a groove as wide as half of it. */
const LOG_COURSE = Math.sqrt(3) / 2;
export const isRound = (m: StickMaterial): boolean => m.profile?.shape === 'round';
export const courseOf = (m: StickMaterial): number => (isRound(m) ? m.width * LOG_COURSE : m.height);

const BEARS = 200; // mm of a lintel on the wall on each side

type Find = (id: string) => Material | undefined;

/** Ordinary sticks and surfaces of a house; its footprint can carry a roof. */
export function generateHouse(spec: HouseSpec, find: Find, group: string, name: string): Generated {
  return putAt(houseAsMade(spec, find, group, name), spec.origin, poseAt(spec.origin, spec.place), find);
}

function houseAsMade(spec: HouseSpec, find: Find, group: string, name: string): Generated {
  const kind = spec.wall ?? 'frame';
  const stick = (id: string | undefined): StickMaterial => {
    const m = id ? find(id) : undefined;
    if (m?.kind !== 'stick') throw new SpecError('needsStick');
    return m;
  };
  const block = kind === 'masonry' ? find(spec.block ?? '') : undefined;
  if (kind === 'masonry' && !isFree(block)) throw new SpecError('needsBlock');
  const log = kind === 'timber' ? stick(spec.log) : null;
  const depth = block ? (spec.thick ?? 0) : log ? log.width : stick(spec.stud).height;
  limit('wallThick', depth);
  if (kind === 'frame' && Math.abs(stick(spec.plate).height - depth) > 0.5) throw new SpecError('plateWidth');
  if (!(spec.length >= 1000 && spec.width >= 1000)) throw new SpecError('houseTooSmall');
  limit('wallHeight', spec.height);
  if (!(spec.studSpacing >= 150 && spec.joistSpacing >= 150)) throw new SpecError('spacing');
  if (spec.nailing !== undefined) limit('nailing', spec.nailing);

  const b = new Builder(group);
  const { x: ox, y: oy } = spec.origin;
  const { length: L, width: W } = spec;
  const outline: Rect = { x0: ox, x1: ox + L, y0: oy, y1: oy + W };
  let floor = spec.origin.z;
  const [outside, inside] = [spec.outside ?? [], spec.inside ?? []];
  const skin = coatsThickness(inside, find);

  const line = middleOf(spec, stick);
  if (spec.base) floor = generateBase(b, spec.base, find, outline, spec.origin.z, line.above ? W / 2 : null);
  else if (spec.joist) {
    const under = coatsThickness(spec.under ?? [], find);
    floor += under;
    levelCoats(b, find, spec.under ?? [], outline, floor, 'down', 'x');
    floor = joistFloor(b, spec, stick(spec.joist), find, outline, floor, line.below);
  }
  // posts stand on the girder: the boards of the floor go round them
  const subfloor = line.below ? find(spec.subfloor ?? '') : undefined;
  const foot = floor - (subfloor?.kind === 'sheet' ? subfloor.thickness : 0);

  const side = W - 2 * depth; // short walls stand between the long ones
  const walls: Wall[] = [
    { side: 'front', length: L, at: (u, z, d) => vec(ox + u, oy + d, floor + z), inward: vec(0, 1, 0) },
    { side: 'right', length: side, at: (u, z, d) => vec(ox + L - d, oy + depth + u, floor + z), inward: vec(-1, 0, 0) },
    { side: 'back', length: L, at: (u, z, d) => vec(ox + L - u, oy + W - d, floor + z), inward: vec(0, -1, 0) },
    { side: 'left', length: side, at: (u, z, d) => vec(ox + d, oy + W - depth - u, floor + z), inward: vec(1, 0, 0) },
  ];
  if (side < 500) throw new SpecError('houseTooSmall');

  // timbers come in whole courses
  const H = log ? Math.round(spec.height / courseOf(log)) * courseOf(log) : spec.height;
  const { above } = line;
  const ceiling = spec.ceiling ? ceilingOf(spec.ceiling, stick, find) : null;
  const room = H - (ceiling?.depth ?? 0);
  if (ceiling && room < 1500) throw new SpecError('wallHeight');
  const sheet = kind === 'frame' && spec.sheathing ? find(spec.sheathing) : undefined;
  const boards = sheet?.kind === 'sheet' ? sheet : undefined;
  const units = { window: unitOf(spec.window, find), door: unitOf(spec.door, find) };

  for (const w of walls) {
    const isShort = w.side === 'right' || w.side === 'left';
    const shift = isShort ? depth : 0;
    const openings = spec.openings
      .filter((o) => o.wall === w.side)
      .map((o): Hollow => ({ ...o, from: o.offset - shift, to: o.offset - shift + o.width, sill: o.kind === 'door' ? 0 : o.sill }))
      .sort((p, q) => p.from - q.from);
    const plane: WallPlane = {
      at: w.at,
      inward: w.inward,
      holes: openings.map((o): Hole => ({ from: o.from, to: o.to, sill: o.sill, head: o.sill + o.height })),
    };
    if (block) masonryWall(b, plane, openings, w.length, H, spec, { block, depth, find, stick });
    else if (log) timberWall(b, plane, openings, w.length, H, log, isShort);
    else frameWall(b, plane, openings, w.length, H, spec, { find, stick, depth });

    // boards on the studs, then coat after coat; the long walls go round the corners
    const skirt = spec.joist && !spec.base ? spec.origin.z - floor : 0;
    let out = 0;
    const cover = (thick: number): [number, number] => [-shift - out - (isShort ? 0 : thick), w.length + shift + out + (isShort ? 0 : thick)]; // prettier-ignore
    if (boards) {
      wallLayer(b, plane, 'sheathing', boards, {
        u: [-shift, w.length + shift],
        z: [0, H],
        depth: 0,
        grows: 'out',
        ...(spec.nailing && { nails: spec.nailing }),
      });
      out += boards.thickness;
    }
    outside.forEach((c, i) => {
      const k = knownCoat(c, find);
      const u = cover(k.thickness);
      if (k.batten) wallBattens(b, plane, { ...k, batten: k.batten }, u, [skirt, H], -out - k.thickness / 2);
      if (k.panel)
        wallLayer(b, plane, coatRole(k.panel, 'out', i === outside.length - 1), k.panel, { u, z: [skirt, H], depth: -out, grows: 'out', ...(c.thickness && { thickness: c.thickness }) }); // prettier-ignore
      out += k.thickness;
    });
    let into = 0;
    inside.forEach((c, i) => {
      const k = knownCoat(c, find);
      // measured along the inner face, from corner to corner of the room
      const from = (isShort ? 0 : depth) + into + (isShort ? k.thickness : 0);
      const u: [number, number] = [from, w.length - from];
      if (k.batten) wallBattens(b, plane, { ...k, batten: k.batten }, u, [0, room], depth + into + k.thickness / 2);
      if (k.panel)
        wallLayer(b, plane, coatRole(k.panel, 'in', i === inside.length - 1), k.panel, { u, z: [0, room], depth: depth + into, grows: 'in', ...(c.thickness && { thickness: c.thickness }) }); // prettier-ignore
      into += k.thickness;
    });
    for (const o of openings) {
      const m = units[o.kind];
      if (!m) continue;
      const [z0, z1] = [o.sill, o.sill + o.height];
      // seen from outside it runs anticlockwise, and grows out from the back of its frame
      const back = Math.min(depth, (depth + m.thickness) / 2);
      b.panel(o.kind, m.id, [w.at(o.from, z0, back), w.at(o.to, z0, back), w.at(o.to, z1, back), w.at(o.from, z1, back)]);
    }
  }
  if (log && openingsIn(spec)) b.note({ code: 'settles' });

  const within = grown(outline, -depth);
  if (above) {
    const slab = grown(outline, spec.base ? -slabEdge(spec.base, find) : 0);
    beamOnPosts(b, above, within, slab, baysOf(L, above.bay).map((x) => ox + x), { foot, top: floor + H }); // prettier-ignore
    if (blocksOpening(spec, above)) b.note({ code: 'postAtOpening' });
  }
  if (ceiling) ceilingUnder(b, ceiling, find, within, floor + H, skin, above);
  if (spec.over?.length && (spec.joist || spec.base)) levelCoats(b, find, spec.over, grown(within, -skin), floor, 'up', 'x');

  const isOnPiles = !!spec.joist && !spec.base && !!spec.bay;
  const footprint = {
    ...{ origin: spec.origin, length: L, width: W, top: floor + H },
    ...(above && { middle: W / 2 }),
    ...(isOnPiles && { piles: { bay: spec.bay!, rows: line.below ? 3 : 2 } as const }),
  };
  return b.done({ name, footprint });
}
const openingsIn = (spec: HouseSpec) => spec.openings.length > 0;

function unitOf(id: string | null | undefined, find: Find) {
  if (!id) return null;
  const m = find(id);
  if (m?.kind !== 'unit') throw new SpecError('needsUnit');
  return m;
}

const longestOf = (m: StickMaterial) => Math.max(...m.stock);

/** Whether boards are long enough to go across. */
const reaches = ({ y0, y1 }: Rect, m: StickMaterial): boolean => y1 - y0 <= longestOf(m);
const tooWide = ({ y0, y1 }: Rect, m: StickMaterial): Note => ({ code: 'tooWide', value: Math.ceil(2 * (y1 - y0 - longestOf(m))) });

/** What bears along the middle of a house. */
interface Above {
  readonly beam: StickMaterial;
  readonly beams: number;
  readonly post: StickMaterial;
  readonly bay: number;
  /** Middle of it across the house, and how wide the beam is, mm. */
  readonly at: number;
  readonly wide: number;
}
interface MiddleLine {
  /** Boards of the girder in the floor; 0 when joists reach across. */
  readonly below: number;
  readonly above: Above | null;
}
const PLIES = [1, 4] as const;
/** The line along the middle, if the house asks for one and is wide enough to need it. */
function middleOf(spec: HouseSpec, stick: (id: string | undefined) => StickMaterial): MiddleLine {
  const { width: W, bay, rims = 1, girders = 0, beams = 0 } = spec;
  if (bay !== undefined && !(bay >= 600)) throw new SpecError('spacing');
  const isCount = (n: number) => Number.isInteger(n) && n >= PLIES[0] && n <= PLIES[1];
  if (!isCount(rims)) throw new SpecError('plies');
  if (!spec.middle) return { below: 0, above: null };
  if (!(isCount(girders) && isCount(beams)) || !bay) throw new SpecError('plies');
  const joist = spec.joist && !spec.base ? stick(spec.joist) : null;
  const beam = stick(spec.beam);
  const over = spec.ceiling ? stick(spec.ceiling.joist) : null;
  // ties of a roof go from outside to outside of the walls
  if (W <= longestOf(over ?? beam)) return { below: joist && W - 2 * rims * joist.width > longestOf(joist) ? girders : 0, above: null };
  if (over && beam.height < over.height - 1) throw new SpecError('lowBeam');
  const above = { beam, beams, post: stick(spec.post), bay, at: spec.origin.y + W / 2, wide: beams * beam.width };
  return { below: joist ? girders : 0, above };
}

/** Whether a post of the middle line stands right behind an opening in one of the short walls. */
const blocksOpening = ({ width, openings }: HouseSpec, { post }: Above): boolean =>
  openings.some((o) => {
    const [from, to] = [width / 2 - post.height / 2, width / 2 + post.height / 2];
    return (o.wall === 'left' || o.wall === 'right') && o.offset < to && o.offset + o.width > from;
  });

/** A beam along the middle from wall to wall, level with their tops; its posts at the short walls, but on the slab, and over the piles. */
function beamOnPosts(b: Builder, a: Above, r: Rect, slab: Rect, bays: readonly number[], z: { foot: number; top: number }): void {
  const { beam, post, at, beams } = a;
  const side = post.width / 2;
  const inner = bays.slice(1, -1).filter((x) => x > r.x0 + 2 * post.width && x < r.x1 - 2 * post.width);
  const [first, last] = [Math.max(r.x0, slab.x0) + side, Math.min(r.x1, slab.x1) - side];
  for (const x of [first, ...inner, last]) b.stick('post', post, vec(x, at, z.foot), vec(x, at, z.top - beam.height));
  const { plies, floating } = pliesOf(r.x0, r.x1, inner, beams, longestOf(beam));
  if (floating) b.note({ code: 'floatingJoint' });
  sideBySide(b, 'beam', beam, plies, at, z.top - beam.height / 2);
}
/** Boards of a beam along the house, their middle at `y`. */
function sideBySide(b: Builder, role: 'beam' | 'joist', m: StickMaterial, plies: readonly (readonly Run[])[], y: number, z: number): void {
  plies.forEach((runs, i) => {
    const at = y + (i - (plies.length - 1) / 2) * m.width;
    for (const run of runs) b.stick(role, m, vec(run.from, at, z), vec(run.to, at, z));
  });
}

/** Joists with rims round them and a girder of so many boards along the middle, what is between them, and the boards on top; gives the level of the floor. */
function joistFloor(b: Builder, spec: HouseSpec, j: StickMaterial, find: Find, r: Rect, from: number, girders: number): number {
  const longest = longestOf(j);
  const z = from + j.height / 2;
  const { rims = 1 } = spec;
  const edge = rims * j.width;
  const bays = spec.bay ? baysOf(r.x1 - r.x0, spec.bay).map((x) => r.x0 + x) : [];
  const lay = (role: 'beam' | 'joist', count: number, y: number) => {
    const { plies, floating } = pliesOf(r.x0, r.x1, bays.slice(1, -1), count, longest);
    if (floating && spec.bay) b.note({ code: 'floatingJoint' });
    sideBySide(b, role, j, plies, y, z);
  };
  // rim joists along both long sides, joists between them across the width
  for (const y of [r.y0 + edge / 2, r.y1 - edge / 2]) lay('joist', rims, y);
  const middle = (r.y0 + r.y1) / 2;
  const parts = besideStrip({ ...r, y0: r.y0 + edge, y1: r.y1 - edge }, middle, girders * j.width);
  const long = r.x1 - r.x0;
  const ends = Array.from({ length: rims - 1 }, (_, i) => (i + 1.5) * j.width).flatMap((x) => [x, long - x]);
  const between = onModule(long, spec.joistSpacing, j.width).filter((x) => !ends.some((e) => Math.abs(e - x) < j.width - 0.5));
  for (const x of [...between, ...ends]) for (const { y0, y1 } of parts) b.stick('joist', j, vec(r.x0 + x, y0, z), vec(r.x0 + x, y1, z));
  if (girders) lay('beam', girders, middle);
  if (!reaches(parts[0]!, j)) b.note(girders ? tooWide(parts[0]!, j) : { code: 'floatingJoint' });
  const fill = spec.floorFill ? find(spec.floorFill) : undefined;
  if (fill && (fill.kind === 'slab' || isFree(fill))) {
    const thick = fill.kind === 'slab' ? fill.thickness : j.height;
    if (thick > j.height) b.note({ code: 'insulationTooThick' });
    levelLayer(b, 'insulation', fill, grown(r, -j.width), from, 'up', isFree(fill) ? j.height : undefined);
  }
  const top = from + j.height;
  const sub = spec.subfloor ? find(spec.subfloor) : undefined;
  if (sub?.kind !== 'sheet') return top;
  levelLayer(b, 'sheathing', sub, r, top, 'up');
  return top + sub.thickness;
}

interface Ceiling extends CeilingSpec {
  readonly stick: StickMaterial;
  /** From the top of the walls to the underside of the lining, mm. */
  readonly depth: number;
}
const ceilingOf = (c: CeilingSpec, stick: (id: string) => StickMaterial, find: Find): Ceiling => {
  const m = stick(c.joist);
  if (!(c.spacing >= 150)) throw new SpecError('spacing');
  return { ...c, stick: m, depth: m.height + coatsThickness(c.below, find) };
};

/** Joists hung between the walls and the beam along the middle, level with their tops, so that the roof has the walls for itself. */
function ceilingUnder(b: Builder, c: Ceiling, find: Find, r: Rect, top: number, skin: number, line: Above | null): void {
  const m = c.stick;
  const parts = line ? besideStrip(r, line.at, line.wide) : [r];
  if (!reaches(parts[0]!, m)) b.note(line ? tooWide(parts[0]!, m) : { code: 'floatingJoint' });
  for (const x of onModule(r.x1 - r.x0, c.spacing, m.width))
    for (const p of parts)
      for (const run of splitRun(p.y0, p.y1, [], longestOf(m)).runs)
        b.stick('joist', m, vec(r.x0 + x, run.from, top - m.height / 2), vec(r.x0 + x, run.to, top - m.height / 2));
  const fill = c.fill ? find(c.fill) : undefined;
  if (fill && (fill.kind === 'slab' || isFree(fill))) {
    if (fill.kind === 'slab' && fill.thickness > m.height) b.note({ code: 'insulationTooThick' });
    levelLayer(b, 'insulation', fill, r, top - m.height, 'up', isFree(fill) ? m.height : undefined);
  }
  levelCoats(b, find, c.above, r, top, 'up', 'x');
  // a beam that is higher than the joists is seen from below
  const seen = line && line.beam.height > m.height + 1 ? line.wide : 0;
  for (const p of besideStrip(grown(r, -skin), line?.at ?? 0, seen)) levelCoats(b, find, c.below, p, top - m.height, 'down', 'x');
}

interface Parts {
  readonly find: Find;
  readonly stick: (id: string | undefined) => StickMaterial;
  readonly depth: number;
}

const checkOpenings = (openings: readonly Hollow[], length: number, o: { edge: number; apart: number; top: number; least: number }) =>
  openings.forEach((p, i) => {
    const next = openings[i + 1];
    if (!(p.width >= 200 && p.height >= 200 && p.sill >= 0)) throw new SpecError('openingSize');
    if (p.from < o.edge || p.to > length - o.edge) throw new SpecError('openingOutside');
    if (p.kind === 'window' && p.sill < o.least) throw new SpecError('openingSill');
    if (p.sill + p.height > o.top + 1e-6) throw new SpecError('openingTooHigh', o.top - p.sill);
    if (next && next.from - p.to < o.apart) throw new SpecError('openingsOverlap');
  });

/** Studs of a row where sheets meet, which stand in twos when nails are so close that they would split one. */
function doubled({ sheathing, nailing, studSpacing }: HouseSpec, find: Find, grid: readonly number[]): readonly number[] {
  const m = nailing && nailing <= SDPWS.joined.value && sheathing ? find(sheathing) : undefined;
  if (m?.kind !== 'sheet') return [];
  const each = Math.max(1, Math.floor((Math.min(m.width, m.length) + 1) / studSpacing));
  return grid.slice(1, -1).filter((_, i) => (i + 1) % each === 0);
}

function frameWall(
  b: Builder,
  w: WallPlane,
  openings: readonly Hollow[],
  length: number,
  H: number,
  spec: HouseSpec,
  { find, stick, depth }: Parts,
): void {
  const stud = stick(spec.stud);
  const plate = stick(spec.plate);
  const header = stick(spec.header);
  const [t, pt, mid] = [stud.width, plate.width, depth / 2];
  const plateTop = H - spec.topPlates * pt; // underside of the top plates
  checkOpenings(openings, length, { edge: 2 * t, apart: 4 * t, top: plateTop - header.height, least: pt + t });

  const post = (role: 'stud' | 'sill', u: number, z0: number, z1: number) => {
    if (z1 - z0 > 1) b.stick(role, stud, w.at(u, z0, mid), w.at(u, z1, mid), { up: w.inward });
  };
  const flat = (role: 'plate' | 'sill', from: number, to: number, z: number, joints: readonly number[]) => {
    const m = role === 'plate' ? plate : stud;
    for (const r of splitRun(from, to, joints, Math.max(...m.stock)).runs)
      b.stick(role, m, w.at(r.from, z + m.width / 2, mid), w.at(r.to, z + m.width / 2, mid), { up: w.inward });
  };

  const grid = onModule(length, spec.studSpacing, t);
  const free = grid.filter((u) => !openings.some((o) => u > o.from - 2.5 * t && u < o.to + 2.5 * t));

  // plates: the sole is cut out at doors
  let from = 0;
  for (const o of openings.filter((p) => p.kind === 'door')) {
    flat('plate', from, o.from, 0, grid);
    from = o.to;
  }
  flat('plate', from, length, 0, grid);
  for (let i = 0; i < spec.topPlates; i++) {
    // joints of the second plate move to other studs
    const joints = grid.filter((_, k) => k % 2 === i % 2);
    flat('plate', 0, length, plateTop + i * pt, joints);
  }

  for (const u of free) post('stud', u, pt, plateTop);
  const isClear = (u: number) => !openings.some((o) => u > o.from - 2.5 * t && u < o.to + 1.5 * t);
  for (const u of doubled(spec, find, grid))
    if (free.includes(u) && isClear(u + t) && u + 2 * t <= grid.at(-1)!) post('stud', u + t, pt, plateTop);
  for (const o of openings) {
    const head = o.sill + o.height;
    for (const [king, jack] of [
      [o.from - 1.5 * t, o.from - 0.5 * t],
      [o.to + 1.5 * t, o.to + 0.5 * t],
    ] as const) {
      post('stud', king, pt, plateTop);
      post('stud', jack, pt, head);
    }
    const pieces = Math.max(1, Math.min(2, Math.floor(depth / header.width)));
    for (let i = 0; i < pieces; i++) {
      const d = pieces === 1 ? mid : i === 0 ? header.width / 2 : depth - header.width / 2;
      b.stick('header', header, w.at(o.from - t, head + header.height / 2, d), w.at(o.to + t, head + header.height / 2, d));
    }
    const cripples = grid.filter((u) => u > o.from + t && u < o.to - t);
    for (const u of cripples) post('stud', u, head + header.height, plateTop);
    if (o.sill > 0) {
      flat('sill', o.from, o.to, o.sill - t, []);
      for (const u of [o.from + t / 2, ...cripples, o.to - t / 2]) post('stud', u, pt, o.sill - t);
    }
  }
  const wool = spec.insulation ? find(spec.insulation) : undefined;
  if (wool && (wool.kind === 'slab' || isFree(wool))) {
    const thick = wool.kind === 'slab' ? Math.min(wool.thickness, depth) : depth;
    if (wool.kind === 'slab' && wool.thickness > depth) b.note({ code: 'insulationTooThick' });
    // against the outer boards, so that a gap is left on the warm side
    wallLayer(b, w, 'insulation', wool, {
      u: [0, length],
      z: [pt, plateTop],
      depth: thick,
      grows: 'out',
      ...(isFree(wool) && { thickness: thick }),
    });
  }
}

/** Timbers or logs on each other; at the corners the walls take turns to go through. */
function timberWall(
  b: Builder,
  w: WallPlane,
  openings: readonly Hollow[],
  length: number,
  H: number,
  log: StickMaterial,
  isShort: boolean,
): void {
  const c = courseOf(log);
  const n = Math.round(H / c);
  checkOpenings(openings, length, { edge: 200, apart: 300, top: H - 2 * c, least: c });
  const t = log.width;
  for (let i = 0; i < n; i++) {
    const [low, high] = [i * c, (i + 1) * c];
    // even courses: the long walls go through; odd ones: the short ones
    const isThrough = isShort === (i % 2 === 1);
    const [from, to] = isShort ? (isThrough ? [-t, length + t] : [0, length]) : isThrough ? [0, length] : [t, length - t];
    let at = from;
    const cuts = openings.filter((o) => o.sill < high - 0.3 * c && o.sill + o.height > low + 0.3 * c);
    for (const [a, z] of [...cuts.map((o) => [o.from, o.to] as const), [to, to] as const]) {
      if (a - at > 50)
        for (const r of splitRun(at, a, [], Math.max(...log.stock)).runs)
          b.stick('course', log, w.at(r.from, low + c / 2, t / 2), w.at(r.to, low + c / 2, t / 2), { up: vec(0, 0, 1) });
      at = z;
    }
  }
}

function masonryWall(
  b: Builder,
  w: WallPlane,
  openings: readonly Hollow[],
  length: number,
  H: number,
  spec: HouseSpec,
  { block, depth, find, stick }: Parts & { readonly block: Material },
): void {
  if (!isFree(block)) return;
  const ring = spec.ring ?? 0;
  const top = H - ring;
  const lintel = spec.lintel ? stick(spec.lintel) : null;
  const high = lintel?.height ?? 0;
  checkOpenings(openings, length, { edge: 250, apart: 2 * BEARS + 50, top: top - high, least: 100 });
  // blocks make room for the lintels, which reach into the wall on both sides
  const holes = openings.flatMap((o): Hole[] => {
    const head = o.sill + o.height;
    return [{ from: o.from, to: o.to, sill: o.sill, head }];
  });
  wallLayer(b, { ...w, holes }, 'masonry', block, { u: [0, length], z: [0, top], depth, grows: 'out', thickness: depth });
  if (lintel) {
    const across = Math.max(1, Math.floor((depth + 10) / (lintel.width + 10)));
    for (const o of openings)
      for (let i = 0; i < across; i++) {
        const d = ((i + 0.5) * depth) / across;
        const z = o.sill + o.height + high / 2;
        const [from, to] = [Math.max(0, o.from - BEARS), Math.min(length, o.to + BEARS)];
        const need = to - from;
        // they are made in certain lengths, and are not cut
        const size = lintel.stock.find((l) => l >= need - 1) ?? need;
        const mid = (from + to) / 2;
        b.stick('header', lintel, w.at(mid - size / 2, z, d), w.at(mid + size / 2, z, d));
      }
  }
  if (ring > 0) {
    const concrete = find(spec.concrete ?? '');
    if (!isFree(concrete)) throw new SpecError('needsSurface');
    wallLayer(b, { ...w, holes: [] }, 'slab', concrete, { u: [0, length], z: [top, H], depth, grows: 'out', thickness: depth });
  }
}
