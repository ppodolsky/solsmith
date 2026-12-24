import { DENSITY } from '@buildkit/physics';
import { connectorOf } from '../materials/connectors';
import { isPad, massPerMetre, stuffOf, substanceOf, type Material, type StickMaterial } from '../materials/materials';
import { presetOf, type BuiltInId } from '../materials/presets';
import type { FramingModel, Price } from '../model/model';
import { au } from './au';
import { ca } from './ca';
import { DECK_PRICES } from './decking';
import { DUCT_PRICES, type DuctGoods } from './ducts';
import { eu } from './eu';
import { ru } from './ru';
import { guess, type Goods, type RegionPrices, type UsualPrice } from './types';
import { uk } from './uk';
import { us } from './us';

export const PRICES: Readonly<Record<BuiltInId, RegionPrices>> = { ru, eu, uk, us, ca, au };

/** What the work on a frame takes; the prices of an hour are by country. */
export const WORK = {
  stick: guess('hours to cut, carry and fix a stick: a third of what crews take for the same roofs by the m²', 0.25, 'pcs'),
  deeper: guess('part of the price of screwing a pile in that a metre more adds, by the list of a Moscow crew', 0.12, 'm'),
  longer: guess('the same of the price of a pile', 0.3, 'm'),
  welded: guess('price of clamps and plates against that of the steel in them', 3, 'kg'),
  bracket: guess('kg of a rail bracket of 50 × 6 bar with its screws', 1, 'kg'),
  ringed: guess('price of a ring nail or a screw for steel plates against a plain one of its size', 1.5, 'pcs'),
  pad: guess('hours to dig a bed for slabs, ram gravel in it and lay them level, for one place', 0.7, 'pcs'),
  cap: guess('mm of the plate on the head of a pile', 6, 'pcs'),
} as const;

/** Minutes of a carpenter for one fastener with the hole it needs, and for a seat or a notch. */
export const MINUTES = {
  screw: guess('a screw driven in, longer ones with a hole first', 0.5, 'pcs'),
  nail: guess('a nail by hand', 0.25, 'pcs'),
  ringNail: guess('a short nail through a steel plate', 0.2, 'pcs'),
  plateScrew: guess('a short screw through a steel plate', 0.2, 'pcs'),
  bolt: guess('a hole through both sticks, the bolt, washers and the nut', 4, 'pcs'),
  strap: guess('a strap held in its place', 1, 'pcs'),
  block: guess('a block sawn, treated and held in its place', 5, 'pcs'),
  clip: guess('a clip with its screw', 0.3, 'pcs'),
  connector: guess('a connector set to its line and held', 1.5, 'pcs'),
  cut: guess('a seat or a notch marked, sawn and tried', 4, 'pcs'),
} as const;

/** The country whose prices a project goes by. */
export const regionOf = (m: Pick<FramingModel, 'preset'>): BuiltInId => (typeof m.preset === 'string' ? m.preset : m.preset.base);
/** What the project counts money in. */
export const moneyOf = (m: Pick<FramingModel, 'preset' | 'settings'>): string => m.settings.currency || presetOf(m.preset).currency;
/** Whether that is the money of its country: usual prices are in no other. */
export const inOwnMoney = (m: Pick<FramingModel, 'preset' | 'settings'>): boolean => moneyOf(m) === presetOf(regionOf(m)).currency;

const GOODS: Readonly<Partial<Record<ReturnType<typeof stuffOf>, Goods>>> = {
  aac400: 'aac',
  aac500: 'aac',
  brickHollow: 'brick',
  mortar: 'screed',
  lime: 'plaster',
};
/** Under which name the price of a material is kept; null for timber and piles, which have their own. */
function goodsOf(m: Material): Goods | null {
  const stuff = stuffOf(m);
  switch (m.kind) {
    case 'stick':
      return stickGoods(m);
    case 'sheet':
      if (m.substance === 'steel') return 'plate';
      if (stuff === 'softwood') return m.thickness < 18 ? 'lining' : m.thickness > 25 || m.id === 'na-floor' ? 'floor' : 'siding';
      return stuff === 'plywood' || stuff === 'gypsum' ? stuff : 'osb';
    case 'cover':
      return m.id.includes('tile') ? 'metalTile' : 'cover';
    case 'roll':
      if (m.unit === 'pack') return 'shingles';
      return m.stuff ? ((GOODS[stuff] ?? stuff) as Goods) : 'underlay';
    case 'unit':
      return m.opening === 'door' ? 'door' : ({ wood: 'windowWood', aluminium: 'windowAlu' } as Partial<Record<string, Goods>>)[m.build?.frame ?? ''] ?? ((m.build?.glass ?? '').startsWith("triple") ? 'window3' : 'window2'); // prettier-ignore
    case 'bulk':
      return m.id.includes('sand') ? 'sand' : m.id.includes('render') ? 'render' : ((GOODS[stuff] ?? stuff) as Goods);
    default:
      return (GOODS[stuff] ?? stuff) as Goods;
  }
}
function stickGoods(m: StickMaterial): Goods | null {
  const by = substanceOf(m);
  const shape = m.profile?.shape;
  if (by === 'plastic') return m.width > 60 ? 'drain' : m.width > 35 ? 'pe40' : m.width > 20 ? 'pe32' : 'pex';
  if (isPad(m)) return 'paver';
  if (m.pile) return by === 'concrete' ? 'concretePile' : m.pile.helix ? null : 'steelPile';
  if (by === 'concrete') return 'lintel';
  if (by !== 'steel') return null;
  return shape === 'round' ? 'rebar' : shape === 'channel' || shape === 'beam' ? shape : 'tube';
}

