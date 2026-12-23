import { CONTAINER_TYPES } from '@buildkit/pile-field';
import { DoneWith, ScriptError, type Json } from '@buildkit/script';
import { readItem } from '../file/file';
import type { Generated } from '../generate/builder';
import { containerBox, type ContainerHeight } from '../generate/container';
import { closePiles, cornerClamps } from '../generate/fixings';
import { generatePiles, type PileFieldSpec } from '../generate/piles';
import { generateRoof } from '../generate/roof';
import {
  freeSpot,
  newBases,
  roofBases,
  roofOn,
  usualHouse,
  usualPiles,
  usualRoof,
  type RoofBase,
  type RoofChoice,
} from '../generate/start';
import { generateHouse, type HouseSpec } from '../generate/walls';
import type { FramingModel, Group, Made } from '../model/model';
import { rawItem } from '../file/world';
import { checked, finder, materialIn, numberOf, oneOf, optionsOf, pointIn, textOf, type Given } from './read';
import { change, prune, type Project, type Verbs } from './state';

/** Verbs that put something new on the site. */

const THING = ['id', 'role', 'group', 'material', 'from', 'to', 'roll', 'cutStart', 'cutEnd', 'cap', 'points', 'holes', 'countsAs', 'usedAs', 'at', 'name', 'size', 'turn', 'length']; // prettier-ignore

/** Choices about each thing that is made as a whole, and which of them are materials. */
const CHOICES: Readonly<Record<Made['by'], { readonly names: readonly string[]; readonly materials: readonly string[] }>> = {
  roof: {
    names: ['shape', 'pitch', 'raise', 'fall', 'canopySpan', 'inset', 'eaves', 'sides', 'right', 'rafter', 'rafterSpacing', 'rafterRun', 'beam', 'post', 'postSpacing', 'mountBy', 'longPost', 'piles', 'ridge', 'tie', 'counterBatten', 'batten', 'battenSpacing', 'sheathing', 'membrane', 'insulation', 'fascia', 'covering', 'ground'], // prettier-ignore
    materials: ['rafter', 'beam', 'post', 'longPost', 'ridge', 'tie', 'counterBatten', 'batten', 'sheathing', 'membrane', 'insulation', 'fascia', 'covering'], // prettier-ignore
  },
  house: {
    names: ['length', 'width', 'height', 'stud', 'studSpacing', 'plate', 'topPlates', 'header', 'openings', 'sheathing', 'insulation', 'joist', 'joistSpacing', 'subfloor', 'at'], // prettier-ignore
    materials: ['stud', 'plate', 'header', 'sheathing', 'insulation', 'joist', 'subfloor'],
  },
  piles: { names: ['material', 'length', 'cap', 'columns', 'rows', 'stepX', 'stepY', 'at'], materials: ['material'] },
};
const TAKES = {
  roof: 'shape?: "mono" | "gable" | "canopy", pitch?, raise?: how much higher than it could lie, eaves?, sides?, right?: overhang on the right when not as on the left, rafter?, rafterSpacing?, beam?, post?, postSpacing?, canopySpan?, fall?: "back" | "front", covering?, sheathing?, batten?, battenSpacing?, tie?, ridge?, piles?: { material, length, cap }, mountBy?: "top" | "posts"', // prettier-ignore
  house: 'length?, width?, height?, at?, openings?, stud?, studSpacing?, plate?, topPlates?, header?, sheathing?, insulation?, joist?, joistSpacing?, subfloor?', // prettier-ignore
  piles: 'columns?, rows?, stepX?, stepY?, at?, material?, length?, cap?',
};

