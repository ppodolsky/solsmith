import { useContext, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { snapPoint, type Element, type SnapResult } from '@buildkit/cad';
import { toScreen, toWorld, useView } from '@/drawing';
import { isSelected, useCadEditor } from './editor';
import { Guides } from './guides';
import type { CadModel, CadOps } from './ops';
import { Reference } from './reference';

/** The clickable area along a line. */
export function LineHandle<E extends Element>({ model, id }: { model: CadModel<E>; id: string }) {
  const v = useView();
  const { tool, select, toggle, multi } = useCadEditor();
  const l = model.doc.lines.find((x) => x.id === id)!;
  const a = model.doc.points.find((p) => p.id === l.a);
  const b = model.doc.points.find((p) => p.id === l.b);
  if (!a || !b || tool !== 'select') return null;
  const A = toScreen(v, a);
  const B = toScreen(v, b);
  return (
    <line
      data-line={id}
      x1={A.x}
      y1={A.y}
      x2={B.x}
      y2={B.y}
      stroke="transparent"
      strokeWidth={12}
      style={{ cursor: 'pointer' }}
      onPointerDown={(e) => {
        e.stopPropagation();
        const ref = { kind: 'line' as const, id };
        if (multi || e.shiftKey || e.metaKey || e.ctrlKey) toggle(ref);
        else select([ref]);
      }}
    />
  );
}

/**
 * Click to select (Shift/Ctrl/⌘ or multi-select to add), drag to move. Moving goes through the
 * solver with snapping: free geometry follows; dimensions holding the point follow the drag.
 */
export function PointHandle<E extends Element>({
  model,
  ops,
  id,
  onPick,
}: {
  model: CadModel<E>;
  ops: CadOps;
  id: string;
  onPick: (id: string, scale: number) => void;
}) {
  const { t } = useTranslation('cad');
  const v = useView();
  const { tool, selection, select, toggle, multi } = useCadEditor();
  const reference = useContext(Reference);
  const drag = useRef<{ dx: number; dy: number; x: number; y: number; moved: boolean; narrow: boolean } | null>(null);
  const [snap, setSnap] = useState<SnapResult | null>(null);
  const p = model.doc.points.find((q) => q.id === id)!;
  const s = toScreen(v, p);
  const local = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const label = model.labelOf(id);
  return (
    <g>
      {snap && <Guides guides={snap.guides} label={snap.label} at={snap.at} />}
      <circle
        data-point={label || id}
        cx={s.x}
        cy={s.y}
        r={16}
        fill="transparent"
        className="outline-none focus-visible:stroke-ring focus-visible:stroke-2"
        role="button"
        tabIndex={0}
        aria-label={label || t('point')}
        aria-pressed={isSelected(selection, { kind: 'point', id })}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          if (tool !== 'select') onPick(id, v.s);
          else if (multi || e.shiftKey) toggle({ kind: 'point', id });
          else select([{ kind: 'point', id }]);
        }}
        style={{ cursor: tool === 'select' ? 'move' : 'pointer' }}
        onPointerDown={(e) => {
          e.stopPropagation();
          const ref = { kind: 'point' as const, id };
          if (tool !== 'select') {
            onPick(id, v.s);
            return;
          }
          if (multi || e.shiftKey || e.metaKey || e.ctrlKey) {
            toggle(ref);
            return;
          }
          // a click on a pile already in a multi-selection narrows the selection to it on release
          // (unless it turns into a drag)
          const narrow = isSelected(selection, ref) && selection.length > 1;
          if (!isSelected(selection, ref)) select([ref]);
          e.currentTarget.setPointerCapture(e.pointerId);
          const q = local(e);
          const w = toWorld(v, q.x, q.y);
          drag.current = { dx: p.x - w.x, dy: p.y - w.y, x: q.x, y: q.y, moved: false, narrow };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const q = local(e);
          if (!d.moved && Math.hypot(q.x - d.x, q.y - d.y) < 3) return;
          d.moved = true;
          const w = toWorld(v, q.x, q.y);
          const sn = snapPoint(
            { x: w.x + d.dx, y: w.y + d.dy },
            { points: model.doc.points, lines: model.doc.lines, scale: v.s, exclude: new Set([id]), reference },
          );
          setSnap(sn);
          ops.movePoint(id, sn.at);
        }}
        onPointerUp={() => {
          if (drag.current?.narrow && !drag.current.moved) select([{ kind: 'point', id }]);
          drag.current = null;
          setSnap(null);
        }}
      />
    </g>
  );
}
