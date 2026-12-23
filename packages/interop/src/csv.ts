import { checkDocument, pilesByPoint, pointText, shapeWarnings } from './doc';
import type { ExportResult, ImportResult, InteropPoint } from './model';
import type { InteropDocument } from './model';

/**
 * Survey point list (CSV) — the format total stations and GNSS rovers (Leica, Trimble, Topcon,
 * Carlson…) import for stake-out: one row per point, Point name, Easting, Northing, Elevation,
 * Description (PENZD; PNEZD is the other common order). Easting = X, Northing = Y of the site grid,
 * in metres by default as field software expects; elevation is 0 (the sketch is 2D).
 * Keeps points and names only — lines, constraints and pile sizes are not part of a point list.
 */
export interface PointsCsvOptions {
  /** Column order (default PENZD). */
  order?: 'PENZD' | 'PNEZD';
  /** Coordinate unit in the file (default metres). */
  unit?: 'm' | 'mm';
  /** Field separator (default ","); on import it is detected when omitted. */
  delimiter?: ',' | ';' | '\t';
}

export const toPointsCSV = (doc: InteropDocument, opts: PointsCsvOptions = {}): string => exportPointsCSV(doc, opts).output;

/**
 * Like {@link toPointsCSV}, also listing what a point list cannot keep.
 *
 * @throws InteropError if the document references missing points.
 */
export function exportPointsCSV(doc: InteropDocument, opts: PointsCsvOptions = {}): ExportResult<string> {
  checkDocument(doc);
  const sep = opts.delimiter ?? ',';
  const k = opts.unit === 'mm' ? 1 : 1000;
  const piles = pilesByPoint(doc.piles);
  const cols =
    opts.order === 'PNEZD'
      ? ['Point', 'Northing', 'Easting', 'Elevation', 'Description']
      : ['Point', 'Easting', 'Northing', 'Elevation', 'Description'];
  const rows = doc.points.map((p) => {
    const e = fixed(p.x / k, k);
    const n = fixed(p.y / k, k);
    const name = pointText(p, piles.get(p.id)) ?? p.id;
    const desc = piles.has(p.id) ? 'pile' : '';
    const cells = opts.order === 'PNEZD' ? [name, n, e, '0', desc] : [name, e, n, '0', desc];
    return cells.map((c) => cell(c, sep)).join(sep);
  });
  const dropped = doc.lines.length + doc.constraints.length;
  const warnings = [
    ...(dropped ? [`${doc.lines.length} line(s) and ${doc.constraints.length} constraint(s) dropped — a point list has points only`] : []),
    ...shapeWarnings(doc),
  ];
  return { output: [cols.join(sep), ...rows].join('\n') + '\n', warnings };
}

/**
 * Points from a survey CSV (header row optional, delimiter detected). Point names become labels.
 * Numbers may use a decimal comma when the comma isn't the delimiter.
 */
export function fromPointsCSV(text: string, opts: PointsCsvOptions = {}): ImportResult {
  const k = opts.unit === 'mm' ? 1 : 1000;
  const lines = rowsOfText(text);
  const sep = opts.delimiter ?? delimiterOf(lines);
  const warnings: string[] = [];
  const points: InteropPoint[] = [];
  lines.forEach((line, i) => {
    const c = split(line, sep);
    const [e, n] = opts.order === 'PNEZD' ? [c[2], c[1]] : [c[1], c[2]];
    const x = coordinate(e, sep);
    const y = coordinate(n, sep);
    if (x == null || y == null) {
      if (i > 0 || !/\p{L}/u.test(line)) warnings.push(`row ${i + 1} has no coordinates — skipped`);
      return;
    }
    const label = c[0]?.trim();
    points.push({ id: `p${points.length + 1}`, x: um(x * k), y: um(y * k), ...(label ? { label } : {}) });
  });
  return { document: { units: 'mm', points, lines: [], constraints: [], piles: [] }, warnings };
}

export interface PointsCsvGuess {
  readonly order: NonNullable<PointsCsvOptions['order']>;
  readonly unit: NonNullable<PointsCsvOptions['unit']>;
}

/**
 * What the file most likely means — a point list doesn't say its unit and rarely its column order,
 * so ask the user and offer this first. From the header if it tells, else from the numbers.
 */
export function guessPointsCSV(text: string): PointsCsvGuess {
  const lines = rowsOfText(text);
  const sep = delimiterOf(lines);
  const head = split(lines[0] ?? '', sep).map((c) => c.trim().toLowerCase());
  const north = head.findIndex((c) => /^(n|north|northing|y|север)\b/.test(c) || c.startsWith('север'));
  const east = head.findIndex((c) => /^(e|east|easting|x)\b/.test(c) || c.startsWith('восток'));
  const rows = lines.flatMap((l) => {
    const c = split(l, sep);
    const [a, b] = [coordinate(c[1], sep), coordinate(c[2], sep)];
    return a == null || b == null ? [] : [[a, b] as const];
  });
  // projected grids: northings have seven digits, eastings six
  const grid = rows.length > 0 && rows.every(([a, b]) => Math.abs(a) >= 1e6 && Math.abs(b) < 1e6 && Math.abs(b) >= 1e5);
  const order = north >= 0 && east >= 0 ? (north < east ? 'PNEZD' : 'PENZD') : grid ? 'PNEZD' : 'PENZD';
  const spread = (i: 0 | 1) => {
    // not Math.max(...): a scan has more rows than a call takes arguments
    const [low, high] = rows.reduce(([a, b], r) => [Math.min(a, r[i]), Math.max(b, r[i])], [Infinity, -Infinity]);
    return high - low;
  };
  const said = /[([, ]\s*(mm|мм|m|м)\s*[)\]]?$/.exec(head[Math.max(1, east)] ?? '')?.[1];
  const unit = said ? (/^(mm|мм)$/.test(said) ? 'mm' : 'm') : rows.length && Math.max(spread(0), spread(1)) >= 1000 ? 'mm' : 'm';
  return { order, unit };
}

const rowsOfText = (text: string): string[] =>
  text
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim());

/** A semicolon or tab outside quotes separates cells whenever there is one — commas are then decimal. */
function delimiterOf(lines: readonly string[]): NonNullable<PointsCsvOptions['delimiter']> {
  const bare = (lines[0] ?? '').replace(/"[^"]*"/g, '');
  return bare.includes(';') ? ';' : bare.includes('\t') ? '\t' : ',';
}

/** A coordinate cell as a number, or null. */
function coordinate(cellText: string | undefined, sep: string): number | null {
  const s = (cellText ?? '').replace(/[\s\u00a0\u202f]/g, '');
  const v = Number(sep === ',' ? s : s.replace(',', '.'));
  return s !== '' && Number.isFinite(v) ? v : null;
}

/** Rounds to 1 µm (drops float noise of the unit conversion). */
const um = (v: number): number => Math.round(v * 1000) / 1000;

/** Fixed decimals for the unit: 0.1 mm resolution. */
const fixed = (v: number, k: number): string => v.toFixed(k === 1000 ? 4 : 1);

const cell = (s: string, sep: string): string => (s.includes(sep) || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s);

/** One CSV row, honouring double-quoted cells. */
function split(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}
