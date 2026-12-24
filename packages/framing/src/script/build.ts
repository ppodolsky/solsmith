import { CONTAINER_TYPES } from '@buildkit/pile-field';
import { baseOfMade, FREE } from '../design';
import { DoneWith, ScriptError, type Json, type Query } from '@buildkit/script';
import { readItem } from '../file/file';
import type { Generated } from '../generate/builder';
import { containerBox, type ContainerHeight } from '../generate/container';
import { closePiles, cornerClamps } from '../generate/fixings';
import { generatePiles, type PileFieldSpec } from '../generate/piles';
import { generateRoof } from '../generate/roof';
import {
  baseFor,
  freeSpot,
  roofBases,
  roofOn,
  usualHouse,
  withLines,
  floorBoards,
  usualPiles,
  usualRoof,
  type RoofBase,
  type RoofChoice,
} from '../generate/start';
import type { Coat } from '../generate/coats';
import { baseNamed as anyBase } from '../generate/bases';
import { deckOf, placed as deckPlace, usualTerrace, type TerraceChoice } from '../generate/decks';
import { SIDES } from '../generate/region';
import { generateLoop, LOOP_KINDS, type LoopSpec } from '../generate/loop';
import { byHand, countOf, withByHand, type Stood } from '../generate/byhand';
import { poseAt, standingOn, type PlacedAs } from '../generate/place';
import type { Vec3 } from '@buildkit/geometry/vec3';
import type { Pose } from '../model/pose';
import { turnBy } from '../materials/parts';
import { fillFor, footOf, HOUSE_FEET, usualBase, usualLoop, warmHouse, warmRoof, type HouseFoot } from '../generate/pies';
import { generateHouse, WALL_KINDS, type HouseSpec, type WallKind } from '../generate/walls';
import { fit, isRendered } from '../heat/fit';
import { fitLoop, groundOfSoil } from '../heat/ground';
import { heatOf, heatPlanOf, pumpHouse, type HeatReport } from '../heat/report';
import { offered } from '../model/swap';
import { presetOf } from '../materials/presets';
import { boundsOf, itemPoints } from '../model/geometry';
import type { FramingModel, Group, Item, Made, Recipe } from '../model/model';
import { piecesOf } from '../model/recipes';
import { rawItem } from '../file/world';
import { alternatives, AUTO_NAMES, autoIn, autoOf, solved, type Auto, type Solved } from './worked';
import { checked, finder, materialIn, numberOf, oneOf, optionsOf, pointIn, textOf, type Given } from './read';
import { change, prune, type Project, type Verbs } from './state';

/** Verbs that put something new on the site. */

const THING = ['id', 'role', 'group', 'material', 'from', 'to', 'roll', 'cutStart', 'cutEnd', 'cap', 'points', 'holes', 'thickness', 'nails', 'countsAs', 'usedAs', 'at', 'name', 'size', 'turn', 'length']; // prettier-ignore

/** Choices about each thing that is made as a whole, and which of them are materials. */
const CHOICES: Readonly<Record<Made['by'], { readonly names: readonly string[]; readonly materials: readonly string[] }>> = {
  roof: {
    names: ['place', 'shape', 'pitch', 'raise', 'fall', 'canopySpan', 'inset', 'eaves', 'sides', 'right', 'rafter', 'rafterSpacing', 'rafterRun', 'beam', 'post', 'postSpacing', 'mountBy', 'longPost', 'piles', 'ridge', 'tie', 'counterBatten', 'batten', 'battenSpacing', 'sheathing', 'membrane', 'insulation', 'inside', 'fascia', 'covering', 'ground'], // prettier-ignore
    materials: ['rafter', 'beam', 'post', 'longPost', 'ridge', 'tie', 'counterBatten', 'batten', 'sheathing', 'membrane', 'insulation', 'fascia', 'covering'], // prettier-ignore
  },
  house: {
    names: ['place', 'length', 'width', 'height', 'wall', 'stud', 'studSpacing', 'plate', 'topPlates', 'header', 'log', 'block', 'thick', 'lintel', 'ring', 'concrete', 'openings', 'window', 'door', 'sheathing', 'nailing', 'insulation', 'outside', 'inside', 'joist', 'joistSpacing', 'subfloor', 'floorFill', 'under', 'over', 'base', 'ceiling', 'middle', 'beam', 'beams', 'post', 'girders', 'bay', 'rims', 'fit', 'at'], // prettier-ignore
    materials: ['stud', 'plate', 'header', 'log', 'block', 'lintel', 'concrete', 'window', 'door', 'sheathing', 'insulation', 'joist', 'subfloor', 'floorFill', 'beam', 'post'], // prettier-ignore
  },
  piles: { names: ['place', 'material', 'length', 'cap', 'columns', 'rows', 'stepX', 'stepY', 'at'], materials: ['material'] },
  terrace: {
    names: ['place', 'length', 'outline', 'sides', 'width', 'height', 'decking', 'joist', 'joistSpacing', 'beam', 'plies', 'beams', 'bay', 'piles', 'trimmers', 'frame', 'railing', 'steps', 'railPost', 'railBar', 'railCap', 'stringer', 'tread', 'at'], // prettier-ignore
    materials: ['decking', 'joist', 'beam', 'railPost', 'railBar', 'railCap', 'stringer', 'tread'],
  },
  loop: { names: ['place', 'kind', 'pipe', 'holes', 'deep', 'apart', 'length', 'width', 'step', 'depth', 'at'], materials: ['pipe'] },
};
const SAFETY_SAYS =
  'safety?: how strong it has to be, 1 to 3: sizes that are not said here are the cheapest whose every check uses at most 1/safety of what the code allows; 1 is what the code asks. Left out, that of the project, see site(). null: usual sizes, whatever they bear';
