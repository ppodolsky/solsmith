import type { FrameTool } from '../model/editor';

/** Tools that take hold of things: a tap or a drag on one is enough, nothing has to be selected before. */
export const isCarrying = (tool: FrameTool): tool is 'move' | 'copy' => tool === 'move' || tool === 'copy';

/** Keyboard shortcuts of the drawing tools. */
export const TOOL_KEYS: Readonly<Record<FrameTool, string>> = { select: 'V', stick: 'L', surface: 'P', move: 'M', copy: 'C' };
