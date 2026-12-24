import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { bestEye, drawing, type Fixed } from '@buildkit/framing';
import { useProject, findIn } from '@/project/store';

const MARGIN = 60;
/** Of what is shown, from its middle to its side, mm: a long joint is not drawn to its end. */
const [LEAST, MOST] = [110, 420];

/** A joint from the side with its fasteners where they go. */
export function JointPicture({ fixed, label }: { fixed: Fixed; label: string }) {
  const { t } = useTranslation('assembly');
  const model = useProject((s) => s.model);
  const d = useMemo(() => {
    const find = findIn(model);
    return drawing(fixed, find, bestEye(fixed, find));
  }, [model, fixed]);
  const points = d.fasteners.flatMap((f) => [f.from, f.to]).concat(d.plates.flat());
  const [x, y] = ([0, 1] as const).map((k) => {
    const all = points.map((p) => p[k]);
    const [low, high] = [Math.min(...all), Math.max(...all)];
    const half = Math.min(MOST, Math.max(LEAST, (high - low) / 2 + MARGIN));
    // of a long row its beginning
    return { mid: high - low > 2 * MOST ? low + MOST - MARGIN : (low + high) / 2, half };
  }) as [{ mid: number; half: number }, { mid: number; half: number }];
  const half = { x: Math.max(x.half, y.half * 1.2), y: Math.max(y.half, x.half * 0.5) };
  const path = (outline: readonly (readonly [number, number])[]) => `M${outline.map(([a, b]) => `${a},${-b}`).join('L')}Z`;
  return (
    <svg
      role="img"
      aria-label={t('joints.picture', { name: label })}
      viewBox={`${x.mid - half.x} ${-y.mid - half.y} ${2 * half.x} ${2 * half.y}`}
      className="h-44 w-full rounded-md border bg-background"
    >
      {d.sticks.map((s) => (
        <path
          key={s.id}
          d={path(s.outline)}
          fill="var(--mat-wood)"
          fillOpacity={0.55}
          stroke="var(--foreground)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {d.cuts.map((c, i) => (
        <path
          key={i}
          d={path(c)}
          fill="var(--background)"
          fillOpacity={0.6}
          stroke="var(--destructive)"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {d.plates.map((s, i) => (
        <path key={i} d={path(s)} fill="var(--mat-steel)" stroke="var(--foreground)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      ))}
      {d.fasteners.map(({ from, to, d: thick }, i) => {
        const [dx, dy] = [to[0] - from[0], -(to[1] - from[1])];
        const long = Math.hypot(dx, dy);
        if (long < thick) return <circle key={i} cx={from[0]} cy={-from[1]} r={thick} fill="var(--mat-fixing)" />; // seen from its head
        const head = thick * 1.1;
        const [nx, ny] = [(-dy / long) * head, (dx / long) * head];
        return (
          <g key={i} stroke="var(--mat-fixing)" strokeWidth={Math.max(thick, 4)}>
            <line x1={from[0]} y1={-from[1]} x2={to[0]} y2={-to[1]} />
            <line x1={from[0] - nx} y1={-from[1] - ny} x2={from[0] + nx} y2={-from[1] + ny} strokeLinecap="round" />
          </g>
        );
      })}
    </svg>
  );
}
