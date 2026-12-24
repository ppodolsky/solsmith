import { PRICED_BY, type CostLine, type OrderLine, type StandardSizes, type Price, type PriceUnit } from '@buildkit/framing';

const IMPERIAL: readonly PriceUnit[] = ['ft', 'ft2', 'yd3', 'bf', 'lb', 'gal'];
const METRIC: readonly PriceUnit[] = ['m', 'm2', 'm3', 'kg', 't', 'l'];

/** Units a kind of material can be priced by, in the units of the preset; `now` is the one in use. */
export function priceUnits(kind: OrderLine['kind'], preset: StandardSizes, now?: PriceUnit): readonly PriceUnit[] {
  const other = preset.units === 'mm' ? IMPERIAL : METRIC;
  const usual = kind === 'stick' ? preset.priceUnit : null;
  const list = PRICED_BY[kind].filter((u) => u === usual || u === now || !other.includes(u));
  return usual ? [usual, ...list.filter((u) => u !== usual)] : list;
}

/** Lines with a length, and cans, are priced one by one when the price is per piece: a longer stick costs more. */
export const pricedByLine = (lines: readonly OrderLine[], per: PriceUnit): boolean =>
  per === 'pcs' && lines.some((l) => l.length != null || l.litres != null);

/** The price somebody has typed; what a thing usually costs is not one. */
export const typedOf = (l: CostLine | undefined): Price | undefined => (l?.usual ? undefined : l?.price);
/** The unit a material's lines are priced by now, if any price is typed. */
export const unitOf = (lines: readonly CostLine[]): PriceUnit | undefined => typedOf(lines.find(typedOf))?.per;

/** Prices of a material after its unit changes: the number stays, except to and from "per piece", where it would mean something else. */
export function reprice(lines: readonly CostLine[], per: PriceUnit): Record<string, Price | null> {
  const first = lines[0]!;
  const price = typedOf(first);
  const keep = price && !pricedByLine(lines, per) && !pricedByLine(lines, price.per) ? { ...price, per } : null;
  return Object.fromEntries([...lines.map((l) => [l.id, null]), [first.priceKey, keep]]) as Record<string, Price | null>;
}
