import { COATINGS } from '@buildkit/physics';
import { FOOT, FT2, FT3, GALLON, POUND, YD3 } from '@buildkit/geometry/units';
import {
  isPad,
  boardFeet,
  densityOf,
  isWood,
  massPerMetre,
  materialName,
  type BlockMaterial,
  type Language,
  type MaterialKind,
} from '../materials/materials';
import { PRODUCTS } from '../materials/coatings';
import type { CoatNeed } from '../protect/amounts';
import type { Price, PriceUnit } from '../model/model';
import { fastenerSize } from '../joints';
import { connectorOf } from '../materials/connectors';
import { partName, PARTS } from '../materials/parts';
import { partKey, type FastenerTakeoff, type PartTakeoff, type StickTakeoff, type Takeoff } from './takeoff';
import { feetInches, type LengthUnits } from '../materials/units';

export type OrderUnit = 'pcs' | 'sheets' | 'rolls' | 'packs' | 'm3' | 'cans';

/** `stick`: timber; `metal`: steel by length; `plate`: steel sheets; `part`: hardware; `coat`: paint and preservative; `work`: hours at a usual rate. */
export type OrderKind = MaterialKind | 'metal' | 'plate' | 'pile' | 'pipe' | 'mortar' | 'part' | 'fastener' | 'coat' | 'work';

/** How a kind of material can be priced, the usual way first. */
export const PRICED_BY: Readonly<Record<OrderKind, readonly PriceUnit[]>> = {
  stick: ['m3', 'm', 'pcs', 'bf', 'ft'],
  metal: ['m', 'kg', 't', 'pcs', 'ft', 'lb'],
  pile: ['pcs', 'm', 'ft'],
  pipe: ['m', 'pcs', 'ft'],
  block: ['pcs', 'm3', 'yd3'],
  mortar: ['m3', 'kg', 't', 'yd3', 'lb'],
  bulk: ['m3', 't', 'yd3'],
  unit: ['pcs', 'm2', 'ft2'],
  sheet: ['pcs', 'm2', 'ft2'],
  plate: ['kg', 't', 'pcs', 'm2', 'ft2', 'lb'],
  cover: ['m2', 'm', 'ft2', 'ft', 'pcs'],
  roll: ['pcs'],
  slab: ['pcs', 'm2', 'm3', 'ft2'],
  part: ['pcs'],
  fastener: ['pcs'],
  coat: ['pcs', 'l', 'gal'],
  work: ['pcs'],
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
  readonly fastener: Readonly<Record<Exclude<FastenerTakeoff['id'], 'connector'>, string>>;
}

/** What a line of fasteners is called, and its id: connectors have names of their own. */
function sizeOf(f: FastenerTakeoff, lang: Language, words: OrderWords, units: LengthUnits): { readonly id: string; readonly name: string } {
  if (f.id === 'connector') return { id: `connector-${f.part}`, name: connectorOf(f.part)!.name[lang] };
  const name = words.fastener[f.id];
  return 'd' in f && f.d > 0 ? { id: `${f.id}-${f.d}x${f.length}`, name: `${name} ${fastenerSize(f.id, f, units)}` } : { id: f.id, name };
}

