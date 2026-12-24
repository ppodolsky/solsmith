import { DENSITY, sectionArea } from '@buildkit/physics';
import { METAL_TILE } from '@buildkit/norms';
import { memberVolume, panelArea, panelExtent } from '../model/geometry';
import { blankOf, isRegular } from '../sawing/blank';
import { flipsOf } from '../sawing/flips';
import {
  isPad,
  boardFeet,
  isWood,
  layingOf,
  massPerMetre,
  panelThickness,
  sheetMass,
  substanceOf,
  type CoverMaterial,
  type Material,
  type PanelMaterial,
  type StickMaterial,
} from '../materials/materials';
import type { FramingModel, Member, Panel, Role, TakeoffSettings } from '../model/model';
import type { Fastener, FixingCount } from '../joints';
import type { CoatNeed } from '../protect/amounts';
import type { Protection } from '../protect/report';
import { packStock, type Bin, type Packing, type Piece } from './packing';
import type { PartId } from '../materials/parts';
import { presetOf } from '../materials/presets';
import { cutMark, type LengthUnits } from '../materials/units';

const MM3 = 1e9;
const MM2 = 1e6;

/** Pieces of one length, for the cutting list. */
export interface CutRow {
  /** Rounded up to a whole millimetre or 1/16 inch, but not past a stock length it fits in. */
  readonly length: number;
  readonly count: number;
  readonly roles: readonly Role[];
  readonly ids: readonly string[];
}

export interface StickTakeoff {
  readonly material: StickMaterial;
  readonly cuts: readonly CutRow[];
  readonly count: number;
  /** Total length of the pieces, mm. */
  readonly netLength: number;
  readonly netVolume: number;
  readonly packing: Packing;
  /** Sticks to buy by stock length, longest first. */
  readonly buy: readonly { readonly stock: number; readonly count: number }[];
  readonly boughtLength: number;
  readonly boughtVolume: number;
  /** Offcuts and saw cuts as a share of what is bought, 0–1. */
  readonly waste: number;
  /** Board feet bought, by nominal size where there is one; 0 for anything but wood. */
  readonly boardFeet: number;
  /** kg bought; undefined for wood. */
  readonly boughtMass?: number;
}

export interface PanelTakeoff {
  readonly material: PanelMaterial;
  readonly count: number;
  /** m². */
  readonly netArea: number;
  /** m², area of the pieces bought. */
  readonly boughtArea: number;
  /** Sheets, slabs, rolls or packs; for roofing cut to length, the number of sheets. */
  readonly pieces: number;
  /** Roofing: how many sheets of each length. */
  readonly lengths?: readonly { readonly length: number; readonly count: number }[];
  /** m³, for sheets and insulation. */
  readonly netVolume?: number;
  readonly boughtVolume?: number;
  /** kg, for steel sheets. */
  readonly boughtMass?: number;
  /** Masonry: m³ of what holds it together. */
  readonly mortar?: number;
  /** Windows and doors, by their size. */
  readonly sizes?: readonly { readonly width: number; readonly height: number; readonly count: number }[];
}

/** Hardware of one kind and length, and the plates on the heads of piles. */
export interface PartTakeoff {
  readonly part: PartId | 'pile-cap';
  /** Of a bolt; of a plate, its side, mm. */
  readonly length?: number;
  /** Of what goes on ducts, see `Part`. */
  readonly d?: number;
  readonly d2?: number;
  readonly count: number;
}

/** What holds things together: counted joint by joint, or roughly by area where `d` is left out. */
/** By rates, or with their size from the joints one by one. */
export type FastenerTakeoff =
  { readonly id: keyof typeof FASTENER_RATES; readonly count: number } | ({ readonly id: Fastener } & Omit<FixingCount, 'what'>);

const { least, most } = METAL_TILE.screws.value;
/** Pieces per m²; those of sheets and membranes are typical site practice, unverified. */
export const FASTENER_RATES = { roofScrews: (least + most) / 2, sheetScrews: 20, staples: 10 } as const;
/** m of edges on a m² of sheets 1.25 × 2.5 m, and mm between nails there at the usual rate. */
const [EDGES, USUAL_NAILS] = [2.4, 150];

export interface Takeoff {
  readonly sticks: readonly StickTakeoff[];
  readonly panels: readonly PanelTakeoff[];
  readonly parts: readonly PartTakeoff[];
  readonly fasteners: readonly FastenerTakeoff[];
  /** Paint and preservative; `withCoats` adds them. */
  readonly coats: readonly CoatNeed[];
  /** m³ of timber in place and bought. */
  readonly timberNet: number;
  readonly timberBought: number;
  /** kg of steel in place and bought, piles included, hardware not. */
  readonly steelNet: number;
  readonly steelBought: number;
  readonly piles: number;
  /** Ids of members longer than any stock length. */
  readonly oversize: readonly string[];
  /** Items whose material is unknown; they are not counted. */
  readonly unknown: readonly string[];
}

