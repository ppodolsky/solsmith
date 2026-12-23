import { drawingTool } from '@/tools/drawing';
import { framingTool } from '@/tools/framing';
import { shopTool } from '@/tools/shop';
import type { ToolDescriptor } from './registry';

/** All tools of the product. Add a new one here and it gets a route and a place in the shell. */
export const TOOLS: readonly ToolDescriptor[] = [drawingTool, framingTool, shopTool];

/** The tool with this id, or the one that had it before. */
export const toolById = (id: string | undefined): ToolDescriptor | undefined =>
  TOOLS.find((t) => t.id === id) ?? TOOLS.find((t) => id != null && t.formerIds?.includes(id));
