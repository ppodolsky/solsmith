import type { Vec2 } from '@buildkit/geometry';
import { isCircle, type CadDocument, type ConstraintDraft, type Element, type Line, type Point } from './model';
import { addConstraints } from './ops';

/** Where a shape's corner goes: onto an existing point, or a new one with what its snap implies. */
export interface Corner {
  readonly at: Vec2;
  readonly point?: string;
  readonly infer?: (id: string) => ConstraintDraft[];
}

/** Smallest side of a rectangle, mm — anything less is a slip of the hand. */
export const MIN_SIDE = 1;

/**
 * A rectangle between two opposite corners: four points and lines, sides horizontal and vertical,
 * width and height as dimensions (so they can be read, typed and dragged). Dimensions that other
 * constraints already determine are left out. Null when it would have no width or height.
 */
export function addRectangle<E extends Element>(
  doc: CadDocument<E>,
  from: Corner,
  to: Corner,
  newId: (prefix: string) => string,
): { doc: CadDocument<E>; points: string[]; lines: string[] } | null {
  if (Math.abs(to.at.x - from.at.x) < MIN_SIDE || Math.abs(to.at.y - from.at.y) < MIN_SIDE) return null;
  const x = [Math.min(from.at.x, to.at.x), Math.max(from.at.x, to.at.x)] as const;
  const y = [Math.min(from.at.y, to.at.y), Math.max(from.at.y, to.at.y)] as const;
  const added: Point[] = [];
  const implied: ConstraintDraft[] = [];
  // counter-clockwise from the lower left
  const points = [
    { x: x[0], y: y[0] },
    { x: x[1], y: y[0] },
    { x: x[1], y: y[1] },
    { x: x[0], y: y[1] },
  ].map((at) => {
    const corner = [from, to].find((c) => c.at.x === at.x && c.at.y === at.y);
    if (corner?.point) return corner.point;
    const id = newId('pt');
    added.push({ id, ...at });
    if (corner?.infer) implied.push(...corner.infer(id));
    return id;
  });
  const [a, b, c, d] = points as [string, string, string, string];
  const lines: Line[] = (
    [
      [a, b],
      [b, c],
      [d, c],
      [a, d],
    ] as const
  ).map(([p, q]) => ({ id: newId('l'), a: p, b: q }));
  const [bottom, right, top, left] = lines.map((l) => l.id) as [string, string, string, string];
  const drafts: ConstraintDraft[] = [
    { kind: 'horizontal', a, b, via: [bottom] },
    { kind: 'vertical', a: b, b: c, via: [right] },
    { kind: 'horizontal', a: d, b: c, via: [top] },
    { kind: 'vertical', a, b: d, via: [left] },
    ...implied,
    { kind: 'dx', a, b, d: x[1] - x[0], via: [bottom] },
    { kind: 'dy', a, b: d, d: y[1] - y[0], via: [left] },
  ];
  const drawn = { ...doc, points: [...doc.points, ...added], lines: [...doc.lines, ...lines] };
  return { doc: addConstraints(drawn, drafts, () => newId('k')).doc, points, lines: lines.map((l) => l.id) };
}

/** World points that enclose the drawing: its points and the extremes of its circles. */
export function documentExtent(doc: CadDocument): Vec2[] {
  const at = new Map(doc.points.map((p) => [p.id, p]));
  return [
    ...doc.points,
    ...doc.elements.filter(isCircle).flatMap((c) => {
      const p = at.get(c.point);
      return p
        ? [
            { x: p.x - c.r, y: p.y - c.r },
            { x: p.x + c.r, y: p.y + c.r },
          ]
        : [];
    }),
  ];
}
