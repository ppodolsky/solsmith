import { weld, type Mesh } from '../mesh';
import { ImportError, MAX_TRIANGLES, type Imported, type NamedMesh } from './types';

const HEADER = 84;
const FACET = 50;

/** Binary or ASCII. The size tells them apart: binary files may start with "solid" too. */
export function readStl(data: Uint8Array, name: string): Imported {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const n = data.length >= HEADER ? v.getUint32(80, true) : 0;
  const start = new TextDecoder().decode(data.subarray(0, 1024));
  const exact = data.length >= HEADER && data.length === HEADER + n * FACET;
  if (!exact && /^\s*solid\b/.test(start) && /facet|endsolid/.test(start))
    return { bodies: ascii(new TextDecoder().decode(data), name), notes: ['noUnit'] };
  if (!n || data.length < HEADER + n * FACET) throw new ImportError(data.length < HEADER ? 'format' : 'damaged', 'not a complete STL file');
  if (n > MAX_TRIANGLES) throw new ImportError('tooBig', `${n} triangles`);
  const positions = new Float64Array(n * 9);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 9; k++) {
      const x = v.getFloat32(HEADER + i * FACET + 12 + k * 4, true);
      if (!Number.isFinite(x)) throw new ImportError('damaged', 'a coordinate is not a number');
      positions[i * 9 + k] = x;
    }
  return { bodies: [{ name, mesh: soup(positions) }], notes: ['noUnit'] };
}

const soup = (positions: Float64Array): Mesh =>
  weld({ positions, triangles: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) });

function ascii(text: string, name: string): NamedMesh[] {
  const out: NamedMesh[] = [];
  // one body per "solid … endsolid"
  for (const block of text.split(/^\s*endsolid\b.*$/m)) {
    const numbers: number[] = [];
    for (const m of block.matchAll(/^\s*vertex\s+(\S+)\s+(\S+)\s+(\S+)/gm)) numbers.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (!numbers.length) continue;
    if (numbers.length % 9 || numbers.some((x) => !Number.isFinite(x))) throw new ImportError('damaged', 'a facet is incomplete');
    if (numbers.length / 9 > MAX_TRIANGLES) throw new ImportError('tooBig', '');
    const own = /^\s*solid[ \t]+(\S.*)$/m.exec(block)?.[1]?.trim();
    out.push({ name: own || name, mesh: soup(Float64Array.from(numbers)) });
  }
  if (!out.length) throw new ImportError('empty', 'no facets');
  return out;
}

/** Binary STL. All bodies end up in one mesh: the format has no objects. */
export function writeStl(bodies: readonly NamedMesh[]): Uint8Array {
  const n = bodies.reduce((s, b) => s + b.mesh.triangles.length / 3, 0);
  const out = new Uint8Array(HEADER + n * FACET);
  out.set(new TextEncoder().encode('Binary STL, millimetres')); // must not begin with "solid"
  const v = new DataView(out.buffer);
  v.setUint32(80, n, true);
  let at = HEADER;
  for (const { mesh } of bodies) {
    const p = mesh.positions;
    for (let i = 0; i < mesh.triangles.length; i += 3) {
      const c = [0, 1, 2].map((k) => {
        const q = mesh.triangles[i + k]! * 3;
        return [Math.fround(p[q]!), Math.fround(p[q + 1]!), Math.fround(p[q + 2]!)] as const;
      }) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
      const [a, b, d] = c;
      const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const [wx, wy, wz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const nrm = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
      const l = Math.hypot(...nrm) || 1;
      nrm.forEach((x, k) => v.setFloat32(at + k * 4, x / l, true));
      c.flat().forEach((x, k) => v.setFloat32(at + 12 + k * 4, x, true));
      at += FACET;
    }
  }
  return out;
}
