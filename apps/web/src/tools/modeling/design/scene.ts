import { itemSolid, materialOf, substanceOf, type FramingModel, type Item } from '@buildkit/framing';
import { contourInterval, landMesh, type Land } from '@buildkit/terrain';
import type { Shape } from '@/stage/Stage';
import { layerOf, type Layer } from '../model/editor';
import { findIn } from '@/project/store';

const COLOURS: Readonly<Record<Layer, string>> = {
  existing: '--mat-container',
  frame: '--mat-wood',
  fixings: '--mat-fixing',
  piles: '--mat-steel',
  battens: '--mat-batten',
  roofing: '--mat-roof',
  sheathing: '--mat-sheet',
  insulation: '--mat-insulation',
  land: '--mat-ground',
};

export const itemLayer = (i: Item): Layer => layerOf(i.kind === 'box' || i.kind === 'part' ? i.kind : i.role);

/** The surface of the land with lines of equal level; piles are seen through it. */
export function landShape(land: Land): Shape {
  return {
    id: 'land',
    source: land,
    geometry: () => {
      const { positions, triangles, contours } = landMesh(land, contourInterval(land));
      return { positions, triangles, lines: contours };
    },
    color: COLOURS.land,
    opacity: 0.6,
    backdrop: true,
  };
}

/** Items as shapes for the 3D view, hidden layers left out. */
export function shapesOf(model: FramingModel, selection: readonly string[], hidden: readonly Layer[]): Shape[] {
  const find = findIn(model);
  const picked = new Set(selection);
  const out: Shape[] = model.land && !hidden.includes('land') ? [landShape(model.land)] : [];
  for (const i of model.items) {
    const layer = itemLayer(i);
    if (hidden.includes(layer)) continue;
    // an unknown material has no size to draw
    const id = materialOf(i);
    const made = id ? find(id) : undefined;
    if (id && !made) continue;
    const substance = made && substanceOf(made);
    out.push({
      id: i.id,
      source: i,
      geometry: () => {
        const s = itemSolid(i, find);
        return { positions: s ? s.positions.flatMap((p) => [p.x, p.y, p.z]) : [], triangles: s?.triangles ?? [] };
      },
      color: substance === 'steel' ? '--mat-steel' : substance === 'concrete' ? '--mat-concrete' : COLOURS[layer],
      edges: true,
      selected: picked.has(i.id),
      ...(layer === 'roofing' ? { opacity: 0.55 } : layer === 'insulation' ? { opacity: 0.6 } : {}),
    });
  }
  return out;
}
