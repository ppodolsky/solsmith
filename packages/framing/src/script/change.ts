import { DoneWith, ScriptError, type Json } from '@buildkit/script';
import { carried, mirrorOf, MIRRORS, withAll } from '../generate/carry';
import { copyItems, lowestCorner, splitMember, spreadItems, withClamps, withLength, type Spread } from '../model/edit';
import { turnBy } from '../materials/parts';
import { facingAbout, moving, type Pose } from '../model/pose';
import { readItem } from '../file/file';
import type { FramingModel, Item } from '../model/model';
import { piecesOf } from '../model/recipes';
import { checked, finder, idsOf, materialIn, numberOf, oneOf, optionsOf, pointIn, some, type Given } from './read';
import { change, prune, withRecipes, type Project, type Verbs } from './state';

/** Verbs that change what stands on the site. */

/** Fields `set` can change, by what the thing is. */
const FIELDS: Readonly<Record<Item['kind'], readonly string[]>> = {
  member: ['material', 'role', 'from', 'to', 'length', 'roll', 'cutStart', 'cutEnd', 'cap'],
  panel: ['material', 'role', 'points', 'holes', 'countsAs', 'usedAs'],
  box: ['name', 'at', 'size'],
  part: ['at', 'turn', 'length', 'd', 'd2', 'flow', 'down'],
};
const RAW: Readonly<Record<string, string>> = { from: 'start', to: 'end', countsAs: 'is', usedAs: 'use' };

function withFields(m: FramingModel, i: Item, o: Given): Item {
  const own = FIELDS[i.kind];
  const raw: Record<string, unknown> = { ...i };
  for (const [k, v] of Object.entries(o)) {
    if (!own.includes(k)) continue;
    if (k === 'length' && i.kind === 'member') continue;
    if (k === 'at') raw[i.kind === 'box' ? 'origin' : 'at'] = pointIn(v, k);
    else if (k === 'from' || k === 'to' || k === 'size') raw[RAW[k] ?? k] = pointIn(v, k);
    else if (k === 'points') raw.points = (v as readonly Json[]).map((p) => pointIn(p, k));
    else if (k === 'holes') raw.holes = (v as readonly (readonly Json[])[]).map((h) => h.map((p) => pointIn(p, k)));
    else if (k === 'material') raw.material = materialIn(m, v);
    else raw[RAW[k] ?? k] = v ?? undefined;
  }
  const next = checked(() => readItem(raw));
  return next.kind === 'member' && o.length !== undefined ? withLength(next, numberOf(o.length, 'length')) : next;
}

/** Before version 9 a roof stayed where it was; the commands of that time say so. */
const isLoose = (how: Json | undefined): boolean => optionsOf(how, ['loose']).loose === true;
function carry(p: Project, ids: ReadonlySet<string>, move: Pose, loose = false): Project {
  const all = loose ? withClamps(p.model, ids) : withAll(p.model, ids);
  return change(p, carried(p.model, all, move, finder(p.model), loose));
}

