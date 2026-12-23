import '@/stage/materials.css';
import { useMemo, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { plainLayers, type WarmLayer } from '@buildkit/framing';
import { resistanceOf } from '@buildkit/physics';
import { fmt } from '@/lib/format';
import { find } from '@/project/store';
import { tintOf } from '../model/colours';
import { useUnits } from '../model/derived';
import { useWidth } from './axis';
import type { HeatUnits, Part } from './report';

const [HIGH, SIDE, THIN, PAD] = [150, 60, 3, 14];

/** The section of a surface from the room to the street, with how warm it is inside and where water would appear. */
export function PiePicture({ part, name, units }: { part: Part; name: string; units: HeatUnits }) {
  const { t } = useTranslation('heat');
  const u = useUnits();
  const [ref, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const { pie, curve } = part.worst;
  const isGround = part.kind === 'slab';
  const beyond = useMemo(() => plainLayers(pie.beyond), [pie]);
  const all = [...part.layers, ...beyond];

  // films are too thin to be seen: they get a line, the rest shares what is left
  const room = Math.max(0, width - 2 * SIDE);
  const isThin = all.map((l) => l.thickness < 4);
  const thick = all.reduce((s, l, i) => s + (isThin[i] ? 0 : l.thickness), 0);
  const scale = (room - THIN * isThin.filter(Boolean).length) / (thick || 1);
  let [x, mm] = [SIDE, 0];
  const placed = all.map((l, i) => {
    const w = isThin[i] ? THIN : l.thickness * scale;
    const box = { l, x, w, mm, isBeyond: i >= part.layers.length };
    x += w;
    mm += l.thickness;
    return box;
  });
  const xOf = (deep: number) => {
    const b = placed.findLast((p) => !p.isBeyond && p.mm <= deep + 1e-6) ?? placed[0]!;
    return b.x + (b.l.thickness ? Math.min(1, (deep - b.mm) / b.l.thickness) : 0) * b.w;
  };
  const [low, high] = curve.length ? [Math.min(...curve.map((p) => Math.min(p.t, p.dew))), Math.max(...curve.map((p) => p.t))] : [0, 1];
  const y = (v: number) => PAD + ((high - v) / (high - low || 1)) * (HIGH - 2 * PAD);
  const line = (k: 't' | 'dew') => curve.map((p) => `${xOf(p.at).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const best = curve.reduce((b, p, i) => (Math.abs(xOf(p.at) - px) < Math.abs(xOf(curve[b]!.at) - px) ? i : b), 0);
    setAt(curve.length ? best : null);
  };
  const here = at === null ? undefined : curve[at];
  const [first, last] = [curve[0], curve.at(-1)];

  return (
    <div className="space-y-2">
      <div ref={ref} style={{ minHeight: HIGH + 18 }}>
        {width > 0 && (
          <svg
            width={width}
            height={HIGH + 18}
            role="img"
            aria-label={t('losses.picture', { name })}
            className="touch-pan-y"
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => setAt(null)}
          >
            {placed.map(({ l, x: from, w, isBeyond }, i) => (
              <g key={i} opacity={isBeyond ? 0.45 : 1}>
                <rect x={from} y={0} width={Math.max(0, w - (w > 6 ? 1 : 0))} height={HIGH} style={{ fill: fillOf(l) }} />
                {l.crossedBy && w > 8 && <Studs x={from} w={w - 1} of={l.crossedBy.material} />}
              </g>
            ))}
            {curve.length > 0 && (
              <>
                <polyline points={line('dew')} fill="none" className="stroke-card" strokeWidth={4} />
                <polyline points={line('dew')} fill="none" stroke="var(--chart-cold)" strokeWidth={2} strokeLinejoin="round" />
                <polyline points={line('t')} fill="none" className="stroke-card" strokeWidth={4} />
                <polyline points={line('t')} fill="none" stroke="var(--chart-warm)" strokeWidth={2} strokeLinejoin="round" />
              </>
            )}
            {here && (
              <>
                <line x1={xOf(here.at)} x2={xOf(here.at)} y1={0} y2={HIGH} className="stroke-foreground" />
                <circle cx={xOf(here.at)} cy={y(here.t)} r={4} fill="var(--chart-warm)" className="stroke-card" strokeWidth={2} />
                <circle cx={xOf(here.at)} cy={y(here.dew)} r={4} fill="var(--chart-cold)" className="stroke-card" strokeWidth={2} />
              </>
            )}
            <g className="fill-foreground font-mono text-xs">
              {first && (
                <text x={SIDE - 6} y={y(first.t) + 4} textAnchor="end">
                  {units.temp(first.t)}
                </text>
              )}
              {last && (
                <text x={Math.min(xOf(last.at) + 6, width - SIDE + 4)} y={y(last.t) + (beyond.length ? 16 : 4)}>
                  {units.temp(last.t)}
                </text>
              )}
            </g>
            <g className="fill-muted-foreground text-[11px]">
              <text x={SIDE} y={HIGH + 14}>
                {t('losses.in')}
              </text>
              <text x={width - SIDE} y={HIGH + 14} textAnchor="end">
                {t(isGround ? 'losses.ground' : 'losses.out')}
              </text>
            </g>
          </svg>
        )}
      </div>
      {curve.length > 0 && (
        <p className="flex min-h-5 flex-wrap gap-x-4 gap-y-1 text-xs">
          {here ? (
            t('losses.at', { t: units.temp(here.t), dew: units.temp(here.dew) })
          ) : (
            <>
              <Key color="var(--chart-warm)">{t('losses.temperature')}</Key>
              <Key color="var(--chart-cold)">{t('losses.dew')}</Key>
              <span className="text-muted-foreground">{t('losses.coldest')}</span>
            </>
          )}
        </p>
      )}
      <ol className="divide-y text-sm">
        {part.layers.map((l, i) => (
          <LayerRow key={i} l={l} u={u} r={units.isR || l.thickness > 4 ? resistanceOf(l) : 0} />
        ))}
      </ol>
      {beyond.length > 0 && <p className="text-xs text-muted-foreground">{t('losses.beyond')}</p>}
    </div>
  );
}

const fillOf = (l: WarmLayer): string => {
  const m = l.material === null ? undefined : find(l.material);
  return m ? `var(${tintOf(m)})` : 'color-mix(in oklab, var(--muted) 60%, transparent)';
};

/** Sticks that stand in a layer, hinted at. */
function Studs({ x, w, of }: { x: number; w: number; of: string }) {
  const m = find(of);
  return (
    <>
      {[0.2, 0.7].map((at) => (
        <rect key={at} x={x} y={HIGH * at} width={w} height={HIGH * 0.09} style={{ fill: `var(${m ? tintOf(m) : '--mat-wood'})` }} />
      ))}
    </>
  );
}

function Key({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-0.5 w-4 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}

function LayerRow({ l, u, r }: { l: WarmLayer; u: ReturnType<typeof useUnits>; r: number }) {
  const { t } = useTranslation('heat');
  const m = l.material === null ? undefined : find(l.material);
  const across = l.crossedBy && find(l.crossedBy.material);
  return (
    <li className="flex items-baseline gap-2 py-1.5">
      <span className="size-3 shrink-0 translate-y-0.5 rounded-sm border" style={{ background: fillOf(l) }} />
      <span className="min-w-0 flex-1">
        {m ? u.name(m) : t('losses.gap')}
        {across && (
          <span className="block text-xs text-muted-foreground">
            {t('losses.studs', { name: u.name(across), share: fmt(l.crossedBy!.share * 100, 0) })}
          </span>
        )}
      </span>
      <span className="shrink-0 font-mono text-xs">{l.thickness < 4 ? '' : u.len(l.thickness)}</span>
      <span className="w-14 shrink-0 text-right font-mono text-xs text-muted-foreground">
        {r > 0.005 && u.units === 'mm' ? `R ${fmt(r, 2)}` : r > 0.005 ? `R-${fmt(r * 5.678263, 1)}` : ''}
      </span>
    </li>
  );
}
