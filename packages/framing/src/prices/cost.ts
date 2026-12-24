import { isPad, materialName, type Language, type Material } from '../materials/materials';
import type { LengthUnits } from '../materials/units';
import type { FramingModel, Price } from '../model/model';
import { orderLines, quantity, type OrderLine, type OrderWords } from '../order/order';
import type { Takeoff } from '../order/takeoff';
import type { UsualPrice } from './types';
import { inOwnMoney, pileWork, regionOf, stickWork, usualPart, usualPrice, type Known } from './usual';

type Find = (id: string) => Material | undefined;
type Priced = Pick<FramingModel, 'preset' | 'settings'>;

/** Something to buy or to pay for; `usual` where the user has typed no price and that of the country is taken. */
export interface CostLine extends OrderLine {
  readonly usual?: UsualPrice;
}

/** What something comes to. */
export interface Cost {
  readonly total: number;
  /** Some of it by usual prices, so it is only about right. */
  readonly isAbout: boolean;
  /** Ids of lines that nobody has a price for: the total is without them. */
  readonly missing: readonly string[];
  readonly lines: readonly CostLine[];
}

export interface WorkWords {
  readonly stick: string;
  readonly pile: string;
  /** Slabs laid on their bed, in one place. */
  readonly pad: string;
}

/** Work that depends on how a frame is laid out: every stick is cut, carried and fixed, every pile is put in. */
export function workLines(t: Takeoff, words: WorkWords, lang: Language, units: LengthUnits = 'mm'): OrderLine[] {
  const sticks = t.sticks.reduce((s, x) => s + (x.material.pile || x.material.coil ? 0 : x.count), 0);
  const line = { kind: 'work', unit: 'pcs' } as const;
  return [
    ...(sticks ? [{ ...line, id: 'work', priceKey: 'work', name: words.stick, count: sticks }] : []),
    ...t.sticks.flatMap(({ material: m, buy, count }) =>
      isPad(m)
        ? [{ ...line, id: `work-${m.id}`, priceKey: `work-${m.id}`, name: `${words.pad}: ${materialName(m, lang, units)}`, count }]
        : m.pile
          ? buy.map((b) => ({
              ...line,
              id: `work-${m.id}@${Math.round(b.stock)}`,
              priceKey: `work-${m.id}`,
              name: `${words.pile}: ${materialName(m, lang, units)}`,
              length: b.stock,
              count: b.count,
            }))
          : [],
    ),
  ];
}

/** The usual price of a line in a country. */
function usualOf(l: OrderLine, find: Find, region: ReturnType<typeof regionOf>): Known | null {
  if (l.kind === 'work') {
    const pile = l.priceKey === 'work' ? undefined : find(l.priceKey.slice('work-'.length));
    return pile?.kind === 'stick' ? pileWork(region, pile, l.length ?? 0) : stickWork(region);
  }
  if (l.kind === 'mortar') return null;
  const m = find(l.priceKey);
  if (m) return usualPrice(region, m, l.length);
  return usualPart(region, l.id.split('@')[0]!, parseFloat(l.id.split('@')[1] ?? '0'), l.mass && l.mass / l.count);
}

/** Lines with the prices the user has typed, and where there is none with what the thing usually costs in the country of the project. */
export function withPrices(lines: readonly OrderLine[], model: Priced, find: Find): CostLine[] {
  const region = regionOf(model);
  const usual = inOwnMoney(model);
  const own = model.settings.prices;
  const with_ = (l: OrderLine, price: Price) => ({ ...l, price, total: price.value * quantity(l, price.per) });
  return lines.map((l): CostLine => {
    const typed = own[l.id] ?? own[l.priceKey];
    if (typed) return with_(l, typed);
    const known = usual ? usualOf(l, find, region) : null;
    return known ? { ...with_(l, known.price), usual: known.from } : l;
  });
}

export function sumOf(lines: readonly CostLine[]): Cost {
  return {
    total: lines.reduce((s, l) => s + (l.total ?? 0), 0),
    isAbout: lines.some((l) => l.usual),
    missing: lines.filter((l) => l.total === undefined).map((l) => l.id),
    lines,
  };
}

export const NO_WORDS: OrderWords = {
  fastener: {
    roofScrews: '',
    sheetScrews: '',
    staples: '',
    screw: '',
    nail: '',
    bolt: '',
    strap: '',
    block: '',
    clip: '',
    ringNail: '',
    plateScrew: '',
  },
};
/** What a takeoff costs with the work, for comparing: its lines have no names. */
export const costOf = (t: Takeoff, model: Priced, find: Find): Cost =>
  sumOf(withPrices([...orderLines(t, 'en', NO_WORDS), ...workLines(t, { stick: '', pile: '', pad: '' }, 'en')], model, find));
