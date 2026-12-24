import { isOnDucts, itemSolid, materialOf, type FramingModel, type Item } from '@buildkit/framing';
import { contourInterval, landMesh, type Land } from '@buildkit/terrain';
import type { Shape } from '@/stage/Stage';
import { sawnOutOf } from '../assembly/fixed';
import { colourOf, COLOURS, finishOf } from '../model/colours';
import { layerOf, type Layer } from '../model/editor';
import { protectionFor } from '../model/protection';
import { findIn } from '@/project/store';

export function itemLayer(i: Item): Layer {
  if (i.kind === 'part') return isOnDucts(i.part) ? 'ducts' : 'fixings';
  return layerOf(i.kind === 'box' ? i.kind : i.role);
}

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
  const sawn = sawnOutOf(model);
  const wood = model.protect && protectionFor(model);
  const out: Shape[] = model.land && !hidden.includes('land') ? [landShape(model.land)] : [];
  for (const i of model.items) {
    const layer = itemLayer(i);
    if (hidden.includes(layer)) continue;
    // an unknown material has no size to draw
    const id = materialOf(i);
    const made = id ? find(id) : undefined;
    if (id && !made) continue;
    out.push({
      id: i.id,
      // drawn again when its joints ask for something else
      source: sawn.get(i.id) ?? i,
      geometry: () => {
        const s = itemSolid(i, find, sawn);
        return { positions: s ? s.positions.flatMap((p) => [p.x, p.y, p.z]) : [], triangles: s?.triangles ?? [] };
      },
      color: finishOf(wood?.pieces.get(i.id)) ?? colourOf(layer, made),
      edges: true,
      selected: picked.has(i.id),
      isFar: i.kind === 'member' && i.role === 'probe',
      ...(layer === 'roofing' ? { opacity: 0.55 } : layer === 'insulation' || layer === 'windows' ? { opacity: 0.6 } : {}),
    });
  }
  return out;
}
