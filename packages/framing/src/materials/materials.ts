import { BOARD_FOOT, FOOT, FT2 } from '@buildkit/geometry/units';
import {
  DENSITY,
  FILMS,
  isFilm,
  sectionArea,
  SOLIDS,
  type Profile,
  type Section,
  type StuffId,
  type Substance,
  type WindowBuild,
} from '@buildkit/physics';
import { feetInches, thicknessText, type LengthUnits } from './units';

/**
 * Materials as data. Sizes are millimetres. Prices are not part of them: they differ by shop and by
 * week. The user types them, and `prices` knows what is usual where nobody has.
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
  /** What it is made of, to heat and vapour; see `stuffOf`. */
  readonly stuff?: StuffId;
  /** W/(m·K) by its maker, where that is not what is usual for its stuff. */
  readonly lambda?: number;
}

/** What makes a stick a pile: its lower end, and the blade of a screw pile. */
export interface PileSpec {
  /** `point`: a cast pyramid below the shaft; `cone`: the shaft ends in a point; `open`: cut off square; `flat`: slabs that lie on the ground, see `isPad`. */
  readonly tip: 'point' | 'cone' | 'open' | 'flat';
  readonly helix?: { readonly diameter: number; readonly thickness: number; readonly pitch: number };
}

/** How decking is laid. */
export interface DeckSpec {
  /** mm between boards, at least and at most. */
  readonly gap: readonly [least: number, most: number];
  /** mm between joists under them at most, by the code or their maker. */
  readonly reach: number;
  readonly by: 'screws' | 'clips';
  /** `reach` is of its maker or of a code, who have tried it; otherwise a foot on a board is reckoned with as well. */
  readonly isTabled?: true;
  /** It needs no preservative: the species lasts by itself, or it comes treated under pressure. */
  readonly lasts?: 'durable' | 'pressure';
}

