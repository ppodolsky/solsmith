import { itemSolid, materialName, partName, presetOf, type FramingModel, type Item } from '@buildkit/framing';
import { writeMeshFile, type Mesh, type MeshFormat, type NamedMesh } from '@buildkit/mesh';
import i18n from '@/i18n';
import { findIn } from '@/project/store';
import { sawnOutOf } from '../assembly/fixed';

/** Drawn items as closed meshes in millimetres, at real size; containers are not part of the frame. */
export function drawingMeshes(model: FramingModel, items: readonly Item[] = model.items): NamedMesh[] {
  const find = findIn(model);
  const sawn = sawnOutOf(model);
  const { units } = presetOf(model.preset);
  const lang = i18n.language === 'ru' ? 'ru' : 'en';
  return items.flatMap((i, n) => {
    if (i.kind === 'box') return [];
    const m = i.kind === 'part' ? undefined : find(i.material);
    const name = i.kind === 'part' ? partName(i.part, lang, i.length) : m && materialName(m, lang, units);
    const s = itemSolid(i, find, sawn);
    if (!name || !s) return [];
    const mesh: Mesh = {
      positions: Float64Array.from(s.positions.flatMap((p) => [p.x, p.y, p.z])),
      triangles: Uint32Array.from(s.triangles),
    };
    return [{ name: `${n + 1} ${name}`, mesh }];
  });
}

export async function exportDrawing(model: FramingModel, format: MeshFormat, title: string): Promise<Blob> {
  return new Blob([(await writeMeshFile(format, drawingMeshes(model), title)) as Uint8Array<ArrayBuffer>]);
}
