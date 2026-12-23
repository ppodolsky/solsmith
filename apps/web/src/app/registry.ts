import type { ComponentType, LazyExoticComponent } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * A tool is a self-contained feature of the product (2D drawing, shop, …).
 * Each tool owns its state, drawings and modes; the shell only knows this descriptor.
 */
export interface ToolMode {
  readonly id: string;
  readonly name: string;
  readonly icon: LucideIcon;
  readonly element: LazyExoticComponent<ComponentType> | ComponentType;
}

export interface ToolDescriptor {
  readonly id: string;
  /** Ids it had before: old links and bookmarks lead here. */
  readonly formerIds?: readonly string[];
  readonly name: string;
  readonly icon: LucideIcon;
  readonly description: string;
  readonly modes: readonly ToolMode[];
  /** Project-level actions shown in the top bar menu (e.g. "New project"). */
  readonly ProjectMenu?: ComponentType;
  /** The same project seen another way: a switch inside the tool leads there, so the bar does not. */
  readonly twin?: string;
  /** false: visiting it does not change where the app opens next time (default true). */
  readonly reopen?: boolean;
}
