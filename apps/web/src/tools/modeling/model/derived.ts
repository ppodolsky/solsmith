import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  feetInches,
  FT2,
  FT3,
  GALLON,
  materialName,
  offered,
  presetOf,
  takeoff,
  withCoats,
  type FramingModel,
  type Language,
  type LengthUnits,
  type Material,
  type StandardSizes,
  type Takeoff,
} from '@buildkit/framing';
import { fmt } from '@/lib/format';
import { findIn, useProject } from '@/project/store';
import { boughtOf, lastOf, protectionFor } from './protection';

/** Keeps what is worked out from a model for as long as that model is there, however many components ask. */
export function perModel<T>(work: (m: FramingModel) => T): (m: FramingModel) => T {
  const known = new WeakMap<FramingModel, { value: T }>();
  return (m) => {
    const old = known.get(m);
    if (old) return old.value;
    const value = work(m);
    known.set(m, { value });
    return value;
  };
}

/** The take-off of a model with what its wood is treated with, computed once per change however many components ask. */
export const takeoffOf = lastOf(
  (m) => {
    const { kerf, sheetWaste, maxStock, fasteners } = m.settings;
    // prices do not matter here
    return [...(m.protect ? [protectionFor(m)] : []), m.items, kerf, sheetWaste, maxStock, fasteners, m.customMaterials, m.preset];
  },
  (m): Takeoff => {
    if (!m.protect) return takeoff(m, findIn(m));
    const { model, find } = boughtOf(m);
    return withCoats(takeoff(model, find), protectionFor(m));
  },
);

export const useTakeoff = (): Takeoff => takeoffOf(useProject((s) => s.model));

/** Language of material names. */
export function useMaterialLanguage(): Language {
  const { i18n } = useTranslation();
  return i18n.language === 'ru' ? 'ru' : 'en';
}

/** The preset of the project, own changes applied. */
export function usePreset(): StandardSizes {
  const preset = useProject((s) => s.model.preset);
  return useMemo(() => presetOf(preset), [preset]);
}

/** Currency of the prices: typed in the project, else the preset's. */
export function useCurrency(): string {
  const own = useProject((s) => s.model.settings.currency);
  const { currency } = usePreset();
  return own || currency;
}

/** Sizes written the way the project's preset does: millimetres and m³, or feet and inches and ft³. */
export interface Units {
  readonly units: LengthUnits;
  /** A length with its unit. */
  len(mm: number): string;
  /** A length without one, for places that name the unit once. */
  bare(mm: number): string;
  /** A stock length: metres, or feet and inches. */
  long(mm: number): string;
  area(m2: number): string;
  volume(m3: number, digits?: number): string;
  /** What is poured or loose, as it is ordered: m³, or cubic yards. */
  bulk(m3: number): string;
  /** Paint and preservative: litres, or gallons. */
  liquid(m3: number, digits?: number): string;
  /** Kilograms, or pounds. */
  mass(kg: number): string;
  name(m: Material): string;
}

export function useUnits(override?: LengthUnits): Units {
  const { t } = useTranslation('framing');
  const lang = useMaterialLanguage();
  const units = usePreset().units;
  return unitsFor(override ?? units, lang, {
    mm: t('mm'),
    m: t('unit.m'),
    m2: t('unit.m2'),
    m3: t('unit.m3'),
    ft2: t('unit.ft2'),
    ft3: t('unit.ft3'),
    yd3: t('unit.yd3'),
    l: t('unit.l'),
    gal: t('unit.gal'),
    kg: t('unit.kg'),
    lb: t('unit.lb'),
  });
}

function unitsFor(
  units: LengthUnits,
  lang: Language,
  w: Record<'mm' | 'm' | 'm2' | 'm3' | 'ft2' | 'ft3' | 'yd3' | 'l' | 'gal' | 'kg' | 'lb', string>,
): Units {
  const name = (m: Material) => materialName(m, lang, units);
  if (units === 'ftin')
    return {
      units,
      len: feetInches,
      bare: feetInches,
      long: feetInches,
      area: (v) => `${fmt(v / FT2, 0)} ${w.ft2}`,
      volume: (v) => `${fmt(v / FT3, 1)} ${w.ft3}`,
      bulk: (v) => `${fmt(v / FT3 / 27, 1)} ${w.yd3}`,
      liquid: (v, digits = 2) => `${fmt((v * 1000) / GALLON, digits)} ${w.gal}`,
      mass: (v) => `${fmt(v / 0.45359237, 0)} ${w.lb}`,
      name,
    };
  return {
    units,
    len: (v) => `${fmt(v, 0)} ${w.mm}`,
    bare: (v) => fmt(v, 0),
    long: (v) => `${fmt(v / 1000, 3)} ${w.m}`,
    area: (v) => `${fmt(v, 2)} ${w.m2}`,
    volume: (v, digits = 3) => `${fmt(v, digits)} ${w.m3}`,
    bulk: (v) => `${fmt(v, v < 1 ? 2 : 1)} ${w.m3}`,
    liquid: (v, digits = 2) => `${fmt(v * 1000, digits)} ${w.l}`,
    mass: (v) => `${fmt(v, v < 10 ? 1 : 0)} ${w.kg}`,
    name,
  };
}

/** Materials on offer: the preset's and the project's own. */
export function useMaterials(): readonly Material[] {
  const preset = useProject((s) => s.model.preset);
  const customMaterials = useProject((s) => s.model.customMaterials);
  return useMemo(() => offered({ preset, customMaterials }), [preset, customMaterials]);
}
