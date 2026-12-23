import { BOARD_FOOT, feetInches, FT2, type LengthUnits } from './units';

/**
 * Materials as data. Sizes are millimetres. There are no prices here on purpose: they differ by
 * shop and by week, so the user types them.
 */
export interface Localized {
  readonly en: string;
  readonly ru: string;
}
export type Language = keyof Localized;

/**
 * `standard`: the size is in the standard, maker's or merchant's sheet named in `source`.
 * `typical`: a common shop size with no document behind it here — ask the supplier.
 * `custom`: entered by the user.
 */
export type Basis = 'standard' | 'typical' | 'custom';

interface MaterialBase {
  readonly id: string;
  /** What it is, without the size ("Board, pine"). */
  readonly label: Localized;
  readonly basis: Basis;
  readonly source?: string;
  /** The label already says the size (`OSB 7/16", 4×8 ft`). */
  readonly sized?: boolean;
}

/** Timber and other linear stock with a rectangular section. */
export interface StickMaterial extends MaterialBase {
  readonly kind: 'stick';
  /** The smaller side of the section. */
  readonly width: number;
  /** The larger side of the section. */
  readonly height: number;
  /** Lengths it is sold in, ascending. */
  readonly stock: readonly number[];
  /** Nominal size in inches, for board feet (North America). */
  readonly nominal?: { readonly thickness: number; readonly width: number };
}

/** Boards sold whole: plywood, OSB, drywall. */
export interface SheetMaterial extends MaterialBase {
  readonly kind: 'sheet';
  readonly length: number;
  readonly width: number;
  readonly thickness: number;
}

/** Roofing cut to length by the supplier: profiled sheet, metal tile. */
export interface CoverMaterial extends MaterialBase {
  readonly kind: 'cover';
  /** Width one sheet covers once lapped with the next. */
  readonly coverWidth: number;
  readonly thickness: number;
  readonly maxLength: number;
}

/** Sold by area: membranes in rolls, shingles in bundles. */
export interface RollMaterial extends MaterialBase {
  readonly kind: 'roll';
  /** Gross area of one roll or pack, m². */
  readonly area: number;
  readonly unit: 'roll' | 'pack';
  readonly thickness: number;
}

/** Insulation slabs or batts. */
export interface SlabMaterial extends MaterialBase {
  readonly kind: 'slab';
  readonly length: number;
  readonly width: number;
  readonly thickness: number;
}

export type PanelMaterial = SheetMaterial | CoverMaterial | RollMaterial | SlabMaterial;
export type Material = StickMaterial | PanelMaterial;
export type MaterialKind = Material['kind'];

const g = (v: number): string => String(Math.round(v * 10) / 10);

/** The size part of a name: "50×150", "2×6 (38×140)", "2500×1250×12"; in feet and inches "2×6". */
export function sizeOf(m: Material, units: LengthUnits = 'mm'): string {
  const len = units === 'mm' ? g : feetInches;
  const by = units === 'mm' ? '×' : ' × ';
  switch (m.kind) {
    case 'stick': {
      const size = [m.width, m.height].map(units === 'mm' && m.nominal ? (v) => String(Math.round(v)) : len).join(by);
      if (!m.nominal) return size;
      const name = `${m.nominal.thickness}×${m.nominal.width}`;
      return units === 'mm' ? `${name} (${size})` : name;
    }
    case 'sheet':
    case 'slab':
      return [m.length, m.width, m.thickness].map(len).join(by);
    case 'cover':
      return len(m.coverWidth);
    case 'roll':
      return units === 'mm' ? `${g(m.area)} m²` : `${Math.round(m.area / FT2)} ft²`;
  }
}

/** "Board 50×150"; covering and rolls carry their own names. */
export const materialName = (m: Material, lang: Language, units: LengthUnits = 'mm'): string => {
  const label = m.label[lang] || m.label.en;
  if (m.kind === 'cover') return label;
  if (m.sized) return label;
  const size = sizeOf(m, units);
  if (m.kind === 'roll') return `${label}, ${lang === 'ru' ? size.replace('m²', 'м²').replace('ft²', 'фут²').replace('.', ',') : size}`;
  return `${label} ${size}`;
};

/** Section area of a stick, mm². */
export const sectionArea = (m: StickMaterial): number => m.width * m.height;

/** Board feet in `length` mm of a stick: by nominal size where it has one, as lumber is sold. */
export const boardFeet = (m: StickMaterial, length: number): number =>
  m.nominal ? ((m.nominal.thickness * m.nominal.width) / 12) * (length / 304.8) : (sectionArea(m) * length) / 1e9 / BOARD_FOOT;

export const isStick = (m: Material | undefined): m is StickMaterial => m?.kind === 'stick';
export const isPanelMaterial = (m: Material | undefined): m is PanelMaterial => !!m && m.kind !== 'stick';

/** Problems with a material typed in by the user, as field names; empty when it is usable. */
export function invalidFields(m: Material): string[] {
  const bad: string[] = [];
  const positive = (key: string, v: number, max = 100_000) => {
    if (!(Number.isFinite(v) && v > 0 && v <= max)) bad.push(key);
  };
  switch (m.kind) {
    case 'stick':
      positive('width', m.width, 2000);
      positive('height', m.height, 2000);
      if (!m.stock.length || m.stock.some((s) => !(s > 0 && s <= 30_000))) bad.push('stock');
      break;
    case 'sheet':
    case 'slab':
      positive('length', m.length);
      positive('width', m.width);
      positive('thickness', m.thickness, 1000);
      break;
    case 'cover':
      positive('coverWidth', m.coverWidth, 5000);
      positive('maxLength', m.maxLength);
      break;
    case 'roll':
      positive('area', m.area, 1000);
      break;
  }
  return bad;
}
