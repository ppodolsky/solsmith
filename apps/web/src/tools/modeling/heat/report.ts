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
import { findIn, useProject } from '@/project/store';
import { perModel, useUnits, type ProjectUnits } from '../model/derived';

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

/** Quantities as everywhere, and what holds heat as the code counts it: R, or U in Europe. */
export interface HeatUnits extends ProjectUnits {
  /** `isR`: more is better; else it is how much goes through. */
  readonly isR: boolean;
  holds: (r: number) => string;
}
export function useHeatUnits(code: CodeId | null): HeatUnits {
  const u = useUnits();
  const isR = code !== 'eu';
  return { ...u, isR, holds: (r) => (isR ? u.resistance(r) : u.conductance(1 / r)) };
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
