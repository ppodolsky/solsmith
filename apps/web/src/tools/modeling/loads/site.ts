import { useContext, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  groundOf,
  judge,
  offered,
  regulated,
  safetyAsked,
  safetyOf,
  type FramingModel,
  type Judged,
  type LoadSite,
  type Regulated,
  type Verdict,
} from '@buildkit/framing';
import { emptySite, frostDepth, type CodeId, type Frost } from '@buildkit/norms';
import type { Json } from '@buildkit/script';
import { decimalSeparator } from '@/lib/format';
import { perModel, useUnits, type ProjectUnits } from '../model/derived';
import { OtherSurroundings, useSurroundings } from '../model/surroundings';
import { doing, findIn, useProject } from '@/project/store';

const BY_PRESET: Readonly<Record<string, CodeId | null>> = { ru: 'ru', eu: 'eu', uk: 'eu', us: 'us', ca: 'ca', au: null };

/** The built-in preset a project starts from. */
export const baseOf = (preset: FramingModel['preset']): string => (typeof preset === 'string' ? preset : preset.base);

/** The site as the user set it, else an empty one under the code of the project's preset. */
export function useSite(): LoadSite | null {
  const { site, preset } = useSurroundings();
  return useMemo(() => siteOf({ site, preset }), [site, preset]);
}
export function siteOf({ site, preset }: Pick<FramingModel, 'site' | 'preset'>): LoadSite | null {
  const code = site?.code ?? BY_PRESET[baseOf(preset)] ?? null;
  return site ?? (code && { code, ...emptySite(code) });
}

/** Takes over what was changed about the site, as a command that says only that. */
export function setSite(site: LoadSite): void {
  const old: Partial<LoadSite> = useProject.getState().model.site ?? {};
  const start = old.code === site.code ? old : {};
  const names = [...new Set([...Object.keys(old), ...Object.keys(site)])] as (keyof LoadSite)[];
  const said = names
    .filter((k) => site[k] !== start[k] && (site[k] != null || old[k] != null))
    .flatMap((k): (readonly [string, Json])[] =>
      // a margin of safety for the project is for all that is in it
      k === 'margin'
        ? [
            ['safety', safetyOf(site)],
            ['forAll', true],
          ]
        : [[k, site[k] ?? null]],
    );
  if (said.length) doing.typed('site', Object.fromEntries(said));
}

/** Takes over a changed site, wherever the one that is looked at belongs. */
export const useSetSite = (): ((site: LoadSite) => void) => useContext(OtherSurroundings)?.setSite ?? setSite;
export const isKnown = (site: LoadSite | null) => site?.snow != null && site.wind != null;

/** What of the site matters to this model: the soil under what stands in or on it, the weight of a container. */
export const mattersIn = perModel((model): { readonly soil: boolean; readonly box: boolean } => {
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
});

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

/** The margin of safety that all parts of a verdict were held to: that of the project, or more when more was asked for each of them. */
export function useHeldTo(v: Verdict): number {
  const { items, groups, site } = useProject((s) => s.model);
  const ids = new Set(v.parts.map((p) => p.id));
  const of = new Set(items.flatMap((i) => (ids.has(i.id) && i.group ? [i.group] : [])));
  const asked = groups.filter((g) => of.has(g.id)).map((g) => safetyAsked(site, g.made?.with.safety));
  return asked.length ? Math.min(...asked) : safetyOf(site);
}

/** Quantities as everywhere, and what only a check of loads writes. */
export interface LoadUnits extends ProjectUnits {
  /** Numbers inside a formula, written the way the language does; it is in the units of its standard, to be checked against it. */
  formula(text: string): string;
  /** "T 8.3" as "table 8.3". */
  clause(text: string): string;
}

export function useLoadUnits(): LoadUnits {
  const { t } = useTranslation('loads');
  return {
    ...useUnits(),
    formula: (s) => s.replaceAll('.', decimalSeparator()),
    clause: (s) => s.replace(/\bT (?=\S)/g, `${t('table')} `).replace(/\bF (?=\S)/g, `${t('figure')} `),
  };
}

/** What of the site to ask for. Of a project that is not there yet nobody knows whether it has a container. */
export function useMatters(): ReturnType<typeof mattersIn> {
  const own = mattersIn(useProject((s) => s.model));
  return useContext(OtherSurroundings) ? { soil: true, box: false } : own;
}

export const usePresetBase = (): string => baseOf(useSurroundings().preset);
