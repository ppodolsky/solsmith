import type { OwnWeight } from '@buildkit/norms';
import { DENSITY, isFilm, LOADING, sectionArea } from '@buildkit/physics';
import { memberLength, panelArea } from '../model/geometry';
import { densityOf, filmMass, massPerMetre, panelThickness, stuffOf, substanceOf, type Material, type PanelMaterial } from './materials';
import type { Item } from '../model/model';

const { timber, boards, wool } = LOADING.byVolume.value;
const { roofSheet, shingles, membrane } = LOADING.byArea.value;

const DOOR = 25; // kg/m², typical of windows and doors alike

/** kg per m² of a surface material. */
export function arealMass(m: PanelMaterial, thickness = panelThickness({}, m)): number {
  const { stuff } = m;
  if (stuff && isFilm(stuff) && m.kind === 'roll' && m.unit === 'roll') return filmMass(m);
  if (stuff && !isFilm(stuff) && (m.kind === 'sheet' || m.kind === 'slab')) return (thickness / 1000) * densityOf(m)!;
  switch (m.kind) {
    case 'block':
    case 'bulk':
      return (thickness / 1000) * densityOf(m)!;
    case 'unit':
      return DOOR;
    case 'sheet':
      return (m.thickness / 1000) * (m.substance === 'steel' ? DENSITY.steel : boards);
    case 'cover':
      return roofSheet;
    case 'slab':
      return (m.thickness / 1000) * wool;
    case 'roll':
      return m.unit === 'pack' ? shingles : membrane;
  }
}

/** kg of a thing, whatever it is made of. */
export function massOf(i: Item, find: (id: string) => Material | undefined): number {
  const { steel, wood, other } = itemMass(i, find);
  return steel + wood + other;
}
/** kg of a stick or a surface, by the group codes put it in; nothing for hardware and containers. */
export function itemMass(i: Item, find: (id: string) => Material | undefined): OwnWeight {
  const none = { steel: 0, wood: 0, other: 0 };
  if (i.kind !== 'member' && i.kind !== 'panel') return none;
  const m = find(i.material);
  if (!m) return none;
  const steel = substanceOf(m) === 'steel' || (m.kind === 'cover' && stuffOf(m) === 'steel');
  if (m.kind === 'stick') {
    if (i.kind !== 'member') return none;
    const metres = memberLength(i) / 1000;
    const kg = metres * (massPerMetre(m) ?? (sectionArea(m) / 1e6) * timber);
    return steel ? { ...none, steel: kg } : substanceOf(m) !== 'wood' ? { ...none, other: kg } : { ...none, wood: kg };
  }
  if (i.kind !== 'panel') return none;
  const kg = (panelArea(i) / 1e6) * arealMass(m, panelThickness(i, m));
  if (steel) return { ...none, steel: kg };
  return m.kind === 'sheet' ? { ...none, wood: kg } : { ...none, other: kg };
}