export function orderLines(
  t: Takeoff,
  lang: Language,
  words: OrderWords,
  prices: Readonly<Record<string, Price>> = {},
  units: LengthUnits = 'mm',
): OrderLine[] {
  const lines: OrderLine[] = [];
  const kind = ({ material: m }: StickTakeoff): OrderKind =>
    isPad(m) ? 'block' : m.pile ? 'pile' : isWood(m) ? 'stick' : m.coil ? 'pipe' : 'metal';
  for (const s of t.sticks)
    for (const b of s.buy)
      lines.push({
        id: isPad(s.material) ? s.material.id : `${s.material.id}@${Math.round(b.stock)}`,
        priceKey: s.material.id,
        kind: kind(s),
        name: materialName(s.material, lang, units),
        // how thick a slab is stands in its name
        ...(!isPad(s.material) && { length: b.stock }),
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
      id: partKey(p),
      priceKey: p.d ? partKey(p) : p.part,
      kind: 'part',
      name: p.part === 'pile-cap' ? capName(p, lang, units) : partName({ ...p, part: p.part }, lang, units),
      count: p.count,
      unit: 'pcs',
      ...(mass ? { mass: mass * p.count } : {}),
    });
  }
  for (const f of t.fasteners) {
    const size = sizeOf(f, lang, words, units);
    lines.push({
      id: size.id,
      priceKey: size.id,
      kind: 'fastener',
      name: size.name,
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

const capName = (p: PartTakeoff, lang: Language, units: LengthUnits) => {
  const side = units === 'mm' ? String(Math.round(p.length!)) : feetInches(p.length!);
  return `${lang === 'ru' ? 'Оголовок сваи, пластина' : 'Pile cap plate'} ${side}×${side}`;
};

/** How much of a line there is in the unit it is priced by. */
export function quantity(l: OrderLine, per: PriceUnit): number {
  switch (per) {
    case 'm3':
      return l.volume ?? 0;
    case 'm2':
      return l.area ?? 0;
    case 'yd3':
      return (l.volume ?? 0) / YD3;
    case 'ft2':
      return (l.area ?? 0) / FT2;
    case 'm':
      return ((l.length ?? 0) * l.count) / 1000;
    case 'ft':
      return ((l.length ?? 0) * l.count) / FOOT;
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
  /** What the columns are in; the headers say it. In feet: lengths in feet and inches, then ft³, ft² and lb, and what is poured in yd³. */
  readonly in: LengthUnits;
}
/** One of the unit of a column, in SI. */
const COLUMNS: Readonly<
  Record<
    LengthUnits,
    { readonly poured: number; readonly volume: number; readonly area: number; readonly mass: number; readonly can: number }
  >
> = {
  mm: { poured: 1, volume: 1, area: 1, mass: 1, can: 1 },
  ftin: { poured: YD3, volume: FT3, area: FT2, mass: POUND, can: GALLON },
};

/** CSV with a byte order mark, so Excel reads Cyrillic. Columns: name, length, count, unit, volume, area, mass, price, priced per, total. */
export function orderCsv(lines: readonly OrderLine[], o: CsvOptions): string {
  const { poured, volume, area, mass, can } = COLUMNS[o.in];
  const num = (v: number | undefined, digits: number, unit = 1) =>
    v == null ? '' : String(Math.round((v / unit) * 10 ** digits) / 10 ** digits).replace('.', o.decimal);
  const inCan = o.per[o.in === 'ftin' ? 'gal' : 'l'];
  const nameOf = (l: OrderLine) => (l.litres === undefined ? l.name : `${l.name}, ${num(l.litres, 2, can)} ${inCan}`);
  const rows = lines.map((l) => [
    l.rough ? `${nameOf(l)} (${o.roughMark})` : nameOf(l),
    l.length != null && o.in === 'ftin' ? feetInches(l.length) : num(l.length, 1),
    l.unit === 'm3' ? num(l.count, 2, poured) : num(l.count, 0),
    o.units[l.unit],
    num(l.volume, 3, volume),
    num(l.area, 2, area),
    num(l.mass, 1, mass),
    num(l.price?.value, 2),
    l.price ? o.per[l.price.per] : '',
    num(l.total, 2),
  ]);
  return csvOf([o.headers, ...rows], o.decimal);
}

/** Rows as a file that spreadsheets open: with a decimal comma its cells are separated by ";". */
export function csvOf(rows: readonly (readonly string[])[], decimal: string): string {
  const sep = decimal === ',' ? ';' : ',';
  return `\uFEFF${rows.map((r) => r.map((c) => cell(c, sep)).join(sep)).join('\r\n')}\r\n`;
}

/** Quotes a cell where needed; text that a spreadsheet would run as a formula gets a leading apostrophe. */
function cell(text: string, sep: string): string {
  const safe = /^[=+\-@\t]/.test(text) && !/^-?[\d.,]+$/.test(text) ? `'${text}` : text;
  return safe.includes(sep) || /["\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
