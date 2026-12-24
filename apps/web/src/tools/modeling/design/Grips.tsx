import { MoveHorizontal } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { alongAxis, v3, type Pull, type Pulled } from '@buildkit/framing';
import { cn } from '@/lib/utils';
import type { Stage } from '@/stage/Stage';
import { useUnits } from '../model/derived';
import { STEP, type Grips } from './pulling';

const KEYS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 };

/** Handles over the picture, one for each length: pulled with a finger or a mouse, or moved by the arrow keys. */
export function GripLayer({ stage, grips }: { stage: Stage; grips: Grips }) {
  const { pulled } = grips;
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  useEffect(() => {
    if (!pulled) return;
    const settle = () => {
      for (const p of pulled.pulls) place(buttons.current.get(p.name), stage, p);
    };
    settle();
    stage.onDrawn = settle;
    return () => void (stage.onDrawn = null);
  }, [stage, pulled]);
  if (!pulled) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pulled.pulls.map((p) => (
        <GripButton
          key={p.name}
          p={p}
          by={pulled.by}
          stage={stage}
          grips={grips}
          at={(b) => {
            if (b) buttons.current.set(p.name, b);
            else buttons.current.delete(p.name);
          }}
        />
      ))}
    </div>
  );
}

/** Puts a handle where its side is seen; away when that is looked at along the way it goes. */
function place(b: HTMLButtonElement | undefined, stage: Stage, { at, way }: Pull): void {
  if (!b) return;
  const box = b.offsetParent?.getBoundingClientRect();
  const from = stage.project(at);
  const to = stage.project(v3.add(at, v3.scale(way, 500)));
  const long = from && to ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
  b.hidden = !box || long < 3;
  if (!box || !from || !to) return;
  // a little away from the thing itself
  const [x, y] = [from.x + ((to.x - from.x) / long) * AWAY - box.left, from.y + ((to.y - from.y) / long) * AWAY - box.top];
  b.style.left = `${x}px`;
  b.style.top = `${y}px`;
  // what it says stays inside the picture
  b.style.setProperty('--shift', `${Math.max(HALF, Math.min(box.width - HALF, x)) - x}px`);
  b.style.setProperty('--turn', `${Math.atan2(to.y - from.y, to.x - from.x)}rad`);
}
const AWAY = 26; // pixels
/** Half of the longest label, pixels. */
const HALF = 90;

function GripButton({
  p,
  by,
  stage,
  grips,
  at,
}: {
  p: Pull;
  by: Pulled['by'];
  stage: Stage;
  grips: Grips;
  at: (b: HTMLButtonElement | null) => void;
}) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const { now, pull, done } = grips;
  const from = useRef<number | null>(null);
  const mine = now?.name === p.name ? now : null;
  const value = mine?.value ?? p.value;
  const label = by === 'script' ? p.name : t(`grip.${p.name as 'length'}`);
  const step = STEP[u.units];
  const within = (v: number) => Math.min(p.max, Math.max(p.min, v));
  const along = (e: React.PointerEvent) => alongAxis(stage.ray(e.clientX, e.clientY), p.at, p.way);
  return (
    <button
      ref={at}
      type="button"
      role="slider"
      aria-label={label}
      aria-valuemin={p.min}
      aria-valuemax={p.max}
      aria-valuenow={Math.round(value)}
      aria-valuetext={u.len(p.reads(value))}
      aria-busy={mine?.isDone}
      disabled={now?.isDone}
      className="group pointer-events-auto absolute grid size-11 -translate-1/2 cursor-grab touch-none place-items-center rounded-full outline-none active:cursor-grabbing disabled:opacity-60 [&[hidden]]:hidden"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = along(e);
        pull({ name: p.name, value: p.value });
      }}
      onPointerMove={(e) => {
        const to = from.current === null ? null : along(e);
        if (to === null) return;
        const pulled = (to - from.current!) / p.times;
        // round numbers, once it is really pulled
        pull({ name: p.name, value: Math.abs(pulled) < step / 2 ? p.value : within(Math.round((p.value + pulled) / step) * step) });
      }}
      onPointerUp={() => {
        if (from.current !== null) done(p.name, value);
        from.current = null;
      }}
      onPointerCancel={() => {
        from.current = null;
        pull(null);
      }}
      onKeyDown={(e) => {
        const steps = KEYS[e.key];
        // an arrow to the right makes the thing larger
        if (steps) pull({ name: p.name, value: within(value + steps * step * Math.sign(p.times)) });
        else if (e.key === 'Enter' && mine) done(p.name, value);
        else if (e.key === 'Escape' && mine) pull(null);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onBlur={() => mine && !mine.isDone && from.current === null && done(p.name, value)}
    >
      <span className="group-hover:border-draw-select grid size-7 place-items-center rounded-full border bg-card text-foreground shadow-sm group-focus-visible:ring-2 group-focus-visible:ring-ring">
        <MoveHorizontal className="size-4" style={{ rotate: 'var(--turn)' }} />
      </span>
      <span
        className={cn(
          'pointer-events-none absolute top-full left-[calc(50%+var(--shift,0px))] -translate-x-1/2 rounded-md border bg-card px-2 py-0.5 text-xs whitespace-nowrap shadow-sm',
          !mine && 'hidden group-hover:block group-focus-visible:block',
        )}
      >
        {label} <span className="font-mono">{u.len(p.reads(value))}</span>
      </span>
    </button>
  );
}
