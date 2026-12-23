/** Surveys out of files: lists of points, height grids, LandXML, drawings and scanned shapes. */
import { MESH_FORMATS, readMeshFile } from '@buildkit/mesh';
import { readDxf } from './dxf';
import { readAsciiGrid } from './grid';
import { readLandXml } from './landxml';
import { guessUnit, readPoints } from './points';
import { SurveyError, type ReadSurvey, type Survey } from './types';

export { SurveyError, type ReadSurvey } from './types';
export { readPoints } from './points';

/** What a file dialog offers. */
export const SURVEY_FILES = ['.csv', '.txt', '.xyz', '.pts', '.asc', '.xml', '.landxml', '.dxf', ...MESH_FORMATS.map((f) => `.${f}`)];

/** Shapes from a phone's scanner stand with Y up, others with Z: land is lowest along its vertical. */
function uprighted({ points, triangles }: Survey): Survey {
  const size = [0, 1, 2].map((k) => {
    let [min, max] = [Infinity, -Infinity];
    for (let i = k; i < points.length; i += 3) [min, max] = [Math.min(min, points[i]!), Math.max(max, points[i]!)];
    return max - min;
  });
  if (size[1]! >= size[2]! * 0.8 || size[1]! >= size[0]!) return { points, triangles };
  const out = new Float64Array(points.length);
  for (let i = 0; i < points.length; i += 3) out.set([points[i]!, -points[i + 2]!, points[i + 1]!], i);
  return { points: out, triangles };
}

async function readShape(fileName: string, data: Uint8Array): Promise<ReadSurvey> {
  const { bodies } = await readMeshFile(fileName, data);
  const count = (of: 'positions' | 'triangles') => bodies.reduce((s, b) => s + b.mesh[of].length, 0);
  const [points, triangles] = [new Float64Array(count('positions')), new Uint32Array(count('triangles'))];
  let [p, t] = [0, 0];
  for (const { mesh } of bodies) {
    points.set(mesh.positions, p);
    for (const i of mesh.triangles) triangles[t++] = i + p / 3;
    p += mesh.positions.length;
  }
  const survey = uprighted({ points, triangles });
  return { survey, unit: guessUnit(survey.points), sure: false };
}

/** Opens a survey by the extension of its file, and by what is in it. */
export async function readSurvey(fileName: string, data: Uint8Array): Promise<ReadSurvey> {
  const extension = /\.([^.]+)$/.exec(fileName)?.[1]?.toLowerCase() ?? '';
  if (MESH_FORMATS.some((f) => f === extension)) return readShape(fileName, data);
  const text = new TextDecoder().decode(data);
  if (extension === 'dxf') return readDxf(text);
  if (/^\s*(<\?xml|<LandXML)/i.test(text)) return readLandXml(text);
  if (/^\s*ncols\s/i.test(text)) return readAsciiGrid(text);
  if (['csv', 'txt', 'xyz', 'pts', 'asc', ''].includes(extension)) return readPoints(text);
  throw new SurveyError('format');
}

/** For files whose first column goes north. */
export function swapped(s: Survey): Survey {
  const points = new Float64Array(s.points.length);
  for (let i = 0; i < points.length; i += 3) points.set([s.points[i + 1]!, s.points[i]!, s.points[i + 2]!], i);
  return { points, triangles: s.triangles };
}