/** A price with the entry it comes from. */
export interface Known {
  readonly price: Price;
  readonly from: UsualPrice;
}
const as = (from: UsualPrice, value = from.value.value): Known => ({ price: { value, per: from.value.per }, from });
const times = ({ price, from }: Known, by: number): Known => as(from, price.value * by);

/** For a size between those that have a price, by a straight line; for others, by the size of the nearest. */
function sized(list: readonly UsualPrice[], size: number, beyond = (from: UsualPrice) => from.value.value * (size / from.size!)): Known {
  const [first] = list;
  if (!first!.size) return as(first!);
  const under = [...list].reverse().find((e) => e.size! <= size + 1);
  const over = list.find((e) => e.size! >= size - 1);
  if (!under || !over) return as((under ?? over)!, beyond((under ?? over)!));
  const [a, b] = [under.size!, over.size!];
  return as(under, b - a < 2 ? under.value.value : under.value.value + ((over.value.value - under.value.value) * (size - a)) / (b - a));
}

/** Of a pile that is longer or shorter than those that have a price; `part` of it goes with a metre. */
const byLength = (list: readonly UsualPrice[], length: number, part: number): Known => {
  const [first] = list;
  const at = (from: UsualPrice, size: number) => from.value.value * Math.max(0.4, 1 + (part * (length - size)) / 1000);
  return first!.size ? sized(list, length, (from) => at(from, from.size!)) : as(first!, at(first!, Math.max(length, USUAL_PILE)));
};
const USUAL_PILE = 3000; // mm: what the work is priced for when nothing is said

/** A screw pile, or the work of putting it in, by its Ø. */
function screwPile(region: BuiltInId, m: StickMaterial, length: number, what: 'pile' | 'work'): Known {
  const all = PRICES[region].piles;
  const [part, power] = what === 'pile' ? [WORK.longer.value.value, 1.5] : [WORK.deeper.value.value, 1];
  const of = (row: (typeof all)[number]) => byLength(row[what], length, part);
  const exact = all.find((r) => Math.abs(r.d - m.width) < 1);
  // a thicker wall is more steel for the same Ø
  const heavier = what === 'pile' ? massPerMetre(m)! / (exact?.kg ?? usualPipe(m.width)) : 1;
  if (exact) return times(of(exact), heavier);
  const over = all.find((r) => r.d > m.width);
  const under = [...all].reverse().find((r) => r.d < m.width);
  if (under && over) {
    const [a, b] = [of(under), of(over)];
    return as(a.from, heavier * (a.price.value + ((b.price.value - a.price.value) * (m.width - under.d)) / (over.d - under.d)));
  }
  const near = (under ?? over)!;
  return times(of(near), heavier * (m.width / near.d) ** power);
}
/** kg of a metre of the pipe that screw piles of a Ø are usually made of. */
const usualPipe = (d: number): number => {
  const wall = d < 100 ? 3.5 : d < 150 ? 4 : 5;
  return (Math.PI * (d - wall) * wall * DENSITY.steel) / 1e6;
};

/** What a material usually costs in a country, for a piece of some length, mm; null when nobody has said. */
export const usualPrice = (region: BuiltInId, m: Material, length = 0): Known | null =>
  m.kind === 'stick' && m.id.includes('-duct-') ? sized(DUCT_PRICES[region].duct, m.width) : ofMaterial(region, m, length);

