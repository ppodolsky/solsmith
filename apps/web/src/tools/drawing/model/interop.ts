import {
  exportWarnings,
  fromDXF,
  fromPointsCSV,
  guessPointsCSV,
  fromSLVS,
  toDXF,
  toFCStd,
  toPointsCSV,
  toSLVSBytes,
  toSVG,
  type InteropDocument,
  type PointsCsvGuess,
} from '@buildkit/interop';
import { formatOf, type FormatId } from '@buildkit/interop/formats';
import { fileBase } from '@/lib/file';
import { uid } from '@/lib/id';
import { isCircle, isText, pilesOf, type DrawingElement, type PileDesign } from './deps';

/** A drawing as the neutral exchange document (labels from piles, pile sizes kept). */
export function toInterop(doc: PileDesign, name: string): InteropDocument {
  const piles = pilesOf(doc);
  const labelOf = new Map(piles.map((p) => [p.point, p.label]));
  return {
    units: 'mm',
    name,
    points: doc.points.map((p) => ({ id: p.id, x: p.x, y: p.y, ...(labelOf.has(p.id) ? { label: labelOf.get(p.id)! } : {}) })),
    lines: doc.lines.map((l) => ({ id: l.id, a: l.a, b: l.b, ...(l.construction ? { construction: true } : {}) })),
    // the exchange format knows constraints only, not which line they were made from
    constraints: doc.constraints.map(({ via: _via, ...c }) => c),
    piles: piles.map((p) => ({
      point: p.point,
      label: p.label,
      head: p.head,
      ...(p.diameter ? { diameter: p.diameter } : {}),
      ...(p.depth ? { depth: p.depth } : {}),
    })),
    circles: doc.elements.filter(isCircle).map((c) => ({ point: c.point, r: c.r, ...(c.construction ? { construction: true } : {}) })),
    texts: doc.elements
      .filter(isText)
      .filter((e) => e.label.trim())
      .map((e) => ({ point: e.point, text: e.label, height: e.height })),
  };
}

/** Letter height for the names of imported points, mm. */
const NAME_HEIGHT = 100;

/**
 * An imported document as a drawing with fresh ids. Points with a pile get one; with
 * `everyPointIsPile` (survey point lists) every point becomes a pile. Names of other points are kept
 * as texts.
 */
export function fromInterop(d: InteropDocument, defaults: { head: number }, everyPointIsPile = false): PileDesign {
  const pid = new Map(d.points.map((p) => [p.id, uid('pt')]));
  const P = (id: string) => pid.get(id) ?? id;
  const pileAt = new Map(d.piles.map((p) => [p.point, p]));
  const piles: DrawingElement[] = d.points
    .filter((p) => everyPointIsPile || pileAt.has(p.id))
    .map((p, i) => {
      const pile = pileAt.get(p.id);
      return {
        id: uid('p'),
        type: 'pile',
        point: P(p.id),
        label: pile?.label ?? p.label ?? `C${i + 1}`,
        head: pile?.head ?? defaults.head,
        ...(pile?.diameter ? { diameter: pile.diameter } : {}),
        ...(pile?.depth ? { depth: pile.depth } : {}),
        setout: 'measure',
      };
    });
  const elements: DrawingElement[] = [
    ...piles,
    ...(d.circles ?? []).map((c) => ({
      id: uid('c'),
      type: 'circle' as const,
      point: P(c.point),
      label: '',
      r: c.r,
      ...(c.construction ? { construction: true } : {}),
    })),
    ...(everyPointIsPile ? [] : d.points)
      .filter((p) => p.label && !pileAt.has(p.id))
      .map((p) => ({ id: uid('t'), type: 'text' as const, point: P(p.id), label: p.label!, height: NAME_HEIGHT })),
    ...(d.texts ?? []).map((e) => ({ id: uid('t'), type: 'text' as const, point: P(e.point), label: e.text, height: e.height })),
  ];
  const remap = (c: InteropDocument['constraints'][number]) =>
    Object.fromEntries(
      Object.entries(c).map(([k, v]) => [k, ['p', 'a', 'b', 'c', 'd', 'ref'].includes(k) && typeof v === 'string' ? P(v) : v]),
    );
  return {
    points: d.points.map((p) => ({ id: P(p.id), x: p.x, y: p.y })),
    lines: d.lines.map((l) => ({ id: uid('l'), a: P(l.a), b: P(l.b), ...(l.construction ? { construction: true } : {}) })),
    constraints: d.constraints.map((c) => ({ ...remap(c), id: uid('k') }) as PileDesign['constraints'][number]),
    elements,
  };
}

export interface ExportFile {
  readonly blob: Blob;
  readonly filename: string;
  readonly warnings: string[];
}

/** Exports the plan to a CAD / exchange format. */
export function exportDesign(doc: PileDesign, name: string, format: FormatId): ExportFile {
  const d = toInterop(doc, name);
  const base = fileBase(name, 'drawing');
  const file = (data: BlobPart, ext: string, type: string): ExportFile => ({
    blob: new Blob([data], { type }),
    filename: `${base}.${ext}`,
    warnings: exportWarnings(d, format),
  });
  switch (format) {
    case 'dxf':
      return file(toDXF(d), 'dxf', 'image/vnd.dxf');
    case 'slvs':
      return file(toSLVSBytes(d) as BlobPart, 'slvs', 'application/octet-stream');
    case 'fcstd':
      return file(toFCStd(d) as BlobPart, 'FCStd', 'application/zip');
    case 'svg':
      return file(toSVG(d), 'svg', 'image/svg+xml');
    case 'csv':
      return file(toPointsCSV(d), 'csv', 'text/csv');
  }
}

export interface ImportedDesign {
  readonly doc: PileDesign;
  readonly warnings: string[];
}

/** A point list whose unit and column order the user has to confirm. */
export interface PointList {
  readonly guess: PointsCsvGuess;
  read: (as: PointsCsvGuess) => ImportedDesign;
}

/** Reads a CAD / exchange file into a drawing; null if the format can't be imported. */
export async function importDesign(f: File, defaults: { head: number }): Promise<ImportedDesign | PointList | null> {
  const fmt = formatOf(f.name);
  if (!fmt?.canImport) return null;
  if (fmt.id === 'slvs') {
    const r = fromSLVS(new Uint8Array(await f.arrayBuffer()));
    return { doc: fromInterop(r.document, defaults), warnings: r.warnings };
  }
  const text = await f.text();
  if (fmt.id === 'dxf') {
    const r = fromDXF(text);
    return { doc: fromInterop(r.document, defaults), warnings: r.warnings };
  }
  if (fmt.id === 'csv')
    return {
      guess: guessPointsCSV(text),
      read: (as) => {
        const r = fromPointsCSV(text, as);
        return { doc: fromInterop(r.document, defaults, true), warnings: r.warnings };
      },
    };
  return null;
}
