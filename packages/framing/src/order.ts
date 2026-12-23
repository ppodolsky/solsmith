import { boardFeet, materialName, type Language, type MaterialKind } from './materials';
import type { Price, PriceUnit } from './model';
import type { FastenerTakeoff, Takeoff } from './takeoff';
import type { LengthUnits } from './units';

export type OrderUnit = 'pcs' | 'sheets' | 'rolls' | 'packs';

/** How a kind of material can be priced, the usual way first. */
export const PRICED_BY: Readonly<Record<MaterialKind | 'fastener', readonly PriceUnit[]>> = {
  stick: ['m3', 'm', 'pcs', 'bf', 'ft'],
  sheet: ['pcs', 'm2'],
  cover: ['m2', 'm', 'ft', 'pcs'],
  roll: ['pcs'],
  slab: ['pcs', 'm2', 'm3'],
  fastener: ['pcs'],
};

/** One thing to buy. */
export interface OrderLine {
  readonly id: string;
  /** The material (all its lengths share a price, unless it is per piece) or fastener. */
  readonly priceKey: string;
  readonly kind: MaterialKind | 'fastener';
  readonly name: string;
  /** Length of the piece, mm (sticks and roofing). */
  readonly length?: number;
  readonly count: number;
  readonly unit: OrderUnit;
  /** m³ and m² of what is bought. */
  readonly volume?: number;
  readonly area?: number;
  /** Board feet, by nominal size where there is one. */
  readonly boardFeet?: number;
  /** A rough count from common rates. */
  readonly rough?: boolean;
  readonly price?: Price;
  readonly total?: number;
}

export interface OrderWords {
  readonly fastener: Readonly<Record<FastenerTakeoff['id'], string>>;
}

export function orderLines(
  t: Takeoff,
  lang: Language,
  words: OrderWords,
  prices: Readonly<Record<string, Price>> = {},
  units: LengthUnits = 'mm',
): OrderLine[] {
  const lines: OrderLine[] = [];
  for (const s of t.sticks)
    for (const b of s.buy)
      lines.push({
        id: `${s.material.id}@${Math.round(b.stock)}`,
        priceKey: s.material.id,
        kind: 'stick',
        name: materialName(s.material, lang, units),
        length: b.stock,
        count: b.count,
        unit: 'pcs',
        volume: (s.material.width * s.material.height * b.stock * b.count) / 1e9,
        boardFeet: boardFeet(s.material, b.stock * b.count),
      });
  for (const p of t.panels) {
    const m = p.material;
    const name = materialName(m, lang, units);
    if (m.kind === 'cover')
      for (const l of p.lengths ?? [])
        lines.push({
          id: `${m.id}@${l.length}`,
          priceKey: m.id,
          kind: m.kind,
          name,
          length: l.length,
          count: l.count,
          unit: 'sheets',
          area: (l.length * m.coverWidth * l.count) / 1e6,
        });
    else
      lines.push({
        id: m.id,
        priceKey: m.id,
        kind: m.kind,
        name,
        count: p.pieces,
        unit: m.kind === 'roll' ? (m.unit === 'roll' ? 'rolls' : 'packs') : m.kind === 'sheet' ? 'sheets' : 'pcs',
        area: p.boughtArea,
        ...(p.boughtVolume ? { volume: p.boughtVolume } : {}),
      });
  }
  for (const f of t.fasteners)
    lines.push({ id: f.id, priceKey: f.id, kind: 'fastener', name: words.fastener[f.id], count: f.count, unit: 'pcs', rough: true });
  return lines.map((l) => {
    const price = prices[l.id] ?? prices[l.priceKey];
    return price ? { ...l, price, total: price.value * quantity(l, price.per) } : l;
  });
}

/** How much of a line there is in the unit it is priced by. */
export function quantity(l: OrderLine, per: PriceUnit): number {
  switch (per) {
    case 'm3':
      return l.volume ?? 0;
    case 'm2':
      return l.area ?? 0;
    case 'm':
      return ((l.length ?? 0) * l.count) / 1000;
    case 'ft':
      return ((l.length ?? 0) * l.count) / 304.8;
    case 'bf':
      return l.boardFeet ?? 0;
    case 'pcs':
      return l.count;
  }
}

export interface CsvOptions {
  readonly headers: readonly string[];
  readonly units: Readonly<Record<OrderUnit, string>>;
  readonly per: Readonly<Record<PriceUnit, string>>;
  /** "," or "."; with a comma the cells are separated by ";" as spreadsheets in those locales expect. */
  readonly decimal: string;
  readonly roughMark: string;
  /** Writes a length its own way (feet); millimetres when left out. */
  readonly length?: (mm: number) => string;
}

/** CSV with a byte order mark, so Excel reads Cyrillic. Columns: name, length, count, unit, m³, m², price, priced per, total. */
export function orderCsv(lines: readonly OrderLine[], o: CsvOptions): string {
  const sep = o.decimal === ',' ? ';' : ',';
  const num = (v: number | undefined, digits: number) =>
    v == null ? '' : String(Math.round(v * 10 ** digits) / 10 ** digits).replace('.', o.decimal);
  const rows = lines.map((l) => [
    l.rough ? `${l.name} (${o.roughMark})` : l.name,
    l.length != null && o.length ? o.length(l.length) : num(l.length, 0),
    num(l.count, 0),
    o.units[l.unit],
    num(l.volume, 3),
    num(l.area, 2),
    num(l.price?.value, 2),
    l.price ? o.per[l.price.per] : '',
    num(l.total, 2),
  ]);
  return `\uFEFF${[o.headers, ...rows].map((r) => r.map((c) => cell(c, sep)).join(sep)).join('\r\n')}\r\n`;
}

/** Quotes a cell where needed; text that a spreadsheet would run as a formula gets a leading apostrophe. */
function cell(text: string, sep: string): string {
  const safe = /^[=+\-@\t]/.test(text) && !/^-?[\d.,]+$/.test(text) ? `'${text}` : text;
  return safe.includes(sep) || /["\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
