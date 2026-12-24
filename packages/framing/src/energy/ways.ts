import type { RecuperatorKind } from '@buildkit/norms';
import { FRAMES } from '@buildkit/physics';
import { command, type Command, type Json } from '@buildkit/script';
import { boardsFor } from '../generate/pies';
import { roundLength } from '../generate/round';
import type { Coat } from '../generate/coats';
import type { HouseSpec } from '../generate/walls';
import { isBoard, withBoards } from '../heat/fit';
import { loopOf, type HeatReport } from '../heat/report';
import { isFree, type Material, type UnitMaterial } from '../materials/materials';
import { presetOf } from '../materials/presets';
import type { FramingModel, Group, HeatSource, Made } from '../model/model';
import { offered } from '../model/swap';
import { warmerOf, type Warmer } from './report';

/** What could be made better about a house, a step at a time: each a few commands, and nothing is worked out here. */

/** What a way changes, in words that a page can say. */
export type Change =
  | { readonly part: 'wall' | 'roof' | 'ceiling' | 'floor' | 'slab'; /** mm of insulation more. */ readonly more: number }
  | { readonly part: 'window' | 'door'; readonly material: string }
  | { readonly part: 'leaks'; /** Changes of air an hour at 50 Pa. */ readonly leak: number }
  | { readonly part: 'air'; readonly recuperator: RecuperatorKind }
  | { readonly part: 'source'; readonly source: Warmer };
export interface Way {
  /** The same for the next step of the same thing. */
  readonly key: string;
  readonly change: Change;
  readonly commands: readonly Command[];
}

type Find = (id: string) => Material | undefined;
type MadeGroup = Group & { readonly made: Made };

/** mm of insulation more at least: less is not worth the work. */
const STEP = 40;
const POUR = 50;
const MOST_LAYERS = 6;
/** How tight houses are made, changes of air an hour at 50 Pa: from usual ones to passive houses. */
const TIGHT = [3, 1.5, 1, 0.6];
const SOURCES: readonly HeatSource[] = ['electric', 'air', 'gas', 'pellets', 'district'];

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Json;
/** Makes something again in the sizes it has: they are worked out once it is decided. */
function again({ id, made }: MadeGroup, choice: object): Command {
  const { auto, fit } = made.with;
  return command('remake', id, json({ ...(fit === true && { fit: false }), ...choice, ...(auto !== undefined && { auto }) }));
}
const thickness = (find: Find, coats: readonly Coat[]): number =>
  coats.filter(isBoard(find)).reduce((s, c) => s + (find(c.material!) as { thickness: number }).thickness, 0);

export function waysOf(model: FramingModel, r: HeatReport, find: Find): readonly Way[] {
  const house = model.groups.find((g): g is MadeGroup => g.id === r.house && !!g.made)!;
  return [...layerWays(model, r, house, find), ...unitWays(model, r, house), ...airWays(r), ...sourceWays(model, r)];
}

