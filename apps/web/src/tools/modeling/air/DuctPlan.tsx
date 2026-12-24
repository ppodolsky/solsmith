import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { act, boundsOf, itemSolid, posed, undone, type DuctOutlet, type DuctSpec, type Item, type Space } from '@buildkit/framing';
import { cn } from '@/lib/utils';
import { doing, find } from '@/project/store';
import { useTrial } from '../design/attempt';
import { STEP } from '../design/pulling';
import { useUnits } from '../model/derived';
import type { Valve } from './valves';

const [WIDE, EDGE, DOT] = [340, 14, 9]; // pixels of the picture: its width, what is left round the house, half of an outlet
const NAME = 52; // pixels of the longest usual name
const KEYS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};
interface Moving {
  readonly i: number;
  readonly x: number;
  readonly y: number;
}

/** The house from above with its ducts: every outlet can be put where its room is. */
export function DuctPlan({
  group,
  spec,
  space,
  items,
  valves,
}: {
  group: string;
  spec: DuctSpec;
  space: Space;
  items: readonly Item[];
  valves: readonly (Valve | undefined)[];
}) {
  const { t } = useTranslation('air');
  const u = useUnits();
  const attempt = useTrial();
  const [moving, setMoving] = useState<Moving | null>(null);
  const [error, setError] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const isHeld = useRef(false);
  const step = STEP[u.units];
  const scale = (WIDE - 2 * EDGE) / space.length;
  const high = space.width * scale + 2 * EDGE;
  const [px, py] = [(x: number) => EDGE + x * scale, (y: number) => high - EDGE - y * scale];

  const outlets = spec.outlets.map((asked, i): DuctOutlet => {
    const { x, y } = moving?.i === i ? moving : (valves[i]?.at ?? asked);
    return { ...asked, x, y };
  });
  // names of two side by side go one over and one under
  const isOver: boolean[] = [];
  for (const o of outlets) {
    const isFar = o.y > space.width / 2;
    const isTaken = isOver.some((over, k) => over === isFar && Math.abs(outlets[k]!.x - o.x) * scale < NAME && Math.abs(outlets[k]!.y - o.y) * scale < DOT * 2); // prettier-ignore
    isOver.push(isTaken ? !isFar : isFar);
  }

  const within = (v: number, most: number) => Math.min(most - space.wall - step, Math.max(space.wall + step, v));
  const move = (i: number, x: number, y: number) => {
    const round = (v: number) => Math.round(v / step) * step;
    setMoving({ i, x: within(round(x), space.length), y: within(round(y), space.width) });
  };
  const settle = () => {
    if (!moving) return;
    const old = spec.outlets[moving.i]!;
    setMoving(null);
    if (old.x === moving.x && old.y === moving.y) return;
    const next = { outlets: spec.outlets.map((o, i) => ({ ...o, ...(i === moving.i && { x: moving.x, y: moving.y }) })) };
    const trial = attempt(act('remake', group, next));
    setError(trial.error);
    if (!trial.error) doing.now('remake', group, next);
  };
  const onPointerMove = (e: PointerEvent, i: number) => {
    const box = svg.current?.getBoundingClientRect();
    if (!isHeld.current || !box) return;
    const k = WIDE / box.width;
    move(i, ((e.clientX - box.left) * k - EDGE) / scale, (high - EDGE - (e.clientY - box.top) * k) / scale);
  };
  const onKeyDown = (e: KeyboardEvent, i: number, o: DuctOutlet) => {
    const by = KEYS[e.key];
    if (by) move(i, o.x + by[0] * step, o.y + by[1] * step);
    else if (e.key === 'Enter') settle();
    else if (e.key === 'Escape') setMoving(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <figure className="space-y-1.5">
      <svg ref={svg} viewBox={`0 0 ${WIDE} ${high}`} className="w-full touch-pan-y select-none" role="group" aria-label={t('ducts.plan')}>
        <rect
          x={px(0)}
          y={py(space.width)}
          width={space.length * scale}
          height={space.width * scale}
          className="fill-muted/50 stroke-foreground"
          strokeWidth={3}
        />
        <Around space={space} items={items} at={[px, py]} />
        {outlets.map((o, i) => {
          const name = t(`ducts.room.${o.room}`);
          return (
            <g
              key={`${o.room} ${i}`}
              role="button"
              tabIndex={0}
              aria-label={t('ducts.outlet', { room: name, way: t(`ducts.way.${o.way}`), x: u.len(o.x), y: u.len(o.y) })}
              className="group cursor-grab touch-none outline-none active:cursor-grabbing"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                isHeld.current = true;
              }}
              onPointerMove={(e) => onPointerMove(e, i)}
              onPointerUp={() => {
                isHeld.current = false;
                settle();
              }}
              onPointerCancel={() => {
                isHeld.current = false;
                setMoving(null);
              }}
              onKeyDown={(e) => onKeyDown(e, i, o)}
              onBlur={() => !isHeld.current && settle()}
            >
              <Dot name={name} isIn={o.way === 'in'} isOver={isOver[i]!} at={[px(o.x), py(o.y)]} />
            </g>
          );
        })}
      </svg>
      <figcaption className="text-xs text-muted-foreground">{t('ducts.move')}</figcaption>
      {error && (
        <p role="alert" className="text-sm text-err">
          {error}
        </p>
      )}
    </figure>
  );
}

