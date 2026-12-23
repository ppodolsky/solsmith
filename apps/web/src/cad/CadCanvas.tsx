import { useMemo, useRef, useState, type ReactNode } from 'react';
import { snapPoint, type Element, type EntityRef, type SnapContext } from '@buildkit/cad';
import { bounds, expandBox, type Box, type Vec2 } from '@buildkit/geometry';
import { Grid, toScreen, useView, Viewport } from '@/drawing';
import { ConstraintGlyphs } from './glyphs';
import { isSelected, useCadEditor } from './editor';
import { PlacementGhost } from './guides';
import { LineHandle, PointHandle } from './handles';
import type { CadModel, CadOps } from './ops';
import { Reference } from './reference';

export interface CadCanvasProps<E extends Element> {
  readonly model: CadModel<E>;
  readonly ops: CadOps;
  readonly label: string;
  /** Drawn under the geometry (e.g. containers). */
  readonly background?: ReactNode;
  /** Domain elements drawn on their points (e.g. pile heads and labels). */
  readonly elements?: ReactNode;
  /** Extra world points to include when fitting the view (e.g. outline corners). */
  readonly extent?: readonly Vec2[];
  readonly showConstraints: boolean;
  /** Size of the placement ghost for domain tools, mm (e.g. a pile head). */
  readonly ghostSize?: number;
  /** Reference geometry to snap to without constraints (background drawings). */
  readonly reference?: SnapContext['reference'];
}

/**
 * The generic CAD canvas: points, lines, constraint glyphs and domain elements; selection (click,
 * Shift/multi, box), dragging through the solver with snapping, and drawing tools (point, line,
 * domain placement) with magnetic snapping and auto-constraints.
 */
export function CadCanvas<E extends Element>({
  model,
  ops,
  label,
  background,
  elements,
  extent,
  showConstraints,
  ghostSize,
  reference,
}: CadCanvasProps<E>) {
  const { doc, status } = model;
  const editor = useCadEditor();
  const { tool, selection, constraint, select, selectConstraint, lineStart, setLineStart } = editor;
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const boxBase = useRef<EntityRef[]>([]);

  const content: Box = useMemo(() => {
    const pts = [...doc.points, ...(extent ?? [])];
    return expandBox(pts.length ? bounds(pts) : { minX: 0, minY: 0, maxX: 6000, maxY: 2400 }, 350);
  }, [doc.points, extent]);

  const selectedPoints = selection.filter((r) => r.kind === 'point');
  const anchorId = tool === 'line' ? lineStart : selectedPoints.length === 1 ? selectedPoints[0]!.id : null;
  const anchor = anchorId ? (doc.points.find((p) => p.id === anchorId) ?? null) : null;
  const placing = tool !== 'select';

  /** Click on a point while drawing: lines connect to it; placement tools take it as the next anchor. */
  const pickPoint = (id: string) => {
    if (tool === 'line') {
      if (lineStart && lineStart !== id) ops.addLine(lineStart, id);
      setLineStart(id);
      return;
    }
    select([{ kind: 'point', id }]);
  };

  return (
    <Reference.Provider value={reference}>
      <Viewport
        label={label}
        interactive
        content={content}
        padding={64}
        className="h-full min-h-[320px]"
        cursor={placing ? 'crosshair' : 'default'}
        onPointerWorld={setCursor}
        onBackgroundClick={(p, v) => {
          if (!placing) {
            select([]);
            selectConstraint(null);
            return;
          }
          const s = snapPoint(p, { points: doc.points, lines: doc.lines, scale: v.s, anchor, reference });
          if (s.point) return pickPoint(s.point);
          const id = ops.place(tool === 'line' ? 'point' : tool, s.at, s.infer);
          if (tool === 'line') {
            if (lineStart) ops.addLine(lineStart, id);
            setLineStart(id);
          } else select([{ kind: 'point', id }]);
        }}
        onBox={(b, done, additive) => {
          if (placing) return;
          if (!boxBase.current.length || !additive) boxBase.current = additive ? selection : [];
          const [x0, x1] = [Math.min(b.a.x, b.b.x), Math.max(b.a.x, b.b.x)];
          const [y0, y1] = [Math.min(b.a.y, b.b.y), Math.max(b.a.y, b.b.y)];
          const inside = new Set(doc.points.filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1).map((p) => p.id));
          const refs: EntityRef[] = [
            ...[...inside].map((id) => ({ kind: 'point' as const, id })),
            ...doc.lines.filter((l) => inside.has(l.a) && inside.has(l.b)).map((l) => ({ kind: 'line' as const, id: l.id })),
          ];
          const all = [...boxBase.current, ...refs.filter((r) => !isSelected(boxBase.current, r))];
          select(all);
          if (done) boxBase.current = [];
        }}
      >
        <Grid />
        {background}
        <Lines model={model} />
        {showConstraints && (
          <ConstraintGlyphs
            points={doc.points}
            constraints={doc.constraints}
            conflicts={status.conflicts}
            selected={constraint}
            onPick={selectConstraint}
          />
        )}
        {elements}
        <BarePoints model={model} />
        <SelectionMarks model={model} />
        {doc.lines.map((l) => (
          <LineHandle key={l.id} model={model} id={l.id} />
        ))}
        {doc.points.map((p) => (
          <PointHandle key={p.id} model={model} ops={ops} id={p.id} onPick={pickPoint} />
        ))}
        {placing && cursor && (
          <PlacementGhost
            model={model}
            at={cursor}
            anchor={anchor}
            size={tool === 'point' || tool === 'line' ? 0 : (ghostSize ?? 0)}
            rubberFrom={tool === 'line' ? anchor : null}
          />
        )}
      </Viewport>
    </Reference.Provider>
  );
}

