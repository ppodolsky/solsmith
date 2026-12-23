import {
  airWants,
  ductSpeed,
  iceBelow,
  PRACTICE,
  RECOVERY,
  recoveryWant,
  type AirWant,
  type CodeId,
  type Ref,
  type Weather,
} from '@buildkit/norms';
import { airHeat, carbonDioxide, ductFor, ductLoss, exchange, fanPower, stackFlow } from '@buildkit/physics';
import type { HeatPlan } from '../model/model';

/** Air of a house: how much, through what, and what it costs. m³/h, W, mm. */
export interface Outlet {
  readonly room: 'kitchen' | 'bath' | 'toilet' | 'bedroom' | 'living';
  readonly way: 'in' | 'out';
  readonly count: number;
  /** For each. */
  readonly flow: number;
  /** Round duct, mm. */
  readonly duct: number;
}
export interface Airing {
  readonly want: AirWant;
  /** All day long; and with the kitchen and the baths in use. */
  readonly always: number;
  readonly boost: number;
  /** Times an hour all the air is changed. */
  readonly changes: number;
  /** Through cracks. */
  readonly leaks: number;
  /** W/K it takes, the recuperator counted. */
  readonly perKelvin: number;
  /** W on the coldest day, what keeps ice out of the recuperator counted. */
  readonly peak: number;
  readonly preheat: number;
  /** Share given back. */
  readonly back: number;
  /** °C of the air that comes out of the recuperator on that day. */
  readonly supply: number | null;
  /** Under this outside it needs the heater before it. */
  readonly ice: number | null;
  readonly fans: number;
  /** ppm with everybody at home. */
  readonly carbon: number;
  readonly outlets: readonly Outlet[];
  readonly trunk: number;
  /** For air that rises by itself: how high the duct is taken for, m, and how much it moves at 5 °C and at 20 °C. */
  readonly stack: { readonly height: number; readonly duct: number; readonly count: number; readonly cool: number; readonly mild: number } | null; // prettier-ignore
  /** What the code asks of the recuperator here. */
  readonly recovery: { readonly least: number; readonly isDue: boolean; readonly ok: boolean; readonly ref: Ref } | null;
}

/** Sizes round ducts are made in. */
const DUCTS = [100, 125, 160, 200, 250, 315];
const size = (flow: number, speed: number): number => {
  const d = ductFor(flow, speed);
  return DUCTS.find((x) => x >= d - 1) ?? DUCTS.at(-1)!;
};
const RUN = 15; // m of duct to the furthest room
const COOL = 5; // °C: codes size ducts without fans for this
const MILD = 15;

export function airingOf(
  code: CodeId,
  w: Weather,
  plan: HeatPlan,
  house: { readonly floor: number; readonly volume: number; readonly inside: number; readonly rise: number },
): Airing {
  const isDucted = plan.air !== 'natural';
  const want = airWants(code, w, {
    area: house.floor,
    volume: house.volume,
    people: plan.people,
    bedrooms: plan.bedrooms,
    baths: plan.baths,
    toilets: plan.toilets,
    balanced: plan.air === 'recuperator',
  });
  const wet = want.kitchen + plan.baths * want.bath + plan.toilets * want.toilet;
  const { always } = want;
  const boost = Math.max(always, wet);
  const back = plan.air === 'recuperator' ? plan.back : 0;
  const leaks = plan.leak * house.volume * PRACTICE.leak.value;
  const ice = back ? iceBelow(plan.moist) : null;
  const cold = exchange(always, back, house.inside, w.design, ice ?? -100);
  const need = recoveryWant(code, w);

  const outs = [
    { room: 'kitchen', count: 1, flow: want.kitchen },
    { room: 'bath', count: plan.baths, flow: want.bath },
    { room: 'toilet', count: plan.toilets, flow: want.toilet },
  ] as const;
  // fresh air goes to where people sleep and sit
  const ins = [
    { room: 'bedroom', count: plan.bedrooms, flow: boost / (plan.bedrooms + 1) },
    { room: 'living', count: 1, flow: boost / (plan.bedrooms + 1) },
  ] as const;
  const row = (way: 'in' | 'out') => (o: { room: Outlet['room']; count: number; flow: number }) =>
    o.count ? [{ ...o, way, duct: size(o.flow, ductSpeed.branch) }] : [];
  const trunk = size(boost, ductSpeed.trunk);
  const natural = isDucted ? null : stackOf(wet, plan, house);
  return {
    want,
    always,
    boost,
    changes: always / house.volume,
    leaks,
    perKelvin: airHeat(always, back) + airHeat(leaks),
    peak:
      airHeat(always, back) * (house.inside - Math.max(w.design, ice ?? -100)) + cold.preheat + airHeat(leaks) * (house.inside - w.design),
    preheat: cold.preheat,
    back,
    supply: back ? cold.supply : null,
    ice,
    fans: !isDucted ? 0 : back ? always * RECOVERY.power : fanPower(always, ductLoss(always, trunk, RUN) + 50),
    carbon: carbonDioxide(plan.people, always),
    outlets: [...(plan.air === 'recuperator' ? ins.flatMap(row('in')) : []), ...outs.flatMap(row('out'))],
    trunk,
    stack: natural,
    recovery: need && plan.air === 'recuperator' ? { ...need, ok: plan.back >= need.least } : need && { ...need, ok: !need.isDue },
  };
}

/** Ducts that need no fan: one for the kitchen and one for each bath and toilet, wide enough together at 5 °C. */
function stackOf(wet: number, plan: HeatPlan, house: { readonly inside: number; readonly rise: number }): Airing['stack'] {
  const count = 1 + plan.baths + plan.toilets;
  const move = (d: number, t: number) => count * stackFlow(d, house.rise, house.inside, t);
  const duct = DUCTS.find((d) => move(d, COOL) >= wet) ?? DUCTS.at(-1)!;
  return { height: house.rise, duct, count, cool: move(duct, COOL), mild: move(duct, MILD) };
}
