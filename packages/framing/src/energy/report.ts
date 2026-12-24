import {
  BOILERS,
  carbonOf,
  countryOf,
  deGrade,
  livedIn,
  PRACTICE,
  ruGrade,
  ruMost,
  ruSpends,
  usefulArea,
  usualSpends,
  type Fuel,
  type Grade,
  type Ref,
} from '@buildkit/norms';
import { airPumpFactor, waterHeat } from '@buildkit/physics';
import { flowIn } from '../heat/ground';
import type { HeatReport } from '../heat/report';
import type { FramingModel, HeatSource } from '../model/model';
import { usualTariff, type Tariff } from '../prices/energy';

/** How much energy a house takes in a year, what that costs, and how good it is by what is written in its country. */

/** What warms it: one of those that are said, or a heat pump on the loop that is drawn. */
export type Warmer = HeatSource | 'ground';
export const FUEL_OF: Readonly<Record<Warmer, Fuel>> = {
  electric: 'electricity',
  air: 'electricity',
  ground: 'electricity',
  gas: 'gas',
  pellets: 'pellets',
  district: 'district',
};

/** One fuel over a year. */
export interface Bill {
  readonly fuel: Fuel;
  readonly kWh: number;
  /** Money for a kWh; `usual` when nobody typed it, null when nobody knows it. */
  readonly price: { readonly value: number; readonly usual?: Tariff } | null;
  readonly cost: number | null;
}
interface Judged {
  /** Less is better. */
  readonly value: number;
  readonly refs: readonly Ref[];
}
/** A class where a country has one for such a house that can be counted here; else what others there take. */
export type Rating =
  | (Judged & {
      readonly kind: 'class';
      /** `ru`: % more or less than the norm; `de`: kWh brought to it for each m² of useful area. */
      readonly by: 'ru' | 'de';
      readonly letter: string;
      readonly next: Grade | null;
    })
  | (Judged & { readonly kind: 'compared'; readonly usual: number });

export interface EnergyReport {
  readonly country: string;
  readonly warmer: Warmer;
  /** Nobody said what warms it. */
  readonly isUsual: boolean;
  /** kWh of heat for every kWh it is made of, over the year. */
  readonly factor: number;
  /** kWh brought to the house in a year for each thing, and all of it for each m² of floor. */
  readonly rooms: number;
  readonly water: number;
  readonly air: number;
  readonly total: number;
  readonly perMetre: number;
  readonly bills: readonly Bill[];
  /** Null when a price is missing. */
  readonly cost: number | null;
  /** kg of CO₂. */
  readonly carbon: number;
  /** Null while something of the house is missing. */
  readonly rating: Rating | null;
}

type World = Pick<FramingModel, 'preset' | 'settings' | 'energy'>;
const sum = (all: readonly number[]) => all.reduce((s, x) => s + x, 0);

/** What a house is warmed with: as said, by its loop, or as is usual there. */
export function warmerOf({ energy }: Pick<FramingModel, 'energy'>, r: Pick<HeatReport, 'ground' | 'code' | 'weather'>): Warmer {
  if (energy?.source) return energy.source;
  if (r.ground) return 'ground';
  const usual: Readonly<Record<string, HeatSource>> = PRACTICE.warmer.value;
  return usual[countryOf(r.code, r.weather)] ?? PRACTICE.warmer.value.others;
}

/** kWh of hot water in a month for those who live there. */
const waterOf = (people: number): number => {
  const { litres, hot, cold } = PRACTICE.water.value;
  return waterHeat(litres * people, cold, hot);
};

/** kWh that a source takes for the heat of the rooms and of the hot water. */
function taken(by: Warmer, r: HeatReport): { readonly rooms: number; readonly water: number } {
  const water = waterOf(r.plan.people);
  if (by === 'air') {
    const { monthly, design } = r.weather;
    const flow = (t: number) => flowIn(t, { inside: r.inside, design }, r.plan.flow);
    return {
      rooms: sum(r.months.map(({ heating }, m) => heating / airPumpFactor(monthly[m]!, flow(monthly[m]!)))),
      water: sum(monthly.map((t) => water / airPumpFactor(t, PRACTICE.water.value.hot))),
    };
  }
  const factor = by === 'ground' ? (r.ground?.last.whole ?? 1) : by === 'gas' || by === 'pellets' ? BOILERS[by].value : 1;
  return { rooms: r.year / factor, water: (12 * water) / factor };
}

/** W/K through surfaces, windows and doors. */
const throughOf = (r: HeatReport): number => sum(r.faces.map((f) => f.u * f.face.area)) + r.peaks.units / (r.inside - r.weather.design);

function ratingOf(r: HeatReport, by: Warmer, use: { readonly rooms: number; readonly water: number; readonly air: number }): Rating | null {
  const { floor, volume, missing } = r.envelope;
  if (missing.length || !floor) return null;
  if (r.code === 'ru') {
    const spends = ruSpends(
      {
        volume,
        floor,
        lived: livedIn(floor),
        each: floor / r.plan.people,
        inside: r.inside,
        through: throughOf(r),
        always: r.air.always,
        leaks: r.air.leaks,
        back: r.air.back,
        sun: sum(r.units.map((x) => x.winter.sun)),
      },
      r.weather,
    );
    if (!spends) return null;
    const value = (spends.q / ruMost(floor) - 1) * 100;
    return { kind: 'class', by: 'ru', value, ...ruGrade(value) };
  }
  const usual = usualSpends(r.code, r.weather);
  if (usual) return { kind: 'compared', value: (use.rooms + use.water) / floor, usual: usual.value, refs: [usual.ref] };
  // classes count gas by its lower heating value
  const heat = (use.rooms + use.water) * (by === 'gas' ? BOILERS.lower.value : 1);
  const value = (heat + use.air) / usefulArea(floor);
  return { kind: 'class', by: 'de', value, ...deGrade(value) };
}

export function energyOf(model: World, r: HeatReport): EnergyReport {
  const country = countryOf(r.code, r.weather);
  const warmer = warmerOf(model, r);
  const heat = taken(warmer, r);
  const air = r.electricity.air;
  const kWh = new Map<Fuel, number>([[FUEL_OF[warmer], heat.rooms + heat.water]]);
  if (air > 0) kWh.set('electricity', (kWh.get('electricity') ?? 0) + air);
  const bills = [...kWh].map(([fuel, used]): Bill => {
    const price = priceOf(model, fuel, r);
    return { fuel, kWh: used, price, cost: price && used * price.value };
  });
  const total = heat.rooms + heat.water + air;
  const useful = r.year + 12 * waterOf(r.plan.people);
  return {
    country,
    warmer,
    isUsual: !model.energy?.source && warmer !== 'ground',
    factor: heat.rooms + heat.water > 0 ? useful / (heat.rooms + heat.water) : 1,
    ...heat,
    air,
    total,
    perMetre: total / r.envelope.floor,
    bills,
    cost: bills.some((b) => b.cost === null) ? null : sum(bills.map((b) => b.cost!)),
    carbon: sum(bills.map((b) => b.kWh * carbonOf(b.fuel, country))) / 1000,
    rating: ratingOf(r, warmer, { ...heat, air }),
  };
}

/** Money for a kWh in a project: as typed, or as is usual there. */
export function priceOf(model: World, fuel: Fuel, r: Pick<HeatReport, 'code' | 'weather'>): Bill['price'] {
  const typed = model.energy?.prices?.[fuel];
  if (typed !== undefined) return { value: typed };
  const usual = usualTariff(fuel, countryOf(r.code, r.weather), r.weather.place, model);
  return usual && { value: usual.value, usual };
}