const PLACE_SAYS =
  ', place?: where it stands when not as it is made, { mirror?: true: front to back, turn?: quarter turns, shift?: [x, y, z] }, seen from what it is on; mirror(), turn() and move() set it, null puts it back';
const TAKES = {
  roof: 'shape?: "mono" | "gable" | "canopy", pitch?, raise?: how much higher than it could lie, eaves?, sides?, right?: overhang on the right when not as on the left, rafter?, rafterSpacing?, beam?, post?, postSpacing?, canopySpan?, fall?: "back": down away from a canopy, or to the front of the base without one | "front": the other way, covering?, sheathing?, batten?, battenSpacing?, tie?, ridge?, piles?: { material, length, cap }, mountBy?: "top" | "posts", insulation?, inside?: layers under the rafters, ' + SAFETY_SAYS + PLACE_SAYS, // prettier-ignore
  house: 'length?, width?, height?, at?, openings?, window?, door?, wall?: "frame" | "timber" | "masonry", stud?, studSpacing?, plate?, topPlates?, header?, log?, block?, thick?, lintel?, ring?, sheathing?, nailing?: between nails at the edges of its sheets, 50 to 150, insulation?, outside?, inside?: layers from the wall on, joist?, joistSpacing?, subfloor?, floorFill?, under?, over?, base?: { kind: "swedish" | "finnish", plinth, slab, foam, foamLayers, … } | null, ceiling?: { joist, spacing, fill, below, above } | null, middle?: true for what bears a wide house where boards do not reach across: a beam on posts along its middle, over a girder on its own piles; beam?, beams?, girders?, rims?: boards side by side of the beam, the girder and round the floor, post?, bay?: between posts and piles along the house at most, fit?: insulation as thick as the code asks, ' + SAFETY_SAYS + PLACE_SAYS, // prettier-ignore
  piles: 'columns?, rows?, stepX?, stepY?, at?, material?, length?, cap?, ' + SAFETY_SAYS + PLACE_SAYS,
  terrace: 'sides?: ["front", "back", "left", "right"], width?, length?, outline?: [[x, y], …] with square corners, from `at`, height?: of its boards over the ground, null: level with the doorstep, at?, decking?, joist?, joistSpacing?, beam?, plies?: boards side by side in a beam, beams?: lines of them, bay?: between piles at most, piles?: { material, length, cap }, trimmers?: joists side by side at an opening, frame?: "stacked" | "level": joists on the beams or between them, railing?: true | false | null: as the code asks, steps?: the same, or the side they are on, railPost?, railBar?, railCap?, stringer?, tread?, ' + SAFETY_SAYS + PLACE_SAYS, // prettier-ignore
  loop: 'kind?: "holes" | "field", holes?, deep?, apart?, length?, width?, step?, depth?, pipe?, at?' + PLACE_SAYS,
};

type Choice = Readonly<Record<string, unknown>>;

