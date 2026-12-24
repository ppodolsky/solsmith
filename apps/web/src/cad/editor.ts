import { create } from 'zustand';
import type { Corner, EntityRef } from '@buildkit/cad';

/**
 * Canvas tools. `select` picks and drags; `line` / `axis` (helper lines), `rect`, `circle`, `text` and
 * `point` draw; any other id is a domain tool (e.g. `pile`) that places a domain element on a new point.
 */
export type CadTool = 'select' | 'line' | 'axis' | 'rect' | 'circle' | 'text' | 'point' | (string & {});

/** Tools that draw point after point, joined by lines. */
export const isLineTool = (tool: CadTool): boolean => tool === 'line' || tool === 'axis';

interface CadEditorState {
  tool: CadTool;
  /** Selected points / lines in pick order (constraints use the order). */
  selection: EntityRef[];
  /** Selected constraint (clicked on the drawing or in a list). */
  constraint: string | null;
  /** Hovered entity id (point, line or a domain element), for cross-highlighting. */
  hovered: string | null;
  /** Last point of the line being drawn: the next click continues from it. */
  lineStart: string | null;
  /** Where that line began: coming back to it closes the shape. */
  lineFirst: string | null;
  /** First corner of a rectangle, or centre of a circle, waiting for the second click. */
  corner: Corner | null;
  /** Short feedback (e.g. "already determined"). */
  message: string | null;
  /** Changes when another drawing takes the canvas. */
  canvas: number;
  /** Taps add to / remove from the selection (phones have no Shift key). */
  multi: boolean;
  setTool: (tool: CadTool) => void;
  select: (refs: EntityRef[]) => void;
  toggle: (ref: EntityRef) => void;
  selectConstraint: (id: string | null) => void;
  hover: (id: string | null) => void;
  setLineStart: (id: string | null) => void;
  setCorner: (corner: Corner | null) => void;
  say: (message: string | null) => void;
  setMulti: (on: boolean) => void;
  /** Something else is on the canvas now: nothing selected or half drawn, and the view shows it whole. */
  restart: () => void;
}

const same = (a: EntityRef, b: EntityRef) => a.kind === b.kind && a.id === b.id;

/** UI-only editor state shared by CAD views: not saved, not part of undo. */
export const useCadEditor = create<CadEditorState>()((set) => ({
  tool: 'select',
  selection: [],
  constraint: null,
  hovered: null,
  lineStart: null,
  lineFirst: null,
  corner: null,
  message: null,
  canvas: 0,
  multi: false,
  setTool: (tool) => set({ tool, lineStart: null, lineFirst: null, corner: null, message: null }),
  select: (selection) => set({ selection, constraint: null, message: null }),
  toggle: (ref) =>
    set((s) => ({
      selection: s.selection.some((r) => same(r, ref)) ? s.selection.filter((r) => !same(r, ref)) : [...s.selection, ref],
      constraint: null,
      message: null,
    })),
  selectConstraint: (constraint) => set({ constraint }),
  hover: (hovered) => set({ hovered }),
  setLineStart: (lineStart) => set((s) => ({ lineStart, lineFirst: lineStart && (s.lineFirst ?? lineStart) })),
  setCorner: (corner) => set({ corner }),
  say: (message) => set({ message }),
  setMulti: (multi) => set({ multi }),
  restart: () =>
    set((s) => ({
      canvas: s.canvas + 1,
      selection: [],
      constraint: null,
      hovered: null,
      lineStart: null,
      lineFirst: null,
      corner: null,
      message: null,
    })),
}));

export const isSelected = (sel: readonly EntityRef[], ref: EntityRef) => sel.some((r) => same(r, ref));
