import { CONTAINER_TYPES } from '@buildkit/pile-field';
import { FREE } from '../design';
import { DoneWith, ScriptError, type Json, type Query } from '@buildkit/script';
import { readItem } from '../file/file';
import { containerBox, type ContainerHeight } from '../generate/container';
import { cornerClamps } from '../generate/fixings';
import { anyBase, baseFor, roofBases, type Base } from '../generate/bases';
import { freeSpot, usualHouse, withLines, floorBoards, usualPiles, usualRoof } from '../generate/start';
import { usualTerrace } from '../generate/terrace-choice';
import { LOOP_KINDS } from '../generate/loop';
import { fillFor, footOf, HOUSE_FEET, usualLoop, warmHouse, warmRoof, type HouseFoot } from '../generate/pies';
import { WALL_KINDS, type HouseSpec, type WallKind } from '../generate/walls';
import { fitLoop, groundOfSoil } from '../heat/ground';
import { heatOf, heatPlanOf, pumpHouse } from '../heat/report';
import type { FramingModel } from '../model/model';
import { rawItem } from '../file/world';
import { alternatives, AUTO_NAMES, autoIn, solved, type Auto, type Solved } from './worked';
import { airedAs, laidAnew } from './laying';
import { chosen, CHOICES, TAKES, type Choice } from './choices';
import {
  baseOf,
  buildHouse,
  buildLoop,
  buildPiles,
  buildRoof,
  buildTerrace,
  fitted,
  isOnSomething,
  madeGroup,
  placed,
  remade,
  roofIdOn,
  wantsFit,
  withChanges,
  type Built,
} from './made';
import { checked, finder, materialIn, oneOf, optionsOf, pointIn, textOf, type Given } from './read';
import { change, type Project, type Verbs } from './state';

/** Verbs that put something new on the site. */

const THING = ['id', 'role', 'group', 'material', 'from', 'to', 'roll', 'cutStart', 'cutEnd', 'cap', 'points', 'holes', 'thickness', 'nails', 'countsAs', 'usedAs', 'at', 'name', 'size', 'turn', 'length', 'd', 'd2', 'flow', 'down']; // prettier-ignore

/** Usual sizes of the line along the middle, for a house that asks for it for the first time. */
const linesFor = (model: FramingModel, said: Given, house: Partial<HouseSpec>): Partial<HouseSpec> =>
  said.middle === true && !house.bay ? withLines(model, finder(model), { ...usualHouse(model), ...house }) : {};
const plainChoice = (o: object): Choice => ({ ...o });
const done = (p: Project, { model, notes }: Built, id: string, design?: Json, args?: readonly Json[]) =>
  new DoneWith<Project>({ ...p, model }, { id, notes: notes.map((n) => ({ ...n })), ...(design !== undefined && { design }) }, args);
/** How a command goes into the history when something was worked out for it: with what came out. */
const settled = (given: Given, { isAsked }: Auto, { found }: Solved): Given | undefined => (isAsked ? { ...given, ...found } : undefined);
function newId(m: FramingModel, given: Json | undefined, id: () => string): string {
  if (given === undefined) return id();
  const own = textOf(given, 'id');
  if (m.items.some((i) => i.id === own)) throw new ScriptError(`there is already something with the id "${own}"`);
  return own;
}
function pileBase(model: FramingModel, name: Json): Base {
  const bases = roofBases(model);
  const found = bases.find((b) => b.key === name || b.name === name);
  if (!found) throw new ScriptError(`what can stand on piles: ${bases.map((b) => `"${b.name}"`).join(', ') || 'nothing here'}`);
  return found;
}
/** What a terrace goes round, with the model it is in: a new container is put in first. */
function terraceBase(model: FramingModel, name: Json, id: () => string): { readonly model: FramingModel; readonly base: Base } {
  const find = finder(model);
  const key = textOf(name, 'around');
  const there = anyBase(model, find, key);
  const found = there ? { model, base: there } : baseFor(model, find, key, id);
  if (found) return found;
  const can = roofBases(model).map((b) => `"${b.name}"`);
  throw new ScriptError(`a terrace goes around ${[...can, 'anything else by its id'].join(', ')}`);
}