const COATS = ['outside', 'inside', 'under', 'over', 'below', 'above'];
/** Layers: a material, or { material, thickness, batten, spacing, run }; a null material is a gap for air. */
function coatsIn(model: FramingModel, v: Json | undefined, what: string): Coat[] {
  if (!Array.isArray(v)) throw new ScriptError(`${what} is a list of layers: { material, thickness?, batten?, spacing? }`);
  return (v as readonly Json[]).map((x): Coat => {
    if (typeof x === 'string') return { material: materialIn(model, x) };
    const o = optionsOf(x, ['material', 'thickness', 'batten', 'spacing', 'run']);
    return {
      material: o.material == null ? null : materialIn(model, o.material),
      ...(o.thickness != null && { thickness: numberOf(o.thickness, 'thickness') }),
      ...(o.batten != null && { batten: materialIn(model, o.batten) }),
      ...(o.spacing != null && { spacing: numberOf(o.spacing, 'spacing') }),
      ...(o.run != null && { run: oneOf<'up' | 'level'>(o.run, ['up', 'level'], 'run') }),
    };
  });
}
/** A choice inside a choice, with what is said of it over what was there. */
function nested(model: FramingModel, v: Json, before: object): Choice {
  const said = optionsOf(v, Object.keys(before));
  const read = ([k, x]: [string, Json | undefined]): [string, unknown] => {
    const usual = (before as Choice)[k];
    if (COATS.includes(k)) return [k, coatsIn(model, x, k)];
    if (x === null) return [k, null];
    if (typeof usual === 'number') return [k, numberOf(x, k)];
    if (typeof usual === 'boolean' && typeof x !== 'boolean') throw new ScriptError(`${k} is true or false`);
    return [k, k === 'kind' ? x : typeof x === 'string' ? materialIn(model, x) : x];
  };
  return { ...before, ...Object.fromEntries(Object.entries(said).map(read)) };
}

/** An outline by its corners. */
function pointsIn(v: Json | undefined): readonly (readonly [number, number])[] {
  if (!Array.isArray(v)) throw new ScriptError('outline is a list of its corners: [[0, 0], [4000, 0], …]');
  return (v as readonly Json[]).map((p) => {
    const [x, y] = Array.isArray(p) ? (p as readonly Json[]) : [];
    return [numberOf(x, 'x of a corner'), numberOf(y, 'y of a corner')];
  });
}

