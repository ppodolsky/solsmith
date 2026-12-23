import type { OwnWeight } from '@buildkit/norms';
import { memberLength, panelArea } from './geometry';
import { DENSITY, massPerMetre, sectionArea, substanceOf, type Material, type PanelMaterial } from './materials';
import type { Item } from './model';

/**
 * Weights for load calculations only: what buildings are usually reckoned with, on the heavy side.
 * Timber as in service, not freshly sawn; profiled steel sheet 0.5 mm thick.
 */
const TIMBER = 500; // kg/m³
const BOARDS = 650; // kg/m³: OSB, plywood
const WOOL = 40; // kg/m³
const ROOF_SHEET = 5.5; // kg/m²
const SHINGLES = 12; // kg/m²
const MEMBRANE = 0.2; // kg/m²

/** kg per m² of a surface material. */
export function arealMass(m: PanelMaterial): number {
  switch (m.kind) {
    case 'sheet':
      return (m.thickness / 1000) * (m.substance === 'steel' ? DENSITY.steel : BOARDS);
    case 'cover':
      return ROOF_SHEET;
    case 'slab':
      return (m.thickness / 1000) * WOOL;
    case 'roll':
      return m.unit === 'pack' ? SHINGLES : MEMBRANE;
  }
}

/** kg of a stick or a surface, by the group codes put it in; nothing for hardware and containers. */
export function itemMass(i: Item, find: (id: string) => Material | undefined): OwnWeight {
  const none = { steel: 0, wood: 0, other: 0 };
  if (i.kind !== 'member' && i.kind !== 'panel') return none;
  const m = find(i.material);
  if (!m) return none;
  const steel = substanceOf(m) === 'steel' || m.kind === 'cover';
  if (m.kind === 'stick') {
    if (i.kind !== 'member') return none;
    const metres = memberLength(i) / 1000;
    const kg = metres * (massPerMetre(m) ?? (sectionArea(m) / 1e6) * TIMBER);
    return steel ? { ...none, steel: kg } : substanceOf(m) === 'concrete' ? { ...none, other: kg } : { ...none, wood: kg };
  }
  if (i.kind !== 'panel') return none;
  const kg = (panelArea(i) / 1e6) * arealMass(m);
  if (steel) return { ...none, steel: kg };
  return m.kind === 'sheet' ? { ...none, wood: kg } : { ...none, other: kg };
}
