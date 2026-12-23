import { cutLength, memberVolume, panelArea, panelExtent } from './geometry';
import { boardFeet, sectionArea, type CoverMaterial, type Material, type PanelMaterial, type StickMaterial } from './materials';
import type { FramingModel, Member, Panel, Role, TakeoffSettings } from './model';
import { packStock, type Packing } from './packing';

const MM3 = 1e9;
const MM2 = 1e6;

/** Pieces of one length, for the cutting list. */
export interface CutRow {
  /** Rounded up to a whole millimetre, but not past a stock length it fits in. */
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
  /** Board feet bought, by nominal size where there is one. */
  readonly boardFeet: number;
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
}

/** Rough counts from common practice, not a fixing design. */
export interface FastenerTakeoff {
  readonly id: 'roofScrews' | 'sheetScrews' | 'frameScrews' | 'staples';
  readonly count: number;
}

/** Pieces per m² or per stick; typical site practice, unverified. */
export const FASTENER_RATES = { roofScrews: 7, sheetScrews: 20, frameScrews: 8, staples: 10 } as const;

export interface Takeoff {
  readonly sticks: readonly StickTakeoff[];
  readonly panels: readonly PanelTakeoff[];
  readonly fasteners: readonly FastenerTakeoff[];
  /** m³ of timber in place and bought. */
  readonly timberNet: number;
  readonly timberBought: number;
  /** Ids of members longer than any stock length. */
  readonly oversize: readonly string[];
  /** Items whose material is unknown; they are not counted. */
  readonly unknown: readonly string[];
}

export function takeoff(model: Pick<FramingModel, 'items' | 'settings'>, find: (id: string) => Material | undefined): Takeoff {
  const members = new Map<StickMaterial, Member[]>();
  const surfaces = new Map<PanelMaterial, Panel[]>();
  const unknown: string[] = [];
  const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  };
  for (const item of model.items) {
    if (item.kind === 'box') continue;
    const mat = find(item.material);
    if (item.kind === 'member' && mat?.kind === 'stick') push(members, mat, item);
    else if (item.kind === 'panel' && mat && mat.kind !== 'stick') push(surfaces, mat, item);
    else unknown.push(item.id);
  }

  const sticks = [...members]
    .map(([m, list]) => stickTakeoff(m, list, model.settings))
    .sort((a, b) => sectionArea(b.material) - sectionArea(a.material) || (a.material.id < b.material.id ? -1 : 1));
  const panels = [...surfaces].map(([m, list]) => panelTakeoff(m, list, model.settings));
  const order = ['cover', 'sheet', 'roll', 'slab'];
  panels.sort((a, b) => order.indexOf(a.material.kind) - order.indexOf(b.material.kind) || (a.material.id < b.material.id ? -1 : 1));
  return {
    sticks,
    panels,
    fasteners: model.settings.fasteners ? fasteners(sticks, panels) : [],
    timberNet: sticks.reduce((s, t) => s + t.netVolume, 0),
    timberBought: sticks.reduce((s, t) => s + t.boughtVolume, 0),
    oversize: sticks.flatMap((t) => t.packing.oversize.map((p) => p.id)),
    unknown,
  };
}

function stickTakeoff(material: StickMaterial, list: readonly Member[], s: TakeoffSettings): StickTakeoff {
  // cut a hair long rather than short, but 2000.0000001 is 2000
  const pieces = list.map((m) => {
    const exact = cutLength(m, material);
    const length = Math.ceil(exact - 0.01);
    // a whole 16 ft stick is 4876.8: rounding up must not make it longer than itself
    return { id: m.id, length: material.stock.find((l) => exact <= l + 0.01 && l < length) ?? length };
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
  const packing = packStock(pieces, usable, s.kerf);
  const counts = new Map<number, number>();
  for (const b of packing.bins) counts.set(b.stock, (counts.get(b.stock) ?? 0) + 1);
  const boughtLength = packing.bins.reduce((sum, b) => sum + b.stock, 0);
  const cutFromStock = packing.bins.reduce((sum, b) => sum + b.pieces.reduce((q, p) => q + p.length, 0), 0);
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
    boardFeet: boardFeet(material, boughtLength),
  };
}

function panelTakeoff(material: PanelMaterial, list: readonly Panel[], s: TakeoffSettings): PanelTakeoff {
  const net = list.reduce((sum, p) => sum + panelArea(p), 0) / MM2;
  const base = { material, count: list.length, netArea: net };
  if (material.kind === 'cover') return { ...base, ...coverSheets(material, list) };
  const gross = net * (1 + s.sheetWaste / 100);
  const each = material.kind === 'roll' ? material.area : (material.length * material.width) / MM2;
  const pieces = Math.ceil(gross / each - 1e-9);
  const boughtArea = pieces * each;
  if (material.kind === 'roll') return { ...base, pieces, boughtArea };
  const t = material.thickness / 1000;
  return { ...base, pieces, boughtArea, netVolume: net * t, boughtVolume: boughtArea * t };
}

/** Roofing cut to length: whole sheets side by side, each as long as the slope (halved while too long to order). */
function coverSheets(m: CoverMaterial, list: readonly Panel[]): Pick<PanelTakeoff, 'pieces' | 'boughtArea' | 'lengths'> {
  const lengths = new Map<number, number>();
  for (const p of list) {
    const { across, along } = panelExtent(p);
    const columns = Math.ceil(across / m.coverWidth - 1e-6);
    const parts = Math.max(1, Math.ceil(along / m.maxLength - 1e-6));
    const length = Math.ceil(along / parts - 0.01);
    lengths.set(length, (lengths.get(length) ?? 0) + columns * parts);
  }
  const rows = [...lengths].map(([length, count]) => ({ length, count })).sort((a, b) => b.length - a.length);
  return {
    lengths: rows,
    pieces: rows.reduce((s, r) => s + r.count, 0),
    boughtArea: rows.reduce((s, r) => s + r.count * r.length * m.coverWidth, 0) / MM2,
  };
}

function fasteners(sticks: readonly StickTakeoff[], panels: readonly PanelTakeoff[]): FastenerTakeoff[] {
  const area = (kind: Material['kind']) => panels.filter((p) => p.material.kind === kind).reduce((s, p) => s + p.netArea, 0);
  const rows = [
    { id: 'roofScrews', count: Math.ceil(area('cover') * FASTENER_RATES.roofScrews) },
    { id: 'sheetScrews', count: Math.ceil(area('sheet') * FASTENER_RATES.sheetScrews) },
    { id: 'frameScrews', count: sticks.reduce((s, t) => s + t.count, 0) * FASTENER_RATES.frameScrews },
    { id: 'staples', count: Math.ceil(area('roll') * FASTENER_RATES.staples) },
  ] as const;
  return rows.filter((r) => r.count > 0);
}
