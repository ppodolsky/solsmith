import { useTranslation } from 'react-i18next';
import { folded, pieceFacts, type CutoutFacts, type PieceKind } from '@buildkit/framing';
import { useUnits } from '../model/derived';
import { useSawWords } from './words';

/** Of the picture in its own units: a letter is 11 of them high, whatever the screen. */
const [WIDE, PAD, HIGH, LETTER] = [340, 14, 84, 11];
interface Label {
  readonly x: number;
  readonly text: string;
}
/** Labels of one line of sizes in as many rows as they need. */
function inRows(labels: readonly Label[]): { readonly label: Label; readonly row: number; readonly left: number }[] {
  const ends: number[] = [];
  return [...labels]
    .sort((a, b) => a.x - b.x)
    .map((label) => {
      const wide = label.text.length * LETTER * 0.56 + 6;
      const left = Math.min(Math.max(label.x - wide / 2, 0), WIDE - wide);
      const free = ends.findIndex((e) => e <= left);
      const row = free < 0 ? ends.length : free;
      ends[row] = left + wide;
      return { label, row, left: left + wide / 2 };
    });
}
const places = (list: readonly CutoutFacts[]): number[] => list.flatMap((c) => [c.from, c.to]);

/**
 * One piece with the numbers it is marked by. What is plain between its ends and cutouts is drawn
 * short. Sizes under it are along the near edge from its start, those over it along the far one.
 */
