import { baseOfMade } from '../design';
import { ScriptError, type Json } from '@buildkit/script';
import { readItem } from '../file/file';
import type { Generated } from '../generate/builder';
import { closePiles } from '../generate/fixings';
import { generatePiles, type PileFieldSpec } from '../generate/piles';
import { generateRoof } from '../generate/roof';
import { anyBase, roofBases, type Base } from '../generate/bases';
import { roofOn, takenBeside, usualPiles, type RoofChoice } from '../generate/start';
import type { Coat } from '../generate/coats';
import { terraceOf, placeTerrace, type TerraceChoice } from '../generate/terrace-choice';
import { ductRules, generateDucts } from '../generate/ducts';
import { spaceOf } from '../generate/space';
import { generateLoop, type LoopSpec } from '../generate/loop';
import { byHand, countOf, withByHand, type Stood } from '../generate/byhand';
import { poseAt, standingOn, type PlacedAs } from '../generate/place';
import type { Vec3 } from '@buildkit/geometry/vec3';
import type { Pose } from '../model/pose';
import { generateHouse, type HouseSpec } from '../generate/walls';
import { fit, isRendered } from '../heat/fit';
import { codeOf, heatOf, type HeatReport } from '../heat/report';
import { offered } from '../model/swap';
import { presetOf } from '../materials/presets';
import { boundsOf, itemPoints } from '../model/geometry';
import type { FramingModel, Group, Item, Made, Recipe } from '../model/model';
import { piecesOf } from '../model/recipes';
import { autoIn, autoOf, solved, type Auto, type Solved } from './worked';
import { chosen, type Choice } from './choices';
import { ductSpecOf } from './duct-choice';
import { checked, finder, textOf } from './read';
import { prune } from './state';

/**
 * Things that are made as a whole: roofs, houses, piles, terraces, ducts and loops. Here they are put into a
 * model, made again with other choices, and kept in step with what they stand on or go round.
 */

