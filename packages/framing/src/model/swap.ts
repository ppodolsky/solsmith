import { sectionArea } from '@buildkit/physics';
import { isPad, panelThickness, substanceOf, type Material, type PanelMaterial, type StickMaterial } from '../materials/materials';
import { materialOf, type FramingModel, type Item } from './model';
import { findMaterial, presetOf, type BuiltInId, type OwnPreset } from '../materials/presets';

/** The project's own materials: its extra ones and those of its own preset. */
export const ownMaterials = (m: Pick<FramingModel, 'preset' | 'customMaterials'>): readonly Material[] =>
  typeof m.preset === 'string' ? m.customMaterials : [...m.customMaterials, ...m.preset.added];

/** Materials on offer: the preset's, then the project's extra ones. */
export const offered = (m: Pick<FramingModel, 'preset' | 'customMaterials'>): readonly Material[] => {
  const sold = presetOf(m.preset).materials;
  const ids = new Set(sold.map((x) => x.id));
  return [...sold, ...m.customMaterials.filter((x) => !ids.has(x.id))];
};

/** Things that can stand in for each other: timber for timber, a tube for a tube, a screw pile for a screw pile. */
function family(m: Material): string {
  if (m.kind === 'unit') return `unit ${m.opening}`;
  // a vapour barrier is no underlay, and brick is no aerated concrete
  if (m.kind !== 'stick') return `${m.kind} ${m.stuff && m.stuff !== 'osb' ? m.stuff : substanceOf(m)}`;
  if (!m.pile) return `${substanceOf(m)} ${m.profile?.shape ?? ''}`;
  if (isPad(m)) return 'pad';
  return `pile ${m.pile.helix ? 'screw' : substanceOf(m) === 'concrete' ? 'concrete' : 'section'}`;
}

/** The closest material of the same kind by size. */
export function nearestMaterial(m: Material, among: readonly Material[]): Material | undefined {
  const score = (c: Material): number => {
    if (m.kind === 'stick') {
      const s = c as StickMaterial;
      const size = Math.abs(s.width - m.width) * 2 + Math.abs(s.height - m.height);
      return m.profile ? size + (Math.abs(sectionArea(s) - sectionArea(m)) / sectionArea(m)) * 20 : size;
    }
    const [a, b] = [c, m].map((x) => panelThickness({}, x as PanelMaterial)) as [number, number];
    return Math.abs(a - b);
  };
  return among.filter((c) => family(c) === family(m)).sort((a, b) => score(a) - score(b))[0];
}

/** Parts whose material changes with the preset. */
export interface SizeChange {
  readonly from: Material;
  readonly to: Material;
  readonly count: number;
  /** Thinner or narrower than it was: for the user to check, never done silently. */
  readonly smaller: boolean;
}

const TOLERANCE = 0.05; // 38.1 for 38 is the same stick
const isSmaller = (from: Material, to: Material): boolean =>
  from.kind === 'stick' && to.kind === 'stick'
    ? to.width < from.width - TOLERANCE ||
      to.height < from.height - TOLERANCE ||
      (!!from.profile && sectionArea(to) < sectionArea(from) * 0.99)
    : from.kind !== 'stick' && to.kind !== 'stick' && panelThickness({}, to) < panelThickness({}, from) - TOLERANCE;

/** What swapping every part to the nearest size of another preset would change; smaller ones first. */
export function sizeChanges(model: FramingModel, to: BuiltInId | OwnPreset): SizeChange[] {
  const among = offered({ ...model, preset: to });
  const ids = new Set(among.map((m) => m.id));
  const own = ownMaterials(model);
  const counts = new Map<string, number>();
  for (const i of model.items) {
    const m = materialOf(i);
    if (m && !ids.has(m)) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return [...counts]
    .flatMap(([id, count]) => {
      const from = findMaterial(id, own);
      const next = from && nearestMaterial(from, among);
      return from && next ? [{ from, to: next, count, smaller: isSmaller(from, next) }] : [];
    })
    .sort((a, b) => Number(b.smaller) - Number(a.smaller));
}

/**
 * The project under another preset. `swap` moves parts to the nearest sizes (see `sizeChanges`);
 * otherwise they keep theirs, and materials that came with the old preset stay in the project.
 */
export function withPreset(model: FramingModel, to: BuiltInId | OwnPreset, swap = false): FramingModel {
  let items: readonly Item[] = model.items;
  if (swap) {
    const next = new Map(sizeChanges(model, to).map((c) => [c.from.id, c.to.id]));
    items = items.map((i) =>
      (i.kind === 'member' || i.kind === 'panel') && next.has(i.material) ? { ...i, material: next.get(i.material)! } : i,
    );
  }
  const used = new Set(items.map(materialOf));
  const kept = new Set([...model.customMaterials, ...(typeof to === 'string' ? [] : to.added)].map((m) => m.id));
  const carried = typeof model.preset === 'string' ? [] : model.preset.added.filter((m) => used.has(m.id) && !kept.has(m.id));
  const { settings } = model;
  // prices already typed are in the old currency, and stay so
  const currency = settings.currency || (Object.keys(settings.prices).length ? presetOf(model.preset).currency : '');
  return {
    ...model,
    preset: to,
    items,
    customMaterials: carried.length ? [...model.customMaterials, ...carried] : model.customMaterials,
    settings: currency === settings.currency ? settings : { ...settings, currency },
  };
}
