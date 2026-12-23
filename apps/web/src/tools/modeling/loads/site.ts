import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { regulated, type FramingModel, type LoadSite, type Regulated } from '@buildkit/framing';
import { emptySite, PSF, type CodeId } from '@buildkit/norms';
import { decimalSeparator, fmt } from '@/lib/format';
import { usePreset } from '../model/derived';
import { findIn, useFraming } from '../model/store';

const BY_PRESET: Readonly<Record<string, CodeId | null>> = { ru: 'ru', eu: 'eu', uk: 'eu', us: 'us', ca: 'ca', au: null };

/** The built-in preset a project starts from. */
export const baseOf = (preset: FramingModel['preset']): string => (typeof preset === 'string' ? preset : preset.base);

/** The site as the user set it, else an empty one under the code of the project's preset. */
export function useSite(): LoadSite | null {
  const site = useFraming((s) => s.model.site);
  const preset = useFraming((s) => s.model.preset);
  return useMemo(() => {
    const code = site?.code ?? BY_PRESET[baseOf(preset)] ?? null;
    return site ?? (code && { code, ...emptySite(code) });
  }, [site, preset]);
}

export const setSite = (site: LoadSite) => useFraming.getState().change((m) => ({ ...m, site }));

let last: { items: unknown; custom: unknown; preset: unknown; value: Regulated[] } | null = null;
/** Surfaces under the codes, worked out once per change however many components ask. */
export function useRegulated(): readonly Regulated[] {
  const m = useFraming((s) => s.model);
  if (!last || last.items !== m.items || last.custom !== m.customMaterials || last.preset !== m.preset)
    last = { items: m.items, custom: m.customMaterials, preset: m.preset, value: regulated(m, findIn(m)) };
  return last.value;
}

const LBF = 224.809; // in a kN
const FT = 0.3048;

/** Loads in the units of the project's sizes: kPa and kN, or psf and pounds. */
export interface LoadUnits {
  pressure(kPa: number): string;
  force(kN: number): string;
  /** Along a stick or a fence. */
  line(kNperM: number): string;
  moment(kNmPerM: number): string;
  /** Numbers inside a formula, written the way the language does. */
  formula(text: string): string;
  /** "T 8.3" as "table 8.3". */
  clause(text: string): string;
}

export function useLoadUnits(): LoadUnits {
  const { t } = useTranslation('loads');
  const feet = usePreset().units === 'ftin';
  const at = (v: number) => (Math.abs(v) < 10 ? 2 : 1);
  return {
    pressure: (v) => (feet ? `${fmt(v / PSF, 1)} psf` : `${fmt(v, 2)} ${t('unit.kPa')}`),
    force: (v) => (feet ? `${fmt(v * LBF, 0)} lb` : `${fmt(v, at(v))} ${t('unit.kN')}`),
    line: (v) => (feet ? `${fmt(v * LBF * FT, 0)} lb/ft` : `${fmt(v, 2)} ${t('unit.kNm')}`),
    moment: (v) => (feet ? `${fmt(v * LBF, 0)} lb·ft/ft` : `${fmt(v, 2)} ${t('unit.kNmm')}`),
    formula: (s) => s.replaceAll('.', decimalSeparator()),
    clause: (s) => s.replace(/\bT (?=\S)/g, `${t('table')} `).replace(/\bF (?=\S)/g, `${t('figure')} `),
  };
}

export const usePresetBase = (): string => baseOf(useFraming((s) => s.model.preset));
