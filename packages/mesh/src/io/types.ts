import type { Mesh } from '../mesh';

export interface NamedMesh {
  readonly name: string;
  readonly mesh: Mesh;
}

/** Things in a file that were not carried over; the app words them. */
export type ImportNote =
  | 'noUnit' // STL and OBJ do not say: read as millimetres
  | 'negativeParts' // Bambu/Orca negative volumes, read as ordinary bodies
  | 'modifiersSkipped'
  | 'supportsSkipped'
  | 'colours'
  | 'beamLattice'
  | 'emptyObjects';

export interface Imported {
  readonly bodies: readonly NamedMesh[];
  readonly notes: readonly ImportNote[];
}

export class ImportError extends Error {
  readonly code: 'format' | 'damaged' | 'empty' | 'tooBig' | 'extension';
  constructor(code: ImportError['code'], message: string) {
    super(message);
    this.name = 'ImportError';
    this.code = code;
  }
}

/** Enough for any print and still safe to hold in a phone's memory. */
export const MAX_TRIANGLES = 5_000_000;