/** One name for all that are bought alike. */
export const partKey = ({ part, length, d, d2 }: Omit<PartTakeoff, 'count'>): string => {
  const size = d ? [d, d2] : [length];
  const own = size.flatMap((v) => (v ? [Math.round(v)] : [])).join('x');
  return own ? `${part}@${own}` : part;
};
const sizeOf = (p: PartTakeoff): number => (p.d ? p.d * 1000 + (p.d2 ?? 0) : (p.length ?? 0));

/** Everything but what the joints take, which `withFixings` adds. */
export function takeoff(model: Pick<FramingModel, 'items' | 'settings' | 'preset'>, find: (id: string) => Material | undefined): Takeoff {
  const { units } = presetOf(model.preset);
  const members = new Map<StickMaterial, Member[]>();
  const surfaces = new Map<PanelMaterial, Panel[]>();
  const parts = new Map<string, PartTakeoff>();
  const unknown: string[] = [];
  const count = (p: Omit<PartTakeoff, 'count'>) => {
    const key = partKey(p);
    parts.set(key, { ...p, count: (parts.get(key)?.count ?? 0) + 1 });
  };
  const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  };
  for (const item of model.items) {
    if (item.kind === 'box') continue;
    if (item.kind === 'part') {
      const { part, length, d, d2 } = item;
      // what goes through a wall is cut to it
      count({ part, ...(d ? { d, ...(d2 && { d2 }) } : length && { length }) });
      continue;
    }
    const mat = find(item.material);
    if (item.kind === 'member' && mat?.kind === 'stick') {
      push(members, mat, item);
      if (mat.pile && item.cap) count({ part: 'pile-cap', length: item.cap });
    } else if (item.kind === 'panel' && mat && mat.kind !== 'stick') push(surfaces, mat, item);
    else unknown.push(item.id);
  }

  const sticks = [...members]
    .map(([m, list]) => stickTakeoff(m, list, model.settings, units))
    .sort(
      (a, b) =>
        family(a.material) - family(b.material) ||
        sectionArea(b.material) - sectionArea(a.material) ||
        (a.material.id < b.material.id ? -1 : 1),
    );
  const panels = [...surfaces].map(([m, list]) => panelTakeoff(m, list, model.settings, units));
  const wood = sticks.filter((t) => isWood(t.material));
  const steel = sticks.filter((t) => substanceOf(t.material) === 'steel');
  const sum = <T>(list: readonly T[], f: (t: T) => number) => list.reduce((s, t) => s + f(t), 0);
  const order = ['block', 'bulk', 'unit', 'cover', 'sheet', 'roll', 'slab'];
  panels.sort((a, b) => order.indexOf(a.material.kind) - order.indexOf(b.material.kind) || (a.material.id < b.material.id ? -1 : 1));
  return {
    sticks,
    panels,
    parts: [...parts.values()].sort((a, b) => (a.part < b.part ? -1 : a.part > b.part ? 1 : sizeOf(a) - sizeOf(b))),
    fasteners: model.settings.fasteners ? sheetFasteners(panels, closelyNailed(surfaces)) : [],
    coats: [],
    timberNet: sum(wood, (t) => t.netVolume),
    timberBought: sum(wood, (t) => t.boughtVolume),
    steelNet:
      sum(steel, (t) => (t.netLength / 1000) * massPerMetre(t.material)!) +
      sum(panels, (p) => (sheetMass(p.material) ? (p.netVolume ?? 0) * DENSITY.steel : 0)),
    steelBought: sum(steel, (t) => t.boughtMass!) + sum(panels, (p) => p.boughtMass ?? 0),
    piles: sum(sticks, (t) => (t.material.pile && !isPad(t.material) ? t.count : 0)),
    oversize: sticks.flatMap((t) => t.packing.oversize.map((p) => p.id)),
    unknown,
  };
}

/** The same with the screws, nails and bolts of the joints, from `countFixings`. */
export const withFixings = (t: Takeoff, fixings: readonly FixingCount[]): Takeoff => ({
  ...t,
  fasteners: [...fixings.map(({ what, ...f }) => ({ id: what, ...f })), ...t.fasteners],
});

/** The same with what goes on its wood, when it is to be treated. */
export const withCoats = (t: Takeoff, p: Protection): Takeoff => (p.on ? { ...t, coats: p.coats } : t);

/** Timber first, then steel, then piles. */
const family = (m: StickMaterial): number => (m.pile ? 2 : isWood(m) ? 0 : 1);

