import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { regulated, verdict, type FramingModel, type LoadSite, type Regulated, type Verdict } from '@buildkit/framing';
import { emptySite, frostDepth, loadsOn, PSF, type CodeId, type Report } from '@buildkit/norms';
import { decimalSeparator, fmt } from '@/lib/format';
import { useMaterials, usePreset } from '../model/derived';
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

/** What of the site matters to this model: the soil under what stands in or on it, the weight of a container. */
export function useMatters(): { soil: boolean; box: boolean } {
  const model = useFraming((s) => s.model);
  return useMemo(() => {
    const box = model.items.some((i) => i.kind === 'box');
    const soil = model.items.some((i) => {
      if (i.kind !== 'member') return false;
      if (i.role === 'post' || i.role === 'stud') return Math.min(i.start.z, i.end.z) < 100;
      const m = i.role === 'pile' ? findIn(model)(i.material) : undefined;
      return m?.kind === 'stick' && !!m.pile?.helix;
    });
    return { soil: soil || box, box };
  }, [model]);
}

/** Depth of frost worked out for the town, m; null where the user has to say it. */
export const frostOf = (site: LoadSite): number | null => (site.code === 'ru' && site.soil ? frostDepth(site.place, site.soil) : null);

let last: { items: unknown; custom: unknown; preset: unknown; value: Regulated[] } | null = null;
/** Surfaces under the codes, worked out once per change however many components ask. */
export function useRegulated(): readonly Regulated[] {
  const m = useFraming((s) => s.model);
  if (!last || last.items !== m.items || last.custom !== m.customMaterials || last.preset !== m.preset)
    last = { items: m.items, custom: m.customMaterials, preset: m.preset, value: regulated(m, findIn(m)) };
  return last.value;
}

export interface Judged {
  readonly r: Regulated;
  readonly report: Report;
  /** Null for what gets no verdict, and until snow and wind are known. */
  readonly v: Verdict | null;
  /** A wall whose studs and side wind are in the verdict of the roof on it. */
  readonly withRoof: boolean;
}

/** Every regulated surface with its loads and, for roofs, whether the timber bears them. */
export function useJudged(): readonly Judged[] {
  const site = useSite();
  const surfaces = useRegulated();
  const catalogue = useMaterials();
  const model = useFraming((s) => s.model);
  return useMemo(
    () =>
      site
        ? surfaces
            .map((r) => ({ r, report: loadsOn(r.surface, site.code, site) }))
            .map(({ r, report }, _, all) => {
              const onWalls = all.flatMap((x) =>
                x.r.subject === 'wall' ? x.report.designs.map((d) => (d.kind === 'edge' ? 0 : Math.abs(d.value))) : [],
              );
              return { r, report, v: verdict(r, report, model, site, findIn(model), catalogue, Math.max(0, ...onWalls)) };
            })
            .map((x, _, all) => ({ ...x, withRoof: x.r.subject === 'wall' && all.some((o) => o.v?.parts.some((p) => p.kind === 'wall')) }))
        : [],
    [site, surfaces, catalogue, model],
  );
}

const LBF = 224.809; // in a kN
const PSI = 0.00689476; // MPa
const FT = 0.3048;

/** Loads in the units of the project's sizes: kPa and kN, or psf and pounds. */
export interface LoadUnits {
  pressure(kPa: number): string;
  /** Inside a stick: MPa, or psi. */
  stress(MPa: number): string;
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
    stress: (v) => (feet ? `${fmt(v / PSI, 0)} psi` : `${fmt(v, 1)} ${t('unit.MPa')}`),
    force: (v) => (feet ? `${fmt(v * LBF, 0)} lb` : `${fmt(v, at(v))} ${t('unit.kN')}`),
    line: (v) => (feet ? `${fmt(v * LBF * FT, 0)} lb/ft` : `${fmt(v, 2)} ${t('unit.kNm')}`),
    moment: (v) => (feet ? `${fmt(v * LBF, 0)} lb·ft/ft` : `${fmt(v, 2)} ${t('unit.kNmm')}`),
    formula: (s) => s.replaceAll('.', decimalSeparator()),
    clause: (s) => s.replace(/\bT (?=\S)/g, `${t('table')} `).replace(/\bF (?=\S)/g, `${t('figure')} `),
  };
}

export const usePresetBase = (): string => baseOf(useFraming((s) => s.model.preset));
