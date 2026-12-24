import type { CodeId } from '@buildkit/norms';
import { invalidFields, isPileMaterial, type Material } from '../materials';
import { au } from './au';
import { ca } from './ca';
import { eu } from './eu';
import { ru } from './ru';
import type { BuiltInId, OwnPreset, StandardSizes, PresetDefaults } from './types';
import { uk } from './uk';
import { us } from './us';
import { presetAt } from './zones';

export * from './types';
export { usualPad } from './pads';
export type { ShellDefaults } from './shell';

export const PRESETS: Readonly<Record<BuiltInId, StandardSizes>> = { ru, eu, ca, us, uk, au };

const ALL = new Map(Object.values(PRESETS).flatMap((c) => c.materials.map((m) => [m.id, m] as const)));

/** Looks a material up by id: the user's own first, then every preset's. */
export const findMaterial = (id: string, own: readonly Material[] = []): Material | undefined =>
  own.find((m) => m.id === id) ?? ALL.get(id);

export const isBuiltIn = (id: unknown): id is BuiltInId => typeof id === 'string' && Object.hasOwn(PRESETS, id);

/** The preset for a stored id, also one from before presets (`na` was North America). */
export function presetFromId(id: unknown): BuiltInId | null {
  if (id === 'na') return 'us';
  return isBuiltIn(id) ? id : null;
}

/**
 * A first guess at the country, always shown and changeable: from the time zone, which says where the
 * computer is, else from the browser's languages, the first that says anything.
 */
export function guessPreset(languages: readonly string[], timeZone?: string): BuiltInId {
  const there = timeZone ? presetAt(timeZone) : null;
  if (there) return there;
  const exact: Readonly<Record<string, BuiltInId>> = { 'en-ca': 'ca', 'fr-ca': 'ca', 'en-us': 'us', 'en-gb': 'uk', 'en-au': 'au' };
  for (const tag of languages) {
    const t = tag.toLowerCase();
    if (t === 'ru' || t.startsWith('ru-')) return 'ru';
    if (exact[t]) return exact[t];
    if (t !== 'en') return 'eu'; // plain English could be anywhere
  }
  return 'eu';
}

/** A preset as it is used: a built-in one, or an own one's base with its changes applied. */
export function presetOf(p: BuiltInId | OwnPreset): StandardSizes {
  if (typeof p === 'string') return PRESETS[p];
  const base = PRESETS[p.base];
  const added = new Map(p.added.map((m) => [m.id, m]));
  const known = (part: DefaultPart, id: string | null) => (id == null ? OPTIONAL.includes(part) : suits(part, findMaterial(id, p.added)));
  const mine = Object.entries(p.defaults).filter(([k, v]) => typeof v === 'number' || known(k as DefaultPart, v ?? null));
  const defaults: PresetDefaults = { ...base.defaults, ...Object.fromEntries(mine) };
  // a size that something starts with is always on offer
  const needed = new Set(DEFAULT_PARTS.map((part) => defaults[part]));
  return {
    id: p.id,
    name: { en: p.name, ru: p.name },
    materials: [...base.materials.filter((m) => !added.has(m.id) && (needed.has(m.id) || !p.hidden.includes(m.id))), ...p.added],
    defaults,
    shell: base.shell,
    grade: p.grade == null ? base.grade : { en: p.grade, ru: p.grade },
    units: p.units,
    currency: p.currency,
    priceUnit: p.priceUnit,
  };
}

/** A preset to change, starting as an exact copy of `from`. */
export function ownPresetFrom(from: BuiltInId | OwnPreset, id: string, name: string, extra: readonly Material[] = []): OwnPreset {
  if (typeof from !== 'string') {
    const have = new Set(from.added.map((m) => m.id));
    return { ...from, id, name, added: [...from.added, ...extra.filter((m) => !have.has(m.id))] };
  }
  const { units, currency, priceUnit } = PRESETS[from];
  return { id, name, base: from, defaults: {}, hidden: [], added: [...extra], grade: null, units, currency, priceUnit };
}

/** Back to what its base says; name and identity stay. */
export const resetPreset = (p: OwnPreset): OwnPreset => ownPresetFrom(p.base, p.id, p.name);

/** Parts a preset may leave without a suggestion. */
const OPTIONAL: readonly string[] = ['counterBatten', 'fascia'];
const KIND_OF: Readonly<Record<Exclude<keyof PresetDefaults, `${string}Spacing`>, readonly Material['kind'][]>> = {
  rafter: ['stick'],
  beam: ['stick'],
  post: ['stick'],
  counterBatten: ['stick'],
  batten: ['stick'],
  fascia: ['stick'],
  stud: ['stick'],
  plate: ['stick'],
  header: ['stick'],
  joist: ['stick'],
  pile: ['stick'],
  covering: ['cover', 'roll'],
  sheathing: ['sheet'],
  membrane: ['roll'],
  insulation: ['slab'],
};
export type DefaultPart = keyof typeof KIND_OF;
export const DEFAULT_PARTS = Object.keys(KIND_OF) as DefaultPart[];
/** Whether a material can stand in for a part: a pile only for piles, and only a pile for them. */
export const suits = (part: DefaultPart, m: Material | undefined): boolean =>
  !!m && KIND_OF[part].includes(m.kind) && isPileMaterial(m) === (part === 'pile');
export const DEFAULT_SPACINGS = ['rafterSpacing', 'battenSpacing', 'studSpacing', 'joistSpacing'] as const;

/** Parts whose default is missing from the preset's own list or is the wrong kind of thing. */
export function brokenDefaults(p: StandardSizes): DefaultPart[] {
  const by = new Map(p.materials.map((m) => [m.id, m]));
  return DEFAULT_PARTS.filter((part) => {
    const id = p.defaults[part];
    if (id == null) return !OPTIONAL.includes(part);
    const m = by.get(id);
    return !m || !suits(part, m) || invalidFields(m).length > 0;
  });
}

/** The code that goes with the sizes of a preset. */
export function usualCode(preset: BuiltInId | OwnPreset): CodeId {
  const base = typeof preset === 'string' ? preset : preset.base;
  return base === 'ru' || base === 'us' || base === 'ca' ? base : 'eu';
}