function Lines<E extends Element>({ model }: { model: CadModel<E> }) {
  const v = useView();
  const at = new Map(model.doc.points.map((p) => [p.id, p]));
  const selection = useCadEditor((s) => s.selection);
  return (
    <g>
      {model.doc.lines.map((l) => {
        const a = at.get(l.a);
        const b = at.get(l.b);
        if (!a || !b) return null;
        const A = toScreen(v, a);
        const B = toScreen(v, b);
        const on = isSelected(selection, { kind: 'line', id: l.id });
        return (
          <line
            key={l.id}
            x1={A.x}
            y1={A.y}
            x2={B.x}
            y2={B.y}
            stroke={on ? 'var(--draw-select)' : l.construction ? 'var(--draw-param)' : 'var(--draw-ink)'}
            strokeWidth={on ? 2.2 : l.construction ? 1 : 1.6}
            strokeDasharray={l.construction ? '8 5' : undefined}
            opacity={l.construction && !on ? 0.75 : 1}
          />
        );
      })}
    </g>
  );
}

/** Points without an element on them: small dots (blue while they can still move). */
function BarePoints<E extends Element>({ model }: { model: CadModel<E> }) {
  const v = useView();
  const used = new Set(model.doc.elements.map((e) => e.point));
  return (
    <g>
      {model.doc.points
        .filter((p) => !used.has(p.id))
        .map((p) => {
          const s = toScreen(v, p);
          return (
            <circle
              key={p.id}
              cx={s.x}
              cy={s.y}
              r={3.5}
              fill={model.status.determined.has(p.id) ? 'var(--draw-ink)' : 'var(--draw-free)'}
            />
          );
        })}
    </g>
  );
}

/** Selection rings with pick-order numbers (constraints use the order). */
function SelectionMarks<E extends Element>({ model }: { model: CadModel<E> }) {
  const v = useView();
  const selection = useCadEditor((s) => s.selection);
  const pts = selection.filter((r) => r.kind === 'point');
  return (
    <g pointerEvents="none">
      {pts.map((r) => {
        const p = model.doc.points.find((q) => q.id === r.id);
        if (!p) return null;
        const s = toScreen(v, p);
        return (
          <g key={r.id}>
            <circle cx={s.x} cy={s.y} r={13} fill="none" stroke="var(--draw-select)" strokeWidth={2} />
            {selection.length > 1 && (
              <g>
                <circle cx={s.x - 14} cy={s.y + 14} r={7} fill="var(--draw-select)" />
                <text x={s.x - 14} y={s.y + 17.5} fontSize={9} textAnchor="middle" fill="white" fontWeight={700}>
                  {selection.findIndex((x) => x.kind === r.kind && x.id === r.id) + 1}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
