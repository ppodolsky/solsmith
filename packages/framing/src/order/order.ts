import { COATINGS } from '@buildkit/physics';
import {
  boardFeet,
  densityOf,
  isWood,
  massPerMetre,
  materialName,
  type BlockMaterial,
  type Language,
  type MaterialKind,
} from '../materials/materials';
import { GALLON, PRODUCTS } from '../materials/coatings';
import type { CoatNeed } from '../protect/amounts';
import type { Price, PriceUnit } from '../model/model';
import { fastenerSize } from '../joints';
import { partName, PARTS } from '../materials/parts';
import type { FastenerTakeoff, PartTakeoff, StickTakeoff, Takeoff } from './takeoff';
import { feetInches, type LengthUnits } from '../materials/units';

const POUND = 0.45359237;

export type OrderUnit = 'pcs' | 'sheets' | 'rolls' | 'packs' | 'm3' | 'cans';

/** `stick`: timber; `metal`: steel by length; `plate`: steel sheets; `part`: hardware; `coat`: paint and preservative. */
export type OrderKind = MaterialKind | 'metal' | 'plate' | 'pile' | 'pipe' | 'mortar' | 'part' | 'fastener' | 'coat';

/** How a kind of material can be priced, the usual way first. */
export const PRICED_BY: Readonly<Record<OrderKind, readonly PriceUnit[]>> = {
  stick: ['m3', 'm', 'pcs', 'bf', 'ft'],
  metal: ['m', 'kg', 't', 'pcs', 'ft', 'lb'],
  pile: ['pcs', 'm', 'ft'],
  pipe: ['m', 'pcs', 'ft'],
  block: ['pcs', 'm3'],
  mortar: ['m3', 'kg', 't'],
  bulk: ['m3', 't'],
  unit: ['pcs', 'm2'],
  sheet: ['pcs', 'm2'],
  plate: ['kg', 't', 'pcs', 'm2', 'lb'],
  cover: ['m2', 'm', 'ft', 'pcs'],
  roll: ['pcs'],
  slab: ['pcs', 'm2', 'm3'],
  part: ['pcs'],
  fastener: ['pcs'],
  coat: ['pcs', 'l', 'gal'],
};