/** Timber, steel sections and piles: anything sold by its length. */
export interface StickMaterial extends MaterialBase, Section {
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
  /** Sold in coils: pieces are counted by what they come to together. */
  readonly coil?: boolean;
  /** A board to walk on under the sky, and how it is laid; it bears nothing else. */
  readonly deck?: DeckSpec;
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

/** Bricks and blocks laid in courses. How thick a wall they make is up to who lays them. */
export interface BlockMaterial extends MaterialBase {
  readonly kind: 'block';
  readonly length: number;
  readonly width: number;
  readonly height: number;
  /** Of mortar or glue between them, mm. */
  readonly joint: number;
  /** Walls that come out in whole pieces, mm. */
  readonly walls: readonly number[];
}

/** Poured or loose, sold by volume: concrete, gravel, blown insulation, plaster. */
export interface BulkMaterial extends MaterialBase {
  readonly kind: 'bulk';
  /** Usual thicknesses of a layer of it, mm. */
  readonly layers: readonly number[];
}

/** Windows and doors, made to size. */
export interface UnitMaterial extends MaterialBase {
  readonly kind: 'unit';
  readonly opening: 'window' | 'door';
  readonly thickness: number;
  /** W/(m²·K) with its frame, and the share of the sun's heat that gets through all of it, as declared for the usual size. */
  readonly u: number;
  readonly g: number;
  /** Glass, frame and spacer; when they are said, the heat goes by the size of each window. */
  readonly build?: WindowBuild;
}

export type PanelMaterial = SheetMaterial | CoverMaterial | RollMaterial | SlabMaterial | BlockMaterial | BulkMaterial | UnitMaterial;
export type Material = StickMaterial | PanelMaterial;
export type MaterialKind = Material['kind'];

const g = (v: number): string => String(Math.round(v * 10) / 10);

/** The size part of a name: "50×150", "2×6 (38×140)", "2500×1250×12"; in feet and inches "2×6". */
export function sizeOf(m: Material, units: LengthUnits = 'mm'): string {
  const len = units === 'mm' ? g : feetInches;
  const by = units === 'mm' ? '×' : ' × ';
  const thick = (v: number) => thicknessText(v, units);
  switch (m.kind) {
    case 'stick': {
      const d = (v: number) => (units === 'mm' ? String(Math.round(v * 100) / 100) : feetInches(v));
      switch (m.profile?.shape) {
        case 'tube':
        case 'angle':
          return [d(m.height), d(m.width), thick(m.profile.wall)].join(by);
        case 'pipe':
          return `Ø${d(m.width)}${by}${thick(m.profile.wall)}`;
        case 'round':
          return `Ø${d(m.width)}`;
        default: // by its outside
      }
      if (substanceOf(m) === 'steel') return [m.height, m.width].map(d).join(by); // flat bar: 40×4
      const size = [m.width, m.height].map(units === 'mm' && m.nominal ? (v) => String(Math.round(v)) : len).join(by);
      if (!m.nominal) return size;
      const name = `${m.nominal.thickness}×${m.nominal.width}`;
      return units === 'mm' ? `${name} (${size})` : name;
    }
    case 'sheet':
    case 'slab': {
      const side = units === 'mm' ? (v: number) => String(Math.round(v)) : len;
      return [side(m.length), side(m.width), thick(m.thickness)].join(by);
    }
    case 'block':
      return [m.length, m.width, m.height].map(len).join(by);
    case 'bulk':
    case 'unit':
      return '';
    case 'cover':
      return len(m.coverWidth);
    case 'roll':
      return units === 'mm' ? `${g(m.area)} m²` : `${Math.round(m.area / FT2)} ft²`;
  }
}

/** "Board 50×150"; covering and rolls carry their own names. */
export const materialName = (m: Material, lang: Language, units: LengthUnits = 'mm'): string => {
  const label = m.label[lang] || m.label.en;
  if (m.kind === 'cover' || m.kind === 'bulk' || m.kind === 'unit') return label;
  if (m.sized) return label;
  const plain = sizeOf(m, units);
  const size = lang === 'ru' ? plain.replace('m²', 'м²').replace('ft²', 'фут²').replaceAll('.', ',') : plain;
  if (m.kind === 'roll') return `${label}, ${size}`;
  return `${label} ${size}`;
};

export const substanceOf = (m: Material): Substance => ('substance' in m ? m.substance : undefined) ?? 'wood';

/** What a material is to heat and vapour; what nobody has said is taken for the usual of its kind. */
export function stuffOf(m: Material): StuffId {
  if (m.stuff) return m.stuff;
  switch (m.kind) {
    case 'stick':
      return ({ wood: 'softwood', steel: 'steel', concrete: 'concrete', plastic: 'plastic' } as const)[substanceOf(m)];
    case 'sheet':
      return m.substance === 'steel' ? 'steel' : 'osb';
    case 'cover':
      return 'steel';
    case 'slab':
      return 'wool';
    case 'roll':
      return m.unit === 'pack' ? 'bitumen' : 'underlay';
    case 'block':
      return 'brick';
    case 'bulk':
      return 'concrete';
    case 'unit':
      return 'glass';
  }
}

/** kg/m³; null for films, whose weight goes by the area. */
export const densityOf = (m: Material): number | null => {
  const stuff = stuffOf(m);
  return isFilm(stuff) ? null : SOLIDS[stuff].value.density;
};
/** kg/m² of a film. */
export const filmMass = (m: Material): number => {
  const stuff = stuffOf(m);
  return isFilm(stuff) ? FILMS[stuff].value.mass : 0;
};

/** Blocks and poured layers are as thick as whoever draws them says; everything else is as it is sold. */
export const isFree = (m: Material | undefined): m is BlockMaterial | BulkMaterial => m?.kind === 'block' || m?.kind === 'bulk';
/** How thick a surface of it is, mm. */
export const panelThickness = (p: { readonly thickness?: number }, m: PanelMaterial): number =>
  p.thickness ?? (m.kind === 'block' ? (m.walls[0] ?? m.width) : m.kind === 'bulk' ? (m.layers[0] ?? 100) : m.thickness);

/** What a square metre of a wall so thick takes: whole pieces, and m³ of the mortar or glue between them. */
export function layingOf(m: BlockMaterial, wall: number): { readonly pieces: number; readonly mortar: number } {
  const leaves = Math.max(1, Math.round((wall + m.joint) / (m.width + m.joint)));
  const pieces = (leaves * 1e6) / ((m.length + m.joint) * (m.height + m.joint));
  return { pieces, mortar: Math.max(0, wall / 1000 - (pieces * m.length * m.width * m.height) / 1e9) };
}
export type PileMaterial = StickMaterial & { readonly pile: PileSpec };
export const isPileMaterial = (m: Material | undefined): m is PileMaterial => m?.kind === 'stick' && !!m.pile;
/** Slabs on a bed of gravel, a pile of them as high as it has to be: nothing of it goes into the ground. */
export const isPad = (m: Material | undefined): m is PileMaterial => isPileMaterial(m) && m.pile.tip === 'flat';
/** How wide a pile is where it is widest: across its blade, if it has one. */
export const widthOfPile = ({ width, height, pile }: StickMaterial): number => pile?.helix?.diameter ?? Math.max(width, height);
export const isWood = (m: Material): boolean => substanceOf(m) === 'wood';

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
  m.nominal ? ((m.nominal.thickness * m.nominal.width) / 12) * (length / FOOT) : (sectionArea(m) * length) / 1e9 / BOARD_FOOT;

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
      if (!m.stock.length || m.stock.some((s) => !(s > 0 && s <= (m.coil ? 1_000_000 : 30_000)))) bad.push('stock');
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
    case 'block':
      for (const k of ['length', 'width', 'height'] as const) positive(k, m[k], 3000);
      if (!(m.joint >= 0 && m.joint <= 50)) bad.push('joint');
      if (!m.walls.length || m.walls.some((w) => !(w > 0 && w <= 2000))) bad.push('walls');
      break;
    case 'bulk':
      if (!m.layers.length || m.layers.some((w) => !(w > 0 && w <= 5000))) bad.push('layers');
      break;
    case 'unit':
      positive('thickness', m.thickness, 500);
      positive('u', m.u, 10);
      if (!(m.g >= 0 && m.g <= 1)) bad.push('g');
      break;
  }
  if (m.lambda !== undefined) positive('lambda', m.lambda, 500);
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
