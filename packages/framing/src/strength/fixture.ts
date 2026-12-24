import { MPH, PSF } from '@buildkit/geometry/units';
import { emptySite, type CodeId } from '@buildkit/norms';
import { containerBox, generateRoof, footprintOf, PRESETS, vec, type BuiltInId, type RoofSpec, type Vec3 } from '../index';
import type { Item, LoadSite, Member, Panel, Role } from '../model/model';
import type { Judged } from './judge';
import { judge } from './safety';
import type { Verdict } from './types';

/** Things the tests of the strength check are built from. */
export const finder = (id: BuiltInId) => (m: string) => PRESETS[id].materials.find((x) => x.id === m);
export const box = containerBox('c', '20', 'standard', vec(0, 0, 0));

export const SITES: Readonly<Record<CodeId, Partial<LoadSite>>> = {
  ru: { snow: 1.8, wind: 0.23 },
  eu: { snow: 1.5, wind: 25 },
  us: { snow: 40 * PSF, wind: 115 * MPH },
  ca: { snow: 2, wind: 0.4, rain: 0.4 },
};
export const siteOf = (code: CodeId, patch: Partial<LoadSite> = {}): LoadSite => ({ code, ...emptySite(code), ...SITES[code], ...patch });

export const roofSpec = (id: BuiltInId, patch: Partial<RoofSpec> = {}): RoofSpec => {
  const d = PRESETS[id].defaults;
  return {
    shape: 'canopy',
    base: footprintOf(box),
    ground: 0,
    pitch: 10,
    fall: 'back',
    canopySpan: 2438,
    inset: null,
    eaves: 300,
    sides: 300,
    rafter: d.rafter,
    rafterSpacing: d.rafterSpacing,
    rafterRun: 'continuous',
    beam: d.beam,
    post: d.post,
    postSpacing: 2100,
    ridge: d.rafter,
    tie: d.rafter,
    counterBatten: d.counterBatten,
    batten: d.batten,
    battenSpacing: d.battenSpacing,
    sheathing: null,
    membrane: d.membrane,
    insulation: null,
    fascia: d.fascia,
    covering: d.covering,
    mount: { by: 'top', bottom: 0 },
    piles: { material: d.pile, length: 2500, cap: null },
    ...patch,
  };
};
export const roofItems = (id: BuiltInId, patch: Partial<RoofSpec> = {}, group = 'r') =>
  generateRoof(roofSpec(id, patch), finder(id), group, 'Roof').items;

let last = 0;
export const stick = (role: Role, material: string, start: Vec3, end: Vec3): Member => ({
  id: `${role}-${++last}`,
  kind: 'member',
  role,
  material,
  start,
  end,
  roll: 0,
  cutStart: 0,
  cutEnd: 0,
});
export const cover = (points: readonly Vec3[], group?: string): Panel => ({
  id: `cover-${++last}`,
  kind: 'panel',
  role: 'covering',
  material: 'ru-c21',
  points,
  holes: [],
  ...(group && { group }),
});

/** A level deck of steel sheet over rafters along Y that lie on something at the level `z`. */
export function deck(z: number, x: readonly [number, number], y: readonly [number, number], rafter = 'ru-50x200', step = 600): Item[] {
  const n = Math.round((x[1] - x[0]) / step);
  const mat = finder('ru')(rafter);
  const h = mat?.kind === 'stick' ? mat.height : 0;
  const rafters = Array.from({ length: n + 1 }, (_, i) => x[0] + ((x[1] - x[0]) * i) / n).map((at) => stick('rafter', rafter, vec(at, y[0], z + h / 2), vec(at, y[1], z + h / 2))); // prettier-ignore
  return [
    ...rafters,
    cover([vec(x[0], y[0], z + h + 1), vec(x[1], y[0], z + h + 1), vec(x[1], y[1], z + h + 1), vec(x[0], y[1], z + h + 1)]),
  ];
}

export const judgeAll = (
  id: BuiltInId,
  items: readonly Item[],
  patch: Partial<LoadSite> = {},
  land?: Parameters<typeof judge>[0]['land'],
): Judged[] => {
  const code: CodeId = id === 'uk' || id === 'au' ? 'eu' : id;
  return judge({ items, ...(land && { land }) }, siteOf(code, patch), finder(id), PRESETS[id].materials);
};
export const judgeOne = (id: BuiltInId, items: readonly Item[], patch: Partial<LoadSite> = {}): Verdict | null =>
  judgeAll(id, items, patch).find((x) => x.r.subject === 'roof' || x.r.subject === 'canopy')?.v ?? null;

export const part = (v: Verdict | null, kind: string) => v!.parts.find((p) => p.kind === kind)!;
export const ask = (v: Verdict | null, kind: string) => v!.asks.find((a) => a.kind === kind);
export const need = (v: Verdict | null, kind: string) => v!.needs.find((a) => a.kind === kind);
export const check = (v: Verdict | null, kind: string, of: string) => part(v, kind).checks.find((c) => c.kind === of)!;
export const codes = (v: Verdict | null) => v!.doubts.map((d) => d.code);
