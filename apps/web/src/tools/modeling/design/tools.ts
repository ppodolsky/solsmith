import type { FrameTool } from '../model/editor';

/** Keyboard shortcuts of the drawing tools. */
export const TOOL_KEYS: Readonly<Record<FrameTool, string>> = { select: 'V', stick: 'L', surface: 'P', move: 'M', copy: 'C' };
