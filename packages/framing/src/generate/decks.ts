import { deckRules, type DeckRules } from '@buildkit/norms';
import type { Flat } from '@buildkit/geometry';
import { vec, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material, StickMaterial } from '../materials/materials';
import { presetOf, usualCode } from '../materials/presets';
import { usualDecking } from '../materials/presets/decking';
import { groundOf } from '../model/ground';
import type { FramingModel } from '../model/model';
import { offered } from '../model/swap';
import { posed, undone, type Pose } from '../model/pose';
import { regionOf } from '../prices';
import { itemsOfBase, wantsOf } from './bases';
import { SpecError, type Generated, type Note } from './builder';
import type { PileUnder } from './fixings';
import { obstaclesIn, type Obstacle } from './obstacles';
import { poseAt, standingOn, type PlacedAs } from './place';
import { fieldsOf, isSquare, rectOf, round, type Field, type Rect, type Side } from './region';
import { pileUnder, roundFor, type RoofBase } from './start';
import { boardsIn, generateTerrace, highest, lowest, TERRACE, turned, type TerraceSpec } from './terrace';

/**
 * Terraces as people choose them: where, how wide, on which sides of what is there. Here that becomes
 * an outline with what stands in it, which is all that `generateTerrace` knows.
 */

type Find = (id: string) => Material | undefined;

export interface TerraceChoice {
  /** By itself: its corner on level 0 of the ground it is over; its size, or an outline with square corners, from there. */
  readonly origin?: Vec3;
  readonly length: number;
  readonly outline: readonly Flat[] | null;
  /** Beside something: which of its sides. */
  readonly sides: readonly Side[];
  /** From its front to its back, or away from what it is beside. */
  readonly width: number;
  /** Of its boards over the highest ground under it, mm; null: level with the doorstep of what it is beside. */
  readonly height: number | null;
  readonly place?: PlacedAs;
  readonly decking: string;
  readonly joist: string;
  readonly joistSpacing: number;
  readonly beam: string;
  /** Boards side by side in a beam, lines of beams, and mm between piles at most. */
  readonly plies: number;
  readonly beams: number;
  readonly bay: number;
  readonly piles: PileUnder;
  readonly trimmers: number;
  /** Joists on the beams, or between them; null: on them wherever there is room. */
  readonly frame: 'stacked' | 'level' | null;
  /** null: where the code asks for them. */
  readonly railing: boolean | null;
  /** A side: there. */
  readonly steps: boolean | Side | null;
  readonly railPost: string;
  readonly railBar: string;
  readonly railCap: string;
  readonly stringer: string;
  readonly tread: string;
}
/** What of it is made of sticks. */
export const TERRACE_STICKS = ['decking', 'joist', 'beam', 'railPost', 'railBar', 'railCap', 'stringer', 'tread'] as const;

/** mm. */
export const DECKS = {
  /** Between a deck and what it goes round. */
  gap: 25,
  /** Its boards under a doorstep, so that rain and snow stay out, and under what swings over them. */
  below: 20,
  under: 10,
  /** Joists and beams of the lowest frame that is looked for. */
  lowest: 150,
  /** Of a deck by itself, and beside something without a doorstep. */
  height: 400,
  /** What is lower than that over the ground is not a wall to stay away from. */
  lies: 100,
  /** How far round a deck its stairs go. */
  near: 3500,
} as const;

/** The nearest there is to a size, not smaller where there is one. */
function stickLike(model: Pick<FramingModel, 'preset' | 'customMaterials'>, width: number, height: number): string {
  const usual = presetOf(model.preset).defaults.joist;
  const off = (m: StickMaterial) => {
    const [w, h] = [Math.min(m.width, m.height) - width, Math.max(m.width, m.height) - height];
    return (w < -6 ? -5 * w : Math.abs(w)) + (h < -12 ? -5 * h : Math.abs(h));
  };
  const wood = offered(model).filter((m): m is StickMaterial => m.kind === 'stick' && !m.pile && !m.deck && !m.profile && isSawn(m));
  return wood.sort((a, b) => off(a) - off(b))[0]?.id ?? usual;
}
const isSawn = (m: StickMaterial) => (m.substance ?? 'wood') === 'wood' && !/glulam|log|lvl|lam/i.test(m.id);

