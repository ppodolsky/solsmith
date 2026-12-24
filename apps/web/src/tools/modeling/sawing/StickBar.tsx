import { placedOutline, type PieceKind, type SawnStick } from '@buildkit/framing';
import { cn } from '@/lib/utils';
import { hasRoom } from './plans';

/**
 * A stick with the pieces in it. Its length is to scale and its height is not, so cuts look steeper
 * than they are; numbers are written under it.
 */
export function StickBar({
  stick,
  high,
  longest,
  open,
  onPiece,
  label,
}: {
  stick: SawnStick;
  high: number;
  longest: number;
  open?: string | null;
  onPiece?: (kind: PieceKind) => void;
  label: string;
}) {
  const isPrinted = !onPiece;
  const line = isPrinted ? '#000' : 'var(--foreground)';
  return (
    <div
      role={onPiece ? 'group' : 'img'}
      aria-label={label}
      className="relative h-8"
      style={{ width: `${(stick.stock / longest) * 100}%` }}
    >
      <svg
        viewBox={`0 0 ${stick.stock} ${high}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
        aria-hidden
      >
        <rect
          width={stick.stock}
          height={high}
          fill="none"
          stroke={line}
          strokeWidth={1}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
        {stick.pieces.map((p, i) => (
          <path
            key={i}
            d={`M${placedOutline(p, high)
              .map(([x, up]) => `${x},${high / 2 - up}`)
              .join('L')}Z`}
            fill={isPrinted ? '#e5e5e5' : p.kind.mark === open ? 'var(--primary)' : 'var(--mat-wood)'}
            fillOpacity={isPrinted ? 1 : p.kind.mark === open ? 0.45 : 0.6}
            stroke={line}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {stick.pieces.map((p, i) => {
        // where most of a slanted piece is
        const xs = placedOutline(p, high).map(([x]) => x);
        const mid = xs.reduce((a, x) => a + x, 0) / xs.length;
        const place = { left: `${((mid - p.length / 2) / stick.stock) * 100}%`, width: `${(p.length / stick.stock) * 100}%` };
        const text = hasRoom(p, longest) ? p.kind.mark : '';
        const look = 'absolute inset-y-0 grid place-items-center overflow-hidden font-mono text-xs font-semibold';
        return onPiece ? (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            aria-hidden
            className={cn(look, 'cursor-pointer')}
            style={place}
            onClick={() => onPiece(p.kind)}
          >
            {text}
          </button>
        ) : (
          <span key={i} className={look} style={place}>
            {text}
          </span>
        );
      })}
    </div>
  );
}
