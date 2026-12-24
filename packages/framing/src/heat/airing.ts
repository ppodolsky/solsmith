import { inches } from '@buildkit/geometry/units';
import {
  airWants,
  ductSpeed,
  PRACTICE,
  RECUPERATORS,
  usualRecuperator,
  type Recuperator,
  type RecuperatorKind,
  recoveryWant,
  type AirWant,
  type CodeId,
  type Ref,
  type Weather,
} from '@buildkit/norms';
import {
  airHeat,
  below,
  carbonDioxide,
  ductFor,
  ductLoss,
  exchange,
  fanPower,
  insideVapour,
  saturation,
  spreadOf,
  stackFlow,
} from '@buildkit/physics';
import { DAYS, HEATED } from './months';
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
  /** Relative humidity the rooms come to in the coldest month, 0–1, by who lives in them. */
  readonly humidity: number;
  /** The recuperator that is there, by its own numbers; null where no month is cold. And every kind beside it. */
  readonly winter: Winter | null;
  readonly kinds: readonly Winter[];
  /** kWh for fans and the heater against ice, month by month. */
  readonly electricity: readonly number[];
  /** K by which the air is warmed by that heater, on average over a month. */
  readonly warmed: readonly number[];
  /** ppm with everybody at home. */
  readonly carbon: number;
  readonly outlets: readonly Outlet[];
  readonly trunk: number;
  /** For air that rises by itself: how high the duct is taken for, m, and how much it moves at 5 °C and at 20 °C. */
  readonly stack: { readonly height: number; readonly duct: number; readonly count: number; readonly cool: number; readonly mild: number } | null; // prettier-ignore
  /** What the code asks of the recuperator here. */
  readonly recovery: { readonly least: number; readonly isDue: boolean; readonly ok: boolean; readonly ref: Ref } | null;
}

/** What a recuperator does over the months with heating, kWh. */
export interface Winter {
  readonly kind: RecuperatorKind;
  readonly back: number;
  readonly gives: number;
  readonly heater: number;
  readonly fans: number;
  /** Share of the heat of the air that is saved, after what ice takes away and with the fans paid for. */
  readonly net: number;
  /** kWh of heat for each of electricity. */
  readonly factor: number;
  readonly humidity: number;
}

/** Sizes round ducts are made in, mm: whole inches in North America. */
const DUCTS = [100, 125, 160, 200, 250, 315];
const DUCTS_NA = [4, 5, 6, 7, 8, 10, 12].map(inches);
const ductsOf = (code: CodeId): readonly number[] => (code === 'us' || code === 'ca' ? DUCTS_NA : DUCTS);
const size = (code: CodeId, flow: number, speed: number): number => {
  const d = ductFor(flow, speed);
  const sold = ductsOf(code);
  return sold.find((x) => x >= d - 1) ?? sold.at(-1)!;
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
  const unit = plan.air === 'recuperator' ? recuperatorOf(plan) : null;
  const back = unit?.back ?? 0;
  const leaks = plan.leak * house.volume * PRACTICE.leak.value;
  const ice = unit?.ice ?? null;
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
    o.count ? [{ ...o, way, duct: size(code, o.flow, ductSpeed.branch) }] : [];
  const months = w.monthly.map((t, m) => ({ t, hours: DAYS[m]! * 24 }));
  const coldest = w.monthly.indexOf(Math.min(...w.monthly));
  const spread = spreadOf(w.monthly[coldest]!, w.design);
  const warmed = months.map(({ t }) => (ice === null ? 0 : below(ice, t, spread)));
  const humidity = (moisture: number) =>
    Math.min(
      1,
      insideVapour(w.vapour[coldest]!, plan.people * PRACTICE.vapour.value, always * (1 - moisture) + leaks, house.inside) /
        saturation(house.inside),
    );
  const winterOf = (kind: RecuperatorKind, r: Recuperator): Winter => {
    const heated = months.filter(({ t }) => t < HEATED);
    const sum = (of: (x: { t: number; hours: number }) => number) => heated.reduce((s, x) => s + (of(x) * x.hours) / 1000, 0);
    const heater = sum(({ t }) => airHeat(always) * below(r.ice, t, spread));
    const gives = r.back * (sum(({ t }) => airHeat(always) * (house.inside - t)) - heater);
    const fans = sum(() => always * r.power);
    const lost = sum(({ t }) => airHeat(always) * (house.inside - t));
    return {
      kind,
      back: r.back,
      gives,
      heater,
      fans,
      net: lost ? (gives - fans) / lost : 0,
      factor: fans + heater ? (gives + heater) / (fans + heater) : 0,
      humidity: humidity(r.moisture),
    };
  };
  const trunk = size(code, boost, ductSpeed.trunk);
  const natural = isDucted ? null : stackOf(ductsOf(code), wet, plan, house);
  const fans = !isDucted ? 0 : unit ? always * unit.power : fanPower(always, ductLoss(always, trunk, RUN) + 50);
  const kinds = RECUPERATORS.map((k) => winterOf(k, unit && k === plan.recuperator ? unit : usualRecuperator(k)));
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
    fans,
    humidity: humidity(unit?.moisture ?? 0),
    winter: unit && w.monthly.some((t) => t < HEATED) ? kinds.find((k) => k.kind === plan.recuperator)! : null,
    kinds,
    electricity: months.map(({ hours }, m) => ((fans + airHeat(always) * warmed[m]!) * hours) / 1000),
    warmed,
    carbon: carbonDioxide(plan.people, always),
    outlets: [...(plan.air === 'recuperator' ? ins.flatMap(row('in')) : []), ...outs.flatMap(row('out'))],
    trunk,
    stack: natural,
    recovery: need && plan.air === 'recuperator' ? { ...need, ok: back >= need.least } : need && { ...need, ok: !need.isDue },
  };
}

/** Of the kind that is chosen, with what its data sheet says. */
export function recuperatorOf(plan: Pick<HeatPlan, 'recuperator' | 'back' | 'power'>): Recuperator {
  const usual = usualRecuperator(plan.recuperator);
  return { ...usual, back: plan.back ?? usual.back, power: plan.power ?? usual.power };
}

/** Ducts that need no fan: one for the kitchen and one for each bath and toilet, wide enough together at 5 °C. */
function stackOf(
  sold: readonly number[],
  wet: number,
  plan: HeatPlan,
  house: { readonly inside: number; readonly rise: number },
): Airing['stack'] {
  const count = 1 + plan.baths + plan.toilets;
  const move = (d: number, t: number) => count * stackFlow(d, house.rise, house.inside, t);
  const duct = sold.find((d) => move(d, COOL) >= wet) ?? sold.at(-1)!;
  return { height: house.rise, duct, count, cool: move(duct, COOL), mild: move(duct, MILD) };
}