/** Usual sizes; `on`: what it goes beside. */
export function usualTerrace(
  model: Pick<FramingModel, 'preset' | 'site' | 'customMaterials'>,
  find: Find,
  isBeside: boolean,
): TerraceChoice {
  const { defaults: d, units } = presetOf(model.preset);
  const size = roundFor(units);
  const like = (w: number, h: number) => stickLike(model, w, h);
  const decking = usualDecking(regionOf(model));
  const board = find(decking);
  const reach = (board?.kind === 'stick' && board.deck?.reach) || d.joistSpacing;
  return {
    length: size(4000),
    outline: null,
    sides: ['front'],
    width: size(isBeside ? 2000 : 3000),
    height: isBeside ? null : size(DECKS.height),
    decking,
    joist: like(45, 145),
    joistSpacing: Math.min(reach, d.joistSpacing),
    beam: like(45, 145),
    plies: 2,
    beams: 2,
    bay: size(1500),
    piles: pileUnder(model, find, d.pile, DECKS.height),
    trimmers: 1,
    frame: null,
    railing: null,
    steps: null,
    railPost: like(95, 95),
    railBar: like(45, 45),
    railCap: like(38, 145),
    stringer: like(45, 245),
    tread: like(38, 145),
  };
}

/** A terrace as it is to be built: all but how its joists go. */
export interface Placed {
  readonly spec: Omit<TerraceSpec, 'frame'>;
  /** Its boards over the doorstep, mm; 0 when they are not. */
  readonly over: number;
  /** Its boards over the highest ground under it, and over the lowest. */
  readonly height: number;
  readonly drop: number;
  readonly outline: Rect;
}

type Site = Pick<FramingModel, 'items' | 'groups' | 'preset' | 'site' | 'land'>;

/** Where a terrace is, what is in its way, and what the code wants of it. `own`: its group, which is not in its own way. */
export function placed(model: Site, find: Find, base: RoofBase | null, c: TerraceChoice, own: string): Placed {
  const board = find(c.decking);
  if (board?.kind !== 'stick') throw new SpecError('needsStick');
  const joint = board.deck?.gap[0] ?? 5;
  const { place } = c;
  const lying = base ? standingOn(base.standing, place) : poseAt(c.origin ?? ZERO, place);
  const wants = base ? wantsOf(model, find, base) : { free: [] };
  // moved aside, it is still as large as round the thing itself
  const { shift: _, ...faced } = place ?? {};
  const about = base ? standingOn(base.standing, faced) : lying;
  const land = groundOf(model);
  const onLand = (at: Pose, x: number, y: number) => {
    const p = posed(at, vec(x, y, 0));
    return [p.x, p.y] as const;
  };
  const around = (level: number): Field[] => {
    if (!base) return fieldsOf(outlineOf(c), joint);
    if (!c.sides.length) throw new SpecError('terraceSides');
    const at: Pose = { ...about, by: { ...about.by, z: level } };
    const seen = obstaclesIn(itemsOfBase(model, base.key), find, at, EVERYWHERE, { from: -300, to: 1000 });
    // foundations and what lies round them are wider than what stands on them
    const all = seen.filter((o) => o.ring.some(([x, y]) => o.to + level > land(...onLand(at, x, y)) + DECKS.lies));
    if (!all.length) throw new SpecError('terraceSides');
    return round(rectOf(all.flatMap((o) => o.ring)), c.sides, width, DECKS.gap, joint, TERRACE.least);
  };
  // whole boards, so that sides end alike where they meet
  const { width } = boardsIn(c.width, board);
  const bottom = about.by.z;
  const fields = around(wants.level ?? bottom + DECKS.height);
  const outline = rectOf(fields.flatMap(({ rect: r }): Flat[] => [[r.x0, r.y0], [r.x1, r.y1]])); // prettier-ignore

  const level = (x: number, y: number) => land(...onLand(lying, x, y));
  const high = Math.max(...fields.map((f) => highest(f.rect, level)));
  const low = Math.min(...fields.map((f) => lowest(f.rect, level)));
  const top = (): number => {
    if (c.height !== null) return high + c.height + (base ? 0 : lying.by.z);
    if (wants.level === undefined) return high + DECKS.height;
    // nothing of it is where doors swing, if the ground lets it be so low
    const rooms = wants.free.filter((r) => fields.some((f) => isOver(f.rect, rectOf(r.ring))));
    const least = high + board.width + DECKS.lowest + TERRACE.air;
    return Math.max(least, Math.min(wants.level - DECKS.below, ...rooms.map((r) => base!.standing.pose.by.z + r.from - DECKS.under)));
  };
  const z = Math.round(top());
  const pose: Pose = { ...lying, by: { ...lying.by, z } };
  const ground = (x: number, y: number) => level(x, y) - z;
  const drop = z - low;

  const { length: pile } = c.piles;
  const near = grownRect(outline, DECKS.near);
  const levels = [-pile - drop, low - z, high - z, ...frameLevels(find, c), 0, 1000];
  const cuts = [...new Set(levels.map(Math.round))].sort((a, b) => a - b);
  const others = model.items.filter((i) => i.group !== own);
  const obstacles: Obstacle[] = cuts.slice(1).flatMap((to, i) => obstaclesIn(others, find, pose, near, { from: cuts[i]!, to }));
  const free = wants.free.map((r): Obstacle => {
    const up = base!.standing.pose.by.z - z;
    // the thing's own axes are those of the deck, unless that was turned or moved
    const ring = r.ring.map((p): Flat => ownAxes(base!.standing.pose, pose, p));
    return { ring, from: r.from + up, to: r.to + up, id: base!.key, isRoom: true };
  });
  const rules = deckRules(codeOf(model), drop);
  return {
    outline,
    height: z - Math.round(high),
    drop,
    over: wants.level === undefined ? 0 : Math.max(0, z - wants.level),
    spec: {
      pose,
      fields,
      obstacles: [...obstacles, ...free],
      decking: c.decking,
      ...frameOf(c),
      ground,
      rail: railOf(c, rules),
      steps: stepsOf(c, rules),
    },
  };
}
const EVERYWHERE: Rect = { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 };
const grownRect = (r: Rect, by: number): Rect => ({ x0: r.x0 - by, y0: r.y0 - by, x1: r.x1 + by, y1: r.y1 + by });
const isOver = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const codeOf = (model: Site) => model.site?.code ?? usualCode(model.preset);

