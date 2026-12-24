import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { isCircle, isText, type CadDocument, type Element } from '@buildkit/cad';
import { applyRigid, type RigidTransform, type Vec2 } from '@buildkit/geometry';
import { Label, Seg, toScreen, toWorld, useView } from '@/drawing';
import { isSelected, useCadEditor } from './editor';
import type { CadModel, CadOps } from './ops';
import { snappedRadius, strokeOf } from './sizes';

export function Circles({ doc, frame }: { doc: CadDocument; frame?: RigidTransform }) {
  const v = useView();
  const selection = useCadEditor((s) => s.selection);
  return (
    <g fill="none" pointerEvents="none">
      {doc.elements.filter(isCircle).map((c) => {
        const p = doc.points.find((q) => q.id === c.point);
        if (!p) return null;
        const s = toScreen(v, frame ? applyRigid(frame, p) : p);
        const on = !frame && isSelected(selection, { kind: 'point', id: c.point });
        return <circle key={c.id} cx={s.x} cy={s.y} r={c.r * v.s} {...strokeOf(c, on)} />;
      })}
    </g>
  );
}

export function Texts({ doc, frame }: { doc: CadDocument; frame?: RigidTransform }) {
  const v = useView();
  const selection = useCadEditor((s) => s.selection);
  return (
    <g pointerEvents="none">
      {doc.elements.filter(isText).map((e) => {
        const p = doc.points.find((q) => q.id === e.point);
        if (!p) return null;
        const size = e.height * v.s;
        const on = !frame && isSelected(selection, { kind: 'point', id: e.point });
        return (
          <Label
            key={e.id}
            at={frame ? applyRigid(frame, p) : p}
            dy={size * 0.35}
            size={size}
            textAnchor="middle"
            fill={on ? 'var(--draw-select)' : 'var(--draw-ink)'}
          >
            {e.label || '…'}
          </Label>
        );
      })}
    </g>
  );
}

/** The drawing itself (no helpers), muted, for views where it is only context. */
export function DrawingUnderlay({ doc, frame }: { doc: CadDocument; frame?: RigidTransform }) {
  const at = new Map(doc.points.map((p) => [p.id, p]));
  const place = (p: Vec2) => (frame ? applyRigid(frame, p) : p);
  const drawn: CadDocument = { ...doc, elements: doc.elements.filter((e) => isText(e) || (isCircle(e) && !e.construction)) };
  return (
    <g opacity={0.45} pointerEvents="none">
      {doc.lines
        .filter((l) => !l.construction && at.has(l.a) && at.has(l.b))
        .map((l) => (
          <Seg key={l.id} a={place(at.get(l.a)!)} b={place(at.get(l.b)!)} {...strokeOf(l)} />
        ))}
      <Circles doc={drawn} frame={frame} />
      <Texts doc={drawn} frame={frame} />
    </g>
  );
}

/** The ring of a circle: click selects it (by its centre), dragging changes the radius. */
export function CircleHandle<E extends Element>({ model, ops, id }: { model: CadModel<E>; ops: CadOps; id: string }) {
  const { t } = useTranslation('cad');
  const v = useView();
  const { tool, select, toggle, multi } = useCadEditor();
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const c: Element | undefined = model.doc.elements.find((e) => e.id === id);
  const p = c && model.doc.points.find((q) => q.id === c.point);
  if (!c || !isCircle(c) || !p || tool !== 'select') return null;
  const s = toScreen(v, p);
  const local = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  return (
    <circle
      data-circle={id}
      aria-label={t('circle')}
      cx={s.x}
      cy={s.y}
      r={c.r * v.s}
      fill="none"
      stroke="transparent"
      strokeWidth={12}
      pointerEvents="stroke"
      style={{ cursor: 'pointer' }}
      onPointerDown={(e) => {
        e.stopPropagation();
        const ref = { kind: 'point' as const, id: c.point };
        if (multi || e.shiftKey || e.metaKey || e.ctrlKey) {
          toggle(ref);
          return;
        }
        select([ref]);
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { ...local(e), moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const q = local(e);
        if (!d.moved && Math.hypot(q.x - d.x, q.y - d.y) < 3) return;
        d.moved = true;
        const r = snappedRadius(p, toWorld(v, q.x, q.y), v.s, false);
        if (r > 0 && r !== c.r) ops.updateElement(id, { r });
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    />
  );
}
