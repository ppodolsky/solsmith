import { isFilm, type StuffId } from '@buildkit/physics';
import { stuffOf, substanceOf, type Guarded, type Material } from '@buildkit/framing';
import type { Layer } from './editor';

/** Colours of materials: variables of `stage/materials.css`. */
export const COLOURS: Readonly<Record<Layer, string>> = {
  existing: '--mat-container',
  frame: '--mat-wood',
  windows: '--mat-glass',
  finish: '--mat-sheet',
  base: '--mat-concrete',
  pipes: '--mat-pipe',
  ducts: '--mat-duct',
  fixings: '--mat-fixing',
  piles: '--mat-steel',
  battens: '--mat-batten',
  roofing: '--mat-roof',
  sheathing: '--mat-sheet',
  insulation: '--mat-insulation',
  land: '--mat-ground',
};
const STUFFS: Partial<Record<StuffId, string>> = {
  brick: '--mat-brick',
  brickHollow: '--mat-brick',
  ceramic: '--mat-brick',
  gravel: '--mat-stone',
  leca: '--mat-stone',
  claydite: '--mat-stone',
  stone: '--mat-stone',
  gypsum: '--mat-plaster',
  mortar: '--mat-plaster',
  lime: '--mat-plaster',
  aac400: '--mat-plaster',
  aac500: '--mat-plaster',
  concrete: '--mat-concrete',
};

/** Of a thing in the 3D view: what it is made of where that is seen, else what it does. */
export function colourOf(layer: Layer, m: Material | undefined): string {
  if (layer === 'ducts') return COLOURS.ducts;
  const substance = m && substanceOf(m);
  if (substance === 'steel') return '--mat-steel';
  if (substance === 'concrete') return '--mat-concrete';
  if (!m || layer === 'pipes' || layer === 'windows') return COLOURS[layer];
  const stuff = stuffOf(m);
  if (layer === 'insulation' && isFilm(stuff)) return '--mat-film';
  return STUFFS[stuff] ?? COLOURS[layer];
}

/** Of wood that is painted, treated under pressure, or goes grey in the rain; null where it keeps its own colour. */
export function finishOf(g: Pick<Guarded, 'base' | 'out' | 'in' | 'place'> | undefined): string | null {
  if (!g) return null;
  if (g.out === 'paint') return '--mat-painted';
  if (g.out === 'tar') return '--mat-tarred';
  if (g.out) return '--mat-stained';
  if (g.place.wet) return '--mat-weathered';
  if (g.base === 'pressure') return '--mat-treated';
  return g.in === 'white' || g.in === 'floorOil' ? '--mat-whitened' : null;
}

/** Of a layer in a section, where only the material tells. */
export function tintOf(m: Material): string {
  const stuff = stuffOf(m);
  if (isFilm(stuff)) return '--mat-film';
  if (m.kind === 'slab' || stuff === 'cellulose' || stuff === 'foam') return COLOURS.insulation;
  if (m.kind === 'stick') return colourOf('frame', m);
  return colourOf(m.kind === 'cover' ? 'roofing' : 'sheathing', m);
}