/** One thing to buy. */
export interface OrderLine {
  readonly id: string;
  /** The material (all its lengths share a price, unless it is per piece) or fastener. */
  readonly priceKey: string;
  readonly kind: OrderKind;
  readonly name: string;
  /** Length of the piece, mm (sticks and roofing). */
  readonly length?: number;
  readonly count: number;
  readonly unit: OrderUnit;
  /** Of a can. */
  readonly litres?: number;
  /** m³ and m² of what is bought. */
  readonly volume?: number;
  readonly area?: number;
  /** Board feet, by nominal size where there is one. */
  readonly boardFeet?: number;
  /** kg, for steel, piles and hardware whose weight is known. */
  readonly mass?: number;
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
  const kind = ({ material: m }: StickTakeoff): OrderKind => (m.pile ? 'pile' : isWood(m) ? 'stick' : m.coil ? 'pipe' : 'metal');
  for (const s of t.sticks)
    for (const b of s.buy)
      lines.push({
        id: `${s.material.id}@${Math.round(b.stock)}`,
        priceKey: s.material.id,
        kind: kind(s),
        name: materialName(s.material, lang, units),
        length: b.stock,
        count: b.count,
        unit: 'pcs',
        ...(isWood(s.material)
          ? {
              volume: (s.material.width * s.material.height * b.stock * b.count) / 1e9,
              boardFeet: boardFeet(s.material, b.stock * b.count),
            }
          : { mass: (massPerMetre(s.material)! * b.stock * b.count) / 1000 }),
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
    else if (m.kind === 'unit')
      for (const z of p.sizes ?? [])
        lines.push({
          id: `${m.id}@${z.width}x${z.height}`,
          priceKey: m.id,
          kind: m.kind,
          name: `${name}, ${units === 'mm' ? `${z.width}×${z.height}` : `${feetInches(z.width)} × ${feetInches(z.height)}`}`,
          count: z.count,
          unit: 'pcs',
          area: (z.width * z.height * z.count) / 1e6,
        });
    else if (m.kind === 'bulk' || m.kind === 'block') {
      const volume = p.boughtVolume!;
      const mass = volume * densityOf(m)!;
      lines.push({ id: m.id, priceKey: m.id, kind: m.kind, name, count: p.pieces, unit: m.kind === 'bulk' ? 'm3' : 'pcs', volume, mass });
      if (m.kind === 'block' && p.mortar) lines.push(mortarLine(m, p.mortar, lang));
    } else
      lines.push({
        id: m.id,
        priceKey: m.id,
        kind: p.boughtMass ? 'plate' : m.kind,
        name,
        count: p.pieces,
        unit: m.kind === 'roll' ? (m.unit === 'roll' ? 'rolls' : 'packs') : m.kind === 'sheet' ? 'sheets' : 'pcs',
        area: p.boughtArea,
        ...(p.boughtMass ? { mass: p.boughtMass } : p.boughtVolume ? { volume: p.boughtVolume } : {}),
      });
  }
  for (const p of t.parts) {
    const mass = p.part === 'pile-cap' ? undefined : PARTS[p.part].mass;
    lines.push({
      id: p.length ? `${p.part}@${p.length}` : p.part,
      priceKey: p.part,
      kind: 'part',
      name: p.part === 'pile-cap' ? capName(p, lang) : partName(p.part, lang, p.length),
      count: p.count,
      unit: 'pcs',
      ...(mass ? { mass: mass * p.count } : {}),
    });
  }
  for (const f of t.fasteners) {
    const size =
      'd' in f && f.d > 0 ? { id: `${f.id}-${f.d}x${f.length}`, name: ` ${fastenerSize(f.id, f, units)}` } : { id: f.id, name: '' };
    lines.push({
      id: size.id,
      priceKey: size.id,
      kind: 'fastener',
      name: `${words.fastener[f.id]}${size.name}`,
      count: f.count,
      unit: 'pcs',
      ...('d' in f ? {} : { rough: true }),
    });
  }
  lines.push(...t.coats.flatMap((c) => canLines(c, lang)));
  return lines.map((l) => {
    const price = prices[l.id] ?? prices[l.priceKey];
    return price ? { ...l, price, total: price.value * quantity(l, price.per) } : l;
  });
}

/** A line for every size of can. */
const canLines = (c: CoatNeed, lang: Language): OrderLine[] =>
  c.cans.map(({ litres, count }) => ({
    id: `coat-${c.id}@${Math.round(litres * 100) / 100}`,
    priceKey: `coat-${c.id}`,
    kind: 'coat',
    name: PRODUCTS[c.id].label[lang],
    litres,
    count,
    unit: 'cans',
    volume: (litres * count) / 1000,
    mass: ((litres * count) / 1000) * COATINGS[c.id].value.density,
  }));

/** Thin joints are glued, thick ones laid in mortar. */
function mortarLine(m: BlockMaterial, volume: number, lang: Language): OrderLine {
  const isGlue = m.joint < 5;
  const name = isGlue ? { en: 'Thin-joint glue for blocks', ru: 'Клей для блоков' } : { en: 'Masonry mortar', ru: 'Раствор кладочный' };
  const id = isGlue ? 'glue' : 'mortar';
  return { id: `${id}-${m.id}`, priceKey: `${id}-${m.id}`, kind: 'mortar', name: name[lang], count: Math.ceil(volume * 100) / 100, unit: 'm3', volume, mass: volume * (isGlue ? GLUE : MORTAR), rough: true }; // prettier-ignore
}
const [GLUE, MORTAR] = [1500, 1800]; // kg/m³

const capName = (p: PartTakeoff, lang: Language) =>
  `${lang === 'ru' ? 'Оголовок сваи, пластина' : 'Pile cap plate'} ${Math.round(p.length!)}×${Math.round(p.length!)}`;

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
    case 'kg':
      return l.mass ?? 0;
    case 't':
      return (l.mass ?? 0) / 1000;
    case 'lb':
      return (l.mass ?? 0) / POUND;
    case 'l':
      return (l.volume ?? 0) * 1000;
    case 'gal':
      return ((l.volume ?? 0) * 1000) / GALLON;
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

/** CSV with a byte order mark, so Excel reads Cyrillic. Columns: name, length, count, unit, m³, m², kg, price, priced per, total. */
export function orderCsv(lines: readonly OrderLine[], o: CsvOptions): string {
  const sep = o.decimal === ',' ? ';' : ',';
  const num = (v: number | undefined, digits: number) =>
    v == null ? '' : String(Math.round(v * 10 ** digits) / 10 ** digits).replace('.', o.decimal);
  const rows = lines.map((l) => [
    l.rough ? `${l.name} (${o.roughMark})` : l.name,
    l.length != null && o.length ? o.length(l.length) : num(l.length, 0),
    num(l.count, l.unit === 'm3' ? 2 : 0),
    o.units[l.unit],
    num(l.volume, 3),
    num(l.area, 2),
    num(l.mass, 1),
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
