import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import type { Stage } from '@/stage/Stage';
import { useUnits } from '../model/derived';
import type { Spot } from './arrows';

const LOOK = { in: 'text-(--air-in)', out: 'text-(--air-out)', wind: 'text-muted-foreground' } as const;
const APART = 2; // pixels between two labels

/** How much goes through, beside its arrow; where they would lie over one another only the largest are seen. The table has all of them. */
export function FlowLabels({ stage, spots }: { stage: Stage; spots: readonly Spot[] }) {
  const u = useUnits();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const labels = [...(host.current?.children ?? [])] as HTMLElement[];
    const order = spots.map((s, i) => ({ s, label: labels[i]! })).sort((a, b) => rank(b.s) - rank(a.s));
    const settle = () => {
      const box = host.current?.getBoundingClientRect();
      if (!box) return;
      const taken: { x: number; y: number; w: number; h: number }[] = [];
      for (const { s, label } of order) {
        const p = stage.project(s.at);
        label.hidden = false;
        const [w, h] = [label.offsetWidth, label.offsetHeight];
        // one at the edge moves in, one far out of the picture is not there
        const isIn = !!p && p.x > box.left && p.x < box.right && p.y > box.top && p.y < box.bottom;
        const x = isIn ? Math.max(0, Math.min(box.width - w, p.x - box.left - w / 2)) : 0;
        const y = isIn ? Math.max(0, Math.min(box.height - h, p.y - box.top - h / 2)) : 0;
        const isFree = taken.every((o) => x + w + APART < o.x || o.x + o.w + APART < x || y + h + APART < o.y || o.y + o.h + APART < y);
        label.hidden = !isIn || !isFree;
        if (label.hidden) continue;
        taken.push({ x, y, w, h });
        label.style.transform = `translate(${x}px, ${y}px)`;
      }
    };
    settle();
    stage.onDrawn = settle;
    return () => void (stage.onDrawn = null);
  }, [stage, spots]);
  return (
    <div ref={host} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {spots.map((s) => (
        <span
          key={s.id}
          className={cn(
            'absolute top-0 left-0 rounded bg-card/90 px-1 font-mono text-[11px] font-semibold whitespace-nowrap [&[hidden]]:hidden',
            LOOK[s.is],
          )}
        >
          {s.is === 'wind' ? u.speed(s.value) : u.flow(s.value)}
        </span>
      ))}
    </div>
  );
}
/** The wind is always told. */
const rank = (s: Spot) => (s.is === 'wind' ? Infinity : s.value);
