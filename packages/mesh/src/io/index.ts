import { readObj, writeObj } from './obj';
import { readStl, writeStl } from './stl';
import { read3mf, write3mf } from './threemf';
import { ImportError, type Imported, type NamedMesh } from './types';

export * from './types';

export const MESH_FORMATS = ['3mf', 'stl', 'obj'] as const;
export type MeshFormat = (typeof MESH_FORMATS)[number];

/** Opens a model file by its extension. */
export async function readMeshFile(fileName: string, data: Uint8Array): Promise<Imported> {
  const extension = /\.([^.]+)$/.exec(fileName)?.[1]?.toLowerCase();
  const name = fileName.replace(/\.[^.]+$/, '');
  if (extension === '3mf') return read3mf(data, name);
  if (extension === 'obj') return readObj(new TextDecoder().decode(data), name);
  if (extension === 'stl') return readStl(data, name);
  throw new ImportError('format', extension ?? '');
}

export async function writeMeshFile(format: MeshFormat, bodies: readonly NamedMesh[], title: string): Promise<Uint8Array> {
  if (format === '3mf') return write3mf(bodies, title);
  return format === 'stl' ? writeStl(bodies) : new TextEncoder().encode(writeObj(bodies));
}
