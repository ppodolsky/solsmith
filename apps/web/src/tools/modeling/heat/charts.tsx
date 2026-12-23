import { useState, type PointerEvent } from 'react';
import { fmt } from '@/lib/format';
import { months, ticks, useWidth } from './axis';

const BARS = 140; // px

/** Twelve columns, with a line over them that reads the one pointed at. */
export function MonthBars({ values, label, read }: { values: readonly number[]; label: string; read: (month: number) => string }) {
  const worst = values.indexOf(Math.max(...values));
  const [at, setAt] = useState<number | null>(null);
  const shown = at ?? worst;
  const axis = ticks(Math.max(...values));
  const top = axis.at(-1) || 1;
  const names = months('short');
  const letters = months('narrow');
  return (
    <figure className="space-y-2">
      <figcaption className="min-h-10 text-sm sm:min-h-5" aria-live="off">
        {read(shown)}
      </figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs text-muted-foreground" role="img" aria-label={label}>
        <div className="relative w-10" style={{ height: BARS }}>
          {axis.map((v) => (
            <span
              key={v}
              className="absolute right-0 translate-y-1/2 font-mono text-[11px] leading-none"
              style={{ bottom: `${(v / top) * 100}%` }}
            >
              {fmt(v, 1)}
            </span>
          ))}
        </div>
        <div className="relative" style={{ height: BARS }} onPointerLeave={() => setAt(null)}>
          {axis.map((v) => (
            <div key={v} className="absolute inset-x-0 border-t" style={{ bottom: `${(v / top) * 100}%` }} />
          ))}
          <div className="absolute inset-0 grid grid-cols-12">
            {values.map((v, m) => (
              <div key={m} className="flex items-end justify-center px-px" onPointerMove={() => setAt(m)} onPointerDown={() => setAt(m)}>
                <div
                  className="w-full max-w-6 rounded-t-[4px] bg-[var(--chart-warm)] transition-opacity"
                  style={{ height: `${(v / top) * 100}%`, opacity: m === shown ? 1 : 0.65 }}
                />
              </div>
            ))}
          </div>
        </div>
        <div />
        <div className="grid grid-cols-12 pt-1 text-center" aria-hidden>
          {names.map((n, m) => (
            <span key={m} className={m === shown ? 'font-medium text-foreground' : undefined}>
              <span className="sm:hidden">{letters[m]}</span>
              <span className="hidden sm:inline">{n.replace('.', '')}</span>
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

export interface Series {
  readonly name: string;
  readonly color: string;
  readonly values: readonly number[];
}
const [HIGH, LEFT, RIGHT, EDGE] = [170, 44, 8, 10];

/** Lines over the months, with a limit they must stay above; pointing reads all of them. */
export function MonthLines({
  series,
  limit,
  label,
  show,
}: {
  series: readonly Series[];
  limit: { readonly value: number; readonly name: string };
  label: string;
  show: (value: number) => string;
}) {
  const [ref, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const all = [...series.flatMap((s) => s.values), limit.value];
  const [low, high] = [Math.floor(Math.min(...all) - 1), Math.ceil(Math.max(...all) + 1)];
  const x = (m: number) => LEFT + ((width - LEFT - RIGHT) * m) / 11;
  const y = (v: number) => EDGE + ((high - v) / (high - low)) * (HIGH - 2 * EDGE);
  const names = months('short');
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const from = e.currentTarget.getBoundingClientRect().left;
    const m = Math.round(((e.clientX - from - LEFT) / (width - LEFT - RIGHT)) * 11);
    setAt(Math.min(11, Math.max(0, m)));
  };
  return (
    <figure className="space-y-1">
      <figcaption className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ background: s.color }} />
            {s.name}
            {at !== null && <strong className="font-mono font-semibold">{show(s.values[at]!)}</strong>}
          </span>
        ))}
        {at !== null && <span className="text-muted-foreground">{months('long')[at]}</span>}
      </figcaption>
      <div ref={ref}>
        {width > 0 && (
          <svg
            width={width}
            height={HIGH + 16}
            role="img"
            aria-label={label}
            className="touch-pan-y"
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => setAt(null)}
          >
            {[high, (high + low) / 2, low].map((v) => (
              <g key={v}>
                <line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} className="stroke-border" />
                <text x={LEFT - 6} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground font-mono text-[11px]">
                  {show(v).replace(/ .*/, '°')}
                </text>
              </g>
            ))}
            <line
              x1={LEFT}
              x2={width - RIGHT}
              y1={y(limit.value)}
              y2={y(limit.value)}
              strokeDasharray="6 4"
              strokeWidth={1.5}
              className="stroke-muted-foreground"
            />
            <text x={width - RIGHT} y={y(limit.value) - 5} textAnchor="end" className="fill-muted-foreground text-[11px]">
              {limit.name}
            </text>
            {at !== null && <line x1={x(at)} x2={x(at)} y1={EDGE} y2={HIGH - EDGE} className="stroke-muted-foreground" />}
            {series.map((s) => (
              <g key={s.name}>
                <polyline
                  points={s.values.map((v, m) => `${x(m)},${y(v)}`).join(' ')}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {at !== null && <circle cx={x(at)} cy={y(s.values[at]!)} r={4} fill={s.color} className="stroke-card" strokeWidth={2} />}
              </g>
            ))}
            {names.map(
              (n, m) =>
                (width > 420 || m % 3 === 0) && (
                  <text
                    key={m}
                    x={x(m)}
                    y={HIGH + 10}
                    textAnchor={m === 11 ? 'end' : 'middle'}
                    className="fill-muted-foreground text-[11px]"
                  >
                    {n.replace('.', '')}
                  </text>
                ),
            )}
          </svg>
        )}
      </div>
    </figure>
  );
}
