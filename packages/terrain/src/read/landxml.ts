import { FOOT, SURVEY_FOOT } from '@buildkit/geometry/units';
import { METRE, SurveyError, type ReadSurvey } from './types';

const UNITS: Readonly<Record<string, number>> = {
  meter: METRE,
  metre: METRE,
  millimeter: 1,
  centimeter: 10,
  foot: FOOT,
  ussurveyfoot: SURVEY_FOOT,
};

/**
 * LandXML: the points and faces of its first surface that has any (the others are what is planned there, or
 * layers under it), or its survey points when it has no surface. North comes first there.
 */
export function readLandXml(text: string): ReadSurvey {
  const said = /linearUnit\s*=\s*"([^"]+)"/i.exec(text)?.[1]?.toLowerCase();
  const unit = said === undefined ? undefined : UNITS[said];
  const points: number[] = [];
  const triangles: number[] = [];
  const add = (row: string): boolean => {
    const [north, east, z] = row.trim().split(/\s+/).map(Number);
    if (![north, east, z].every((v) => Number.isFinite(v))) return false;
    points.push(east!, north!, z!);
    return true;
  };
  const surfaces = [...text.matchAll(/<Surface\b[\s\S]*?<\/Surface>/gi)];
  let taken = '';
  for (const surface of surfaces) {
    const ids = new Map<string, number>();
    for (const p of surface[0].matchAll(/<P\b[^>]*?\bid\s*=\s*"([^"]+)"[^>]*>([^<]+)<\/P>/gi))
      if (add(p[2]!)) ids.set(p[1]!, points.length / 3 - 1);
    for (const f of surface[0].matchAll(/<F\b([^>]*)>([^<]+)<\/F>/gi)) {
      if (/\bi\s*=\s*"1"/.test(f[1]!)) continue; // a face that is there but not to be seen
      const corners = f[2]!.trim().split(/\s+/).slice(0, 3).map((id) => ids.get(id)); // prettier-ignore
      if (corners.length === 3 && corners.every((c) => c !== undefined)) triangles.push(...(corners as number[]));
    }
    if (!points.length) continue;
    taken = /\bname\s*=\s*"([^"]*)"/.exec(surface[0])?.[1] ?? '';
    break;
  }
  if (!points.length) for (const p of text.matchAll(/<CgPoint\b[^>]*>([^<]+)<\/CgPoint>/gi)) add(p[1]!);
  if (points.length < 9) throw new SurveyError('empty');
  return {
    survey: { points: Float64Array.from(points), triangles: triangles.length ? Uint32Array.from(triangles) : null },
    unit: unit ?? METRE,
    sure: unit !== undefined,
    ...(surfaces.length > 1 && { oneOf: { name: taken, count: surfaces.length } }),
  };
}