export const CHANGE = {
  move: {
    says: 'moves things by so much, mm; a roof and piles go with the house or container they were made for',
    takes: 'what, [x, y, z]',
    example: 'move("Roof", [0, 0, 100])',
    run: (p, [what, by, how]) => carry(p, idsOf(some(p.model, what)), moving(pointIn(by, 'how far')), isLoose(how)),
  },
  copy: {
    says: 'copies things, each copy so many mm further than the last; gives the ids of the copies',
    takes: 'what, [x, y, z], times?',
    example: 'copy("beam", [0, 600, 0], 3)',
    run: (p, [what, by, times], id) => {
      const n = numberOf(times, 'how many', 1);
      if (!Number.isInteger(n) || n < 1 || n > 500) throw new ScriptError('the number of copies is a whole number up to 500');
      const c = copyItems(p.model, withClamps(p.model, idsOf(some(p.model, what))), pointIn(by, 'how far'), n, id);
      const all = { ...p.model, items: [...p.model.items, ...c.items], groups: [...p.model.groups, ...c.groups] };
      const model = withRecipes(all, [...(p.model.recipes ?? []), ...c.recipes]);
      return new DoneWith({ ...p, model: prune(model) }, c.items.map((i) => i.id)); // prettier-ignore
    },
  },
  spread: {
    says: 'gives every row of like sticks another number of them, evenly between its first and its last: `times: 2` doubles them. Change what is on them after that',
    takes: 'what, { count } | { times } | { step }',
    example: 'spread("rafter", { times: 2 })',
    run: (p, [what, how], id) => {
      const o = optionsOf(how, ['count', 'times', 'step']);
      const [key] = Object.keys(o);
      if (!key || Object.keys(o).length !== 1 || !(numberOf(o[key], key) > 0))
        throw new ScriptError('say one of { count }, { times }, { step }');
      const items = spreadItems(p.model.items, idsOf(some(p.model, what)), o as unknown as Spread, id);
      if (!items) throw new ScriptError('there is no row of like sticks side by side: use copy');
      if (items.length > 20_000) throw new ScriptError('that makes too many');
      return change(p, { items });
    },
  },
  turn: {
    says: 'turns things by quarter turns anticlockwise, about their lower corner or a point',
    takes: 'what, times?, about?: [x, y]',
    example: 'turn("House")',
    run: (p, [what, times, about, how]) => {
      const picked = some(p.model, what);
      const pivot = about == null ? lowestCorner(picked, finder(p.model)) : pointIn(about, 'about');
      const turn = turnBy(0, numberOf(times, 'quarter turns', 1));
      return pivot && turn ? carry(p, idsOf(picked), facingAbout(pivot, { mirror: false, turn }), isLoose(how)) : p;
    },
  },
  mirror: {
    says: 'mirrors things in their middle: their front and back change places, or left and right. A house, a container and what is on it go by their own front; a roof by itself comes to the other side of what it is on',
    takes: 'what, "frontBack" | "leftRight"',
    example: 'mirror("Roof", "frontBack")',
    run: (p, [what, way = 'frontBack']) => {
      const ids = idsOf(some(p.model, what));
      const mirror = mirrorOf(p.model, ids, oneOf(way, MIRRORS, 'the mirror'), finder(p.model));
      return mirror ? carry(p, ids, mirror) : p;
    },
  },
  set: {
    says: 'changes things. Sticks: material, role, from, to, length, roll, cutStart, cutEnd, cap. Surfaces: material, role, points, countsAs, usedAs. Containers: name, at, size. Lengths in mm, angles in degrees. null puts back what is usual',
    takes: 'what, { … }',
    example: 'set("rafter", { material: "50x200" })',
    run: (p, [what, given]) => {
      const o = optionsOf(given, [...new Set(Object.values(FIELDS).flat())]);
      const ids = idsOf(some(p.model, what));
      if (!p.model.items.some((i) => ids.has(i.id) && Object.keys(o).some((k) => FIELDS[i.kind].includes(k))))
        throw new ScriptError('none of these can be changed in such things');
      return change(p, { items: p.model.items.map((i) => (ids.has(i.id) ? withFields(p.model, i, o) : i)) });
    },
  },
  split: {
    says: 'cuts sticks in two, in the middle or at a part of their length',
    takes: 'what, at?: 0…1',
    example: 'split("ridge", 0.5)',
    run: (p, [what, part], id) => {
      const ids = idsOf(some(p.model, what));
      const t = numberOf(part, 'where', 0.5);
      if (!(t > 0 && t < 1)) throw new ScriptError('where to cut is between 0 and 1');
      return change(p, { items: p.model.items.flatMap((i) => (ids.has(i.id) && i.kind === 'member' ? splitMember(i, t, id) : [i])) });
    },
  },
  flip: {
    says: 'turns surfaces to face the other way',
    takes: 'what',
    example: 'flip("covering")',
    run: (p, [what]) => {
      const ids = idsOf(some(p.model, what));
      return change(p, {
        items: p.model.items.map((i) => (ids.has(i.id) && i.kind === 'panel' ? { ...i, points: [...i.points].reverse() } : i)),
      });
    },
  },
  ungroup: {
    says: 'lets things made together be on their own',
    takes: 'what',
    example: 'ungroup("Roof")',
    run: (p, [what]) => {
      const ids = idsOf(some(p.model, what));
      const recipes = p.model.recipes?.filter((r) => !piecesOf(p.model, r).some((i) => i.group && ids.has(i.id)));
      const items = p.model.items.map((i) => (ids.has(i.id) ? { ...i, group: undefined } : i));
      return { ...p, model: prune(withRecipes({ ...p.model, items }, recipes)) };
    },
  },
  remove: {
    says: 'takes things away; a container goes with the clamps in its corner fittings, here and in move, copy, turn and mirror',
    takes: 'what',
    example: 'remove("batten")',
    run: (p, [what]) => {
      const ids = withClamps(p.model, idsOf(some(p.model, what)));
      return change(p, { items: p.model.items.filter((i) => !ids.has(i.id)) });
    },
  },
} as const satisfies Verbs;