export function PieceDrawing({ kind, isPrinted = false }: { kind: PieceKind; isPrinted?: boolean }) {
  const { t } = useTranslation('sawing');
  const u = useUnits();
  const { angle } = useSawWords();
  const f = pieceFacts(kind);
  const fold = folded(kind);
  const { height, width } = kind.material;
  const k = Math.min((WIDE - 2 * PAD) / fold.width, HIGH / height);
  const left = (WIDE - fold.width * k) / 2;
  const x = (v: number) => left + fold.at(v) * k;
  const wide = f.cutouts.filter((c) => c.cutout.face === 'wide');
  const labels = (from: number, at: readonly number[]) =>
    inRows([...new Map(at.filter((v) => v > 0.5).map((v) => [u.bare(v), v]))].map(([text, v]) => ({ x: x(from + v), text })));
  // where each edge begins: a slanted end takes a corner off one of them
  const lean = kind.blank.slants[0] * height;
  const [zero, zeroFar] = [Math.max(0, -lean), Math.max(0, lean)];
  const below = labels(zero, [...places(wide.filter((c) => c.edge !== 'far')), f.near]);
  const farSizes = [...places(wide.filter((c) => c.edge === 'far')), ...(Math.abs(f.far - f.near) > 0.6 ? [f.far] : [])];
  const above = farSizes.length ? labels(zeroFar, farSizes.concat(f.far)) : [];
  const rows = (list: readonly { row: number }[]) => Math.max(0, ...list.map((l) => l.row + 1)) * (LETTER + 3) + (list.length ? 8 : 0);
  const narrow = f.cutouts.filter((c) => c.cutout.face === 'narrow');
  const thin = kind.narrow ? labels(0, places(narrow)) : [];
  const thinTop = LETTER + 6;
  const thinHigh = kind.narrow ? thinTop + width * k + rows(thin) + 6 : 0;
  const top = thinHigh + rows(above) + 4;
  const y = (up: number) => top + (height / 2 - up) * k;
  const total = top + height * k + rows(below) + 4;
  const path = (rings: PieceKind['outline'], to: (up: number) => number) =>
    rings.map((r) => `M${r.map((p) => `${x(p[0]).toFixed(2)},${to(p[1]).toFixed(2)}`).join('L')}Z`).join('');
  const wood = isPrinted ? '#eee' : 'var(--mat-wood)';
  const paper = isPrinted ? '#fff' : 'var(--background)';
  const line = isPrinted ? '#000' : 'var(--foreground)';
  const sizes = (list: ReturnType<typeof labels>, edge: number, way: 1 | -1) =>
    list.map(({ label, row, left: at }) => {
      const base = edge + way * (8 + row * (LETTER + 3));
      return (
        <g key={label.x}>
          <line x1={label.x} x2={label.x} y1={edge} y2={base - way * 3} stroke={line} strokeWidth={0.6} />
          <text x={at} y={way > 0 ? base + LETTER - 2 : base - 2} textAnchor="middle">
            {label.text}
          </text>
        </g>
      );
    });
  const thinY = (side: number) => thinTop + (width / 2 - side) * k;
  const zigzag = (at: number, y0: number, y1: number) => {
    const [mid, s] = [(y0 + y1) / 2, 3];
    return (dx: number) => `${at + dx},${y0 - 2}L${at + dx - s},${mid}L${at + dx + s},${mid}L${at + dx},${y1 + 2}`;
  };
  const breaks = (y0: number, y1: number) =>
    fold.breaks.map((b) => {
      const at = zigzag(left + b * k, y0, y1);
      return (
        <g key={b}>
          <path d={`M${at(-2.5)}L${at(2.5).split('L').reverse().join('L')}Z`} fill={paper} />
          <path d={`M${at(-2.5)}M${at(2.5)}`} fill="none" stroke={line} strokeWidth={0.8} />
        </g>
      );
    });
  // clear of the slants, the breaks and what is sawn out of the near edge
  const [, endLean] = kind.blank.slants;
  const plainTo = left + (fold.breaks[0] ?? fold.at(kind.blank.length - Math.abs(endLean) * height)) * k;
  const upAt = { x: (x(Math.abs(lean)) + plainTo) / 2, y: y(height * (fold.breaks.length ? 0.22 : -0.38)) };
  return (
    <svg
      role="img"
      aria-label={t('drawing.title', { mark: kind.mark })}
      viewBox={`0 0 ${WIDE} ${total}`}
      className="w-full max-w-xl"
      fontSize={LETTER}
      fill={line}
      style={{ fontVariantNumeric: 'tabular-nums' }}
    >
      {kind.narrow && (
        <>
          <text x={left} y={LETTER - 1} fontSize={LETTER - 1.5}>
            {t('drawing.farEdge')}
          </text>
          <path d={path(kind.narrow, thinY)} fill={wood} fillRule="evenodd" stroke={line} />
          {breaks(thinY(width / 2), thinY(-width / 2))}
          {sizes(thin, thinY(-width / 2), 1)}
        </>
      )}
      <path d={path(kind.outline, y)} fill={wood} fillOpacity={isPrinted ? 1 : 0.75} fillRule="evenodd" stroke={line} />
      {breaks(y(height / 2), y(-height / 2))}
      {sizes(above, y(height / 2), -1)}
      {sizes(below, y(-height / 2), 1)}
      {kind.angles.map((a, i) => {
        if (!a) return null;
        const at = x(i ? kind.blank.length - Math.abs(kind.blank.slants[1]) * height : Math.abs(kind.blank.slants[0]) * height);
        return (
          <text key={i} x={at + (i ? -4 : 4)} y={y(0) + 4} textAnchor={i ? 'end' : 'start'}>
            {angle(a)}
          </text>
        );
      })}
      {kind.up && (
        <text x={upAt.x} y={upAt.y} textAnchor="middle" fontSize={LETTER - 1.5}>
          {kind.up === 'far' ? '↑' : '↓'} {t('drawing.up')}
        </text>
      )}
      {wide.map((c) => {
        const from = c.edge === 'far' ? zeroFar : zero;
        const deepest = c.isSquare ? { along: (c.from + c.to) / 2, deep: c.deep } : c.corners.reduce((p, q) => (q.deep > p.deep ? q : p));
        const at = (deep: number) => y(c.edge === 'far' ? height / 2 - deep : deep - height / 2);
        const px = x(from + deepest.along);
        return (
          <g key={`${c.edge} ${c.from} ${c.deep}`}>
            <line x1={px} x2={px} y1={at(0)} y2={at(deepest.deep)} stroke={line} strokeWidth={0.6} strokeDasharray="2 2" />
            <text x={px} y={at(deepest.deep) + (c.edge === 'far' ? LETTER : -3)} textAnchor="middle">
              {u.bare(deepest.deep)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** The drawing and what it does not say. */
export function PieceSheet({ kind, isPrinted }: { kind: PieceKind; isPrinted?: boolean }) {
  const { piece } = useSawWords();
  return (
    <div className="space-y-1.5">
      <PieceDrawing kind={kind} isPrinted={isPrinted} />
      <ul className="space-y-0.5 text-xs">
        {piece(kind).map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </div>
  );
}
