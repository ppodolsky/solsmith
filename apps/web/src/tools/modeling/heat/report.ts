import { useTranslation } from 'react-i18next';
import {
  heatOf,
  plainLayers,
  type FaceKind,
  type FramingModel,
  type HeatReport,
  type Material,
  type NoHeat,
  type WarmFace,
  type WarmLayer,
} from '@buildkit/framing';
import type { CodeId, HeatWant } from '@buildkit/norms';
import { fmt } from '@/lib/format';
import { findIn, useProject } from '@/project/store';
import { perModel, usePreset } from '../model/derived';

const reportsOf = perModel((m: FramingModel) => {
  const known = new Map<string | undefined, HeatReport | NoHeat>();
  return (house: string | undefined) => {
    const value = known.get(house) ?? heatOf(m, findIn(m), house);
    known.set(house, value);
    return value;
  };
});
/** How a house keeps its heat, the first one when none is named; worked out once per change of the model. */
export const heatIn = (m: FramingModel, house?: string): HeatReport | NoHeat => reportsOf(m)(house);
export const useHeat = (house?: string): HeatReport | NoHeat =>
  heatIn(
    useProject((s) => s.model),
    house,
  );

/** Surfaces built alike, told of as one. */
export interface Part {
  readonly key: string;
  readonly kind: FaceKind;
  readonly faces: readonly WarmFace[];
  readonly layers: readonly WarmLayer[];
  /** m² and W on the coldest day. */
  readonly area: number;
  readonly loss: number;
  /** The one that holds its heat worst. */
  readonly worst: WarmFace;
}
export function partsOf(faces: readonly WarmFace[]): Part[] {
  const by = new Map<string, WarmFace[]>();
  for (const f of faces) {
    const key = [f.face.kind, ...plainLayers(f.pie.layers).map((l) => `${l.material} ${l.thickness.toFixed(0)}`)].join('|');
    by.set(key, [...(by.get(key) ?? []), f]);
  }
  return [...by].map(([key, all]) => {
    const worst = all.reduce((a, b) => (b.r < a.r ? b : a));
    return {
      key,
      kind: worst.face.kind,
      faces: all,
      layers: plainLayers(worst.pie.layers),
      area: all.reduce((s, f) => s + f.face.area, 0),
      loss: all.reduce((s, f) => s + f.loss, 0),
      worst,
    };
  });
}

/** What a part is called: sides are said when walls are not all alike. */
export function usePartName(): (p: Pick<Part, 'kind' | 'faces'>, all: readonly Part[]) => string {
  const { t } = useTranslation('heat');
  return (p, all) => {
    const name = t(`part.${p.kind}`);
    if (all.filter((x) => x.kind === p.kind).length < 2) return name;
    const sides = p.faces.flatMap((f) => (f.face.side ? [t(`side.${f.face.side}`)] : []));
    return sides.length ? `${name} (${sides.join(', ')})` : name;
  };
}

const BTU = 3.412142; // an hour, in a watt
const CFM = 0.588578; // in a m³/h
const R_US = 5.678263; // ft²·°F·h/BTU in a m²·K/W
const minus = (s: string) => s.replace('-', '−');

/** Heat in the units of the project's sizes, and what holds it as the code counts it: R, or U in Europe. */
export interface HeatUnits {
  temp(celsius: number): string;
  power(watts: number): string;
  energy(kWh: number): string;
  perArea(kWhPerM2: number): string;
  flow(m3h: number): string;
  /** `isR`: more is better; else it is how much goes through. */
  readonly isR: boolean;
  holds(r: number): string;
  u(value: number): string;
}
export function useHeatUnits(code: CodeId | null): HeatUnits {
  const { t } = useTranslation('heat');
  const feet = usePreset().units === 'ftin';
  const isR = code !== 'eu';
  const u = (v: number) => (feet ? `U-${fmt(v / R_US, 3)}` : `U ${fmt(v, 2)}`);
  return {
    temp: (c) => minus(feet ? `${fmt(c * 1.8 + 32, 0)} °F` : `${fmt(c, Math.abs(c) < 10 ? 1 : 0)} °C`),
    power: (w) =>
      feet ? `${fmt(Math.round((w * BTU) / 10) * 10, 0)} ${t('unit.btu')}` : w < 995 ? `${fmt(w, 0)} ${t('unit.W')}` : `${fmt(w / 1000, 1)} ${t('unit.kW')}`, // prettier-ignore
    energy: (e) => `${fmt(Math.abs(e) < 100 ? e : Math.round(e / 10) * 10, 0)} ${t('unit.kWh')}`,
    perArea: (e) => (feet ? `${fmt(e / 10.7639, 1)} ${t('unit.perFoot')}` : `${fmt(e, 0)} ${t('unit.perMetre')}`),
    flow: (q) => (feet ? `${fmt(q * CFM, 0)} ${t('unit.cfm')}` : `${fmt(q, 0)} ${t('unit.m3h')}`),
    isR,
    holds: (r) => (!isR ? u(1 / r) : feet ? `R-${fmt(r * R_US, 0)}` : `R ${fmt(r, 1)}`),
    u,
  };
}

/** What a surface holds beside what it has to: "R 4.1 of 3.2", or in Europe "U 0.17, at most 0.24". */
export function useHolds(units: HeatUnits): (r: number, want: HeatWant | null) => string {
  const { t } = useTranslation('heat');
  return (r, want) => {
    if (!want) return units.holds(r);
    const bare = units.holds(want.r).replace(/^[RU][ -]/, '');
    return t(units.isR ? 'losses.of' : 'losses.most', { is: units.holds(r), want: bare });
  };
}

/** Hours and minutes. */
export function useHours(): (hours: number) => string {
  const { t } = useTranslation('heat');
  return (hours) => {
    const all = Math.round(hours * 60);
    const [h, m] = [Math.floor(all / 60), all % 60];
    return [h || !m ? `${h} ${t('unit.hours')}` : '', m ? `${m} ${t('unit.minutes')}` : ''].filter(Boolean).join(' ');
  };
}

export type Find = (id: string) => Material | undefined;