/** Puts what a generator made into the model, in place of the group of the same id. */
export function placed(m: FramingModel, g: Generated, made?: Made): FramingModel {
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
export interface Built {
  readonly model: FramingModel;
  readonly notes: Generated['notes'];
}
export const roofIdOn = (base: string) => `roof-${base}`;

export function buildRoof(model: FramingModel, base: Base, choice: Choice, { id, name }: Place): Built {
  const { ground, ...rest } = choice as unknown as RoofChoice & { readonly ground?: number | null };
  const g = checked(() =>
    generateRoof(roofOn(base, rest, ground, takenBeside(model, finder(model), base, rest, id)), finder(model), id, name),
  );
  // one of an earlier version is kept as it was, without what it knew nothing of
  const { pilesApart, ...others } = choice;
  const next = placed(model, g, { by: 'roof', with: { ...others, ...(pilesApart ? { pilesApart } : {}), on: base.key } });
  const close = rest.piles && closePiles(next.items, finder(next)).length > 0;
  return { model: next, notes: close ? [...g.notes, { code: 'closePiles' }] : g.notes };
}
export function buildHouse(model: FramingModel, choice: Choice, { id, name }: Place): Built {
  const g = checked(() => generateHouse(choice as unknown as HouseSpec, finder(model), id, name));
  return { model: placed(model, g, { by: 'house', with: choice }), notes: g.notes };
}
export function buildLoop(model: FramingModel, choice: Choice, { id, name }: Place): Built {
  const g = checked(() => generateLoop(choice as unknown as LoopSpec, finder(model), id, name));
  return { model: placed(model, g, { by: 'loop', with: choice }), notes: g.notes };
}

/** Ducts and vents lie in what they are made on, in its own axes. */
export function buildDucts(model: FramingModel, base: Base, choice: Choice, { id, name }: Place): Built {
  const find = finder(model);
  const spec = ductSpecOf(choice);
  const space = spaceOf(model, laidOn(base, spec.place), find);
  const g = checked(() => generateDucts(spec, space, ductRules(codeOf(model)), find, id, name));
  if (!g.items.length) throw new ScriptError('there is nothing in it: say outlets or vents');
  return { model: placed(model, g, { by: 'ducts', with: { ...choice, on: base.key } }), notes: g.notes };
}
const laidOn = (base: Base, place: PlacedAs | undefined): Base => ({
  ...base,
  standing: { ...base.standing, pose: standingOn(base.standing, place) },
});

export function buildTerrace(model: FramingModel, choice: Choice, { id, name }: Place, base: Base | null): Built {
  const g = checked(() => terraceOf(model, finder(model), base, choice as unknown as TerraceChoice, id, name));
  const next = placed(model, g, { by: 'terrace', with: { ...choice, ...(base && { on: base.key }) } });
  const close = closePiles(next.items, finder(next)).length > 0;
  return { model: next, notes: close ? [...g.notes, { code: 'closePiles' }] : g.notes };
}

export type MadeGroup = Group & { readonly made: Made };
const roofOf = (m: FramingModel, house: string): MadeGroup | undefined =>
  m.groups.find((g): g is MadeGroup => g.made?.by === 'roof' && g.made.with.on === house);

const ROUNDS = 6;
/** Makes a house over and over, each time with insulation nearer to what the code asks, until all of it holds. */
export function fitted(built: Built, id: string): Built {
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
export const wantsFit = (g: Group | undefined): boolean => g?.made?.by === 'house' && g.made.with.fit === true;
export function buildPiles(model: FramingModel, choice: Choice, { id, name }: Place): Built {
  const g = checked(() => generatePiles(choice as unknown as PileFieldSpec, finder(model), id, name));
  return { model: placed(model, g, { by: 'piles', with: choice }), notes: g.notes };
}

/** The group a name or an id means, if it was made as a whole and can be made again. */
export function madeGroup(m: FramingModel, what: Json | undefined): MadeGroup {
  const can = m.groups.filter((g): g is Group & { made: Made } => g.made !== undefined);
  const said = textOf(what, 'what to remake');
  const found = can.find((g) => g.id === said) ?? can.find((g) => g.name.toLowerCase() === said.toLowerCase());
  if (found) return found;
  throw new ScriptError(`what can be made again: ${can.map((g) => `"${g.name}"`).join(', ') || 'nothing here'}`);
}

const GONE: Readonly<Partial<Record<Made['by'], string>>> = {
  terrace: 'what this terrace went round is gone',
  ducts: 'what these ducts were in is gone',
};
/** What a roof stands on, a terrace goes round, or ducts are in. */
export function baseOf(model: FramingModel, { by, with: { on } }: Made): Base {
  const base = by === 'terrace' ? anyBase(model, finder(model), String(on)) : roofBases(model).find((b) => b.key === on);
  if (!base) throw new ScriptError(GONE[by] ?? 'what this roof stood on is gone');
  return base;
}
export const isOnSomething = ({ with: { on } }: Made) => on !== undefined;
/** Terraces round something, which go where its walls go. */
const terracesOf = (m: FramingModel, key: string): readonly MadeGroup[] =>
  m.groups.filter((g): g is MadeGroup => g.made?.by === 'terrace' && g.made.with.on === key);

/** Makes a group again; a roof on it follows it, in the sizes it has. */
export function remade(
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
  if (made.by === 'ducts') {
    const design = solved(model, 'ducts', choice, auto, { instead: id });
    return { ...buildDucts(model, baseOf(model, made), design.choice, { id, name }), solved: design };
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
  const field = (b: Base, times: number) => {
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
          ? (made.by === 'ducts' ? buildDucts : buildRoof)(model, base, choice, group)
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
    return placeTerrace(model, finder(model), base, made.with as unknown as TerraceChoice, id ?? '').spec.pose;
  }
  const { origin, place } = made.with as { readonly origin?: Vec3; readonly place?: PlacedAs };
  return made.by === 'roof' || made.by === 'ducts' ? standingOn(baseOf(model, made).standing, place) : poseAt(origin!, place);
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
export function withChanges(built: Built, before: FramingModel): Built {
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