/** A project has one loop at most. */
const LOOP = 'loop';

export const BUILD = {
  add: {
    says: 'adds a thing: a stick (from, to), a surface (points), or hardware (at). `role` is what it is; gives its id. Points in mm, `roll` in degrees',
    takes: '{ role, material, from, to | points | at, roll?, … }',
    example: 'add({ role: "beam", material: "50x200", from: [0, 0, 2400], to: [4000, 0, 2400] })',
    run: (p, [thing], id) => {
      const o = optionsOf(thing, THING);
      const material = o.material === undefined ? {} : { material: materialIn(p.model, o.material) };
      const item = checked(() => readItem(rawItem({ ...o, ...material, id: newId(p.model, o.id, id) })));
      return new DoneWith(change(p, { items: [...p.model.items, item] }), item.id);
    },
  },
  container: {
    says: 'adds a shipping container; gives its id. `clamps` go in its corner fittings',
    takes: `{ size: ${CONTAINER_TYPES.map((t) => `"${t}"`).join(' | ')}, height?: "standard" | "high", at?, clamps?: "top" | "all" }`,
    example: 'container({ size: "20", at: [0, 0, 0] })',
    run: (p, [given], id) => {
      const o = optionsOf(given, ['size', 'height', 'at', 'clamps', 'clampsName', 'id']);
      const own = newId(p.model, o.id, id);
      const type = oneOf(o.size ?? '20', CONTAINER_TYPES, 'size');
      const height = oneOf<ContainerHeight>(o.height ?? 'standard', ['standard', 'high'], 'height');
      const box = containerBox(own, type, height, o.at === undefined ? freeSpot(p.model.items, finder(p.model)) : pointIn(o.at, 'at'));
      const next = change(p, { items: [...p.model.items, box] });
      if (o.clamps === undefined) return new DoneWith(next, own);
      const name = textOf(o.clampsName, 'clampsName', `Clamps of ${box.name}`);
      const clamps = cornerClamps(box, oneOf(o.clamps, ['top', 'all'], 'clamps'), `clamps-${own}`, name);
      return new DoneWith({ ...next, model: placed(next.model, clamps) }, own);
    },
  },
  roof: {
    says: 'puts a roof on something, in place of the one that is there; sizes that are left out are worked out for the snow and wind of site(), and are the usual ones until those are known; the rest is as usual. `on`: id or name of a container or a house; "new:20-standard" adds a container; `keep` leaves the old roof. Sizes in mm, `pitch` in degrees',
    takes: `{ on?, ${TAKES.roof}, warm?: rooms go up to it and it is insulated, name?, keep? }`,
    example: 'roof({ on: "House", shape: "gable", pitch: 30 })',
    run: (p, [given], id) => {
      const options = optionsOf(given, [...CHOICES.roof.names, ...AUTO_NAMES, 'on', 'name', 'keep', 'warm']);
      const { on, name, keep, warm, ...sizes } = options;
      const auto = autoIn('roof', sizes);
      const bases = roofBases(p.model);
      const target = on === undefined ? bases[0]?.key : on;
      const found = typeof target === 'string' ? baseFor(p.model, finder(p.model), target, id) : null;
      if (!found) {
        const can = bases.map((b) => `"${b.name}"`).join(', ');
        throw new ScriptError(`a roof can go on ${can || 'a container or a house: there is none yet'}`);
      }
      const { model, base } = found;
      const usual = roofIdOn(base.key);
      const group = keep === true && model.groups.some((g) => g.id === usual) ? `roof-${id()}` : usual;
      const start = { ...usualRoof(model, finder(model)), ...(warm === true && warmRoof(model)) };
      const design = solved(model, 'roof', chosen(model, 'roof', plainChoice(start), auto.said), auto, { base, instead: group });
      const built = buildRoof(model, base, design.choice, { id: group, name: textOf(name, 'name', `Roof on ${base.name}`) });
      const below = model.groups.find((g) => g.id === base.key);
      const said = settled(options, auto, design);
      return done(p, wantsFit(below) ? fitted(built, base.key) : built, group, design.design, said && [said]);
    },
  },
  house: {
    says: 'adds a house; the frame of it is worked out as a roof is; openings are { wall: "front" | "right" | "back" | "left", kind: "door" | "window", offset, width, height, sill }. A bare frame, or with `warm: true` all of its layers from the foundation to the ceiling, with insulation as thick as the code of the place asks for; `foot` is what it stands on then. Sizes in mm',
    takes: `{ warm?, foot?: "swedish" | "finnish" | "joists" | "none", ${TAKES.house}, name? }`,
    example: 'house({ warm: true, wall: "masonry", foot: "finnish", length: 9000, width: 7000 })',
    run: (p, [given], id) => {
      const { model } = p;
      const options = optionsOf(given, [...CHOICES.house.names, ...AUTO_NAMES, 'name', 'warm', 'foot']);
      const { name, warm, foot, ...sizes } = options;
      const auto = autoIn('house', sizes);
      const { said } = auto;
      const find = finder(model);
      const wall: WallKind = said.wall === undefined ? 'frame' : oneOf(said.wall, WALL_KINDS, 'wall');
      const start =
        warm === true ? warmHouse(model, find, wall, foot === undefined ? undefined : oneOf(foot, HOUSE_FEET, 'foot')) : usualHouse(model);
      const usual = { ...start, ...linesFor(model, said, start), origin: freeSpot(model.items, find) };
      const group = `house-${id()}`;
      const design = solved(model, 'house', chosen(model, 'house', usual, said), auto);
      const built = buildHouse(model, design.choice, { id: group, name: textOf(name, 'name', 'House') });
      const args = settled(options, auto, design);
      return done(p, design.choice.fit ? fitted(built, group) : built, group, design.design, args && [args]);
    },
  },
  loop: {
    says: 'puts the pipes of a heat pump in the ground: deep holes, or a field of pipe below the frost. As many metres as the house needs over 25 years when no size is given; there is one for a project. Sizes in mm',
    takes: `{ ${TAKES.loop}, name? }`,
    example: 'loop({ kind: "holes" })',
    run: (p, [given]) => {
      const { model } = p;
      const { name, ...said } = optionsOf(given, [...CHOICES.loop.names, 'name']);
      const find = finder(model);
      const kind = said.kind === undefined ? 'holes' : oneOf(said.kind, LOOP_KINDS, 'kind');
      const pipe = find(said.pipe === undefined ? usualLoop(model).pipe : materialIn(model, said.pipe));
      const report = heatOf(model, find);
      const sized =
        typeof report !== 'string' && pipe?.kind === 'stick'
          ? fitLoop(kind, pipe, groundOfSoil(model.site?.soil), pumpHouse(report), heatPlanOf(model)).loop
          : {};
      const others = { ...model, items: model.items.filter((i) => i.group !== LOOP) };
      const usual = { ...usualLoop(model, kind), ...sized, origin: freeSpot(others.items, find) };
      return done(p, buildLoop(model, chosen(model, 'loop', usual, said), { id: LOOP, name: textOf(name, 'name', 'Ground loop') }), LOOP);
    },
  },
  piles: {
    says: 'drives piles in rows; `at` is the head of the first; or `under` a container or a house, at its corners and evenly between them. As deep as the frost and the soil of the site ask for when length is left out. Under a container they are worked out for what it weighs (`cargo` of the site) and the roof on it. Sizes in mm',
    takes: `{ under?, ${TAKES.piles}, name? }`,
    example: 'piles({ columns: 4, rows: 2, stepX: 2000, stepY: 2400, at: [0, 0, 300] })',
    run: (p, [given], id) => {
      const { model } = p;
      const options = optionsOf(given, [...CHOICES.piles.names, ...AUTO_NAMES, 'under', 'name']);
      const { name, under, ...sizes } = options;
      const auto = autoIn('piles', sizes);
      const base = under === undefined ? null : pileBase(model, under);
      // usual ones stand on their own, as they did before any were worked out, unless the house says where they go
      const isFor = base && (sizes.safety !== null || !!base.footprint.piles);
      const usual = { ...plainChoice(usualPiles(model, finder(model), base)), ...(isFor && { under: base.key }) };
      const group = `piles-${id()}`;
      const design = solved(model, 'piles', chosen(model, 'piles', usual, auto.said), auto, base ? { base } : {});
      const built = buildPiles(model, design.choice, { id: group, name: textOf(name, 'name', 'Piles') });
      const args = settled(options, auto, design);
      return done(p, built, group, design.design, args && [args]);
    },
  },
  terrace: {
    says: 'lays a terrace of decking on joists, beams and piles, framed round whatever stands there: walls, posts, tanks, trees drawn as sticks. By itself, `length` × `width`; or `around` something, on the `sides` that are said, `width` from it: a container, a house, or anything else by its id. `sides: ["front", "right"]` meet at the corner. Its railing and stairs are there where the code asks for them. The frame is worked out as a roof is. When something is put in its place, moved or taken away, it is framed anew by itself, in the sizes it has. Sizes in mm',
    takes: `{ around?, ${TAKES.terrace}, name? }`,
    example: 'terrace({ around: "House", sides: ["front", "right"], width: 2000 })',
    run: (p, [given], id) => {
      const options = optionsOf(given, [...CHOICES.terrace.names, ...AUTO_NAMES, 'around', 'name']);
      const { around, name, ...sizes } = options;
      const auto = autoIn('terrace', sizes);
      const { model, base } = around == null ? { model: p.model, base: null } : terraceBase(p.model, around, id);
      const find = finder(model);
      const usual = {
        ...plainChoice(usualTerrace(model, find, !!base)),
        ...(!base && { origin: { ...freeSpot(model.items, find), z: 0 } }),
      };
      const choice = chosen(model, 'terrace', usual, auto.said);
      const design = solved(model, 'terrace', choice, auto, base ? { base } : {});
      const group = `terrace-${id()}`;
      const built = buildTerrace(model, design.choice, { id: group, name: textOf(name, 'name', base ? `Terrace at ${base.name}` : 'Terrace') }, base); // prettier-ignore
      const args = settled(options, auto, design);
      return done(p, built, group, design.design, args && [args]);
    },
  },
  remake: {
    says: 'makes a roof, a house, piles, a terrace, ducts or a loop again with something different; the rest stays as it was chosen, and a roof follows its house. `warm: true` gives a bare house all of its layers. Sizes that were worked out are worked out again, and one that is said now stays; "auto" in place of a size works that one out. `safety: 1.5` works out all that nobody has said so that it is half as strong again as the code asks, `safety: null` leaves the sizes as they are from now on. What was changed in it by hand is done again to the pieces that come in place of those; `edits: "drop"` leaves that behind',
    takes: 'name or id, { what is different, as for roof, house, piles, terrace, ducts or loop }',
    example: 'remake("Roof", { rafterSpacing: 400 })',
    run: (p, [what, given]) => {
      const group = madeGroup(p.model, what);
      const isHouse = group.made.by === 'house';
      const options = optionsOf(given, [
        ...CHOICES[group.made.by].names,
        ...(FREE[group.made.by].length ? AUTO_NAMES : []),
        ...(isHouse ? ['foot', 'warm'] : []),
        'edits',
      ]);
      const { wall, foot, warm, edits, ...said } = options;
      if (edits !== undefined) oneOf(edits, ['drop'], 'edits');
      // walls of another kind and other foundations come with their own layers
      const { made } = group;
      const old = made.with as unknown as HouseSpec;
      const kind = wall === undefined ? (old.wall ?? 'frame') : oneOf(wall, WALL_KINDS, 'wall');
      const under = foot === undefined ? footOf(old) : oneOf(foot, HOUSE_FEET, 'foot');
      const layers = !isHouse ? {} : warm === true ? warmed(p.model, old, kind, under) : layersFrom(p.model, old, kind, under);
      const lines = isHouse ? linesFor(p.model, said, { ...old, ...layers }) : {};
      const turned = { ...group, made: { ...made, with: { ...made.with, ...layers, ...lines } } };
      const auto = autoIn(made.by, said, made);
      const on = made.by === 'ducts' ? airedAs(p.model, String(made.with.on), said.kind) : p.model;
      const again = { ...auto, said: { ...(made.by === 'ducts' && laidAnew(on, made, auto.said)), ...auto.said } };
      const built = remade(on, turned, again);
      const args = settled(options, auto, built.solved);
      // boards under rafters are as thick as the house below wants them
      const below = made.by === 'roof' ? p.model.groups.find((g) => g.id === made.with.on) : undefined;
      const all = below && wantsFit(below) ? fitted(built, below.id) : built;
      return done(p, edits === 'drop' ? all : withChanges(all, p.model), group.id, built.solved.design, args && [what!, args]);
    },
  },
} as const satisfies Verbs;

