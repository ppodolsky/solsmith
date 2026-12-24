import { DoneWith, ScriptError, type Json } from '@buildkit/script';
import { add, type Vec3 } from '@buildkit/geometry/vec3';
import {
  carryFootprints,
  copyItems,
  lowestCorner,
  moveItems,
  quarterTurn,
  splitMember,
  spreadItems,
  turnAbout,
  withClamps,
  withLength,
  type Spread,
} from '../model/edit';
import { readItem } from '../file/file';
import type { FramingModel, Item } from '../model/model';
import { checked, finder, idsOf, materialIn, numberOf, optionsOf, pointIn, some, type Given } from './read';
import { change, type Verbs } from './state';

/** Verbs that change what stands on the site. */

/** Fields `set` can change, by what the thing is. */
const FIELDS: Readonly<Record<Item['kind'], readonly string[]>> = {
  member: ['material', 'role', 'from', 'to', 'length', 'roll', 'cutStart', 'cutEnd', 'cap'],
  panel: ['material', 'role', 'points', 'holes', 'countsAs', 'usedAs'],
  box: ['name', 'at', 'size'],
  part: ['at', 'turn', 'length'],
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

/** Quarter turns about a point, and what is on the ground of the turned things along with them. */
function turned(m: FramingModel, ids: ReadonlySet<string>, pivot: Vec3): FramingModel {
  return { ...m, items: quarterTurn(m.items, ids, pivot), groups: carryFootprints(m, ids, turnAbout(pivot), true) };
}

export const CHANGE = {
  move: {
    says: 'moves things by so much, mm',
    takes: 'what, [x, y, z]',
    example: 'move("Roof", [0, 0, 100])',
    run: (p, [what, by]) => {
      const ids = withClamps(p.model, idsOf(some(p.model, what)));
      const v = pointIn(by, 'how far');
      return change(p, { items: moveItems(p.model.items, ids, v), groups: carryFootprints(p.model, ids, (c) => add(c, v)) });
    },
  },
  copy: {
    says: 'copies things, each copy so many mm further than the last; gives the ids of the copies',
    takes: 'what, [x, y, z], times?',
    example: 'copy("beam", [0, 600, 0], 3)',
    run: (p, [what, by, times], id) => {
      const n = numberOf(times, 'how many', 1);
      if (!Number.isInteger(n) || n < 1 || n > 500) throw new ScriptError('the number of copies is a whole number up to 500');
      const c = copyItems(p.model, withClamps(p.model, idsOf(some(p.model, what))), pointIn(by, 'how far'), n, id);
      return new DoneWith(change(p, { items: [...p.model.items, ...c.items], groups: [...p.model.groups, ...c.groups] }), c.items.map((i) => i.id)); // prettier-ignore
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
    run: (p, [what, times, about]) => {
      const picked = some(p.model, what);
      const ids = withClamps(p.model, idsOf(picked));
      const pivot = about === undefined ? lowestCorner(picked, finder(p.model)) : pointIn(about, 'about');
      const n = ((numberOf(times, 'quarter turns', 1) % 4) + 4) % 4;
      let { model } = p;
      for (let i = 0; pivot && i < n; i++) model = turned(model, ids, pivot);
      return { ...p, model };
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
      return change(p, { items: p.model.items.map((i) => (ids.has(i.id) ? { ...i, group: undefined } : i)) });
    },
  },
  remove: {
    says: 'takes things away; a container goes with the clamps in its corner fittings, here and in move, copy and turn',
    takes: 'what',
    example: 'remove("batten")',
    run: (p, [what]) => {
      const ids = withClamps(p.model, idsOf(some(p.model, what)));
      return change(p, { items: p.model.items.filter((i) => !ids.has(i.id)) });
    },
  },
} as const satisfies Verbs;
