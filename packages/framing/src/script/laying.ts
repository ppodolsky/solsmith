import type { Json } from '@buildkit/script';
import { airedBases } from '../air/report';
import { usualDucts } from '../air/propose';
import { AIR_WAYS, type AirWay, type FramingModel, type Made } from '../model/model';
import { heatPlanOf } from '../heat/report';
import { DUCT_ROUTES, type DuctSpec } from '../generate/ducts';
import { checked, finder, oneOf, type Given } from './read';

/** What ducts are when nobody says, and what a change of them brings along. */

/** The way a house is aired is one choice, whether it is said of the house or of its ducts. */
export function airedAs(model: FramingModel, key: string, kind: Json | undefined): FramingModel {
  if (kind === undefined || !model.groups.some((g) => g.id === key)) return model;
  const air: AirWay = oneOf(kind, AIR_WAYS, 'kind');
  const plan = heatPlanOf(model);
  return plan.air === air ? model : { ...model, heat: { ...plan, air } };
}

/** Grilles under the floor have nothing to do with the air in the rooms: they stay whatever comes there. */
export const underFloor = (spec: Pick<DuctSpec, 'vents'>) => spec.vents.filter((v) => v.up < 0);

/** Outlets and vents for another way of airing, or none when it stays the same. */
export function laidAnew(model: FramingModel, { with: old }: Made, said: Given): Given {
  if (said.kind === undefined || said.kind === old.kind || said.outlets !== undefined) return {};
  const base = airedBases(model).find((b) => b.key === old.on);
  if (!base) return {};
  const route = said.route === undefined ? undefined : oneOf(said.route, DUCT_ROUTES, 'route');
  const { outlets, vents } = checked(() => usualDucts(model, base, finder(model), { ...(route && { route }) }));
  return JSON.parse(JSON.stringify({ outlets, vents: [...vents, ...underFloor(old as unknown as DuctSpec)] })) as Given;
}
