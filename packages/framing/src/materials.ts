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

export type Substance = 'wood' | 'steel' | 'concrete';
/** kg/m³; reinforced concrete as pile makers weigh it. Timber is bought by volume, not weighed here. */
export const DENSITY = { steel: 7850, concrete: 2500 } as const;

/**
 * The section of a stick that is not a solid rectangle. It sits centred in `width` × `height`;
 * corner radii are left out. `web` and `flange` are the thicknesses of channels and beams.
 */
export type Profile =
  | { readonly shape: 'tube' | 'pipe' | 'angle'; readonly wall: number }
  | { readonly shape: 'round' }
  | { readonly shape: 'channel' | 'beam'; readonly web: number; readonly flange: number };
export type ProfileShape = Profile['shape'];
export const PROFILE_SHAPES: readonly ProfileShape[] = ['tube', 'pipe', 'round', 'angle', 'channel', 'beam'];

/** What makes a stick a pile: its lower end, and the blade of a screw pile. */
export interface PileSpec {
  /** `point`: a cast pyramid below the shaft; `cone`: the shaft ends in a point; `open`: cut off square. */
  readonly tip: 'point' | 'cone' | 'open';
  readonly helix?: { readonly diameter: number; readonly thickness: number; readonly pitch: number };
}

/** Timber, steel sections and piles: anything sold by its length. */
export interface StickMaterial extends MaterialBase {
  readonly kind: 'stick';
  /** The side of the section across: of timber the smaller one, of a beam or a channel the flange. */
  readonly width: number;
  /** The side of the section that stands up. */
  readonly height: number;
  /** A solid rectangle when left out. */
  readonly profile?: Profile;
  /** Wood when left out. */
  readonly substance?: Substance;
  /** kg per metre from the standard's table; worked out from the section when left out. */
  readonly mass?: number;
  readonly pile?: PileSpec;
  /** Lengths it is sold in, ascending. */
  readonly stock: readonly number[];
  /** Nominal size in inches, for board feet (North America). */
  readonly nominal?: { readonly thickness: number; readonly width: number };
}

/** Boards sold whole: plywood, OSB, drywall, steel sheet. */
export interface SheetMaterial extends MaterialBase {
  readonly kind: 'sheet';
  readonly substance?: 'wood' | 'steel';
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
      const d = (v: number) => (units === 'mm' ? String(Math.round(v * 100) / 100) : feetInches(v));
      switch (m.profile?.shape) {
        case 'tube':
        case 'angle':
          return [m.height, m.width, m.profile.wall].map(d).join(by);
        case 'pipe':
          return `Ø${[m.width, m.profile.wall].map(d).join(by)}`;
        case 'round':
          return `Ø${d(m.width)}`;
      }
      if (substanceOf(m) === 'steel') return [m.height, m.width].map(d).join(by); // flat bar: 40×4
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

export const substanceOf = (m: Material): Substance => ('substance' in m ? m.substance : undefined) ?? 'wood';
export type PileMaterial = StickMaterial & { readonly pile: PileSpec };
export const isPileMaterial = (m: Material | undefined): m is PileMaterial => m?.kind === 'stick' && !!m.pile;
export const isWood = (m: Material): boolean => substanceOf(m) === 'wood';

/** Section area of a stick, mm²; hollow and shaped sections without their corner radii. */
export function sectionArea(m: StickMaterial): number {
  const { width: w, height: h, profile: p } = m;
  switch (p?.shape) {
    case 'tube':
      return w * h - (w - 2 * p.wall) * (h - 2 * p.wall);
    case 'pipe':
      return Math.PI * p.wall * (w - p.wall);
    case 'round':
      return (Math.PI * w * w) / 4;
    case 'angle':
      return p.wall * (w + h - p.wall);
    case 'channel':
      return p.web * h + 2 * p.flange * (w - p.web);
    case 'beam':
      return p.web * (h - 2 * p.flange) + 2 * p.flange * w;
    default:
      return w * h;
  }
}

/** kg per metre; undefined for timber. */
export function massPerMetre(m: StickMaterial): number | undefined {
  const s = substanceOf(m);
  return s === 'wood' ? undefined : (m.mass ?? (sectionArea(m) / 1e6) * DENSITY[s]);
}

/** kg of a whole sheet; undefined unless it is steel. */
export const sheetMass = (m: PanelMaterial): number | undefined =>
  m.kind === 'sheet' && m.substance === 'steel' ? ((m.length * m.width * m.thickness) / 1e9) * DENSITY.steel : undefined;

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
      bad.push(...badProfile(m));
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

/** Walls thicker than the section they are in, and piles without a sound blade. */
function badProfile(m: StickMaterial): string[] {
  const { profile: p, width: w, height: h } = m;
  const small = Math.min(w, h);
  const bad: string[] = [];
  const thin = (v: number, max: number) => Number.isFinite(v) && v > 0 && v < max;
  if (p && 'wall' in p && !thin(p.wall, p.shape === 'angle' ? small : small / 2)) bad.push('wall');
  if (p && 'web' in p) {
    if (!thin(p.web, w)) bad.push('web');
    if (!thin(p.flange, h / 2)) bad.push('flange');
  }
  if ((p?.shape === 'pipe' || p?.shape === 'round') && w !== h) bad.push('height');
  if (m.mass != null && !(m.mass > 0 && m.mass < 10_000)) bad.push('mass');
  const x = m.pile?.helix;
  if (x && !(x.diameter > w && x.diameter < 2000 && x.thickness > 0 && x.thickness < 100 && x.pitch >= 0 && x.pitch < 1000))
    bad.push('helix');
  return bad;
}
