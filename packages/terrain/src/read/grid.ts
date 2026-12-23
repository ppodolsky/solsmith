import { METRE, SurveyError, type ReadSurvey } from './types';

/** Esri ASCII grid: a header of names and numbers, then levels row by row from the north. */
export function readAsciiGrid(text: string): ReadSurvey {
  const words = text.trim().split(/\s+/);
  const head = new Map<string, number>();
  let at = 0;
  while (at < words.length && /^[a-z_]/i.test(words[at]!) && !/^nan$/i.test(words[at]!)) {
    head.set(words[at]!.toLowerCase(), Number(words[at + 1]));
    at += 2;
  }
  const [columns, rows, cell] = [head.get('ncols') ?? 0, head.get('nrows') ?? 0, head.get('cellsize') ?? 0];
  if (!(columns >= 2 && rows >= 2 && cell > 0) || words.length - at < columns * rows) throw new SurveyError('format');
  const none = head.get('nodata_value') ?? -9999;
  // the corner of the grid is half a cell from the middle of its first one, where the level is
  const start = (axis: 'x' | 'y') => head.get(`${axis}llcenter`) ?? (head.get(`${axis}llcorner`) ?? 0) + cell / 2;
  const [x0, y0] = [start('x'), start('y')];
  const index = new Int32Array(columns * rows).fill(-1);
  const points: number[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const z = Number(words[at + j * columns + i]);
      if (!Number.isFinite(z) || z === none) continue;
      index[j * columns + i] = points.length / 3;
      points.push(x0 + i * cell, y0 + (rows - 1 - j) * cell, z);
    }
  if (points.length < 9) throw new SurveyError('empty');
  const triangles: number[] = [];
  for (let j = 0; j + 1 < rows; j++)
    for (let i = 0; i + 1 < columns; i++) {
      const [a, b, c, d] = [index[j * columns + i]!, index[j * columns + i + 1]!, index[(j + 1) * columns + i + 1]!, index[(j + 1) * columns + i]!]; // prettier-ignore
      const corners = [a, b, c, d].filter((k) => k >= 0);
      if (corners.length === 4) triangles.push(a, b, c, a, c, d);
      else if (corners.length === 3) triangles.push(...corners);
    }
  // degrees of longitude are not lengths
  if (Math.abs(x0) <= 180 && Math.abs(y0) <= 90 && cell < 0.1) throw new SurveyError('format');
  return { survey: { points: Float64Array.from(points), triangles: Uint32Array.from(triangles) }, unit: METRE, sure: false };
}
