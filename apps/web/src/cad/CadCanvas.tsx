import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { documentExtent, snapPoint, type Corner, type Element, type EntityRef, type SnapContext } from '@buildkit/cad';
import { bounds, expandBox, type Box, type Vec2 } from '@buildkit/geometry';
import { Grid, toScreen, useView, Viewport } from '@/drawing';
import { CircleHandle, Circles, Texts } from './shapes';
import { ConstraintGlyphs } from './glyphs';
import { isLineTool, isSelected, useCadEditor } from './editor';
import { PlacementGhost, StartMark } from './guides';
import { LineHandle, PointHandle } from './handles';
import type { CadModel, CadOps } from './ops';
import { Reference } from './reference';
import { snappedRadius, textHeightFor, strokeOf } from './sizes';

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
  /** Which drawing this is: a different one is shown whole. */
  readonly fitKey?: string;
  readonly showConstraints: boolean;
  /** Size of the placement ghost for domain tools, mm (e.g. a pile head). */
  readonly ghostSize?: number;
  /** Reference geometry to snap to without constraints (background drawings). */
  readonly reference?: SnapContext['reference'];
}

/**
 * The generic CAD canvas: points, lines, circles, texts, constraint glyphs and domain elements;
 * selection (click, Shift/multi, box), dragging through the solver with snapping, and drawing tools
 * (point, line, rectangle, circle, text, domain placement) with magnetic snapping and auto-constraints.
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
  fitKey,
}: CadCanvasProps<E>) {
  const { t } = useTranslation('cad');
  const { doc, status } = model;
  const editor = useCadEditor();
  const { tool, setTool, selection, constraint, select, selectConstraint, lineFirst, setLineStart, setCorner } = editor;
  // undo can take away the point a line or shape was started from
  const exists = (id: string) => doc.points.some((p) => p.id === id);
  const lineStart = editor.lineStart && exists(editor.lineStart) ? editor.lineStart : null;
  const corner = editor.corner?.point && !exists(editor.corner.point) ? { at: editor.corner.at } : editor.corner;
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const boxBase = useRef<EntityRef[]>([]);

  const content: Box = useMemo(() => {
    const pts = [...documentExtent(doc), ...(extent ?? [])];
    return expandBox(pts.length ? bounds(pts) : { minX: 0, minY: 0, maxX: 6000, maxY: 2400 }, 350);
  }, [doc, extent]);

  const selectedPoints = selection.filter((r) => r.kind === 'point');
  const drawsLines = isLineTool(tool);
  const twoClicks = tool === 'rect' || tool === 'circle';
  const anchorId = twoClicks ? null : drawsLines ? lineStart : selectedPoints.length === 1 ? selectedPoints[0]!.id : null;
  const anchor = anchorId ? (doc.points.find((p) => p.id === anchorId) ?? null) : null;
  const placing = tool !== 'select';

  /** A click of a tool that needs two (rectangle, circle), or of the text tool. `scale`: px per mm. */
  const clickCorner = (c: Corner, cursorAt: Vec2, scale: number, exact: boolean) => {
    if (tool === 'text') {
      const id = ops.addText(c, t('newText'), textHeightFor(scale));
      setTool('select');
      select([{ kind: 'point', id }]);
      return;
    }
    if (!corner) {
      setCorner(c);
      return;
    }
    if (tool === 'rect') {
      if (ops.addRectangle(corner, c)) setCorner(null);
      return;
    }
    const r = snappedRadius(corner.at, exact ? c.at : cursorAt, scale, exact);
    if (!r) return;
    select([{ kind: 'point', id: ops.addCircle(corner, r) }]);
    setCorner(null);
  };

  /** Click on a point while drawing: shapes and lines connect to it; placement tools take it as the next anchor. */
  const pickPoint = (id: string, scale: number) => {
    if (drawsLines) {
      const closes = id === lineFirst && lineStart !== id;
      if (lineStart && lineStart !== id && !joined(lineStart, id)) ops.addLine(lineStart, id, tool === 'axis');
      setLineStart(closes ? null : id);
      return;
    }
    if (twoClicks || tool === 'text') {
      const p = doc.points.find((q) => q.id === id)!;
      clickCorner({ at: { x: p.x, y: p.y }, point: id }, p, scale, true);
      return;
    }
    select([{ kind: 'point', id }]);
  };
  const joined = (a: string, b: string) => doc.lines.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));

  return (
    <Reference.Provider value={reference}>
      <Viewport
        label={label}
        interactive
        content={content}
        hold={placing}
        fitKey={fitKey}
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
          if (s.point) {
            pickPoint(s.point, v.s);
            return;
          }
          if (twoClicks || tool === 'text') {
            clickCorner(
              { at: s.at, infer: s.infer },
              p,
              v.s,
              s.guides.some((g) => g.kind === 'point'),
            );
            return;
          }
          const id = ops.place(drawsLines ? 'point' : tool, s.at, s.infer);
          if (drawsLines) {
            if (lineStart) ops.addLine(lineStart, id, tool === 'axis');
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
        <Circles doc={doc} />
        {/* while drawing, a click on a label, a pile or a line is a place on the drawing, not a pick */}
        <g pointerEvents={placing ? 'none' : undefined}>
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
        </g>
        <BarePoints model={model} />
        <Texts doc={doc} />
        <SelectionMarks model={model} />
        {!placing && doc.elements.map((e) => <CircleHandle key={e.id} model={model} ops={ops} id={e.id} />)}
        {!placing && doc.lines.map((l) => <LineHandle key={l.id} model={model} id={l.id} />)}
        {doc.points.map((p) => (
          <PointHandle key={p.id} model={model} ops={ops} id={p.id} onPick={pickPoint} />
        ))}
        {corner && <StartMark at={corner.at} />}
        {placing && cursor && (
          <PlacementGhost
            model={model}
            at={cursor}
            anchor={anchor}
            size={GENERIC.has(tool) ? 0 : (ghostSize ?? 0)}
            from={drawsLines ? anchor : (corner?.at ?? null)}
            shape={tool === 'rect' ? 'rect' : tool === 'circle' ? 'circle' : 'line'}
          />
        )}
      </Viewport>
    </Reference.Provider>
  );
}

/** Tools of every drawing; the others place something of the domain, with a size. */
const GENERIC = new Set(['point', 'line', 'axis', 'rect', 'circle', 'text']);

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
        return <line key={l.id} x1={A.x} y1={A.y} x2={B.x} y2={B.y} {...strokeOf(l, on)} />;
      })}
    </g>
  );
}

/** Points with no text or domain element on them: small dots (blue while they can still move). */
function BarePoints<E extends Element>({ model }: { model: CadModel<E> }) {
  const v = useView();
  const used = new Set(model.doc.elements.filter((e) => e.type !== 'circle').map((e) => e.point));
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