/** Piles are bought whole: each the shortest length made that is long enough, never cut from another. */
function wholePiles(pieces: readonly Piece[], stock: readonly number[]): Packing {
  const sizes = [...stock].sort((a, b) => a - b);
  const bins: Bin[] = [];
  const oversize: Piece[] = [];
  for (const p of pieces) {
    const size = sizes.find((s) => s + 0.01 >= p.length);
    if (size) bins.push({ stock: size, pieces: [p], used: p.length });
    else oversize.push(p);
  }
  return { bins, oversize };
}

/** Slabs that lie on top of each other are bought one by one. */
const slabs = (pieces: readonly Piece[], thick: number): Packing => ({
  bins: pieces.flatMap((p) =>
    Array.from({ length: Math.max(1, Math.round(p.length / thick)) }, () => ({
      stock: thick,
      pieces: [{ ...p, length: thick }],
      used: thick,
    })),
  ),
  oversize: [],
});

/** Pipe goes on from one run to the next, so only its whole length counts, and a little for the bends. */
function coils(pieces: readonly Piece[], stock: readonly number[]): Packing {
  const sizes = [...stock].sort((a, b) => a - b);
  const bins: Bin[] = [];
  let left = pieces.reduce((s, p) => s + p.length, 0) * (1 + BENDS);
  while (left > 0.5) {
    const size = sizes.find((s) => s >= left) ?? sizes.at(-1)!;
    bins.push({ stock: size, pieces: [{ id: '', length: Math.min(size, left) }], used: Math.min(size, left) });
    left -= size;
  }
  return { bins, oversize: [] };
}
const BENDS = 0.05;

function stickTakeoff(material: StickMaterial, list: readonly Member[], s: TakeoffSettings, units: LengthUnits): StickTakeoff {
  const pieces = list.map((m): Piece => {
    const { blank } = blankOf(m, material, units);
    const isSlanted = blank.slants.some((x) => x !== 0) && isRegular(blank, material.height);
    return { id: m.id, length: blank.length, ...(isSlanted && { slants: blank.slants }) };
  });
  const rows = new Map<number, { count: number; roles: Set<Role>; ids: string[] }>();
  list.forEach((m, i) => {
    const l = pieces[i]!.length;
    const row = rows.get(l) ?? { count: 0, roles: new Set<Role>(), ids: [] };
    row.count++;
    row.roles.add(m.role);
    row.ids.push(m.id);
    rows.set(l, row);
  });
  const usable = s.maxStock ? material.stock.filter((l) => l <= s.maxStock!) : material.stock;
  const packing = isPad(material)
    ? slabs(pieces, material.stock[0]!)
    : material.pile
      ? wholePiles(pieces, material.stock)
      : material.coil
        ? coils(pieces, material.stock)
        : packStock(pieces, usable, s.kerf, { high: material.height, flips: flipsOf(material), trim: s.trim });
  const counts = new Map<number, number>();
  for (const b of packing.bins) counts.set(b.stock, (counts.get(b.stock) ?? 0) + 1);
  const boughtLength = packing.bins.reduce((sum, b) => sum + b.stock, 0);
  // of a slanted end half is there
  const net = (p: Piece) => p.length - (material.height * (Math.abs(p.slants?.[0] ?? 0) + Math.abs(p.slants?.[1] ?? 0))) / 2;
  const cutFromStock = packing.bins.reduce((sum, b) => sum + b.pieces.reduce((q, p) => q + net(p), 0), 0);
  return {
    material,
    cuts: [...rows].map(([length, r]) => ({ length, count: r.count, roles: [...r.roles], ids: r.ids })).sort((a, b) => b.length - a.length),
    count: list.length,
    netLength: pieces.reduce((sum, p) => sum + p.length, 0),
    netVolume: list.reduce((sum, m) => sum + memberVolume(m, material), 0) / MM3,
    packing,
    buy: [...counts].map(([stock, count]) => ({ stock, count })).sort((a, b) => b.stock - a.stock),
    boughtLength,
    boughtVolume: (boughtLength * sectionArea(material)) / MM3,
    waste: boughtLength ? 1 - cutFromStock / boughtLength : 0,
    boardFeet: isWood(material) ? boardFeet(material, boughtLength) : 0,
    ...(isWood(material) ? {} : { boughtMass: (boughtLength / 1000) * massPerMetre(material)! }),
  };
}