/** Where it stands when not as it is made; null puts it back there. */
function placementIn(v: Json): PlacedAs | undefined {
  if (v === null) return undefined;
  const { mirror, turn, shift } = optionsOf(v, ['mirror', 'turn', 'shift']);
  if (mirror !== undefined && typeof mirror !== 'boolean') throw new ScriptError('mirror is true or false');
  return {
    ...(mirror && { mirror }),
    ...(turn !== undefined && { turn: turnBy(0, numberOf(turn, 'quarter turns')) }),
    ...(shift !== undefined && { shift: isPoint(shift) ? pointIn([shift.x!, shift.y!, shift.z!], 'shift') : pointIn(shift, 'shift') }),
  };
}
const isPoint = (v: Json): v is Readonly<Record<string, Json>> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What was chosen before with what is said now, as the generators take it. */
function chosen(model: FramingModel, by: Made['by'], before: Choice, said: Given): Choice {
  const { materials } = CHOICES[by];
  const read = (k: string, v: Json | undefined): unknown => {
    if (materials.includes(k) && v !== null) return materialIn(model, v);
    if (k === 'piles' && v !== null) {
      const o = optionsOf(v, ['material', 'length', 'cap']);
      const old = before.piles as Given | null;
      return {
        material: materialIn(model, o.material ?? old?.material),
        length: numberOf(o.length ?? old?.length, 'length of piles'),
        cap: o.cap === null ? null : numberOf(o.cap ?? old?.cap ?? 0, 'cap') || null,
      };
    }
    if (by === 'terrace' && v !== null) {
      if (k === 'sides') {
        const list = Array.isArray(v) ? (v as readonly Json[]) : [v ?? null];
        return SIDES.filter((s) => list.map((x) => oneOf(x, SIDES, 'sides')).includes(s));
      }
      if (k === 'outline') return pointsIn(v);
      if (k === 'frame') return oneOf(v, ['stacked', 'level'], 'frame');
      if (k === 'height') return numberOf(v, 'height');
      if (k === 'steps' && typeof v !== 'boolean') return oneOf(v, SIDES, 'steps');
      if (k === 'railing' && typeof v !== 'boolean') throw new ScriptError('railing is true, false or null: as the code asks');
    }
    if (k === 'openings') {
      if (!Array.isArray(v)) throw new ScriptError('openings go in a list');
      return v.map((x, i) => {
        const o = optionsOf(x as Json, ['id', 'wall', 'kind', 'offset', 'width', 'height', 'sill']);
        return {
          id: textOf(o.id, 'id', `o${i + 1}`),
          wall: oneOf(o.wall, ['front', 'right', 'back', 'left'], 'wall'),
          kind: oneOf(o.kind, ['door', 'window'], 'kind'),
          offset: numberOf(o.offset, 'offset'),
          width: numberOf(o.width, 'width'),
          height: numberOf(o.height, 'height'),
          sill: numberOf(o.sill, 'sill', 0),
        };
      });
    }
    if (COATS.includes(k)) return coatsIn(model, v, k);
    if (k === 'wall') return oneOf(v, WALL_KINDS, 'wall');
    if (k === 'base' && v != null) {
      const { kind } = v as { kind?: Json };
      const old = before.base as HouseSpec['base'];
      const base = kind === undefined ? undefined : oneOf(kind, ['swedish', 'finnish'], 'kind');
      return nested(model, v, old && (!base || old.kind === base) ? old : usualBase(model, base ?? 'swedish'));
    }
    if (k === 'ceiling' && v != null)
      return nested(model, v, (before.ceiling as object | null | undefined) ?? warmHouse(model, finder(model)).ceiling!);
    if (k === 'kind') return oneOf(v, LOOP_KINDS, 'kind');
    const usual = before[k];
    if (v !== null && usual != null && typeof v !== typeof usual) throw new ScriptError(`${k} has to be a ${typeof usual}`);
    return v;
  };
  const { at, place, ...rest } = said;
  const { place: there, ...others } = before;
  const now = place === undefined ? there : placementIn(place);
  return {
    ...others,
    ...(now !== undefined && { place: now }),
    ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, read(k, v)])),
    ...(at === undefined ? {} : { origin: pointIn(at, 'at') }),
  };
}

/** Puts what a generator made into the model, in place of the group of the same id. */
function placed(m: FramingModel, g: Generated, made?: Made): FramingModel {
  // a choice of the wrong kind comes out here as a thing that cannot be
  checked(() => g.items.map(readItem));
  const group: Group = { ...g.group, ...(made && { made }) };
  return prune({
    ...m,
    items: [...m.items.filter((i) => i.group !== group.id), ...g.items],
    groups: [...m.groups.filter((x) => x.id !== group.id), group],
  });
}

interface Place {
  readonly id: string;
  readonly name: string;
}
interface Built {
  readonly model: FramingModel;
  readonly notes: Generated['notes'];
}
const roofIdOn = (base: string) => `roof-${base}`;

function buildRoof(model: FramingModel, base: RoofBase, choice: Choice, { id, name }: Place): Built {
  const { ground, ...rest } = choice as unknown as RoofChoice & { readonly ground?: number | null };
  const g = checked(() => generateRoof(roofOn(base, rest, ground), finder(model), id, name));
  const next = placed(model, g, { by: 'roof', with: { ...choice, on: base.key } });
  const close = rest.piles && closePiles(next.items, finder(next)).length > 0;
  return { model: next, notes: close ? [...g.notes, { code: 'closePiles' }] : g.notes };
}
function buildHouse(model: FramingModel, choice: Choice, { id, name }: Place): Built {
  const g = checked(() => generateHouse(choice as unknown as HouseSpec, finder(model), id, name));
  return { model: placed(model, g, { by: 'house', with: choice }), notes: g.notes };
}
function buildLoop(model: FramingModel, choice: Choice, { id, name }: Place): Built {
  const g = checked(() => generateLoop(choice as unknown as LoopSpec, finder(model), id, name));
  return { model: placed(model, g, { by: 'loop', with: choice }), notes: g.notes };
}

function buildTerrace(model: FramingModel, choice: Choice, { id, name }: Place, base: RoofBase | null): Built {
  const g = checked(() => deckOf(model, finder(model), base, choice as unknown as TerraceChoice, id, name));
  const next = placed(model, g, { by: 'terrace', with: { ...choice, ...(base && { on: base.key }) } });
  const close = closePiles(next.items, finder(next)).length > 0;
  return { model: next, notes: close ? [...g.notes, { code: 'closePiles' }] : g.notes };
}