/** An outlet with its name, which stays inside the picture. */
function Dot({ name, isIn, isOver, at: [x, y] }: { name: string; isIn: boolean; isOver: boolean; at: readonly [number, number] }) {
  const isLeft = x < 40;
  const isRight = x > WIDE - 40;
  return (
    <>
      <circle cx={x} cy={y} r={22} fill="transparent" />
      <circle
        cx={x}
        cy={y}
        r={DOT}
        className={cn('stroke-card group-focus-visible:stroke-ring', isIn ? 'fill-(--air-in)' : 'fill-(--air-out)')}
        strokeWidth={3}
      />
      <text
        x={x + (isLeft ? -DOT : isRight ? DOT : 0)}
        y={y + (isOver ? -DOT - 6 : DOT + 14)}
        textAnchor={isLeft ? 'start' : isRight ? 'end' : 'middle'}
        className="fill-foreground stroke-card text-[11px] [paint-order:stroke]"
        strokeWidth={3}
      >
        {name}
      </text>
    </>
  );
}

/** Windows, doors, vents and ducts, to know the place by. */
function Around({
  space,
  items,
  at: [px, py],
}: {
  space: Space;
  items: readonly Item[];
  at: readonly [(x: number) => number, (y: number) => number];
}) {
  const lines = useMemo(() => {
    const back = undone(space.pose);
    const units = space.items.flatMap((i) => {
      if (i.kind !== 'panel' || (i.role !== 'window' && i.role !== 'door')) return [];
      const { min, max } = boundsOf(i.points)!;
      const isAlong = max.x - min.x > max.y - min.y;
      const [x, y] = [(min.x + max.x) / 2, (min.y + max.y) / 2];
      // on the line of its wall
      const [a, b] = isAlong ? [y < space.width / 2 ? 0 : space.width, 0] : [0, x < space.length / 2 ? 0 : space.length];
      return [{ id: i.id, x1: isAlong ? min.x : b, x2: isAlong ? max.x : b, y1: isAlong ? a : min.y, y2: isAlong ? a : max.y }];
    });
    const ducts = items.flatMap((i) => {
      if (i.kind !== 'member' || i.role !== 'duct') return [];
      const [a, b] = [posed(back, i.start), posed(back, i.end)];
      return [{ id: i.id, x1: a.x, x2: b.x, y1: a.y, y2: b.y }];
    });
    const machines = items.flatMap((i) => {
      if (i.kind !== 'part' || (i.part !== 'air-unit' && i.part !== 'duct-fan')) return [];
      const { min, max } = boundsOf((itemSolid(i, find)?.positions ?? [i.at]).map((p) => posed(back, p)))!;
      return [{ id: i.id, min, max }];
    });
    return { units, ducts, machines };
  }, [space, items]);
  const line = (l: { id: string; x1: number; x2: number; y1: number; y2: number }, look: string, wide: number) => (
    <line key={l.id} x1={px(l.x1)} x2={px(l.x2)} y1={py(l.y1)} y2={py(l.y2)} className={look} strokeWidth={wide} strokeLinecap="round" />
  );
  return (
    <g aria-hidden>
      {lines.units.map((l) => line(l, 'stroke-card', 5))}
      {lines.ducts.map((l) => line(l, 'stroke-(--mat-duct)', 5))}
      {lines.machines.map(({ id, min, max }) => (
        <rect
          key={id}
          x={px(min.x)}
          y={py(max.y)}
          width={px(max.x) - px(min.x)}
          height={py(min.y) - py(max.y)}
          rx={2}
          className="fill-(--mat-duct)"
        />
      ))}
    </g>
  );
}