function panelTakeoff(material: PanelMaterial, list: readonly Panel[], s: TakeoffSettings, units: LengthUnits): PanelTakeoff {
  const net = list.reduce((sum, p) => sum + panelArea(p), 0) / MM2;
  const base = { material, count: list.length, netArea: net };
  if (material.kind === 'cover') return { ...base, ...coverSheets(material, list, units) };
  const more = 1 + s.sheetWaste / 100;
  const gross = net * more;
  switch (material.kind) {
    case 'unit':
      return { ...base, ...unitSizes(list), boughtArea: net };
    case 'bulk':
    case 'block': {
      const sum = (of: (p: Panel) => number) => list.reduce((t, p) => t + (panelArea(p) / MM2) * of(p), 0);
      const netVolume = sum((p) => panelThickness(p, material) / 1000);
      const boughtVolume = netVolume * (material.kind === 'block' ? LAID : POURED);
      const whole = { ...base, boughtArea: net, netVolume, boughtVolume };
      if (material.kind === 'bulk') return { ...whole, pieces: Math.ceil(boughtVolume * 10 - 1e-6) / 10 };
      const laid = (of: 'pieces' | 'mortar') => sum((p) => layingOf(material, panelThickness(p, material))[of]);
      return { ...whole, pieces: Math.ceil(laid('pieces') * LAID - 1e-6), mortar: laid('mortar') };
    }
    case 'roll':
    case 'sheet':
    case 'slab': // by the piece
  }
  const each = material.kind === 'roll' ? material.area : (material.length * material.width) / MM2;
  const pieces = Math.ceil(gross / each - 1e-9);
  const boughtArea = pieces * each;
  if (material.kind === 'roll') return { ...base, pieces, boughtArea };
  const t = material.thickness / 1000;
  const whole = sheetMass(material);
  return {
    ...base,
    pieces,
    boughtArea,
    netVolume: net * t,
    boughtVolume: boughtArea * t,
    ...(whole ? { boughtMass: pieces * whole } : {}),
  };
}

/** Bought over what is in place: broken and cut blocks; what stays in the pump and goes into uneven ground. */
const LAID = 1.05;
const POURED = 1.05;

/** Windows and doors of one size together. */
function unitSizes(list: readonly Panel[]): Pick<PanelTakeoff, 'pieces' | 'sizes'> {
  const rows = new Map<string, { width: number; height: number; count: number }>();
  for (const p of list) {
    const { across, along } = panelExtent(p);
    const [width, height] = [Math.round(across), Math.round(along)];
    const key = `${width}×${height}`;
    rows.set(key, { width, height, count: (rows.get(key)?.count ?? 0) + 1 });
  }
  return { pieces: list.length, sizes: [...rows.values()].sort((a, b) => b.width * b.height - a.width * a.height) };
}

/** Roofing cut to length: whole sheets side by side, each as long as the slope (halved while too long to order). */
function coverSheets(
  m: CoverMaterial,
  list: readonly Panel[],
  units: LengthUnits,
): Pick<PanelTakeoff, 'pieces' | 'boughtArea' | 'lengths'> {
  const lengths = new Map<number, number>();
  for (const p of list) {
    const { across, along } = panelExtent(p);
    const columns = Math.ceil(across / m.coverWidth - 1e-6);
    const parts = Math.max(1, Math.ceil(along / m.maxLength - 1e-6));
    const length = cutMark(along / parts, units);
    lengths.set(length, (lengths.get(length) ?? 0) + columns * parts);
  }
  const rows = [...lengths].map(([length, count]) => ({ length, count })).sort((a, b) => b.length - a.length);
  return {
    lengths: rows,
    pieces: rows.reduce((s, r) => s + r.count, 0),
    boughtArea: rows.reduce((s, r) => s + r.count * r.length * m.coverWidth, 0) / MM2,
  };
}

/** What sheets nailed closer than usual take on top of the usual rate. */
const closelyNailed = (surfaces: ReadonlyMap<PanelMaterial, readonly Panel[]>): number =>
  [...surfaces.values()]
    .flat()
    .reduce((s, p) => s + (p.nails ? (panelArea(p) / MM2) * EDGES * (1000 / p.nails - 1000 / USUAL_NAILS) : 0), 0);

function sheetFasteners(panels: readonly PanelTakeoff[], more: number): FastenerTakeoff[] {
  const area = (kind: Material['kind']) => panels.filter((p) => p.material.kind === kind).reduce((s, p) => s + p.netArea, 0);
  const woodSheets = panels.filter((p) => p.material.kind === 'sheet' && isWood(p.material)).reduce((s, p) => s + p.netArea, 0);
  const rows = [
    { id: 'roofScrews', count: Math.ceil(area('cover') * FASTENER_RATES.roofScrews) },
    { id: 'sheetScrews', count: Math.ceil(woodSheets * FASTENER_RATES.sheetScrews + more) },
    { id: 'staples', count: Math.ceil(area('roll') * FASTENER_RATES.staples) },
  ] as const;
  return rows.filter((r) => r.count > 0);
}
