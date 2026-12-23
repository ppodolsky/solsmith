import { DXF_UNITS, dxfEntities, dxfNumber, dxfVariable, type DxfEntity } from '@buildkit/interop';
import { METRE, SurveyError, type ReadSurvey } from './types';

/**
 * A survey drawing: everything in it that has a level. Points and blocks at levels, lines and
 * polylines (contours too), and 3D faces, which are taken as they are when there are any.
 */
export function readDxf(text: string): ReadSurvey {
  const points: number[] = [];
  const faces: number[] = [];
  const add = (x: number, y: number, z: number) => {
    if ([x, y, z].every(Number.isFinite)) points.push(x, y, z);
  };
  const at = (e: DxfEntity, k: number) => [dxfNumber(e, 10 + k), dxfNumber(e, 20 + k), dxfNumber(e, 30 + k)] as const;
  for (const e of dxfEntities(text)) {
    if (e.type === 'POINT' || e.type === 'INSERT') add(...at(e, 0));
    else if (e.type === 'LINE') {
      add(...at(e, 0));
      add(...at(e, 1));
    } else if (e.type === 'LWPOLYLINE') {
      const of = (code: number) => e.pairs.filter((p) => p.code === code).map((p) => Number.parseFloat(p.value));
      const [ys, z] = [of(20), dxfNumber(e, 38)];
      of(10).forEach((x, i) => add(x, ys[i] ?? NaN, z));
    } else if (e.type === 'POLYLINE') {
      const own = dxfNumber(e, 30); // a flat one keeps its level apart
      for (const v of e.vertices ?? [])
        if (!(dxfNumber(v, 70) & 128 && !(dxfNumber(v, 70) & 64))) add(dxfNumber(v, 10), dxfNumber(v, 20), dxfNumber(v, 30) || own);
    } else if (e.type === '3DFACE') {
      const c = [0, 1, 2, 3].map((k) => at(e, k));
      if (!c.flat().every(Number.isFinite)) continue;
      const from = points.length / 3;
      for (const p of c) add(...p);
      faces.push(from, from + 1, from + 2, from, from + 2, from + 3);
    }
  }
  if (!points.length) throw new SurveyError('empty');
  const flat = !points.some((v, i) => i % 3 === 2 && v !== 0);
  if (flat) throw new SurveyError('flat');
  const unit = DXF_UNITS[Number(dxfVariable(text, '$INSUNITS') ?? 0)];
  // survey drawings are in metres unless they say otherwise
  const common = { unit: unit ?? METRE, sure: unit !== undefined };
  if (faces.length) return { ...common, survey: { points: Float64Array.from(points), triangles: Uint32Array.from(faces) } };
  // what lies at exactly 0 among levels is the rest of the drawing: frames, buildings, notes
  const kept: number[] = [];
  for (let i = 0; i < points.length; i += 3) if (points[i + 2] !== 0) kept.push(points[i]!, points[i + 1]!, points[i + 2]!);
  if (kept.length < 9) throw new SurveyError('empty');
  return { ...common, survey: { points: Float64Array.from(kept), triangles: null } };
}