/** Usual sizes of the line along the middle, for a house that asks for it for the first time. */
const linesFor = (model: FramingModel, said: Given, house: Partial<HouseSpec>): Partial<HouseSpec> =>
  said.middle === true && !house.bay ? withLines(model, finder(model), { ...usualHouse(model), ...house }) : {};

type MadeGroup = Group & { readonly made: Made };
const roofOf = (m: FramingModel, house: string): MadeGroup | undefined =>
  m.groups.find((g): g is MadeGroup => g.made?.by === 'roof' && g.made.with.on === house);

const ROUNDS = 6;
/** Makes a house over and over, each time with insulation nearer to what the code asks, until all of it holds. */
function fitted(built: Built, id: string): Built {
  const seen = new Set<string>();
  let now = built;
  // a board more is too much and one less too little: then the one that holds stays
  let best: { readonly built: Built; readonly wrong: number; readonly isVented: boolean } | null = null;
  let isVented = false;
  for (let i = 0; i <= ROUNDS; i++) {
    const find = finder(now.model);
    const house = now.model.groups.find((g): g is MadeGroup => g.id === id && !!g.made);
    const report = heatOf(now.model, find, id);
    if (!house || typeof report === 'string') break;
    const wrong = wrongIn(report);
    if (!best || wrong < best.wrong) best = { built: now, wrong, isVented };
    if (i === ROUNDS) break;
    const roof = roofOf(now.model, id);
    const layers = (roof?.made.with.inside as readonly Coat[] | undefined) ?? null;
    const { shell } = presetOf(now.model.preset);
    const next = fit(report, house.made.with as unknown as HouseSpec, layers, offered(now.model), find, shell);
    if (!next) {
      // nothing more to change: this is as thin as it can be, unless something before held better
      if (wrong <= best.wrong) best = { built: now, wrong, isVented };
      break;
    }
    if (seen.has(JSON.stringify(next))) break;
    seen.add(JSON.stringify(next));
    isVented ||=
      !!next.house.outside && isRendered(find, house.made.with.outside as readonly Coat[]) && !isRendered(find, next.house.outside);
    let model = now.model;
    const again = Object.keys(next.house).length
      ? buildHouse(model, { ...house.made.with, ...next.house }, house)
      : { model, notes: now.notes };
    model = again.model;
    const over = roofOf(model, id);
    const base = over && roofBases(model).find((b) => b.key === id);
    if (over && base) {
      const { on: _, ...rest } = over.made.with;
      model = buildRoof(model, base, { ...rest, ...next.roof }, over).model;
    }
    now = { model, notes: again.notes };
  }
  const { built: last, isVented: gotVented } = best ?? { built: now, isVented };
  return gotVented ? { ...last, notes: [...last.notes, { code: 'vented' }] } : last;
}
/** How many surfaces and openings of a house do not hold or do not dry. */
const wrongIn = (r: HeatReport): number =>
  r.faces.filter((f) => !f.holds || f.damp?.state === 'wet' || (f.skin?.spare ?? 0) < 0).length + r.units.filter((x) => !x.holds).length;
const wantsFit = (g: Group | undefined): boolean => g?.made?.by === 'house' && g.made.with.fit === true;
function buildPiles(model: FramingModel, choice: Choice, { id, name }: Place): Built {
  const g = checked(() => generatePiles(choice as unknown as PileFieldSpec, finder(model), id, name));
  return { model: placed(model, g, { by: 'piles', with: choice }), notes: g.notes };
}

/** What of a choice differs from the usual one: all a command has to say. */
export const difference = (usual: object, choice: object): Choice =>
  Object.fromEntries(Object.entries(choice).filter(([k, v]) => JSON.stringify((usual as Choice)[k]) !== JSON.stringify(v)));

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

/** The group a name or an id means, if it was made as a whole and can be made again. */
export function madeGroup(m: FramingModel, what: Json | undefined): MadeGroup {
  const can = m.groups.filter((g): g is Group & { made: Made } => g.made !== undefined);
  const said = textOf(what, 'what to remake');
  const found = can.find((g) => g.id === said) ?? can.find((g) => g.name.toLowerCase() === said.toLowerCase());
  if (found) return found;
  throw new ScriptError(`what can be made again: ${can.map((g) => `"${g.name}"`).join(', ') || 'nothing here'}`);
}

