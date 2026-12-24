import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  materialName,
  offered,
  presetOf,
  takeoff,
  withCoats,
  type FramingModel,
  type Language,
  type LengthUnits,
  type Material,
  type PriceUnit,
  type StandardSizes,
  type Takeoff,
} from '@buildkit/framing';
import { findIn, useProject } from '@/project/store';
import { boughtOf, lastOf, protectionFor } from './protection';
import { unitsIn, type Units } from './units';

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

/** Quantities and names of materials the way the project's preset writes them. */
export interface ProjectUnits extends Units {
  name(m: Material): string;
}
/** The one way to show a quantity: millimetres and kilonewtons, or feet and pounds. */
export function useUnits(override?: LengthUnits): ProjectUnits {
  const { t } = useTranslation('units');
  const lang = useMaterialLanguage();
  const own = usePreset().units;
  const units = override ?? own;
  return { ...unitsIn(units, (u) => t(u)), name: (m) => materialName(m, lang, units) };
}

/** What a price is for: "m³", "pcs". */
export function usePriceUnit(): (u: PriceUnit) => string {
  const { t } = useTranslation(['units', 'framing']);
  return (u) => (u === 'pcs' ? t('framing:unit.pcs') : t(`units:${u}`));
}

/** Materials on offer: the preset's and the project's own. */
export function useMaterials(): readonly Material[] {
  const preset = useProject((s) => s.model.preset);
  const customMaterials = useProject((s) => s.model.customMaterials);
  return useMemo(() => offered({ preset, customMaterials }), [preset, customMaterials]);
}