function ofMaterial(region: BuiltInId, m: Material, length: number): Known | null {
  const { goods, timber, wood, log, glulam } = PRICES[region];
  if (m.kind === 'stick' && m.deck) {
    const boards = DECK_PRICES[region][m.id];
    return boards ? sized(boards, length) : null;
  }
  const name = goodsOf(m);
  if (name) {
    // steel is sold by its weight, so one shape stands in for another
    const list = goods[name] ?? (name === 'beam' || name === 'channel' ? goods.tube : undefined);
    if (!list) return null;
    if (name === 'paver') return sized(list, (m as StickMaterial).width);
    if (name === 'concretePile') return times(as(list[0]!), (m as StickMaterial).width ** 2 / 300 ** 2);
    return sized(list, 'thickness' in m ? m.thickness : length);
  }
  if (m.kind !== 'stick') return null;
  if (m.pile) return screwPile(region, m, length, 'pile');
  const own = timber[m.id];
  if (own) return sized(own, length);
  if (m.id.includes('glulam')) return glulam ? as(glulam) : null;
  return as(m.profile ? (log ?? wood) : wood);
}

/** What it costs to put a pile in, or to lay slabs in one place; null where nobody has said. */
export function pileWork(region: BuiltInId, m: StickMaterial, length: number): Known | null {
  if (isPad(m)) return hoursOf(region, WORK.pad.value.value);
  if (m.pile?.helix) return screwPile(region, m, length, 'work');
  const list = PRICES[region].goods.driving;
  return list ? as(list[0]!, list[0]!.value.value * (length / 1000)) : null;
}

/** What it costs to cut a stick and put it where it belongs. */
export const stickWork = (region: BuiltInId): Known => hoursOf(region, WORK.stick.value.value);
function hoursOf(region: BuiltInId, hours: number): Known {
  const { hour } = PRICES[region];
  return as(hour, Math.round(hour.value.value * hours));
}

const CONNECTOR_GOODS = { hanger: 'hanger', angle: 'angle', tie: 'tie', cap: 'postCap', shoe: 'shoe' } as const;
function connectorPrice(region: BuiltInId, id: string): Known | null {
  const part = connectorOf(id);
  const list = part && PRICES[region].goods[CONNECTOR_GOODS[part.family]];
  return list ? sized(list, part.tall) : null;
}

/** Plain sawn timber of so many mm³. */
function perPiece(region: BuiltInId, volume: number): Known {
  const { wood } = PRICES[region];
  return { price: { value: (wood.value.value * volume) / 1e9, per: 'pcs' }, from: wood };
}

/** What goes on ducts by its Ø, screws, bolts and the like by their size, mm, and hardware by the weight of its steel; null for what is not there. */
export function usualPart(region: BuiltInId, id: string, length = 0, mass?: number): Known | null {
  const onDuct = DUCT_PRICES[region][id as DuctGoods] as readonly UsualPrice[] | undefined;
  if (onDuct) return length ? sized(onDuct, length) : as(onDuct[0]!);
  return ofHardware(region, id, length, mass);
}
function ofHardware(region: BuiltInId, id: string, length: number, mass: number | undefined): Known | null {
  const { goods } = PRICES[region];
  if (id.startsWith('connector-')) return connectorPrice(region, id.slice('connector-'.length));
  const [what, size = ''] = id.split('-');
  const [d, long] = size.split('x').map(Number) as [number, number];
  const scaled = (name: Goods, kind: { d: number; length: number }): Known | null => {
    const list = goods[name];
    return list ? times(sized(list, long), (d / kind.d) ** 2 * (list[0]!.size ? 1 : long / kind.length)) : null;
  };
  switch (what) {
    case 'screw':
      return d > 6 ? scaled('screw8', { d: 8, length: 160 }) : scaled('screw5', { d: 5, length: 80 });
    case 'ringNail':
    case 'plateScrew': {
      const plain = scaled(what === 'ringNail' ? 'nail' : 'screw5', what === 'ringNail' ? { d: 3.5, length: 90 } : { d: 5, length: 80 });
      return plain && times(plain, WORK.ringed.value.value);
    }
    case 'nail':
      return scaled('nail', { d: 3.5, length: 90 });
    case 'bolt': {
      const [one] = goods.bolt ?? [];
      return one ? as(one, (one.value.value * ((long || length) + 100)) / 250) : null;
    }
    case 'block': // about as wide as it is thick
      return perPiece(region, d * d * long);
    case 'strap':
    case 'clip':
    case 'roofScrews':
    case 'sheetScrews':
    case 'staples': {
      const [one] = goods[what] ?? [];
      return one ? as(one) : null;
    }
    default: // by the weight of its steel
  }
  // nobody has said yet what a can costs
  if (what === 'coat') return null;
  const [cap] = (id === 'pile-cap' && goods.cap) || [];
  if (cap) return as(cap);
  const kg = id === 'pile-cap' ? (length ** 2 * WORK.cap.value.value * DENSITY.steel) / 1e9 : (mass ?? WORK.bracket.value.value);
  const [plate] = goods.plate ?? [];
  return plate ? { price: { value: plate.value.value * WORK.welded.value.value * kg, per: 'pcs' }, from: plate } : null;
}
