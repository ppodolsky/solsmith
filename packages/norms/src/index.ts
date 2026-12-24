/**
 * What building codes say about loads. A surface is described by what it is — a roof, a canopy, a
 * wall, a floor, a fence — and by its size and place; a code turns that into loads, each with the
 * formula and the clause it comes from. `TIMBER` says what a stick of wood bears under the same code.
 * `steel` does it for steel, `crushing`, `screwHolds` and `boltPasses` for
 * joints, `screwPile` and `underFooting` for the soil. `DOCS` is the library of the documents behind the numbers.
 */
import { ca } from './codes/ca';
import { eu } from './codes/eu';
import { ru } from './codes/ru';
import { us } from './codes/us';
import { EN1990, NBC2020, SP20 } from './library';
import type { Code, CodeId, Report, Site, Surface } from './types';

export * from './types';
export * from './library';
export * from './timber';
export * from './soil';
export * from './frost';
export * from './climate';
export * from './warm';
export * from './energy';
export * from './vents';
export * from './steel';
export * from './joints';
export * from './masonry';
export * from './combine';
export * from './shake';
export * from './terrace';
export * from './earth';

export const CODES: Readonly<Record<CodeId, Code>> = { ru, eu, us, ca };
export const CODE_IDS = Object.keys(CODES) as readonly CodeId[];

const WIND: Readonly<Record<CodeId, number>> = {
  ru: SP20.windFactor.value,
  eu: EN1990.variable.value,
  us: 1, // the American map has it in its speeds
  ca: NBC2020.combine.value.wind,
};
/** What a code makes of the wind of its map when designing. */
export const windFactor = (code: CodeId): number => WIND[code];

/** A site nobody has described yet: no snow or wind, the most open country. */
export const emptySite = (code: CodeId): Site => ({ snow: null, rain: null, wind: null, terrain: CODES[code].site.terrains[0]! });

const ORDER = ['down', 'up', 'edge'];

/**
 * Loads on a surface under a code. What the site leaves out is left out of the loads too, and roofs
 * get no design value before snow and wind are both known.
 */
export function loadsOn(s: Surface, code: CodeId, site: Site): Report {
  const r = CODES[code].report(s, site);
  return { ...r, designs: [...r.designs].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)) };
}
