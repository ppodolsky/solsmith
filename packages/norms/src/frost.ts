import {
  CA_FROST,
  CA_RULES,
  EU_FROST,
  FROST_CURVE,
  FROST_SOURCES,
  LV_SAND,
  NO_FROST,
  RU_FROST,
  RU_NEAR,
  RU_PERMAFROST,
  SP22,
  US_FROST,
  type FrostSource,
} from './library';
import { IN } from './math';
import type { CodeId, SoilId } from './types';

/** How deep the ground freezes at a place, and who says so. */
export interface Frost {
  /** m, under something not heated and with no snow on the ground. */
  readonly depth: number;
  /** `rule`: the code there asks for it. `list`: a published list says it does. `measured`: from measurements. `cold`: worked out from how cold winters are. */
  readonly by: 'rule' | 'list' | 'measured' | 'cold';
  readonly source: FrostSource;
  /** The weather station it was taken from, when the place has none, and how far that is, km. */
  readonly station?: string;
  readonly km?: number;
}
/** A place of the dictionaries; `*` stands for the whole region. */
export interface FrostPlace {
  readonly id: string;
  readonly region: string;
  readonly name: string;
}

const PER_C = 1.8; // °F in a °C
/** By the curve, m, from an index in °F-days. */
const byCold = (index: number): number => {
  const { metres, at, power } = FROST_CURVE.depth.value;
  return index > 0 ? metres * (index / at) ** power : 0;
};

type Known = { readonly place: FrostPlace; readonly of: (soil: SoilId) => Frost | null };
const place = (region: string, name: string): FrostPlace => ({ id: `${name}, ${region}`, region, name });
const cold = (index: number, source: FrostSource): Frost | null =>
  index > FROST_CURVE.never.value ? null : { depth: byCold(index), by: 'cold', source };

const us = (): Known[] =>
  US_FROST.map(([state, town, index, inches, rule]) => {
    const said =
      inches === undefined ? null : ({ depth: (inches * IN) / 1000, by: rule ? 'rule' : 'list', source: rule ?? 'apex' } as const);
    const own = index === null ? null : cold(index, 'afi');
    // a rule stands; a list and the cold of the place keep an eye on each other
    const frost = index !== null && !own ? null : rule || !own ? said : said && said.depth >= own.depth ? said : own;
    return { place: place(state, town), of: () => frost };
  });
const ca = (): Known[] =>
  CA_FROST.map(([province, town, mean, design]) => {
    const { base, times } = FROST_CURVE.coldest.value;
    const usual = mean === null ? 0 : (base + (times * mean) / PER_C) * PER_C;
    const own = cold(Math.max(usual, (design ?? 0) * PER_C), mean === null ? 'horne' : 'boyd1973');
    const rule = CA_RULES[province];
    return {
      place: place(province, town),
      of: () => (own && rule && rule > own.depth ? { depth: rule, by: 'rule', source: 'mbdecks' } : own),
    };
  });
const eu = (): Known[] => [
  ...EU_FROST.map(([country, name, metres, source]): Known => {
    const by = source === 'lbn003' || source === 'br18' ? 'rule' : source === 'godlewski' ? 'measured' : 'list';
    const deeper = (soil: SoilId) => (country === 'Latvia' && soil !== 'firm' && soil !== 'soft' ? LV_SAND : 1);
    return { place: place(country, name), of: (soil) => ({ depth: metres * deeper(soil), by, source }) };
  }),
  ...NO_FROST.map(([town, index]): Known => ({ place: place('Norway', town), of: () => cold(index * PER_C, 'n200') })),
];
const ru = (): Known[] => {
  const near = new Map(RU_NEAR.map(([town, , station, km]) => [town, { station, ...(km !== null && { km }) }]));
  return [...RU_FROST].map(([town, index]): Known => ({
    place: { id: town, region: '', name: town },
    of: (soil) => {
      const usual = SP22.frostBySoil.value[soil] * Math.sqrt(index);
      if (usual > SP22.frostLimit.value) return null; // the code wants more than a formula there
      return { depth: SP22.frostUnheated.value * usual, by: 'cold', source: 'sp131', ...near.get(town) };
    },
  }));
};

const MAKE: Readonly<Record<CodeId, () => Known[]>> = { ru, eu, us, ca };
const made = new Map<CodeId, ReadonlyMap<string, Known>>();
/** Worked out when first asked for. */
function known(code: CodeId): ReadonlyMap<string, Known> {
  const have = made.get(code) ?? new Map(MAKE[code]().map((k) => [k.place.id, k]));
  made.set(code, have);
  return have;
}

/** Places under a code whose frost is in the dictionaries, by region and name. */
export const frostPlaces = (code: CodeId): readonly FrostPlace[] =>
  [...known(code).values()].map((k) => k.place).sort((a, b) => a.region.localeCompare(b.region) || a.name.localeCompare(b.name));

/** Depth of frost at a place; null for one nobody knows, and where the ground may never thaw. */
export const frostDepth = (code: CodeId, id: string | undefined, soil: SoilId): Frost | null =>
  id === undefined ? null : (known(code).get(id)?.of(soil) ?? null);

/** Where the ground may never thaw: the usual depth of frost means nothing there. */
export const neverThaws = (code: CodeId, id: string | undefined): boolean =>
  id !== undefined && (code === 'ru' ? RU_PERMAFROST.has(id) : known(code).has(id) && known(code).get(id)!.of('firm') === null);

export const frostSource = (s: FrostSource) => FROST_SOURCES[s];