const isCalled = (name: Json | undefined) => (b: RoofBase) => b.key === name || b.name === name;
function baseNamed(model: FramingModel, name: Json): RoofBase {
  const bases = roofBases(model);
  const found = bases.find(isCalled(name));
  if (!found) throw new ScriptError(`what can stand on piles: ${bases.map((b) => `"${b.name}"`).join(', ') || 'nothing here'}`);
  return found;
}
/** What a terrace goes round, with the model it is in: a new container is put in first. */
function deckBase(model: FramingModel, name: Json, id: () => string): { readonly model: FramingModel; readonly base: RoofBase } {
  const find = finder(model);
  const key = textOf(name, 'around');
  const there = anyBase(model, find, key);
  const found = there ? { model, base: there } : baseFor(model, find, key, id);
  if (found) return found;
  const can = roofBases(model).map((b) => `"${b.name}"`);
  throw new ScriptError(`a terrace goes around ${[...can, 'anything else by its id'].join(', ')}`);
}
/** What a roof stands on, or a terrace goes round. */
function baseOf(model: FramingModel, { by, with: { on } }: Made): RoofBase {
  const base = by === 'terrace' ? anyBase(model, finder(model), String(on)) : roofBases(model).find((b) => b.key === on);
  if (!base) throw new ScriptError(by === 'terrace' ? 'what this terrace went round is gone' : 'what this roof stood on is gone');
  return base;
}
const isOnSomething = ({ with: { on } }: Made) => on !== undefined;
/** Terraces round something, which go where its walls go. */
const terracesOf = (m: FramingModel, key: string): readonly MadeGroup[] =>
  m.groups.filter((g): g is MadeGroup => g.made?.by === 'terrace' && g.made.with.on === key);

/** Makes a group again; a roof on it follows it, in the sizes it has. */
function remade(
  model: FramingModel,
  { id, name, made }: MadeGroup,
  auto: Auto = autoIn(made.by, { auto: autoOf(made) }, made),
): Built & { readonly solved: Solved } {
  const { on: _, ...choice } = chosen(model, made.by, made.with, auto.said);
  if (made.by === 'roof') {
    const base = baseOf(model, made);
    const design = solved(model, 'roof', choice, auto, { base, instead: id });
    return { ...buildRoof(model, base, design.choice, { id, name }), solved: design };
  }
  if (made.by === 'terrace') {
    const base = isOnSomething(made) ? baseOf(model, made) : null;
    const design = solved(model, 'terrace', choice, auto, { instead: id, ...(base && { base }) });
    return { ...buildTerrace(model, design.choice, { id, name }, base), solved: design };
  }
  const base = baseOfMade(model, made);
  const design = solved(model, made.by, choice, auto, { instead: id, ...(base && { base }) });
  const built = BUILDERS[made.by](model, design.choice, { id, name });
  const roof = roofOf(built.model, id);
  const above = roof && remade(built.model, roof);
  const over = above ? { model: above.model, notes: [...built.notes, ...above.notes] } : built;
  const piled = made.by === 'house' ? { ...over, model: withPiles(over.model, id, model) } : over;
  const all = terracesOf(piled.model, id).reduce<Built>(
    (now, g) => {
      const next = remade(now.model, g);
      return { model: next.model, notes: [...now.notes, ...next.notes] };
    },
    choice.fit ? fitted(piled, id) : piled,
  );
  return { ...all, solved: design };
}
/** Piles that were put under a house in its own rows stay under them when it changes, as many between its posts as there were. */
function withPiles(model: FramingModel, house: string, before: FramingModel): FramingModel {
  const [now, old] = [model, before].map((m) => roofBases(m).find((b) => b.key === house));
  const piles = model.groups.find((g): g is MadeGroup => g.made?.by === 'piles' && g.made.with.under === house);
  if (!now?.footprint.piles || !old || !piles) return model;
  const field = (b: RoofBase, times: number) => {
    const { columns, rows, stepX, stepY, origin, place } = usualPiles(before, finder(model), b);
    return { columns: (columns - 1) * times + 1, rows, stepX: stepX / times, stepY, origin, place };
  };
  const { with: was } = piles.made;
  const times = (Number(was.columns) - 1) / (field(old, 1).columns - 1);
  if (!Number.isInteger(times) || times < 1) return model;
  const [then, next] = [field(old, times), field(now, times)];
  const isUsual = Object.entries(then).every(([k, v]) => JSON.stringify(was[k]) === JSON.stringify(v));
  return isUsual && JSON.stringify(next) !== JSON.stringify(then) ? buildPiles(model, { ...was, ...next }, piles).model : model;
}
/** What a group would be now without what was changed in it by hand; null when it cannot be made. */
function asChosen(model: FramingModel, group: MadeGroup): Stood | null {
  const { made, id } = group;
  const { on: _, ...choice } = made.with;
  try {
    const base = isOnSomething(made) ? baseOf(model, made) : null;
    const built =
      made.by === 'terrace'
        ? buildTerrace(model, choice, group, base)
        : base
          ? buildRoof(model, base, choice, group)
          : BUILDERS[made.by as keyof typeof BUILDERS](model, choice, group);
    return { items: itemsOf(built.model, id), pose: poseOf(model, group) };
  } catch {
    return null;
  }
}
const itemsOf = (m: FramingModel, id: string) => m.items.filter((i) => i.group === id);
export function poseOf(model: FramingModel, { id, made }: { readonly id?: string; readonly made: Made }): Pose {
  if (made.by === 'terrace') {
    const base = isOnSomething(made) ? baseOf(model, made) : null;
    return deckPlace(model, finder(model), base, made.with as unknown as TerraceChoice, id ?? '').spec.pose;
  }
  const { origin, place } = made.with as { readonly origin?: Vec3; readonly place?: PlacedAs };
  return made.by === 'roof' ? standingOn(baseOf(model, made).standing, place) : poseAt(origin!, place);
}
/** How many things of a group were changed, added or taken away by hand since it was made. */
export function changedByHand(model: FramingModel, id: string): number {
  const group = model.groups.find((g): g is MadeGroup => g.id === id && !!g.made);
  const made = group && asChosen(model, group);
  return made ? countOf(byHand(made.items, itemsOf(model, id))) : 0;
}