export const DESIGNS = {
  designs: {
    says: 'other ways to make a roof, a house, a terrace or piles under a container that are there so that it holds the loads of the site with its margin of safety: the cheapest, the one with the fewest pieces and the lightest, each { best, holds, cost, money, about, pieces, mass, volume, use, choice }; `about` when usual prices of the country were taken where you gave none; give `choice` to remake to have it. Sizes that were said for it stay',
    takes: 'name or id',
    example: 'designs("Roof").map((d) => d.best + " " + d.cost)',
    answer: ({ model }, [what]) => {
      const group = madeGroup(model, what);
      if (isOnSomething(group.made)) baseOf(model, group.made); // or it says that this is gone
      return alternatives(model, group);
    },
  },
} as const satisfies Readonly<Record<string, Query<Project>>>;

/** A house that is there with everything a warm one has; its size, its openings and its frame stay. */
export function warmed(model: FramingModel, old: HouseSpec, wall: WallKind, foot: HouseFoot): Partial<HouseSpec> {
  const next = warmHouse(model, finder(model), wall, foot === 'none' ? 'swedish' : foot);
  const layers = Object.entries(next).filter(([k]) => !(k in old) || !KEPT.includes(k));
  const fill = wall === 'frame' && { insulation: fillFor(model, finder(model), old.stud) };
  return walkedOn(model, old, { ...Object.fromEntries(layers), ...fill });
}
const KEPT: readonly string[] = [
  ...['origin', 'length', 'width', 'height', 'openings', 'stud', 'studSpacing', 'plate', 'topPlates', 'header'],
  ...['joistSpacing', 'log', 'block', 'thick'],
];

