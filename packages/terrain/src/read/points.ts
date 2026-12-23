import { METRE, SurveyError, type ReadSurvey } from './types';

type Axis = 'x' | 'y' | 'z';
/** A whole word, with a unit after it or not: "Y", "East (m)", "z_m", but not the "name" or "number" of a point. */
const headed = (words: string) => new RegExp(`^(${words})([^a-zа-я].*)?$`, 'i');
/** The surest names first: next to a Y, an "N" is the number of a point. */
const HEADS: Readonly<Record<Axis, readonly RegExp[]>> = {
  x: [headed('x|х'), headed('e|east|easting|восток')],
  y: [headed('y|у'), headed('n|north|northing|север')],
  z: [headed('z|h|height|elev|elevation|level|alt|altitude|отметка|высота')],
};

const cellsOf = (line: string, by: RegExp) => line.trim().split(by).map((c) => c.trim().replace(/^"|"$/g, '')); // prettier-ignore
const numberOf = (cell: string | undefined, comma: boolean): number =>
  cell === undefined || cell === '' ? NaN : Number(comma ? cell.replace(',', '.') : cell);

/** What separates the cells, and whether a comma is a decimal one. */
function separator(lines: readonly string[]): { by: RegExp; comma: boolean } {
  const some = lines.slice(0, 50);
  const has = (r: RegExp) => some.filter((l) => r.test(l)).length > some.length / 2;
  if (has(/;/)) return { by: /\s*;\s*/, comma: true };
  if (has(/\t/)) return { by: /\t+/, comma: true };
  // "12,5 3,4 100,2": commas inside numbers, spaces between them
  if (has(/^\s*\S*\d,\d\S*(\s+\S*\d,\d\S*)+\s*$/)) return { by: /\s+/, comma: true };
  if (has(/,/)) return { by: /\s*,\s*/, comma: false };
  return { by: /\s+/, comma: false };
}

type Columns = Readonly<Record<Axis, number>>;
const turned = ({ x, y, z }: Columns): Columns => ({ x: y, y: x, z });
const everyOther = (rows: readonly (readonly number[])[], ok: (r: readonly number[], before: readonly number[]) => boolean) =>
  rows.length > 1 && rows.every((r, i) => !i || ok(r, rows[i - 1]!));

/** Which columns hold X (east), Y (north) and Z: by the header, else the first three numbers that are not the number of the point. */
function columnsOf(head: readonly string[] | null, rows: readonly (readonly number[])[]): Columns {
  // projected grids: northings have seven digits, eastings six
  const isNorth = (c: Columns) => rows.every((r) => Math.abs(r[c.x]!) >= 1e6 && Math.abs(r[c.y]!) < 1e6);
  if (head) {
    const at = (a: Axis) => HEADS[a].map((name) => head.findIndex((c) => name.test(c))).find((i) => i >= 0) ?? -1;
    const found = { x: at('x'), y: at('y'), z: at('z') };
    if (Object.values(found).every((i) => i >= 0)) {
      // Russian surveyors point X to the north
      const isRussian = head.some((c) => /[а-я№]/i.test(c)) && HEADS.x[0]!.test(head[found.x]!) && HEADS.y[0]!.test(head[found.y]!);
      return isRussian || isNorth(found) ? turned(found) : found;
    }
  }
  const numbers = rows[0]!.flatMap((v, i) => (Number.isFinite(v) ? [i] : []));
  // "1 512.3 408.1 134.52 grass": whole numbers that only grow count the points, with gaps or without
  const counts = everyOther(rows, (r, before) => Number.isInteger(r[0]) && r[0]! > before[0]!);
  const [x, y, z] = numbers.slice(numbers.length > 3 && counts ? 1 : 0);
  if (x === undefined || y === undefined || z === undefined) throw new SurveyError('format');
  return isNorth({ x, y, z }) ? turned({ x, y, z }) : { x, y, z };
}

/** A list of points: CSV, or numbers in columns, with a header, names and codes or without. */
export function readPoints(text: string): ReadSurvey {
  const lines = text
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .filter((l) => /\S/.test(l) && !/^\s*(#|\/\/)/.test(l));
  if (!lines.length) throw new SurveyError('empty');
  const { by, comma } = separator(lines);
  const parse = (line: string) => cellsOf(line, by).map((c) => numberOf(c, comma));
  const isHead = parse(lines[0]!).filter(Number.isFinite).length < 3;
  const body = isHead ? lines.slice(1) : lines;
  const sample = body.slice(0, 200).map(parse).filter((r) => r.filter(Number.isFinite).length >= 3); // prettier-ignore
  if (!sample.length) throw new SurveyError('empty');
  const { x, y, z } = columnsOf(isHead ? cellsOf(lines[0]!, by) : null, sample);
  const points = new Float64Array(body.length * 3);
  let n = 0;
  for (const line of body) {
    const r = parse(line);
    const p = [r[x], r[y], r[z]];
    if (!p.every((v): v is number => Number.isFinite(v))) continue;
    points.set(p, n);
    n += 3;
  }
  if (n < 9) throw new SurveyError('empty');
  const survey = { points: points.slice(0, n), triangles: null };
  return { survey, unit: guessUnit(survey.points), sure: false };
}

/** Lists do not say their unit: a plot is up to a few kilometres, so larger spreads are millimetres. */
export function guessUnit(points: Float64Array): number {
  let [min, max] = [Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3) {
    min = Math.min(min, points[i]!);
    max = Math.max(max, points[i]!);
  }
  return max - min > 5000 ? 1 : METRE;
}