/** What came in place of a group, with what had been changed by hand in that. */
export function editsKept(before: FramingModel, group: Group, model: FramingModel, id: string): { model: FramingModel; lost: number } {
  const next = model.groups.find((g): g is MadeGroup => g.id === id && !!g.made);
  const made = next && group.made ? asChosen(before, group as MadeGroup) : null;
  const changes = made && byHand(made.items, itemsOf(before, group.id));
  if (!next || !changes || !countOf(changes)) return { model, lost: 0 };
  const { items, lost } = withByHand(changes, made, { items: itemsOf(model, id), pose: poseOf(model, next) }, finder(model));
  return { model: { ...model, items: [...model.items.filter((i) => i.group !== id), ...items] }, lost };
}
/** A group made again by these choices. */
export const redoneWith = (model: FramingModel, group: Group & { readonly made: Made }, choices: Made['with']): FramingModel =>
  remade(model, { ...group, made: { ...group.made, with: choices } }).model;
/** What stands on something that a script made again, or under it, follows it if it is not part of that itself. */
export function followed(before: FramingModel, now: FramingModel, recipe: Recipe): FramingModel {
  const own = new Set(recipe.made.groups.map((g) => g.id));
  const keys = new Set([...own, ...piecesOf(now, recipe).map((i) => i.id)]);
  return now.groups.reduce((model, g) => {
    if (own.has(g.id) || !g.made || !isOnSomething(g.made) || !keys.has(String(g.made.with.on))) return model;
    return withChanges(remade(model, g as MadeGroup), before).model;
  }, now);
}

/**
 * Terraces framed anew where something came into their place, left it or was changed there, in the
 * sizes they have; one that cannot be framed any more stays as it was.
 */
