import { compact, weld } from '../mesh';
import { ImportError, MAX_TRIANGLES, type Imported, type NamedMesh } from './types';

/** Wavefront OBJ: points and faces; every `o` is a body. Materials, normals and texture are ignored. */
export function readObj(text: string, name: string): Imported {
  const positions: number[] = [];
  const objects: { name: string; triangles: number[] }[] = [{ name, triangles: [] }];
  let total = 0;
  for (const raw of text.replaceAll('\\\n', ' ').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const [x, y, z] = line.split(/\s+/).slice(1, 4).map(Number);
      if (![x, y, z].every((q) => Number.isFinite(q))) throw new ImportError('damaged', line);
      positions.push(x!, y!, z!);
    } else if (line.startsWith('o ')) objects.push({ name: line.slice(2).trim() || name, triangles: [] });
    else if (line.startsWith('f ')) {
      const corners = line
        .split(/\s+/)
        .slice(1)
        .map((c) => {
          const i = Number.parseInt(c, 10);
          const at = i < 0 ? positions.length / 3 + i : i - 1; // negative counts back from the last point
          if (!(at >= 0 && at < positions.length / 3)) throw new ImportError('damaged', line);
          return at;
        });
      if (corners.length < 3) throw new ImportError('damaged', line);
      const into = objects.at(-1)!.triangles;
      for (let i = 2; i < corners.length; i++) into.push(corners[0]!, corners[i - 1]!, corners[i]!);
      if ((total += corners.length - 2) > MAX_TRIANGLES) throw new ImportError('tooBig', '');
    }
  }
  const bodies = objects.filter((o) => o.triangles.length).map((o) => ({ name: o.name, mesh: weld(compact(positions, o.triangles)) }));
  if (!bodies.length) throw new ImportError('empty', 'no faces');
  return { bodies, notes: ['noUnit'] };
}

const num = (v: number): string => String(Math.round(v * 1e6) / 1e6);

export function writeObj(bodies: readonly NamedMesh[]): string {
  const out = ['# Units: millimetres'];
  let offset = 1;
  for (const { name, mesh } of bodies) {
    out.push(`o ${name.replace(/\s+/g, ' ').trim() || 'body'}`);
    const p = mesh.positions;
    for (let i = 0; i < p.length; i += 3) out.push(`v ${num(p[i]!)} ${num(p[i + 1]!)} ${num(p[i + 2]!)}`);
    const t = mesh.triangles;
    for (let i = 0; i < t.length; i += 3) out.push(`f ${t[i]! + offset} ${t[i + 1]! + offset} ${t[i + 2]! + offset}`);
    offset += p.length / 3;
  }
  return `${out.join('\n')}\n`;
}