type Choice = Readonly<Record<string, unknown>>;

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
    const usual = before[k];
    if (v !== null && usual != null && typeof v !== typeof usual) throw new ScriptError(`${k} has to be a ${typeof usual}`);
    return v;
  };
  const { at, ...rest } = said;
  return {
    ...before,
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
function buildPiles(model: FramingModel, choice: Choice, { id, name }: Place): Built {
  const g = checked(() => generatePiles(choice as unknown as PileFieldSpec, finder(model), id, name));
  return { model: placed(model, g, { by: 'piles', with: choice }), notes: g.notes };
}

/** What of a choice differs from the usual one: all a command has to say. */
export const difference = (usual: object, choice: object): Choice =>
  Object.fromEntries(Object.entries(choice).filter(([k, v]) => JSON.stringify((usual as Choice)[k]) !== JSON.stringify(v)));

const plainChoice = (o: object): Choice => ({ ...o });
const done = (p: Project, { model, notes }: Built, id: string) =>
  new DoneWith<Project>({ ...p, model }, { id, notes: notes.map((n) => ({ ...n })) });

function newId(m: FramingModel, given: Json | undefined, id: () => string): string {
  if (given === undefined) return id();
  const own = textOf(given, 'id');
  if (m.items.some((i) => i.id === own)) throw new ScriptError(`there is already something with the id "${own}"`);
  return own;
}

/** The group a name or an id means, if it was made as a whole and can be made again. */
function madeGroup(m: FramingModel, what: Json | undefined): Group & { readonly made: Made } {
  const can = m.groups.filter((g): g is Group & { made: Made } => g.made !== undefined);
  const said = textOf(what, 'what to remake');
  const found = can.find((g) => g.id === said) ?? can.find((g) => g.name.toLowerCase() === said.toLowerCase());
  if (found) return found;
  throw new ScriptError(`what can be made again: ${can.map((g) => `"${g.name}"`).join(', ') || 'nothing here'}`);
}

/** Makes a group again; a roof on it follows it. */
function remade(model: FramingModel, { id, name, made }: Group & { readonly made: Made }, said: Given): Built {
  const choice = chosen(model, made.by, made.with, said);
  if (made.by === 'roof') {
    const { on, ...rest } = choice;
    const base = roofBases(model).find((b) => b.key === on);
    if (!base) throw new ScriptError('what this roof stood on is gone');
    return buildRoof(model, base, rest, { id, name });
  }
  const built = (made.by === 'house' ? buildHouse : buildPiles)(model, choice, { id, name });
  const roof = built.model.groups.find((g) => g.made?.by === 'roof' && g.made.with.on === id);
  if (!roof) return built;
  const above = remade(built.model, roof as Group & { made: Made }, {});
  return { model: above.model, notes: [...built.notes, ...above.notes] };
}

export const BUILD = {
  add: {
    says: 'adds a thing: a stick (from, to), a surface (points), or hardware (at). `role` is what it is; gives its id',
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
    says: 'puts a roof on something, in place of the one that is there; what is left out is as usual for the sizes of the project. `on`: id or name of a container or a house; "new:20-standard" adds a container; `keep` leaves the old roof',
    takes: `{ on?, ${TAKES.roof}, name?, keep? }`,
    example: 'roof({ on: "House", shape: "gable", pitch: 30 })',
    run: (p, [given], id) => {
      let { model } = p;
      const { on, name, keep, ...said } = optionsOf(given, [...CHOICES.roof.names, 'on', 'name', 'keep']);
      const spot = freeSpot(model.items, finder(model));
      const bases = roofBases(model);
      let base = on === undefined ? bases[0] : bases.find((b) => b.key === on || b.name === on);
      const fresh = newBases(spot).find((b) => b.key === on);
      if (fresh) {
        const box = containerBox(id(), fresh.type, fresh.height, spot);
        model = { ...model, items: [...model.items, box] };
        base = { ...fresh, key: box.id, name: box.name };
      }
      if (!base) {
        const can = bases.map((b) => `"${b.name}"`).join(', ');
        throw new ScriptError(`a roof can go on ${can || 'a container or a house: there is none yet'}`);
      }
      const usual = roofIdOn(base.key);
      const group = keep === true && model.groups.some((g) => g.id === usual) ? `roof-${id()}` : usual;
      const choice = chosen(model, 'roof', plainChoice(usualRoof(model, finder(model))), said);
      return done(p, buildRoof(model, base, choice, { id: group, name: textOf(name, 'name', `Roof on ${base.name}`) }), group);
    },
  },
  house: {
    says: 'adds the frame of a house; openings are { wall: "front" | "right" | "back" | "left", kind: "door" | "window", offset, width, height, sill }',
    takes: `{ ${TAKES.house}, name? }`,
    example: 'house({ length: 6000, width: 4000, height: 2500 })',
    run: (p, [given], id) => {
      const { model } = p;
      const { name, ...said } = optionsOf(given, [...CHOICES.house.names, 'name']);
      const usual = { ...usualHouse(model), origin: freeSpot(model.items, finder(model)) };
      const group = `house-${id()}`;
      return done(p, buildHouse(model, chosen(model, 'house', usual, said), { id: group, name: textOf(name, 'name', 'House') }), group);
    },
  },
  piles: {
    says: 'drives piles in rows; `at` is the head of the first. As deep as the frost and the soil of the site ask for when length is left out',
    takes: `{ ${TAKES.piles}, name? }`,
    example: 'piles({ columns: 4, rows: 2, stepX: 2000, stepY: 2400, at: [0, 0, 300] })',
    run: (p, [given], id) => {
      const { model } = p;
      const { name, ...said } = optionsOf(given, [...CHOICES.piles.names, 'name']);
      const usual = plainChoice(usualPiles(model, finder(model)));
      const group = `piles-${id()}`;
      return done(p, buildPiles(model, chosen(model, 'piles', usual, said), { id: group, name: textOf(name, 'name', 'Piles') }), group);
    },
  },
  remake: {
    says: 'makes a roof, a house or piles again with something different; the rest stays as it was chosen, and a roof follows its house. Changes made in it by hand are lost',
    takes: 'name or id, { what is different, as for roof, house or piles }',
    example: 'remake("Roof", { rafterSpacing: 400 })',
    run: (p, [what, given]) => {
      const group = madeGroup(p.model, what);
      return done(p, remade(p.model, group, optionsOf(given, CHOICES[group.made.by].names)), group.id);
    },
  },
} as const satisfies Verbs;