export function reframed(before: FramingModel, now: FramingModel): FramingModel {
  const isTerrace = (g: Group): g is MadeGroup => g.made?.by === 'terrace';
  if (!now.groups.some(isTerrace) || (before.items === now.items && before.groups === now.groups)) return now;
  const [was, is] = [new Set(before.items), new Set(now.items)];
  const changed = [...before.items.filter((i) => !is.has(i)), ...now.items.filter((i) => !was.has(i))];
  return now.groups.filter(isTerrace).reduce((model, group) => {
    const old = before.groups.find((g) => g.id === group.id)?.made;
    if (!old) return model;
    const isMoved = [old, group.made].map(({ with: { place, origin } }) => JSON.stringify([place, origin]));
    const others = changed.filter((i) => i.group !== group.id);
    if (isMoved[0] === isMoved[1] && !areNear(model, itemsOf(model, group.id), others)) return model;
    const { on: _, ...choice } = group.made.with;
    try {
      const base = isOnSomething(group.made) ? baseOf(model, group.made) : null;
      const next = withChanges(buildTerrace(model, choice, group, base), before).model;
      const same = JSON.stringify(itemsOf(next, group.id)) === JSON.stringify(itemsOf(model, group.id));
      return same ? model : next;
    } catch (e) {
      if (e instanceof ScriptError) return model;
      throw e;
    }
  }, now);
}
const NEAR = 1500; // mm: over a deck and beside it, where its railing and stairs are
/** Whether any of these is where something stands, or right beside it. */
function areNear(model: FramingModel, own: readonly Item[], others: readonly Item[]): boolean {
  const find = finder(model);
  const box = boundsOf(own.flatMap((i) => [...itemPoints(i, find)]));
  if (!box) return false;
  const { min, max } = box;
  return others.some((i) => {
    const b = boundsOf(itemPoints(i, find));
    return b && (['x', 'y', 'z'] as const).every((k) => b.min[k] < max[k] + NEAR && b.max[k] > min[k] - NEAR);
  });
}

/** What was made again, one thing or a house with all that goes with it, with what had been changed by hand in each. */
function withChanges(built: Built, before: FramingModel): Built {
  const was = new Set(before.items);
  let [{ model }, all] = [built, 0];
  for (const group of before.groups) {
    const now = itemsOf(model, group.id);
    if (!group.made || !now.length || now.some((i) => was.has(i))) continue;
    const kept = editsKept(before, group, model, group.id);
    model = kept.model;
    all += kept.lost;
  }
  return { model, notes: all ? [...built.notes, { code: 'byHand', value: all }] : built.notes };
}
const BUILDERS = { house: buildHouse, piles: buildPiles, loop: buildLoop };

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
      return done(p, wantsFit(below) ? fitted(built, base.key) : built, group, design.design, said && [said as Json]);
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
      return done(p, design.choice.fit ? fitted(built, group) : built, group, design.design, args && [args as Json]);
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
      const base = under === undefined ? null : baseNamed(model, under);
      // usual ones stand on their own, as they did before any were worked out, unless the house says where they go
      const isFor = base && (sizes.safety !== null || !!base.footprint.piles);
      const usual = { ...plainChoice(usualPiles(model, finder(model), base)), ...(isFor && { under: base.key }) };
      const group = `piles-${id()}`;
      const design = solved(model, 'piles', chosen(model, 'piles', usual, auto.said), auto, base ? { base } : {});
      const built = buildPiles(model, design.choice, { id: group, name: textOf(name, 'name', 'Piles') });
      const args = settled(options, auto, design);
      return done(p, built, group, design.design, args && [args as Json]);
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
      const { model, base } = around == null ? { model: p.model, base: null } : deckBase(p.model, around, id);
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
      return done(p, built, group, design.design, args && [args as Json]);
    },
  },
  remake: {
    says: 'makes a roof, a house, piles, a terrace or a loop again with something different; the rest stays as it was chosen, and a roof follows its house. `warm: true` gives a bare house all of its layers. Sizes that were worked out are worked out again, and one that is said now stays; "auto" in place of a size works that one out. `safety: 1.5` works out all that nobody has said so that it is half as strong again as the code asks, `safety: null` leaves the sizes as they are from now on. What was changed in it by hand is done again to the pieces that come in place of those; `edits: "drop"` leaves that behind',
    takes: 'name or id, { what is different, as for roof, house, piles, terrace or loop }',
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
      const built = remade(p.model, turned, auto);
      const args = settled(options, auto, built.solved);
      // boards under rafters are as thick as the house below wants them
      const below = made.by === 'roof' ? p.model.groups.find((g) => g.id === made.with.on) : undefined;
      const all = below && wantsFit(below) ? fitted(built, below.id) : built;
      return done(p, edits === 'drop' ? all : withChanges(all, p.model), group.id, built.solved.design, args && [what!, args as Json]);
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
