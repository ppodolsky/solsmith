import { itemSolid, type FramingModel, type Item } from '@buildkit/framing';
import type { Shape } from '@/stage/Stage';
import { layerOf, type Layer } from '../model/editor';
import { findIn } from '../model/store';

const COLOURS: Readonly<Record<Layer, string>> = {
  existing: '--mat-steel',
  frame: '--mat-wood',
  battens: '--mat-batten',
  roofing: '--mat-roof',
  sheathing: '--mat-sheet',
  insulation: '--mat-insulation',
};

export const itemLayer = (i: Item): Layer => layerOf(i.kind === 'box' ? 'box' : i.role);

/** Items as shapes for the 3D view, hidden layers left out. */
export function shapesOf(model: FramingModel, selection: readonly string[], hidden: readonly Layer[]): Shape[] {
  const find = findIn(model);
  const picked = new Set(selection);
  const out: Shape[] = [];
  for (const i of model.items) {
    const layer = itemLayer(i);
    if (hidden.includes(layer)) continue;
    // an unknown material has no size to draw
    if (i.kind !== 'box' && !find(i.material)) continue;
    out.push({
      id: i.id,
      source: i,
      geometry: () => {
        const s = itemSolid(i, find);
        return { positions: s ? s.positions.flatMap((p) => [p.x, p.y, p.z]) : [], triangles: s?.triangles ?? [] };
      },
      color: COLOURS[layer],
      edges: true,
      selected: picked.has(i.id),
      ...(layer === 'roofing' ? { opacity: 0.55 } : layer === 'insulation' ? { opacity: 0.6 } : {}),
    });
  }
  return out;
}
