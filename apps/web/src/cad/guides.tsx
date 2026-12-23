import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { snapPoint, type Element, type Guide } from '@buildkit/cad';
import type { Vec2 } from '@buildkit/geometry';
import { toScreen, useView } from '@/drawing';
import { fmt } from '@/lib/format';
import type { CadT } from './meta';
import type { CadModel } from './ops';
import { Reference } from './reference';

/** A snap readout in the current language: 'midpoint' / 'on line' translated, polar distance formatted. */
function snapLabel(label: string, t: CadT): string {
  if (label === 'midpoint') return t('snap.midpoint');
  if (label === 'on line') return t('snap.onLine');
  const polar = /^(-?[\d.]+)° · ([\d,.]+)$/.exec(label); // "90° · 2,500"
  if (polar) return `${polar[1]}° · ${fmt(Number(polar[2]!.replaceAll(',', '')), 0)}`;
  return label;
}

/** What the cursor lined up with, and the readout next to it. */
export function Guides({ guides, label: raw, at }: { guides: readonly Guide[]; label: string | null; at: Vec2 }) {
  const { t } = useTranslation('cad');
  const label = raw && snapLabel(raw, t);
  const v = useView();
  const S = (p: Vec2) => toScreen(v, p);
  const P = S(at);
  return (
    <g pointerEvents="none" stroke="var(--draw-select)" fill="none">
      {guides.map((g, i) => {
        if (g.kind === 'point') {
          const q = S(g.at);
          return <circle key={i} cx={q.x} cy={q.y} r={7} strokeWidth={1.5} />;
        }
        const a = S(g.from);
        const b = S(g.to);
        if (g.kind === 'line') return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={3} opacity={0.35} />;
        // extend axis guides across the view so the alignment reads at a glance
        if (g.kind === 'align-x') return <line key={i} x1={a.x} y1={0} x2={a.x} y2={v.height} strokeWidth={0.8} strokeDasharray="4 4" />;
        if (g.kind === 'align-y') return <line key={i} x1={0} y1={a.y} x2={v.width} y2={a.y} strokeWidth={0.8} strokeDasharray="4 4" />;
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={1} strokeDasharray="6 4" />;
      })}
      {label && (
        <g>
          <rect x={P.x + 12} y={P.y + 10} width={label.length * 6.6 + 10} height={17} rx={4} fill="var(--draw-select)" stroke="none" />
          <text x={P.x + 17} y={P.y + 22} fontSize={11} fill="white" stroke="none" fontWeight={600} className="font-mono">
            {label}
          </text>
        </g>
      )}
    </g>
  );
}

/** Where a click would place a point: snapped position, guides, readout, rubber band for lines. */
export function PlacementGhost<E extends Element>({
  model,
  at,
  anchor,
  size,
  rubberFrom,
}: {
  model: CadModel<E>;
  at: Vec2;
  anchor: { id: string; x: number; y: number } | null;
  size: number;
  rubberFrom: Vec2 | null;
}) {
  const { t } = useTranslation('cad');
  const v = useView();
  const reference = useContext(Reference);
  const s = snapPoint(at, { points: model.doc.points, lines: model.doc.lines, scale: v.s, anchor, reference });
  const q = toScreen(v, s.at);
  const h = (size * v.s) / 2;
  const coords = t('coords', { x: fmt(Math.round(s.at.x), 0), y: fmt(Math.round(s.at.y), 0) });
  return (
    <g pointerEvents="none">
      {rubberFrom &&
        (() => {
          const a = toScreen(v, rubberFrom);
          return <line x1={a.x} y1={a.y} x2={q.x} y2={q.y} stroke="var(--draw-select)" strokeWidth={1.4} />;
        })()}
      <Guides guides={s.guides} label={s.label ?? coords} at={s.at} />
      {h > 0 && <rect x={q.x - h} y={q.y - h} width={2 * h} height={2 * h} fill="none" stroke="var(--draw-select)" strokeDasharray="3 2" />}
      <path d={`M${q.x - 6} ${q.y}H${q.x + 6}M${q.x} ${q.y - 6}V${q.y + 6}`} stroke="var(--draw-select)" strokeWidth={1.4} />
    </g>
  );
}