type Layered = Extract<Change, { readonly more: number }>['part'];
/** Every surface with more on it, of what it has already. */
function layerWays(model: FramingModel, r: HeatReport, house: MadeGroup, find: Find): readonly Way[] {
  const spec = house.made.with as unknown as HouseSpec;
  const materials = offered(model);
  const { shell, units } = presetOf(model.preset);
  const pour = roundLength(POUR, units);
  const way = (part: Layered, more: number, ...commands: Command[]): Way => ({ key: part, change: { part, more }, commands });
  /** With the next thicker boards in place of those that are there. */
  const boards = (part: Layered, coats: readonly Coat[] = [], fallback: string, put: (c: readonly Coat[]) => Command[]): Way[] => {
    const have = thickness(find, coats);
    const next = boardsFor(materials, find(coats.find(isBoard(find))?.material ?? fallback), have + STEP);
    const more = thickness(find, next) - have;
    return more > 1 ? [way(part, more, ...put(withBoards(find, coats, next)))] : [];
  };
  const roof = model.groups.find((g): g is MadeGroup => g.made?.by === 'roof' && g.made.with.on === house.id);
  // boards of a roof follow what the code asks of the house until that is left
  const free = house.made.with.fit === true ? [again(house, {})] : [];
  const of: Readonly<Record<Layered, () => readonly Way[]>> = {
    wall: () => boards('wall', spec.outside, shell.firm, (outside) => [again(house, { outside })]),
    floor: () => boards('floor', spec.under, shell.firm, (under) => [again(house, { under })]),
    roof: () =>
      roof
        ? boards('roof', roof.made.with.inside as readonly Coat[] | undefined, shell.thin, (inside) => [...free, again(roof, { inside })])
        : [],
    ceiling: () => (spec.ceiling ? [way('ceiling', pour, again(house, { ceiling: poured(spec.ceiling, shell.loose, pour, find) }))] : []),
    slab: () => {
      const foam = spec.base && find(spec.base.foam);
      if (!spec.base || foam?.kind !== 'slab' || spec.base.foamLayers >= MOST_LAYERS) return [];
      return [way('slab', foam.thickness, again(house, { base: { ...spec.base, foamLayers: spec.base.foamLayers + 1 } }))];
    },
  };
  return (Object.keys(of) as Layered[]).filter((k) => r.faces.some((f) => f.face.kind === k)).flatMap((k) => of[k]());
}
/** A ceiling with more poured over it. */
function poured(ceiling: NonNullable<HouseSpec['ceiling']>, loose: string, more: number, find: Find): NonNullable<HouseSpec['ceiling']> {
  const { above } = ceiling;
  const at = above.findIndex((c) => c.material !== null && isFree(find(c.material)));
  const next = { material: above[at]?.material ?? loose, thickness: (above[at]?.thickness ?? 0) + more };
  return { ...ceiling, above: at === -1 ? [next, ...above] : above.map((c, i) => (i === at ? next : c)) };
}

/** The next better windows and doors, of the same frame when there are such. */
function unitWays(model: FramingModel, r: HeatReport, house: MadeGroup): readonly Way[] {
  return (['window', 'door'] as const).flatMap((part) => {
    const now = r.units.filter((x) => x.unit.kind === part).sort((a, b) => b.unit.material.u - a.unit.material.u)[0]?.unit.material;
    if (!now) return [];
    const frame = (m: UnitMaterial) => m.build && FRAMES[m.build.frame].value.of;
    const better = offered(model)
      .filter((m): m is UnitMaterial => m.kind === 'unit' && m.opening === part && m.u < now.u - 0.01)
      .sort((a, b) => Number(frame(b) === frame(now)) - Number(frame(a) === frame(now)) || b.u - a.u)[0];
    return better ? [{ key: part, change: { part, material: better.id }, commands: [again(house, { [part]: better.id })] }] : [];
  });
}

function airWays({ plan }: HeatReport): readonly Way[] {
  const leak = TIGHT.find((x) => x < plan.leak - 0.01);
  const recuperator = 'counter';
  return [
    ...(leak === undefined ? [] : [{ key: 'leaks', change: { part: 'leaks', leak } as const, commands: [command('warmth', { leak })] }]),
    ...(plan.air === 'recuperator'
      ? []
      : [
          { key: 'air', change: { part: 'air', recuperator } as const, commands: [command('warmth', { air: 'recuperator', recuperator })] },
        ]),
  ];
}

function sourceWays(model: FramingModel, r: HeatReport): readonly Way[] {
  const now = warmerOf(model, r);
  const hasLoop = !!loopOf(model);
  const way = (source: Warmer, ...commands: Command[]): Way => ({ key: `source-${source}`, change: { part: 'source', source }, commands });
  // the loop is what the house goes by when nothing else is said
  const free = model.energy?.source ? [command('energy', { source: null })] : [];
  return [
    ...SOURCES.filter((s) => s !== now).map((s) => way(s, command('energy', { source: s }))),
    ...(now === 'ground' ? [] : [way('ground', ...(hasLoop ? [] : [command('loop', { kind: 'holes' })]), ...free)]),
  ];
}
