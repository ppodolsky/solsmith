import { PSF } from '@buildkit/physics';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { groundOf, judge, offered, regulated, type FramingModel, type Judged, type LoadSite, type Regulated } from '@buildkit/framing';
import { emptySite, frostDepth, type CodeId, type Frost } from '@buildkit/norms';
import { decimalSeparator, fmt } from '@/lib/format';
import { perModel, usePreset } from '../model/derived';
import { doing, findIn, useProject } from '@/project/store';

const BY_PRESET: Readonly<Record<string, CodeId | null>> = { ru: 'ru', eu: 'eu', uk: 'eu', us: 'us', ca: 'ca', au: null };

/** The built-in preset a project starts from. */
export const baseOf = (preset: FramingModel['preset']): string => (typeof preset === 'string' ? preset : preset.base);

/** The site as the user set it, else an empty one under the code of the project's preset. */
export function useSite(): LoadSite | null {
  const site = useProject((s) => s.model.site);
  const preset = useProject((s) => s.model.preset);
  return useMemo(() => siteOf({ site, preset }), [site, preset]);
}
function siteOf({ site, preset }: Pick<FramingModel, 'site' | 'preset'>): LoadSite | null {
  const code = site?.code ?? BY_PRESET[baseOf(preset)] ?? null;
  return site ?? (code && { code, ...emptySite(code) });
}

/** Takes over what was changed about the site, as a command that says only that. */
export function setSite(site: LoadSite): void {
  const old: Partial<LoadSite> = useProject.getState().model.site ?? {};
  const start = old.code === site.code ? old : {};
  const names = [...new Set([...Object.keys(old), ...Object.keys(site)])] as (keyof LoadSite)[];
  const said = names.filter((k) => site[k] !== start[k] && (site[k] != null || old[k] != null)).map((k) => [k, site[k] ?? null] as const);
  if (said.length) doing.typed('site', Object.fromEntries(said));
}

/** What of the site matters to this model: the soil under what stands in or on it, the weight of a container. */
export function useMatters(): { soil: boolean; box: boolean } {
  const model = useProject((s) => s.model);
  return useMemo(() => {
    const box = model.items.some((i) => i.kind === 'box');
    const ground = groundOf(model);
    const soil = model.items.some((i) => {
      if (i.kind !== 'member') return false;
      if (i.role === 'post' || i.role === 'stud') {
        const foot = i.start.z < i.end.z ? i.start : i.end;
        return foot.z < ground(foot.x, foot.y) + 100;
      }
      const m = i.role === 'pile' ? findIn(model)(i.material) : undefined;
      return m?.kind === 'stick' && !!m.pile?.helix;
    });
    return { soil: soil || box, box };
  }, [model]);
}

/** Frost at the place chosen, with where that comes from; null where the user has to say it. */
export const frostOf = (site: LoadSite): Frost | null => (site.soil ? frostDepth(site.code, site.place, site.soil) : null);

let last: { items: unknown; land: unknown; custom: unknown; preset: unknown; value: Regulated[] } | null = null;
/** Surfaces under the codes, worked out once per change however many components ask. */
function regulatedIn(m: FramingModel): readonly Regulated[] {
  if (!last || last.items !== m.items || last.land !== m.land || last.custom !== m.customMaterials || last.preset !== m.preset)
    last = { items: m.items, land: m.land, custom: m.customMaterials, preset: m.preset, value: regulated(m, findIn(m)) };
  return last.value;
}

export const useRegulated = (): readonly Regulated[] => regulatedIn(useProject((s) => s.model));

/** Every regulated surface with its loads and, for roofs, whether what carries them holds. */
export const judgedOf = perModel((m): readonly Judged[] => {
  const site = siteOf(m);
  return site ? judge(m, site, findIn(m), offered(m), regulatedIn(m)) : [];
});
export const useJudged = (): readonly Judged[] => judgedOf(useProject((s) => s.model));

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

export const usePresetBase = (): string => baseOf(useProject((s) => s.model.preset));