function outlineOf({ outline, length, width }: TerraceChoice): readonly Flat[] {
  if (!outline) return [[0, 0], [length, 0], [length, width], [0, width]]; // prettier-ignore
  if (!isSquare(outline)) throw new SpecError('terraceOutline');
  return outline;
}
/** Where the parts of either frame begin and end, under the top of the boards. */
function frameLevels(find: Find, c: TerraceChoice): number[] {
  const high = (id: string) => {
    const m = find(id);
    return m?.kind === 'stick' ? { w: m.width, h: m.height } : { w: 0, h: 0 };
  };
  const [board, joist, beam] = [high(c.decking).w, high(c.joist).h, high(c.beam).h];
  return [-board, -board - joist, -board - joist - beam, -board - beam];
}
function ownAxes(from: Pose, to: Pose, [x, y]: Flat): Flat {
  const p = posed(undone(to), posed(from, vec(x, y, 0)));
  return [p.x, p.y];
}
function railOf({ railing, railPost: post, railBar: bar, railCap: cap }: TerraceChoice, { guard }: DeckRules): TerraceSpec['rail'] {
  if (railing === false) return null;
  const { height, opening, from } = guard;
  return { height, opening, from: railing ? 0 : from, post, bar, cap };
}
function stepsOf({ steps, stringer, tread }: TerraceChoice, { stairs }: DeckRules): TerraceSpec['steps'] {
  if (steps === false) return null;
  const { rise, going, width } = stairs;
  return { ...(typeof steps === 'string' && { side: steps }), rise, going, width, stringer, tread };
}

/** A terrace as it is chosen, in the drawing. */
export function buildDeck({ spec: at, over }: Placed, find: Find, c: TerraceChoice, id: string, name: string): Generated {
  const spec = { ...at, ...frameOf(c) };
  const made = framed(spec, c.frame, find, id, name);
  const notes: Note[] = [...made.notes, ...(over ? [{ code: 'deckOver', value: over } as const] : [])];
  return { ...made, notes };
}
/** What of a terrace does not change where it is. */
const frameOf = ({ joist, joistSpacing, beam, plies, beams, bay, piles, trimmers }: TerraceChoice) => ({
  ...{ joist, joistSpacing, beam, plies, beams, bay, piles, trimmers },
});
/** The same from the choices alone. */
export const deckOf = (model: Site, find: Find, base: RoofBase | null, c: TerraceChoice, id: string, name: string): Generated =>
  buildDeck(placed(model, find, base, c, id), find, c, id, name);
/** Joists lie on the beams where the ground leaves room for both, and nothing is in the way of that; boards turn where piles have no room. */
function framed(spec: Omit<TerraceSpec, 'frame'>, frame: TerraceChoice['frame'], find: Find, id: string, name: string): Generated {
  const wide = Math.max(...spec.fields.map(({ rect: r, along }) => (along === 'x' ? r.y1 - r.y0 : r.x1 - r.x0)));
  const other = turned(spec.fields, find(spec.decking) as StickMaterial);
  const ways = (frame ? [frame] : (['stacked', 'level'] as const)).flatMap((way) =>
    [spec.fields, ...(other ? [other] : [])].map((fields) => ({ ...spec, frame: way, fields, wide })),
  );
  const errors: SpecError[] = [];
  for (const way of ways) {
    try {
      return generateTerrace(way, find, id, name);
    } catch (e) {
      if (!(e instanceof SpecError)) throw e;
      errors.push(e);
    }
  }
  // what keeps the usual frame from being is said, unless it was only too high
  throw errors.find((e) => e.code !== 'terraceLow') ?? errors[0]!;
}