const WALL_PARTS = ['wall', 'log', 'block', 'thick', 'lintel', 'ring', 'concrete', 'sheathing', 'insulation', 'outside', 'inside'] as const;
const FLOOR_PARTS = ['joist', 'subfloor', 'floorFill', 'under', 'over', 'base'] as const;
/** Layers of other walls or of another foundation for a house that is there; the rest of it stays. */
export function layersFrom(model: FramingModel, old: Partial<HouseSpec>, wall: WallKind, foot: HouseFoot): Partial<HouseSpec> {
  const next = warmHouse(model, finder(model), wall, foot);
  const parts = [...(wall === (old.wall ?? 'frame') ? [] : WALL_PARTS), ...(foot === footOf({ joist: null, ...old }) ? [] : FLOOR_PARTS)];
  return walkedOn(model, old, Object.fromEntries(parts.map((k) => [k, next[k]])));
}
/** Boards that come with a floor on joists are thin where nobody has asked whether it holds. */
const walkedOn = (model: FramingModel, { middle, joistSpacing }: Partial<HouseSpec>, layers: Partial<HouseSpec>): Partial<HouseSpec> =>
  middle && layers.subfloor ? { ...layers, subfloor: floorBoards(model, finder(model), layers.joistSpacing ?? joistSpacing) } : layers;
